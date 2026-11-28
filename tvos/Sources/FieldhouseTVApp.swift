import SwiftUI

@main
struct FieldhouseTVApp: App {
    @StateObject private var settings = AppSettings.shared

    var body: some Scene {
        WindowGroup {
            TabView {
                ScheduleView().tabItem { Text("Schedule") }
                ChannelsView().tabItem { Text("Channels") }
                SettingsView().tabItem { Text("Settings") }
            }
            .environmentObject(settings)
            .preferredColorScheme(.dark)
            .background(Color.fhBackground.ignoresSafeArea())
            #if DEBUG
            // Testing only: FH_TEST_STREAMS="url1,url2" plays those streams at launch.
            .fullScreenCover(item: $testPlay) { PlayerScreen(request: $0).environmentObject(settings).ignoresSafeArea() }
            .onAppear {
                if let list = ProcessInfo.processInfo.environment["FH_TEST_STREAMS"] {
                    let streams = list.split(separator: ",").enumerated().compactMap { i, u in
                        URL(string: String(u)).map { PlayableStream(label: "Test stream \(i + 1)", detail: $0.host ?? "", url: $0) }
                    }
                    testPlay = PlayRequest(event: nil, title: "Test", streams: streams)
                }
            }
            #endif
        }
    }

    #if DEBUG
    @State private var testPlay: PlayRequest? = nil
    #endif
}

/// What's playing full screen: a game (with its streams) or a single channel.
struct PlayRequest: Identifiable, Hashable {
    let id = UUID()
    let event: SportEvent?
    let title: String
    let streams: [PlayableStream]
    /// Sources are still being looked up (games); a channel already has its one stream.
    var searching: Bool = false
}
