import Foundation
import SwiftUI

/// ESPN's public scoreboard, game summary and roster APIs (the same sources as the Mac app).
enum ESPN {
    static let base = "https://site.api.espn.com/apis/site/v2/sports/"

    static func json(_ url: String) async throws -> [String: Any] {
        guard let u = URL(string: url) else { throw URLError(.badURL) }
        let (data, response) = try await URLSession.shared.data(from: u)
        guard (response as? HTTPURLResponse)?.statusCode ?? 0 < 400 else { throw URLError(.badServerResponse) }
        return (try JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
    }

    private static let day: DateFormatter = {
        let f = DateFormatter()
        f.dateFormat = "yyyyMMdd"
        return f
    }()

    private static let iso: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()

    private static func parseDate(_ text: String?) -> Date {
        guard let text else { return .distantFuture }
        // ESPN sends "2026-11-27T18:00Z" (no seconds) as well as full timestamps.
        return iso.date(from: text) ?? iso.date(from: text.replacingOccurrences(of: "Z", with: ":00Z")) ?? .distantFuture
    }

    private static func team(_ c: [String: Any]?) -> Team? {
        guard let c, let t = c["team"] as? [String: Any] else { return nil }
        let logoText = (t["logo"] as? String) ?? ((t["logos"] as? [[String: Any]])?.first?["href"] as? String) ?? ""
        let logo = logoText.replacingOccurrences(of: "/500/scoreboard/", with: "/500/")
        let colorHex = (t["color"] as? String).map { "#\($0)" } ?? "#333A45"
        let altHex = (t["alternateColor"] as? String).map { "#\($0)" }
        var accent = colorHex
        if brightness(colorHex) < 0.18, let altHex, brightness(altHex) > brightness(colorHex), brightness(altHex) < 0.9 { accent = altHex }
        let display = (t["displayName"] as? String) ?? (t["name"] as? String) ?? ""
        return Team(
            id: "\(t["id"] ?? "")",
            abbr: (t["abbreviation"] as? String) ?? String(display.prefix(3)).uppercased(),
            name: display,
            shortName: (t["shortDisplayName"] as? String) ?? (t["name"] as? String) ?? display,
            color: Color(hex: colorHex),
            accent: Color(hex: accent),
            logo: URL(string: logo),
            score: c["score"] as? String,
            national: logo.contains("/countries/")
        )
    }

    private static func event(_ e: [String: Any], league: League, leagueLogo: URL?) -> SportEvent {
        let comps = (e["competitions"] as? [[String: Any]]) ?? []
        let competitors = (comps.first?["competitors"] as? [[String: Any]]) ?? []
        let away = team(competitors.first { $0["homeAway"] as? String == "away" })
        let home = team(competitors.first { $0["homeAway"] as? String == "home" })
        let status = ((e["status"] as? [String: Any])?["type"] as? [String: Any]) ?? [:]
        var broadcasts: [String] = []
        for comp in comps {
            for b in (comp["broadcasts"] as? [[String: Any]]) ?? [] { broadcasts += (b["names"] as? [String]) ?? [] }
            for g in (comp["geoBroadcasts"] as? [[String: Any]]) ?? [] {
                if let n = (g["media"] as? [String: Any])?["shortName"] as? String { broadcasts.append(n) }
            }
        }
        var seen = Set<String>()
        broadcasts = broadcasts.filter { seen.insert($0).inserted }
        let neutral = (comps.first?["neutralSite"] as? Bool) ?? false
        let joiner = neutral || (away?.national ?? false) ? "vs" : "at"
        let title = away != nil && home != nil ? "\(away!.shortName) \(joiner) \(home!.shortName)" : ((e["name"] as? String) ?? league.name)
        return SportEvent(
            id: "\(e["id"] ?? "")",
            league: league,
            leagueLogo: leagueLogo,
            title: title,
            start: parseDate(e["date"] as? String),
            state: EventState(rawValue: (status["state"] as? String) ?? "pre") ?? .pre,
            clock: (status["shortDetail"] as? String) ?? "",
            away: away,
            home: home,
            broadcasts: broadcasts
        )
    }

    /// Every event on a local calendar day, grouped by league in front-page order.
    static func fetchDay(_ date: Date) async -> [LeagueGroup] {
        let ymd = day.string(from: date)
        return await withTaskGroup(of: (Int, LeagueGroup?).self) { group in
            for (i, league) in League.all.enumerated() {
                group.addTask {
                    if league.tsdb {
                        let events = await tsdbDay(league, date).sorted(by: SportEvent.byStatus)
                        return (i, events.isEmpty ? nil : LeagueGroup(league: league, events: events))
                    }
                    let query = "dates=\(ymd)" + (league.params.isEmpty ? "" : "&\(league.params)")
                    guard let data = try? await json("\(base)\(league.path)/scoreboard?\(query)") else { return (i, nil) }
                    let logoText = (((data["leagues"] as? [[String: Any]])?.first?["logos"] as? [[String: Any]])?.first?["href"] as? String)
                    let events = ((data["events"] as? [[String: Any]]) ?? [])
                        .map { event($0, league: league, leagueLogo: logoText.flatMap(URL.init)) }
                        .sorted(by: SportEvent.byStatus)
                    return (i, events.isEmpty ? nil : LeagueGroup(league: league, events: events))
                }
            }
            var results: [(Int, LeagueGroup)] = []
            for await (i, g) in group { if let g { results.append((i, g)) } }
            return results.sorted { $0.0 < $1.0 }.map(\.1)
        }
    }

    /// The game's current score, clock and state, for the score box while it plays.
    static func liveUpdate(_ ev: SportEvent) async -> SportEvent? {
        guard let s = try? await json("\(base)\(ev.league.path)/summary?event=\(ev.id)"),
              let comp = ((s["header"] as? [String: Any])?["competitions"] as? [[String: Any]])?.first else { return nil }
        let competitors = (comp["competitors"] as? [[String: Any]]) ?? []
        func score(_ side: String) -> String? { competitors.first { $0["homeAway"] as? String == side }?["score"] as? String }
        let status = ((comp["status"] as? [String: Any])?["type"] as? [String: Any]) ?? [:]
        return SportEvent(
            id: ev.id, league: ev.league, leagueLogo: ev.leagueLogo, title: ev.title, start: ev.start,
            state: EventState(rawValue: (status["state"] as? String) ?? ev.state.rawValue) ?? ev.state,
            clock: (status["shortDetail"] as? String) ?? ev.clock,
            away: ev.away?.with(score: score("away")), home: ev.home?.with(score: score("home")),
            broadcasts: ev.broadcasts
        )
    }

    // MARK: TheSportsDB (darts, snooker, table tennis, handball, cricket)

    private static let tsdbTime: DateFormatter = {
        let f = DateFormatter()
        f.dateFormat = "yyyy-MM-dd'T'HH:mm:ss"
        f.timeZone = TimeZone(identifier: "UTC")
        return f
    }()

    private static func tsdbDay(_ league: League, _ date: Date) async -> [SportEvent] {
        let f = DateFormatter()
        f.dateFormat = "yyyy-MM-dd"
        let sport = league.path.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? league.path
        guard let data = try? await json("https://www.thesportsdb.com/api/v1/json/123/eventsday.php?d=\(f.string(from: date))&s=\(sport)") else { return [] }
        return ((data["events"] as? [[String: Any]]) ?? []).map { e in
            let stamp = ((e["strTimestamp"] as? String) ?? "").replacingOccurrences(of: "Z", with: "")
            let start = tsdbTime.date(from: String(stamp.prefix(19))) ?? .distantFuture
            let status = (e["strStatus"] as? String) ?? ""
            let state: EventState
            if status.range(of: #"finish|^ft$|aet|ended|final|complete"#, options: [.regularExpression, .caseInsensitive]) != nil { state = .post }
            else if status.range(of: #"live|progress|^\d+h$|half|session"#, options: [.regularExpression, .caseInsensitive]) != nil { state = .live }
            else if start > Date() { state = .pre }
            else { state = Date().timeIntervalSince(start) < 6 * 3600 ? .live : .post }
            return SportEvent(
                id: "\(e["idEvent"] ?? "")", league: league, leagueLogo: (e["strLeagueBadge"] as? String).flatMap(URL.init),
                title: (e["strEvent"] as? String) ?? league.name, start: start, state: state,
                clock: (e["strProgress"] as? String) ?? "", away: nil, home: nil,
                broadcasts: (e["strTVStation"] as? String).map { [$0] } ?? []
            )
        }
    }

    // MARK: Stats

    struct Leader: Hashable { let category: String; let away: String?; let home: String? }
    struct TeamStat: Hashable { let label: String; let away: String; let home: String }
    struct GameStats {
        var periods: [String] = []
        var awayLine: [String] = []
        var homeLine: [String] = []
        var teamStats: [TeamStat] = []
        var leaders: [Leader] = []
    }

    private static let wantedStats: [String: [String]] = [
        "football": ["Total Yards", "Passing", "Rushing", "1st Downs", "3rd down efficiency", "Turnovers", "Possession"],
        "basketball": ["Field Goal %", "Three Point %", "Free Throw %", "Rebounds", "Assists", "Turnovers"],
        "hockey": ["Shots", "Power Play Goals", "Faceoff Win Percent", "Hits", "Blocked Shots", "Penalty Minutes"],
        "soccer": ["Possession", "SHOTS", "ON GOAL", "Corner Kicks", "Fouls"],
        "baseball": ["Hits", "Runs", "Home Runs", "Strikeouts", "Errors"],
    ]

    static func stats(for ev: SportEvent) async throws -> GameStats {
        let s = try await json("\(base)\(ev.league.path)/summary?event=\(ev.id)")
        var out = GameStats()
        let competitors = (((s["header"] as? [String: Any])?["competitions"] as? [[String: Any]])?.first?["competitors"] as? [[String: Any]]) ?? []
        func line(_ side: String) -> [String] {
            ((competitors.first { $0["homeAway"] as? String == side }?["linescores"] as? [[String: Any]]) ?? []).map { ($0["displayValue"] as? String) ?? "\($0["value"] ?? "")" }
        }
        out.awayLine = line("away")
        out.homeLine = line("home")
        let count = max(out.awayLine.count, out.homeLine.count)
        let regulation = ev.league.sport == "hockey" ? 3 : (ev.league.sport == "soccer" || ev.league.key == "ncaam") ? 2 : ev.league.sport == "baseball" || ev.league.sport == "volleyball" ? 99 : 4
        out.periods = (0..<count).map { $0 < regulation ? "\($0 + 1)" : ($0 - regulation == 0 ? "OT" : "\($0 - regulation + 1)OT") }

        var bySide: [String: [String: String]] = [:]
        for t in ((s["boxscore"] as? [String: Any])?["teams"] as? [[String: Any]]) ?? [] {
            let id = "\(((t["team"] as? [String: Any])?["id"]) ?? "")"
            let side = id == ev.away?.id ? "away" : id == ev.home?.id ? "home" : ""
            for st in (t["statistics"] as? [[String: Any]]) ?? [] {
                if let label = (st["label"] as? String) ?? (st["name"] as? String), let v = st["displayValue"] as? String { bySide[side, default: [:]][label] = v }
            }
        }
        let wanted = wantedStats[ev.league.sport] ?? []
        out.teamStats = wanted.compactMap { label in
            guard let a = bySide["away"]?[label], let h = bySide["home"]?[label] else { return nil }
            return TeamStat(label: label == "SHOTS" ? "Shots" : label == "ON GOAL" ? "Shots on goal" : label, away: a, home: h)
        }

        var leaders: [String: (String?, String?)] = [:]
        var order: [String] = []
        for t in (s["leaders"] as? [[String: Any]]) ?? [] {
            let id = "\(((t["team"] as? [String: Any])?["id"]) ?? "")"
            for cat in (t["leaders"] as? [[String: Any]]) ?? [] {
                guard let name = cat["displayName"] as? String, let top = (cat["leaders"] as? [[String: Any]])?.first,
                      let athlete = top["athlete"] as? [String: Any] else { continue }
                let text = "\(athlete["displayName"] ?? "") · \(top["displayValue"] ?? "")"
                if leaders[name] == nil { order.append(name) }
                var pair = leaders[name] ?? (nil, nil)
                if id == ev.away?.id { pair.0 = text } else if id == ev.home?.id { pair.1 = text }
                leaders[name] = pair
            }
        }
        out.leaders = order.map { Leader(category: $0, away: leaders[$0]?.0, home: leaders[$0]?.1) }
        return out
    }

    // MARK: Roster

    struct Player: Hashable { let name: String; let jersey: String; let position: String; let status: String? }

    static func roster(for ev: SportEvent, team: Team) async throws -> [(group: String, players: [Player])] {
        let data = try await json("\(base)\(ev.league.path)/teams/\(team.id)/roster")
        let list = (data["athletes"] as? [[String: Any]]) ?? []
        func player(_ a: [String: Any]) -> Player {
            Player(
                name: (a["displayName"] as? String) ?? (a["fullName"] as? String) ?? "",
                jersey: (a["jersey"] as? String) ?? "",
                position: ((a["position"] as? [String: Any])?["abbreviation"] as? String) ?? "",
                status: ((a["injuries"] as? [[String: Any]])?.first?["status"] as? String)
            )
        }
        let names = ["offense": "Offense", "defense": "Defense", "specialTeam": "Special teams", "injuredReserveOrOut": "Injured reserve"]
        if list.first?["items"] != nil {
            return list.compactMap { g in
                let players = ((g["items"] as? [[String: Any]]) ?? []).map(player)
                guard !players.isEmpty, let key = g["position"] as? String, key != "practiceSquad" else { return nil }
                return (names[key] ?? key, players)
            }
        }
        return [("Players", list.map(player))]
    }
}
