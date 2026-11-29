import AVKit
import Combine
import SwiftUI

/// Opening a game: find its streams on the IPTV account, then play. Swap game
/// switches to another recent game in place; the one left behind stops streaming.
struct GamePlayer: View {
    @EnvironmentObject private var settings: AppSettings
    @Environment(\.dismiss) private var dismiss
    @State private var event: SportEvent
    @State private var request: PlayRequest? = nil
    @State private var problem: String? = nil

    init(event: SportEvent) {
        _event = State(initialValue: event)
    }

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if let request {
                // A new id per game makes a new player, so the previous game's stream is fully closed.
                PlayerScreen(request: request, onSwap: { swapTo($0) }).id(request.id).ignoresSafeArea()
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
        .task(id: event.id) {
            settings.rememberGame(event)
            guard settings.hasLogin else {
                problem = "Sign in to your IPTV service in Settings, and its channels showing this game will play here."
                return
            }
            do {
                let channels = try await Xtream.channels(server: settings.server, username: settings.username, password: settings.password)
                var streams = Quality.order(
                    Xtream.matches(channels, for: event).map { PlayableStream(label: $0.name, detail: $0.group, url: $0.url) },
                    preference: settings.quality
                )
                // The stream watched last time for this game goes first, so swapping back resumes it.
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

    private func swapTo(_ next: SportEvent) {
        guard next.id != event.id else { return }
        request = nil
        problem = nil
        event = next
    }
}

/// Plays a game or channel full screen with tvOS's own player. Swiping down shows
/// the info panel with Sources, Stats and Roster.
struct PlayerScreen: UIViewControllerRepresentable {
    @EnvironmentObject private var settings: AppSettings
    let request: PlayRequest
    /// Games only: switch to another recent game.
    var onSwap: ((SportEvent) -> Void)? = nil

    func makeCoordinator() -> PlaybackModel { PlaybackModel(request: request, settings: AppSettings.shared) }

    func makeUIViewController(context: Context) -> AVPlayerViewController {
        let model = context.coordinator
        let vc = AVPlayerViewController()
        vc.player = model.player
        vc.delegate = model
        vc.appliesPreferredDisplayCriteriaAutomatically = true

        var panels: [UIViewController] = []
        if let ev = request.event, let onSwap {
            panels.append(panel(SwapPanel(current: ev, onSwap: onSwap).environmentObject(AppSettings.shared), title: "Swap game"))
        }
        panels.append(panel(SourcesPanel(model: model), title: "Sources"))
        if let ev = request.event, ev.away != nil, ev.home != nil {
            panels.append(panel(StatsPanel(event: ev).environmentObject(settings), title: "Stats"))
            panels.append(panel(RosterPanel(event: ev), title: "Roster"))
        }
        vc.customInfoViewControllers = panels

        if request.event != nil {
            let bug = UIHostingController(rootView: ScoreBug(model: model).environmentObject(settings))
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
        // A semi-transparent black layer behind the tab's content, so white text stays
        // readable over bright video (ice, snow, courts). The game still shows through.
        let backed = view
            .padding(.vertical, 24)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background(RoundedRectangle(cornerRadius: 28, style: .continuous).fill(.black.opacity(0.62)))
            .padding(.horizontal, 60)
            .padding(.bottom, 20)
        let host = UIHostingController(rootView: backed)
        host.title = title
        host.preferredContentSize = CGSize(width: 1920, height: 400)
        host.view.backgroundColor = .clear
        return host
    }
}

/// Picks and switches streams: auto-select tries them one at a time (never two at
/// once, since many IPTV accounts allow a single connection) and keeps the first
/// that plays within 12 seconds; a stream that keeps buffering is swapped out. With
/// quality on Auto, buffering steps down to the next lower-quality source.
@MainActor
final class PlaybackModel: NSObject, ObservableObject, AVPlayerViewControllerDelegate {
    static let quickStart: TimeInterval = 12
    static let placeholderSeconds: Double = 60
    static let scoreRefresh: Duration = .seconds(20)

    let player = AVPlayer()
    let request: PlayRequest
    private let settings: AppSettings
    @Published private(set) var current: PlayableStream?
    @Published private(set) var note = ""
    /// The game as of the last score refresh.
    @Published private(set) var event: SportEvent?
    /// The remote's controls (or the info panel) are on screen.
    @Published private(set) var controlsVisible = false
    /// Picture height actually playing, e.g. 1080
    @Published private(set) var height: Int? = nil
    @Published private(set) var bitrate: Double? = nil
    private var bad = Set<URL>()
    /// Measured picture height per stream, once it has played.
    private var measured: [URL: Int] = [:]
    private var startTimer: Task<Void, Never>?
    private var scoreTask: Task<Void, Never>?
    private var observers: [NSKeyValueObservation] = []
    private var notes: [NSObjectProtocol] = []
    private var stalls: [Date] = []
    private var started = false

    init(request: PlayRequest, settings: AppSettings) {
        self.request = request
        self.settings = settings
        self.event = request.event
    }

    var streams: [PlayableStream] { request.streams }

    func quality(of stream: PlayableStream) -> Int? { measured[stream.url] ?? stream.qualityHint }

    var resolutionText: String {
        guard let height else { return "" }
        return Quality.label(height) + (bitrate.map { String(format: " · %.1f Mbps", $0 / 1_000_000) } ?? "")
    }

    func start() {
        if let first = request.streams.first { play(first, auto: settings.autoSelect && request.streams.count > 1) }
        // Keep the score box current while the game plays.
        if request.event != nil {
            scoreTask = Task { [weak self] in
                while !Task.isCancelled {
                    guard let self, let ev = self.event else { return }
                    if let fresh = await ESPN.liveUpdate(ev) { self.event = fresh }
                    if self.event?.state == .post { return }
                    try? await Task.sleep(for: Self.scoreRefresh)
                }
            }
        }
    }

    nonisolated func playerViewController(_ playerViewController: AVPlayerViewController, willTransitionToVisibilityOfTransportBar visible: Bool, with coordinator: AVPlayerViewControllerAnimationCoordinator) {
        Task { @MainActor in self.controlsVisible = visible }
    }

    func stop() {
        scoreTask?.cancel()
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
        height = nil
        bitrate = nil

        let asset = AVURLAsset(url: stream.url, options: [AVURLAssetHTTPUserAgentKey: Xtream.userAgent])
        let item = AVPlayerItem(asset: asset)
        // A fixed quality also caps adaptive streams that offer several.
        if let target = Int(settings.quality) {
            item.preferredMaximumResolution = CGSize(width: target * 16 / 9, height: target)
        }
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
        // What's actually playing: picture size and bitrate.
        observers.append(item.observe(\.presentationSize, options: [.new]) { [weak self] it, _ in
            let h = Int(it.presentationSize.height)
            Task { @MainActor in
                guard let self, h > 0 else { return }
                self.height = h
                self.measured[stream.url] = h
            }
        })
        notes.append(NotificationCenter.default.addObserver(forName: .AVPlayerItemNewAccessLogEntry, object: item, queue: .main) { [weak self] n in
            let rate = (n.object as? AVPlayerItem)?.accessLog()?.events.last?.indicatedBitrate
            Task { @MainActor in if let rate, rate > 0 { self?.bitrate = rate } }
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
        let autoQuality = settings.quality == "auto"
        guard settings.switchWhenBuffering || autoQuality, started, let current else { return }
        let now = Date()
        stalls = stalls.filter { now.timeIntervalSince($0) < 60 } + [now]
        guard stalls.count >= 4 else { return }
        let others = streams.filter { $0.url != current.url && !bad.contains($0.url) }
        // Auto quality steps down to the best source below this one; otherwise any other source.
        let here = quality(of: current) ?? 720
        let lower = others.filter { (quality(of: $0) ?? 720) < here }.max { (quality(of: $0) ?? 720) < (quality(of: $1) ?? 720) }
        guard let next = autoQuality ? (lower ?? (settings.switchWhenBuffering ? others.first : nil)) : others.first else { return }
        bad.insert(current.url)
        play(next, auto: true)
        note = autoQuality && lower != nil
            ? "Stepped down to \(next.label) because \(current.label) kept buffering."
            : "Switched to \(next.label) because \(current.label) kept buffering."
    }

    func choose(_ stream: PlayableStream) {
        bad.remove(stream.url)
        play(stream)
        note = ""
        if let ev = request.event { settings.lastStreams[ev.id] = stream.url.absoluteString }
    }
}

// MARK: Overlays and info panel tabs

/// The game's score, shown with the remote's controls and info panel, not over the picture all the time.
struct ScoreBug: View {
    @EnvironmentObject private var settings: AppSettings
    @ObservedObject var model: PlaybackModel

    var body: some View {
        if settings.scoresOn, let event = model.event, event.hasScore, let a = event.away, let h = event.home {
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
            .opacity(model.controlsVisible ? 1 : 0)
            .animation(.easeInOut(duration: 0.3), value: model.controlsVisible)
        }
    }
}

struct SourcesPanel: View {
    @ObservedObject var model: PlaybackModel

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            HStack(spacing: 24) {
                if !model.resolutionText.isEmpty {
                    Text("Playing in \(model.resolutionText)").bold()
                }
                Text("Quality: \(Quality.options.first { $0.value == AppSettings.shared.quality }?.label ?? "Auto") · change it in Settings")
                    .foregroundStyle(Color.fhMuted)
            }
            .font(.callout)
            if !model.note.isEmpty { Text(model.note).foregroundStyle(Color.fhText2) }
            ScrollView(.horizontal) {
                HStack(spacing: 40) {
                    ForEach(Array(model.streams.enumerated()), id: \.element.id) { i, s in
                        Button { model.choose(s) } label: {
                            VStack(alignment: .leading, spacing: 6) {
                                Text(s.url == model.current?.url ? "● NOW PLAYING" : "SOURCE \(i + 1)").font(.caption.bold())
                                    .foregroundStyle(s.url == model.current?.url ? .green : Color.fhMuted)
                                Text(s.label).font(.headline).lineLimit(1)
                                Text([model.quality(of: s).map(Quality.label), s.detail.isEmpty ? nil : s.detail].compactMap { $0 }.joined(separator: " · "))
                                    .font(.caption).foregroundStyle(Color.fhMuted).lineLimit(1)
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
                                GridRow { TeamTag(team: event.away).bold(); ForEach(stats.awayLine.indices, id: \.self) { Text(stats.awayLine[$0]) }; Text(event.away?.score ?? "").bold() }
                                GridRow { TeamTag(team: event.home).bold(); ForEach(stats.homeLine.indices, id: \.self) { Text(stats.homeLine[$0]) }; Text(event.home?.score ?? "").bold() }
                            }
                            .focusable()
                        }
                        Grid(alignment: .leading, horizontalSpacing: 30, verticalSpacing: 10) {
                            // Which column is which team.
                            GridRow {
                                TeamTag(team: event.away)
                                Text("Team stats").foregroundStyle(Color.fhMuted)
                                TeamTag(team: event.home)
                            }
                            .font(.callout.bold())
                            ForEach(stats.teamStats, id: \.self) { s in
                                GridRow { Text(s.away).bold(); Text(s.label).foregroundStyle(Color.fhMuted); Text(s.home).bold() }
                            }
                        }
                        .focusable()
                        VStack(alignment: .leading, spacing: 10) {
                            ForEach(stats.leaders.prefix(4), id: \.self) { l in
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(l.category).font(.caption).foregroundStyle(Color.fhMuted)
                                    HStack(spacing: 10) { TeamTag(team: event.away); Text(l.away ?? "—") }.font(.caption)
                                    HStack(spacing: 10) { TeamTag(team: event.home); Text(l.home ?? "—") }.font(.caption)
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

/// Recent games to jump between. Only the one on screen streams.
struct SwapPanel: View {
    @EnvironmentObject private var settings: AppSettings
    let current: SportEvent
    let onSwap: (SportEvent) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            Text(settings.swapGames.count < 2
                 ? "Open another game and it will show up here, so you can jump between up to 3 games."
                 : "Recent games · picks up on the stream you were watching")
                .foregroundStyle(Color.fhText2)
            ScrollView(.horizontal) {
                HStack(spacing: 44) {
                    ForEach(settings.swapGames) { g in
                        let watching = g.id == current.id
                        Button { if !watching { onSwap(g) } } label: {
                            Thumb(event: g)
                                .frame(width: 400, height: 225)
                                .overlay(alignment: .topTrailing) {
                                    if watching {
                                        Text("WATCHING").font(.caption2.bold()).padding(.horizontal, 10).padding(.vertical, 4)
                                            .background(Color.green, in: RoundedRectangle(cornerRadius: 6)).foregroundStyle(.black).padding(12)
                                    }
                                }
                        }
                        .buttonStyle(.card)
                        .overlay(alignment: .bottomLeading) {
                            Text(g.title).font(.headline).lineLimit(1).offset(y: 44)
                        }
                    }
                }
                .padding(.horizontal, 30).padding(.top, 20).padding(.bottom, 60)
            }
        }
        .padding(.horizontal, 60)
        .task { await settings.dropFinishedGames() }
    }
}

/// A team's abbreviation with its color, to label a column of stats.
struct TeamTag: View {
    let team: Team?
    var body: some View {
        HStack(spacing: 8) {
            RoundedRectangle(cornerRadius: 3).fill(team?.accent ?? .gray).frame(width: 14, height: 14)
            Text(team?.abbr ?? "")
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
