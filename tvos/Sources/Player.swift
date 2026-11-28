import AVKit
import Combine
import SwiftUI

/// Opening a game: find its streams on the IPTV account, then play.
struct GamePlayer: View {
    @EnvironmentObject private var settings: AppSettings
    @Environment(\.dismiss) private var dismiss
    let event: SportEvent
    @State private var request: PlayRequest? = nil
    @State private var problem: String? = nil

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if let request {
                PlayerScreen(request: request).ignoresSafeArea()
            } else if let problem {
                VStack(spacing: 30) {
                    Text(event.title).font(.system(size: 56, weight: .bold))
                    Text(problem).foregroundStyle(Color.fhText2).multilineTextAlignment(.center).frame(maxWidth: 1100)
                    Button("Back to schedule") { dismiss() }
                }
            } else {
                ProgressView("Looking for streams…")
            }
        }
        .task {
            guard settings.hasLogin else {
                problem = "Sign in to your IPTV service in Settings, and its channels showing this game will play here."
                return
            }
            do {
                let channels = try await Xtream.channels(server: settings.server, username: settings.username, password: settings.password)
                var streams = Xtream.matches(channels, for: event).map { PlayableStream(label: $0.name, detail: $0.group, url: $0.url) }
                // The stream watched last time for this game goes first.
                if let last = settings.lastStreams[event.id], let i = streams.firstIndex(where: { $0.url.absoluteString == last }) {
                    streams.insert(streams.remove(at: i), at: 0)
                }
                if streams.isEmpty {
                    problem = "None of your channels list this game" + (event.broadcasts.isEmpty ? "." : " (it's on \(event.broadcasts.joined(separator: ", "))).") + " Try the Channels tab."
                } else {
                    request = PlayRequest(event: event, title: event.title, streams: streams)
                }
            } catch {
                problem = error.localizedDescription
            }
        }
    }
}

/// Plays a game or channel full screen with tvOS's own player. Swiping down shows
/// the info panel with Sources, Stats and Roster.
struct PlayerScreen: UIViewControllerRepresentable {
    @EnvironmentObject private var settings: AppSettings
    let request: PlayRequest

    func makeCoordinator() -> PlaybackModel { PlaybackModel(request: request, settings: AppSettings.shared) }

    func makeUIViewController(context: Context) -> AVPlayerViewController {
        let model = context.coordinator
        let vc = AVPlayerViewController()
        vc.player = model.player
        vc.appliesPreferredDisplayCriteriaAutomatically = true

        var panels: [UIViewController] = [panel(SourcesPanel(model: model), title: "Sources")]
        if let ev = request.event, ev.away != nil, ev.home != nil {
            panels.append(panel(StatsPanel(event: ev).environmentObject(settings), title: "Stats"))
            panels.append(panel(RosterPanel(event: ev), title: "Roster"))
        }
        vc.customInfoViewControllers = panels

        if let ev = request.event {
            let bug = UIHostingController(rootView: ScoreBug(model: model, event: ev).environmentObject(settings))
            bug.view.backgroundColor = .clear
            bug.view.translatesAutoresizingMaskIntoConstraints = false
            vc.contentOverlayView?.addSubview(bug.view)
            if let overlay = vc.contentOverlayView {
                NSLayoutConstraint.activate([
                    bug.view.topAnchor.constraint(equalTo: overlay.topAnchor, constant: 60),
                    bug.view.leadingAnchor.constraint(equalTo: overlay.leadingAnchor, constant: 90),
                ])
            }
            vc.addChild(bug)
        }
        model.start()
        return vc
    }

    func updateUIViewController(_ vc: AVPlayerViewController, context: Context) {}

    static func dismantleUIViewController(_ vc: AVPlayerViewController, coordinator: PlaybackModel) {
        coordinator.stop()
    }

    private func panel<V: View>(_ view: V, title: String) -> UIViewController {
        let host = UIHostingController(rootView: view)
        host.title = title
        host.preferredContentSize = CGSize(width: 1920, height: 400)
        host.view.backgroundColor = .clear
        return host
    }
}

/// Picks and switches streams: auto-select tries them one at a time (never two at
/// once, since many IPTV accounts allow a single connection) and keeps the first
/// that plays within 12 seconds; a stream that keeps buffering is swapped out.
@MainActor
final class PlaybackModel: ObservableObject {
    static let quickStart: TimeInterval = 12
    static let placeholderSeconds: Double = 60

    let player = AVPlayer()
    let request: PlayRequest
    private let settings: AppSettings
    @Published private(set) var current: PlayableStream?
    @Published private(set) var note = ""
    private var bad = Set<URL>()
    private var startTimer: Task<Void, Never>?
    private var observers: [NSKeyValueObservation] = []
    private var notes: [NSObjectProtocol] = []
    private var stalls: [Date] = []
    private var started = false

    init(request: PlayRequest, settings: AppSettings) {
        self.request = request
        self.settings = settings
    }

    var streams: [PlayableStream] { request.streams }

    func start() {
        if let first = request.streams.first { play(first, auto: settings.autoSelect && request.streams.count > 1) }
    }

    func stop() {
        startTimer?.cancel()
        player.pause()
        player.replaceCurrentItem(with: nil)
        observers.removeAll()
        notes.forEach(NotificationCenter.default.removeObserver)
    }

    /// Plays a stream; `auto` means auto-select chose it, so a slow start moves on.
    func play(_ stream: PlayableStream, auto: Bool = false) {
        startTimer?.cancel()
        observers.removeAll()
        notes.forEach(NotificationCenter.default.removeObserver)
        notes.removeAll()
        stalls.removeAll()
        started = false
        current = stream

        let asset = AVURLAsset(url: stream.url, options: [AVURLAssetHTTPUserAgentKey: Xtream.userAgent])
        let item = AVPlayerItem(asset: asset)
        var meta: [AVMetadataItem] = []
        let title = AVMutableMetadataItem()
        title.identifier = .commonIdentifierTitle
        title.value = request.title as NSString
        meta.append(title)
        item.externalMetadata = meta
        // Replacing the item closes the previous stream's connection first.
        player.replaceCurrentItem(with: item)
        player.play()

        observers.append(player.observe(\.timeControlStatus, options: [.new]) { [weak self] p, _ in
            Task { @MainActor in self?.statusChanged(p.timeControlStatus) }
        })
        observers.append(item.observe(\.status, options: [.new]) { [weak self] it, _ in
            Task { @MainActor in if it.status == .failed { self?.failed("couldn't be played") } }
        })
        observers.append(item.observe(\.duration, options: [.new]) { [weak self] it, _ in
            // IPTV services send a short finished clip of a blank picture when a channel is
            // off the air or the account's connection is in use. A live channel never ends.
            let seconds = it.duration.seconds
            Task { @MainActor in if seconds.isFinite, seconds > 0, seconds < Self.placeholderSeconds { self?.failed("isn't available right now") } }
        })
        notes.append(NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.failed("stopped") }
        })
        notes.append(NotificationCenter.default.addObserver(forName: .AVPlayerItemPlaybackStalled, object: item, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.stalled() }
        })

        if auto {
            note = "Trying \(stream.label)…"
            startTimer = Task { [weak self] in
                try? await Task.sleep(for: .seconds(Self.quickStart))
                guard let self, !Task.isCancelled, !self.started else { return }
                self.failed("didn't start in time")
            }
        }
    }

    private func statusChanged(_ status: AVPlayer.TimeControlStatus) {
        guard status == .playing, !started, let current else { return }
        started = true
        startTimer?.cancel()
        if note.hasPrefix("Trying") || note.contains("Trying") { note = "Picked automatically: \(current.label)" }
        if let ev = request.event { settings.lastStreams[ev.id] = current.url.absoluteString }
    }

    private func failed(_ why: String) {
        guard let current else { return }
        bad.insert(current.url)
        guard settings.autoSelect, let next = streams.first(where: { !bad.contains($0.url) }) else {
            note = "\(current.label) \(why). Pick another source."
            return
        }
        play(next, auto: true)
        note = "\(current.label) \(why). Trying \(next.label)…"
    }

    private func stalled() {
        guard settings.switchWhenBuffering, started, let current else { return }
        let now = Date()
        stalls = stalls.filter { now.timeIntervalSince($0) < 60 } + [now]
        guard stalls.count >= 4, let next = streams.first(where: { $0.url != current.url && !bad.contains($0.url) }) else { return }
        bad.insert(current.url)
        play(next, auto: true)
        note = "Switched to \(next.label) because \(current.label) kept buffering."
    }

    func choose(_ stream: PlayableStream) {
        bad.remove(stream.url)
        play(stream)
        note = ""
        if let ev = request.event { settings.lastStreams[ev.id] = stream.url.absoluteString }
    }
}

// MARK: Overlays and info panel tabs

struct ScoreBug: View {
    @EnvironmentObject private var settings: AppSettings
    @ObservedObject var model: PlaybackModel
    let event: SportEvent

    var body: some View {
        if settings.scoresOn, event.hasScore, let a = event.away, let h = event.home {
            HStack(spacing: 18) {
                Text(a.abbr).foregroundStyle(Color.fhMuted)
                Text(a.score ?? "").font(.system(size: 46, weight: .heavy))
                Text(event.state == .post ? "Final" : event.clock).font(.system(size: 22, weight: .bold)).foregroundStyle(Color.fhLiveText)
                Text(h.score ?? "").font(.system(size: 46, weight: .heavy))
                Text(h.abbr).foregroundStyle(Color.fhMuted)
            }
            .font(.system(size: 32, weight: .bold))
            .padding(.horizontal, 22).padding(.vertical, 12)
            .background(Color.fhBackground.opacity(0.82), in: RoundedRectangle(cornerRadius: 16))
        }
    }
}

struct SourcesPanel: View {
    @ObservedObject var model: PlaybackModel

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            if !model.note.isEmpty { Text(model.note).foregroundStyle(Color.fhText2) }
            ScrollView(.horizontal) {
                HStack(spacing: 40) {
                    ForEach(Array(model.streams.enumerated()), id: \.element.id) { i, s in
                        Button { model.choose(s) } label: {
                            VStack(alignment: .leading, spacing: 6) {
                                Text(s.url == model.current?.url ? "● NOW PLAYING" : "SOURCE \(i + 1)").font(.caption.bold())
                                    .foregroundStyle(s.url == model.current?.url ? .green : Color.fhMuted)
                                Text(s.label).font(.headline).lineLimit(1)
                                Text(s.detail).font(.caption).foregroundStyle(Color.fhMuted).lineLimit(1)
                            }
                            .frame(width: 420, alignment: .leading)
                            .padding(22)
                        }
                        .buttonStyle(.card)
                    }
                }
                .padding(30)
            }
        }
        .padding(.horizontal, 60)
    }
}

struct StatsPanel: View {
    @EnvironmentObject private var settings: AppSettings
    let event: SportEvent
    @State private var stats: ESPN.GameStats? = nil
    @State private var revealed = false

    var body: some View {
        Group {
            if !settings.scoresOn && !revealed {
                VStack(alignment: .leading, spacing: 16) {
                    Text("Stats are hidden because scores are off.").foregroundStyle(Color.fhText2)
                    Button("Show stats for this game") { revealed = true }
                }
            } else if let stats {
                ScrollView(.horizontal) {
                    HStack(alignment: .top, spacing: 60) {
                        if !stats.periods.isEmpty {
                            Grid(alignment: .trailing, horizontalSpacing: 26, verticalSpacing: 12) {
                                GridRow { Text(""); ForEach(stats.periods, id: \.self) { Text($0).foregroundStyle(Color.fhMuted) }; Text("T").foregroundStyle(Color.fhMuted) }
                                GridRow { Text(event.away?.abbr ?? "").bold(); ForEach(stats.awayLine.indices, id: \.self) { Text(stats.awayLine[$0]) }; Text(event.away?.score ?? "").bold() }
                                GridRow { Text(event.home?.abbr ?? "").bold(); ForEach(stats.homeLine.indices, id: \.self) { Text(stats.homeLine[$0]) }; Text(event.home?.score ?? "").bold() }
                            }
                            .focusable()
                        }
                        Grid(alignment: .leading, horizontalSpacing: 30, verticalSpacing: 10) {
                            ForEach(stats.teamStats, id: \.self) { s in
                                GridRow { Text(s.away).bold(); Text(s.label).foregroundStyle(Color.fhMuted); Text(s.home).bold() }
                            }
                        }
                        .focusable()
                        VStack(alignment: .leading, spacing: 10) {
                            ForEach(stats.leaders.prefix(4), id: \.self) { l in
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(l.category).font(.caption).foregroundStyle(Color.fhMuted)
                                    Text("\(event.away?.abbr ?? ""): \(l.away ?? "—")").font(.caption)
                                    Text("\(event.home?.abbr ?? ""): \(l.home ?? "—")").font(.caption)
                                }
                            }
                        }
                        .focusable()
                    }
                    .padding(30)
                }
            } else {
                ProgressView()
            }
        }
        .padding(.horizontal, 60)
        .task {
            stats = try? await ESPN.stats(for: event)
        }
    }
}

struct RosterPanel: View {
    let event: SportEvent
    @State private var side = 0
    @State private var groups: [(group: String, players: [ESPN.Player])] = []

    private var team: Team? { side == 0 ? event.away : event.home }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 20) {
                ForEach([0, 1], id: \.self) { i in
                    Button((i == 0 ? event.away : event.home)?.shortName ?? "") { side = i }
                        .buttonStyle(.bordered)
                        .foregroundStyle(i == side ? Color.fhAccent : Color.primary)
                }
            }
            ScrollView(.horizontal) {
                HStack(alignment: .top, spacing: 50) {
                    ForEach(groups, id: \.group) { g in
                        VStack(alignment: .leading, spacing: 6) {
                            Text(g.group).font(.caption.bold()).foregroundStyle(Color.fhMuted)
                            ForEach(g.players.prefix(8), id: \.self) { p in
                                HStack(spacing: 10) {
                                    Text("#\(p.jersey)").foregroundStyle(Color.fhMuted).frame(width: 60, alignment: .leading)
                                    Text(p.name)
                                    Text(p.position).foregroundStyle(Color.fhMuted)
                                    if let s = p.status { Text(s).foregroundStyle(s.lowercased().contains("out") ? Color.fhLiveText : Color.fhFavorite) }
                                }
                                .font(.caption)
                            }
                        }
                        .focusable()
                    }
                }
                .padding(20)
            }
        }
        .padding(.horizontal, 60)
        .task(id: side) {
            guard let team else { return }
            groups = (try? await ESPN.roster(for: event, team: team)) ?? []
        }
    }
}
