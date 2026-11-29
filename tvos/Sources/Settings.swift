import Foundation
import Security
import SwiftUI

/// Saved preferences. The IPTV password is kept in the Apple TV's Keychain; the rest in UserDefaults.
@MainActor
final class AppSettings: ObservableObject {
    static let shared = AppSettings()
    private let defaults = UserDefaults.standard

    @Published var scoresOn: Bool { didSet { defaults.set(scoresOn, forKey: "scoresOn") } }
    @Published var autoSelect: Bool { didSet { defaults.set(autoSelect, forKey: "autoSelect") } }
    @Published var switchWhenBuffering: Bool { didSet { defaults.set(switchWhenBuffering, forKey: "switchWhenBuffering") } }
    /// "auto" (best without buffering) or a picture height such as "1080"
    @Published var quality: String { didSet { defaults.set(quality, forKey: "quality") } }
    /// "<group>:<ESPN team id>" for each favorite team
    @Published var favorites: [String: String] { didSet { defaults.set(favorites, forKey: "favorites") } }
    @Published var server: String { didSet { defaults.set(server, forKey: "xtreamServer") } }
    @Published var username: String { didSet { defaults.set(username, forKey: "xtreamUsername") } }
    @Published var password: String { didSet { Keychain.set(password, for: "xtreamPassword") } }
    /// The stream last watched for each game (event id -> URL)
    @Published var lastStreams: [String: String] { didSet { defaults.set(lastStreams, forKey: "lastStreams") } }

    private init() {
        scoresOn = defaults.object(forKey: "scoresOn") as? Bool ?? true
        autoSelect = defaults.object(forKey: "autoSelect") as? Bool ?? true
        switchWhenBuffering = defaults.bool(forKey: "switchWhenBuffering")
        quality = defaults.string(forKey: "quality") ?? "auto"
        favorites = defaults.dictionary(forKey: "favorites") as? [String: String] ?? [:]
        server = defaults.string(forKey: "xtreamServer") ?? ""
        username = defaults.string(forKey: "xtreamUsername") ?? ""
        password = Keychain.get("xtreamPassword") ?? ""
        lastStreams = defaults.dictionary(forKey: "lastStreams") as? [String: String] ?? [:]
    }

    /// Swap game: the last few games opened, newest first. Kept for this session only,
    /// and only remembered, never left playing (accounts often allow one stream).
    @Published private(set) var swapGames: [SportEvent] = []
    static let swapMax = 3
    /// A game that hasn't started joins only if it starts within this long.
    static let swapLead: TimeInterval = 30 * 60

    /// Live, or starting within 30 minutes.
    static func swappable(_ ev: SportEvent, now: Date = Date()) -> Bool {
        ev.state == .live || (ev.state == .pre && ev.start.timeIntervalSince(now) <= swapLead)
    }

    func rememberGame(_ ev: SportEvent) {
        guard Self.swappable(ev) else { return }
        swapGames = Array(([ev] + swapGames.filter { $0.id != ev.id }).prefix(Self.swapMax))
    }

    /// Re-checks each game and drops the ones that have ended.
    func dropFinishedGames() async {
        var kept: [SportEvent] = []
        for g in swapGames {
            let fresh = await ESPN.liveUpdate(g) ?? g
            if fresh.state != .post { kept.append(fresh) }
        }
        if kept.map(\.id) != swapGames.map(\.id) || kept.map(\.state) != swapGames.map(\.state) { swapGames = kept }
    }

    var hasLogin: Bool { !server.isEmpty && !username.isEmpty && !password.isEmpty }

    func isFavorite(_ ev: SportEvent, _ team: Team) -> Bool { favorites[ev.favoriteKey(team)] != nil }

    func toggleFavorite(_ ev: SportEvent, _ team: Team) {
        let key = ev.favoriteKey(team)
        if favorites[key] == nil { favorites[key] = team.name } else { favorites[key] = nil }
    }

    func involvesFavorite(_ ev: SportEvent) -> Bool {
        [ev.away, ev.home].contains { $0.map { isFavorite(ev, $0) } ?? false }
    }
}

enum Keychain {
    private static func query(_ key: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "com.mattbothell.fieldhouse.tv", kSecAttrAccount as String: key]
    }

    static func set(_ value: String, for key: String) {
        SecItemDelete(query(key) as CFDictionary)
        guard !value.isEmpty else { return }
        var q = query(key)
        q[kSecValueData as String] = Data(value.utf8)
        SecItemAdd(q as CFDictionary, nil)
    }

    static func get(_ key: String) -> String? {
        var q = query(key)
        q[kSecReturnData as String] = true
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }
}
