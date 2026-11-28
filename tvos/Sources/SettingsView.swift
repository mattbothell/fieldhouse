import SwiftUI

struct SettingsView: View {
    @EnvironmentObject private var settings: AppSettings
    @State private var server = ""
    @State private var username = ""
    @State private var password = ""
    @State private var message: (ok: Bool, text: String)? = nil
    @State private var busy = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Toggle("Live scores", isOn: $settings.scoresOn)
                    Toggle("Auto-select stream", isOn: $settings.autoSelect)
                    Toggle("Switch streams when buffering", isOn: $settings.switchWhenBuffering)
                    Picker("Stream quality", selection: $settings.quality) {
                        ForEach(Quality.options, id: \.value) { Text($0.label).tag($0.value) }
                    }
                } header: {
                    Text("Viewing")
                } footer: {
                    Text("With scores off, nothing that gives away a result is shown. Auto-select plays the first stream that starts within 12 seconds. Stream quality picks among a game's sources by the quality in their names; Auto starts with the best and steps down if it keeps buffering.")
                }

                Section {
                    if settings.favorites.isEmpty {
                        Text("None yet. On the schedule, hold the click on a game to add either team.").foregroundStyle(Color.fhMuted)
                    }
                    ForEach(settings.favorites.sorted { $0.value < $1.value }, id: \.key) { key, name in
                        Button {
                            settings.favorites[key] = nil
                        } label: {
                            HStack {
                                Image(systemName: "star.fill").foregroundStyle(Color.fhFavorite)
                                Text(name)
                                Spacer()
                                Text("Remove").foregroundStyle(Color.fhMuted)
                            }
                        }
                    }
                } header: {
                    Text("My teams")
                }

                Section {
                    TextField("Server, e.g. http://example.com:8080", text: $server)
                        .textContentType(.URL)
                    TextField("Username", text: $username)
                        .textContentType(.username)
                    SecureField("Password", text: $password)
                        .textContentType(.password)
                    Button(busy ? "Signing in…" : "Sign in") { Task { await signIn() } }
                        .disabled(busy || server.isEmpty || username.isEmpty || password.isEmpty)
                    if settings.hasLogin {
                        Button("Sign out of \(settings.username)", role: .destructive) {
                            settings.server = ""; settings.username = ""; settings.password = ""
                            Xtream.clearCache()
                            message = nil
                        }
                    }
                    if let message {
                        Text(message.text).foregroundStyle(message.ok ? .green : Color.fhLiveText)
                    }
                } header: {
                    Text("IPTV login (Xtream Codes)")
                } footer: {
                    Text(settings.hasLogin ? "Signed in as \(settings.username) on \(settings.server). The password is stored in this Apple TV's Keychain." : "Tip: when a text box is selected, your iPhone can type into it.")
                }
            }
            .navigationTitle("Settings")
        }
        .onAppear {
            server = settings.server
            username = settings.username
        }
    }

    private func signIn() async {
        busy = true
        defer { busy = false }
        let normalized = Xtream.normalize(server)
        do {
            let max = try await Xtream.verify(server: normalized, username: username, password: password)
            settings.server = normalized
            settings.username = username
            settings.password = password
            Xtream.clearCache()
            password = ""
            message = (true, "Signed in." + (max.map { " The account allows \($0) connection\($0 == 1 ? "" : "s") at a time." } ?? ""))
        } catch {
            message = (false, error.localizedDescription)
        }
    }
}

struct ChannelsView: View {
    @EnvironmentObject private var settings: AppSettings
    @State private var channels: [Channel]? = nil
    @State private var error: String? = nil
    @State private var query = ""
    @State private var playing: PlayRequest? = nil

    private var shown: [Channel] {
        let q = query.trimmingCharacters(in: .whitespaces).lowercased()
        let list = channels ?? []
        return Array((q.isEmpty ? list : list.filter { $0.name.lowercased().contains(q) }).prefix(300))
    }

    var body: some View {
        NavigationStack {
            Group {
                if !settings.hasLogin {
                    Text("Sign in to your IPTV service in Settings to see its channels.").foregroundStyle(Color.fhMuted)
                } else if let error {
                    Text(error).foregroundStyle(Color.fhLiveText)
                } else if channels == nil {
                    ProgressView("Loading channels…")
                } else {
                    List(shown) { ch in
                        Button {
                            playing = PlayRequest(event: nil, title: ch.name, streams: [PlayableStream(label: ch.name, detail: ch.group, url: ch.url)])
                        } label: {
                            HStack(spacing: 24) {
                                AsyncImage(url: ch.logo) { $0.resizable().scaledToFit() } placeholder: { Color.fhSurface }
                                    .frame(width: 90, height: 60)
                                VStack(alignment: .leading) {
                                    Text(ch.name)
                                    Text(ch.group).font(.caption).foregroundStyle(Color.fhMuted)
                                }
                            }
                        }
                    }
                }
            }
            .navigationTitle("Channels")
            .searchable(text: $query, prompt: "Search \(channels?.count ?? 0) channels")
        }
        .task(id: settings.username + settings.server) {
            guard settings.hasLogin else { return }
            channels = nil
            error = nil
            do {
                channels = try await Xtream.channels(server: settings.server, username: settings.username, password: settings.password)
            } catch {
                self.error = error.localizedDescription
            }
        }
        .fullScreenCover(item: $playing) { req in
            PlayerScreen(request: req).ignoresSafeArea()
        }
    }
}
