import SwiftUI

/// Today and the next two days: "Your teams" first, then a row per league.
struct ScheduleView: View {
    @EnvironmentObject private var settings: AppSettings
    @State private var offset = 0
    @State private var groups: [LeagueGroup]? = nil
    @State private var playing: SportEvent? = nil

    private var day: Date { Calendar.current.date(byAdding: .day, value: offset, to: Calendar.current.startOfDay(for: Date()))! }

    private var title: String {
        switch offset {
        case 0: return "Today"
        case 1: return "Tomorrow"
        default: return day.formatted(.dateTime.weekday(.wide))
        }
    }

    var body: some View {
        ScrollView(.vertical) {
            VStack(alignment: .leading, spacing: 46) {
                HStack(alignment: .firstTextBaseline, spacing: 24) {
                    Text(title).font(.system(size: 64, weight: .bold))
                    Text(day.formatted(.dateTime.weekday(.wide).month(.wide).day())).font(.title3).foregroundStyle(Color.fhMuted)
                    Spacer()
                    ForEach(0..<3) { i in
                        Button(i == 0 ? "Today" : i == 1 ? "Tomorrow" : Calendar.current.date(byAdding: .day, value: i, to: Date())!.formatted(.dateTime.weekday(.abbreviated))) { offset = i }
                            .buttonStyle(.bordered)
                            .foregroundStyle(i == offset ? Color.fhAccent : Color.primary)
                    }
                }
                .padding(.horizontal, 80)

                if let groups {
                    let favorites = groups.flatMap(\.events).filter(settings.involvesFavorite).sorted(by: SportEvent.byStatus)
                    if !favorites.isEmpty {
                        EventRow(title: "Your teams", star: true, events: favorites, showLeague: true) { playing = $0 }
                    }
                    let rows = groups.map { g in (g, g.events.filter { !settings.involvesFavorite($0) }) }.filter { !$0.1.isEmpty }
                    ForEach(Array(rows.enumerated()), id: \.element.0.id) { i, row in
                        // A heading where More sports and The Ocho begin (only when they have events).
                        if let cat = row.0.league.category, i == 0 || rows[i - 1].0.league.category != cat {
                            Text(cat == "ocho" ? "The Ocho" : "More sports")
                                .font(.system(size: 52, weight: .heavy))
                                .padding(.horizontal, 80)
                                .padding(.top, 20)
                        }
                        EventRow(title: row.0.league.name, star: false, events: row.1, showLeague: false) { playing = $0 }
                    }
                    if groups.isEmpty {
                        Text("No events scheduled on this day.").foregroundStyle(Color.fhMuted).padding(.horizontal, 80)
                    }
                } else {
                    ProgressView().frame(maxWidth: .infinity)
                }
            }
            .padding(.vertical, 40)
        }
        .task(id: offset) {
            groups = nil
            groups = await ESPN.fetchDay(day)
            // Keep today's scores and live badges current.
            while offset == 0, !Task.isCancelled {
                try? await Task.sleep(for: .seconds(60))
                if !Task.isCancelled { groups = await ESPN.fetchDay(day) }
            }
        }
        .fullScreenCover(item: $playing) { ev in
            GamePlayer(event: ev)
        }
    }
}

struct EventRow: View {
    let title: String
    let star: Bool
    let events: [SportEvent]
    let showLeague: Bool
    let onPlay: (SportEvent) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            HStack(spacing: 14) {
                if star { Image(systemName: "star.fill").foregroundStyle(Color.fhFavorite) }
                Text(title).font(.system(size: 40, weight: .bold))
            }
            .padding(.horizontal, 80)
            ScrollView(.horizontal) {
                LazyHStack(spacing: 48) {
                    ForEach(events) { ev in
                        GameCard(event: ev, showLeague: showLeague) { onPlay(ev) }
                    }
                }
                .padding(.horizontal, 80)
                .padding(.vertical, 30)
            }
            .scrollClipDisabled()
        }
    }
}

struct GameCard: View {
    @EnvironmentObject private var settings: AppSettings
    let event: SportEvent
    let showLeague: Bool
    let action: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            Button(action: action) {
                Thumb(event: event)
                    .frame(width: 470, height: 264)
            }
            .buttonStyle(.card)
            .contextMenu {
                // Hold the click to add or remove either team from My teams.
                ForEach([event.away, event.home].compactMap { $0 }, id: \.id) { team in
                    Button(settings.isFavorite(event, team) ? "Remove \(team.shortName) from My teams" : "Add \(team.shortName) to My teams") {
                        settings.toggleFavorite(event, team)
                    }
                }
            }
            VStack(alignment: .leading, spacing: 4) {
                if showLeague { Text(event.league.name.uppercased()).font(.caption2.bold()).foregroundStyle(Color.fhFavorite) }
                Text(event.title).font(.system(size: 28, weight: .semibold)).lineLimit(1)
                Text(statusLine).font(.system(size: 23, weight: event.state == .live ? .semibold : .regular))
                    .foregroundStyle(event.state == .live ? Color.fhLiveText : Color.fhText2)
                    .lineLimit(1)
            }
            .frame(width: 470, alignment: .leading)
        }
    }

    private var statusLine: String { Status.line(event, scores: settings.scoresOn) }
}

enum Status {
    static func line(_ ev: SportEvent, scores: Bool) -> String {
        switch ev.state {
        case .pre: return ev.start.formatted(date: .omitted, time: .shortened) + (ev.broadcasts.first.map { " · \($0)" } ?? "")
        case .post:
            guard scores else { return "Finished · score hidden" }
            return ev.hasScore ? "Final · \(ev.away!.abbr) \(ev.away!.score!)–\(ev.home!.score!) \(ev.home!.abbr)" : "Final"
        case .live:
            guard scores else { return "Live · score hidden" }
            return ev.hasScore ? "\(ev.clock) · \(ev.away!.abbr) \(ev.away!.score!)–\(ev.home!.score!) \(ev.home!.abbr)" : (ev.clock.isEmpty ? "Live" : ev.clock)
        }
    }
}

/// Auto-generated event art: two teams split by a slash, or the league mark.
struct Thumb: View {
    let event: SportEvent

    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width
            ZStack {
                if let away = event.away, let home = event.home {
                    half(home, w: w).clipShape(Slant(left: false))
                    half(away, w: w).clipShape(Slant(left: true))
                    Slash().fill(Color.fhBackground)
                    initials(away.abbr, w: w).position(x: w * 0.24, y: geo.size.height / 2)
                    initials(home.abbr, w: w).position(x: w * 0.76, y: geo.size.height / 2)
                } else {
                    Color(hex: event.league.color)
                    if let logo = event.leagueLogo {
                        AsyncImage(url: logo) { $0.resizable().scaledToFit().colorInvert().brightness(1) } placeholder: { Color.clear }
                            .frame(width: w * 0.4, height: geo.size.height * 0.6)
                    } else {
                        Text(event.league.name).font(.system(size: w * 0.1, weight: .bold))
                    }
                }
                if event.state == .live {
                    Text("LIVE").font(.system(size: 18, weight: .bold)).padding(.horizontal, 12).padding(.vertical, 5)
                        .background(Color.fhLive, in: RoundedRectangle(cornerRadius: 7))
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).padding(14)
                }
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: 18))
    }

    private func half(_ team: Team, w: CGFloat) -> some View {
        ZStack {
            team.color
            if let logo = team.logo {
                AsyncImage(url: logo) { $0.resizable().scaledToFit().opacity(0.5) } placeholder: { Color.clear }
                    .frame(width: w * 0.56)
            }
        }
    }

    private func initials(_ text: String, w: CGFloat) -> some View {
        Text(text)
            .font(.system(size: w * (text.count > 3 ? 0.075 : 0.09), weight: .heavy))
            .frame(width: w * 0.3, height: w * 0.3)
            .background(Circle().fill(.black.opacity(0.42)))
            .overlay(Circle().stroke(.white.opacity(0.9), lineWidth: 4))
    }
}

/// One side of the thumbnail, split along the diagonal.
struct Slant: Shape {
    let left: Bool
    func path(in r: CGRect) -> Path {
        var p = Path()
        if left {
            p.move(to: .zero); p.addLine(to: CGPoint(x: r.width * 0.57, y: 0))
            p.addLine(to: CGPoint(x: r.width * 0.43, y: r.height)); p.addLine(to: CGPoint(x: 0, y: r.height))
        } else {
            p.move(to: CGPoint(x: r.width * 0.57, y: 0)); p.addLine(to: CGPoint(x: r.width, y: 0))
            p.addLine(to: CGPoint(x: r.width, y: r.height)); p.addLine(to: CGPoint(x: r.width * 0.43, y: r.height))
        }
        p.closeSubpath()
        return p
    }
}

struct Slash: Shape {
    func path(in r: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: r.width * 0.555, y: 0)); p.addLine(to: CGPoint(x: r.width * 0.585, y: 0))
        p.addLine(to: CGPoint(x: r.width * 0.445, y: r.height)); p.addLine(to: CGPoint(x: r.width * 0.415, y: r.height))
        p.closeSubpath()
        return p
    }
}
