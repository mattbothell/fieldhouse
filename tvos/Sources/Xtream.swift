import Foundation

/// An IPTV login (Xtream Codes): the account's live channels, played as HLS from
/// {server}/live/{username}/{password}/{stream_id}.m3u8.
struct Channel: Hashable, Identifiable {
    let name: String
    let group: String
    let logo: URL?
    let url: URL
    var id: URL { url }
}

enum XtreamError: LocalizedError {
    case badServer, rejected, inactive(String), unreachable(String)
    var errorDescription: String? {
        switch self {
        case .badServer: return "That server didn't answer like an Xtream Codes server. Check the address and port."
        case .rejected: return "The server rejected that username or password."
        case .inactive(let s): return "The account isn't active (status: \(s))."
        case .unreachable(let m): return "Couldn't reach the server: \(m)"
        }
    }
}

enum Xtream {
    /// Players most IPTV services accept.
    static let userAgent = "VLC/3.0.21 LibVLC/3.0.21"

    /// "host:port" or a full get.php link -> "http://host:port"
    static func normalize(_ input: String) -> String {
        var text = input.trimmingCharacters(in: .whitespacesAndNewlines)
        if !text.lowercased().hasPrefix("http") { text = "http://" + text }
        guard let u = URL(string: text), let host = u.host else { return text }
        return "\(u.scheme ?? "http")://\(host)\(u.port.map { ":\($0)" } ?? "")"
    }

    private static func api(_ server: String, _ user: String, _ pass: String, _ action: String? = nil) -> URL? {
        var c = URLComponents(string: "\(normalize(server))/player_api.php")
        c?.queryItems = [URLQueryItem(name: "username", value: user), URLQueryItem(name: "password", value: pass)]
        if let action { c?.queryItems?.append(URLQueryItem(name: "action", value: action)) }
        return c?.url
    }

    private static func get(_ url: URL?) async throws -> Any {
        guard let url else { throw XtreamError.badServer }
        var req = URLRequest(url: url, timeoutInterval: 30)
        req.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        do {
            let (data, _) = try await URLSession.shared.data(for: req)
            return try JSONSerialization.jsonObject(with: data)
        } catch is DecodingError {
            throw XtreamError.badServer
        } catch let e as URLError {
            throw XtreamError.unreachable(e.localizedDescription)
        } catch {
            throw XtreamError.badServer
        }
    }

    /// Signs in; returns how many connections the account allows (if it says).
    @discardableResult
    static func verify(server: String, username: String, password: String) async throws -> Int? {
        let data = try await get(api(server, username, password)) as? [String: Any]
        guard let info = data?["user_info"] as? [String: Any], "\(info["auth"] ?? 0)" == "1" else { throw XtreamError.rejected }
        if let status = info["status"] as? String, status.lowercased() != "active" { throw XtreamError.inactive(status) }
        return Int("\(info["max_connections"] ?? "")")
    }

    private static var cache: (key: String, channels: [Channel])?

    static func channels(server: String, username: String, password: String) async throws -> [Channel] {
        let key = "\(server)|\(username)"
        if let cache, cache.key == key { return cache.channels }
        async let streamsData = get(api(server, username, password, "get_live_streams"))
        async let categoriesData = get(api(server, username, password, "get_live_categories"))
        let streams = (try await streamsData as? [[String: Any]]) ?? []
        let categories = ((try? await categoriesData) as? [[String: Any]]) ?? []
        var groups: [String: String] = [:]
        for c in categories { groups["\(c["category_id"] ?? "")"] = c["category_name"] as? String }
        let base = "\(normalize(server))/live/\(username.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? username)/\(password.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? password)"
        let list: [Channel] = streams.compactMap { s in
            guard let id = s["stream_id"], let url = URL(string: "\(base)/\(id).m3u8") else { return nil }
            let name = ((s["name"] as? String) ?? "Channel \(id)").trimmingCharacters(in: .whitespaces)
            // Skip the "#### 4K ####" style dividers some services put between groups.
            if name.hasPrefix("##") { return nil }
            return Channel(name: name, group: groups["\(s["category_id"] ?? "")"] ?? "", logo: (s["stream_icon"] as? String).flatMap(URL.init), url: url)
        }
        cache = (key, list)
        return list
    }

    static func clearCache() { cache = nil }

    // MARK: Matching channels to games (same rules as the Mac app)

    /// "US | ESPN HD (East)" -> "espn"
    static func normalizeName(_ name: String) -> String {
        var s = name.lowercased()
        s = s.replacingOccurrences(of: #"^[a-z]{2,3}\s*[:|]\s*"#, with: "", options: .regularExpression)
        s = s.replacingOccurrences(of: #"\((east|west|pacific)\)"#, with: "", options: .regularExpression)
        s = s.replacingOccurrences(of: #"\b(hd|fhd|uhd|4k|sd|hevc|east|west|usa?)\b"#, with: "", options: .regularExpression)
        return s.replacingOccurrences(of: #"[^a-z0-9+]"#, with: "", options: .regularExpression)
    }

    static func matches(_ channels: [Channel], for ev: SportEvent) -> [Channel] {
        let networks = Set(ev.broadcasts.map(normalizeName).filter { !$0.isEmpty })
        let teams = [ev.away?.shortName, ev.home?.shortName].compactMap { $0?.lowercased() }
        return channels.filter { ch in
            if networks.contains(normalizeName(ch.name)) { return true }
            let lower = ch.name.lowercased()
            return teams.count == 2 && teams.allSatisfy { lower.contains($0) }
        }
    }
}
