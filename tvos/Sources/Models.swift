import SwiftUI

/// A league on the schedule, in front-page order (same list as the Mac app's leagues.ts).
struct League: Hashable, Identifiable {
    let key: String
    let name: String
    let sport: String
    /// ESPN path, e.g. "football/nfl"
    let path: String
    /// Extra scoreboard query, e.g. all FBS games instead of the Top 25
    var params: String = ""
    let color: String
    var id: String { key }

    /// Picker group for favorites: a college favorite covers every college sport.
    var favoriteGroup: String {
        switch key {
        case "ncaaf", "ncaam", "ncaaw": return "college"
        case "ucl", "worldcup", "friendly": return "soccer"
        default: return key
        }
    }

    static let all: [League] = [
        League(key: "nfl", name: "NFL", sport: "football", path: "football/nfl", color: "#013369"),
        League(key: "nba", name: "NBA", sport: "basketball", path: "basketball/nba", color: "#1D428A"),
        League(key: "wnba", name: "WNBA", sport: "basketball", path: "basketball/wnba", color: "#C2410C"),
        League(key: "mlb", name: "MLB", sport: "baseball", path: "baseball/mlb", color: "#041E42"),
        League(key: "ncaaf", name: "College Football", sport: "football", path: "football/college-football", params: "groups=80&limit=300", color: "#2A3B4D"),
        League(key: "ncaam", name: "Men's College Basketball", sport: "basketball", path: "basketball/mens-college-basketball", params: "groups=50&limit=400", color: "#2A3B4D"),
        League(key: "ncaaw", name: "Women's College Basketball", sport: "basketball", path: "basketball/womens-college-basketball", params: "groups=50&limit=400", color: "#2A3B4D"),
        League(key: "nhl", name: "NHL", sport: "hockey", path: "hockey/nhl", color: "#1A1A1A"),
        League(key: "ufc", name: "UFC", sport: "fighting", path: "mma/ufc", color: "#B30A0A"),
        League(key: "pfl", name: "PFL", sport: "fighting", path: "mma/pfl", color: "#26262B"),
        League(key: "worldcup", name: "FIFA World Cup", sport: "soccer", path: "soccer/fifa.world", color: "#326295"),
        League(key: "fiba", name: "FIBA Basketball", sport: "basketball", path: "basketball/fiba", color: "#002B5C"),
        League(key: "friendly", name: "International Friendlies", sport: "soccer", path: "soccer/fifa.friendly", color: "#1E4D3A"),
        League(key: "ucl", name: "Champions League", sport: "soccer", path: "soccer/uefa.champions", color: "#0E1E5B"),
    ]
}

struct Team: Hashable {
    let id: String
    let abbr: String
    let name: String
    let shortName: String
    let color: Color
    /// Stays visible on the dark background (the alternate color when the main one is too dark).
    let accent: Color
    let logo: URL?
    let score: String?
    let national: Bool
}

enum EventState: String { case pre, live = "in", post }

struct SportEvent: Identifiable, Hashable {
    let id: String
    let league: League
    let leagueLogo: URL?
    let title: String
    let start: Date
    let state: EventState
    /// Clock or period while live, e.g. "Q3 5:12"
    let clock: String
    let away: Team?
    let home: Team?
    let broadcasts: [String]

    var hasScore: Bool { state != .pre && away?.score != nil && home?.score != nil }

    func favoriteKey(_ team: Team) -> String { "\(league.favoriteGroup):\(team.id)" }

    /// Live games first, then upcoming, then finished; by start time within each.
    static func byStatus(_ a: SportEvent, _ b: SportEvent) -> Bool {
        let order: [EventState: Int] = [.live: 0, .pre: 1, .post: 2]
        let (x, y) = (order[a.state]!, order[b.state]!)
        return x != y ? x < y : a.start < b.start
    }
}

struct LeagueGroup: Identifiable {
    let league: League
    var events: [SportEvent]
    var id: String { league.key }
}

/// A stream the player can try.
struct PlayableStream: Hashable, Identifiable {
    let label: String
    let detail: String
    let url: URL
    var id: URL { url }
}

extension Color {
    init(hex: String) {
        var text = hex.trimmingCharacters(in: .whitespaces)
        if text.hasPrefix("#") { text.removeFirst() }
        let value = UInt64(text, radix: 16) ?? 0x333A45
        self.init(red: Double((value >> 16) & 0xFF) / 255, green: Double((value >> 8) & 0xFF) / 255, blue: Double(value & 0xFF) / 255)
    }

    static let fhBackground = Color(hex: "#0B0E13")
    static let fhSurface = Color(hex: "#151A22")
    static let fhLine = Color(hex: "#232A35")
    static let fhAccent = Color(hex: "#4CC9F0")
    static let fhMuted = Color(hex: "#9AA4B2")
    static let fhText2 = Color(hex: "#C9D1DB")
    static let fhLive = Color(hex: "#E5383B")
    static let fhLiveText = Color(hex: "#FF8A8C")
    static let fhFavorite = Color(hex: "#F5C26B")
}

/// Relative brightness of "#rrggbb", 0 to 1.
func brightness(_ hex: String) -> Double {
    var text = hex
    if text.hasPrefix("#") { text.removeFirst() }
    guard let v = UInt64(text, radix: 16) else { return 0 }
    return (0.2126 * Double((v >> 16) & 0xFF) + 0.7152 * Double((v >> 8) & 0xFF) + 0.0722 * Double(v & 0xFF)) / 255
}
