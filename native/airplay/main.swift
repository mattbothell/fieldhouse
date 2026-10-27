// FieldhouseAirPlay: a small helper the desktop app runs to AirPlay streams.
//
// Electron (Chromium) can't AirPlay web video, so the app sends the stream URL here.
// This helper loads it into AVPlayer, shows Apple's AirPlay device picker, and once
// an Apple TV is chosen, the Apple TV plays the stream itself.
//
// Protocol: one JSON object per line.
//   stdin  {"cmd":"open","url":"…","time":12.5,"picker":true}   load a stream (and show the picker)
//          {"cmd":"play"} {"cmd":"pause"} {"cmd":"live"} {"cmd":"stop"} {"cmd":"skip","seconds":-15}
//   stdout {"event":"routes","available":true}                 AirPlay devices on the network
//          {"event":"external","active":true}                  playing on an Apple TV
//          {"event":"state","playing":true}
//          {"event":"error","message":"…"}
import AppKit
import AVFoundation
import AVKit

func emit(_ object: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: object) else { return }
    FileHandle.standardOutput.write(data + Data("\n".utf8))
}

final class AirPlayHelper: NSObject {
    private let player = AVPlayer()
    private let detector = AVRouteDetector()
    private var pickerWindow: NSPanel?
    private var picker: AVRoutePickerView?
    private var observations: [NSKeyValueObservation] = []
    private var itemObservation: NSKeyValueObservation?
    private var startTime: Double?
    private var hidePickerTimer: Timer?

    override init() {
        super.init()
        player.allowsExternalPlayback = true
        detector.isRouteDetectionEnabled = true

        observations.append(player.observe(\.isExternalPlaybackActive, options: [.new]) { [weak self] player, _ in
            DispatchQueue.main.async { self?.externalChanged(player.isExternalPlaybackActive) }
        })
        observations.append(player.observe(\.timeControlStatus, options: [.new]) { player, _ in
            DispatchQueue.main.async { emit(["event": "state", "playing": player.timeControlStatus != .paused]) }
        })
        NotificationCenter.default.addObserver(
            forName: .AVRouteDetectorMultipleRoutesDetectedDidChange, object: detector, queue: .main
        ) { [weak self] _ in self?.emitRoutes() }
        emitRoutes()
    }

    private func emitRoutes() {
        emit(["event": "routes", "available": detector.multipleRoutesDetected])
    }

    func handle(_ message: [String: Any]) {
        switch message["cmd"] as? String {
        case "open":
            guard let raw = message["url"] as? String, let url = URL(string: raw) else {
                return emit(["event": "error", "message": "Invalid stream URL"])
            }
            open(url, time: message["time"] as? Double, showPicker: message["picker"] as? Bool ?? true)
        case "play": player.play()
        case "pause": player.pause()
        case "live": seekToLive()
        case "skip": skip(by: message["seconds"] as? Double ?? 0)
        case "stop":
            player.pause()
            player.replaceCurrentItem(with: nil)
            emit(["event": "external", "active": false])
        default:
            emit(["event": "error", "message": "Unknown command"])
        }
    }

    private func open(_ url: URL, time: Double?, showPicker: Bool) {
        let item = AVPlayerItem(url: url)
        startTime = time
        itemObservation = item.observe(\.status, options: [.new]) { item, _ in
            if item.status == .failed {
                DispatchQueue.main.async {
                    emit(["event": "error", "message": item.error?.localizedDescription ?? "The Apple TV couldn't play this stream."])
                }
            }
        }
        player.replaceCurrentItem(with: item)
        if player.isExternalPlaybackActive {
            startPlayback()
        } else if showPicker {
            presentPicker()
        }
    }

    private func externalChanged(_ active: Bool) {
        emit(["event": "external", "active": active])
        if active {
            hidePicker()
            startPlayback()
        } else {
            player.pause()
        }
    }

    private func startPlayback() {
        if let time = startTime {
            player.seek(to: CMTime(seconds: time, preferredTimescale: 600))
            startTime = nil
        }
        player.play()
    }

    private func seekToLive() {
        guard let range = player.currentItem?.seekableTimeRanges.last?.timeRangeValue else { return }
        player.seek(to: CMTimeRangeGetEnd(range))
        player.play()
    }

    /// Moves playback by `seconds`, staying inside the stream's seekable window.
    private func skip(by seconds: Double) {
        var target = CMTimeAdd(player.currentTime(), CMTime(seconds: seconds, preferredTimescale: 600))
        if let range = player.currentItem?.seekableTimeRanges.last?.timeRangeValue {
            target = CMTimeClampToRange(target, range: range)
        }
        player.seek(to: target)
    }

    /// Shows Apple's AirPlay menu under the mouse, which is over Fieldhouse's AirPlay button.
    private func presentPicker() {
        let size = NSSize(width: 28, height: 28)
        if pickerWindow == nil {
            let panel = NSPanel(
                contentRect: NSRect(origin: .zero, size: size),
                styleMask: [.borderless, .nonactivatingPanel],
                backing: .buffered, defer: false
            )
            panel.isOpaque = false
            panel.backgroundColor = .clear
            panel.hasShadow = false
            panel.level = .popUpMenu
            panel.alphaValue = 0.02
            let view = AVRoutePickerView(frame: NSRect(origin: .zero, size: size))
            view.player = player
            view.isRoutePickerButtonBordered = false
            panel.contentView = view
            pickerWindow = panel
            picker = view
        }
        guard let panel = pickerWindow, let view = picker else { return }
        let mouse = NSEvent.mouseLocation
        panel.setFrameOrigin(NSPoint(x: mouse.x - size.width / 2, y: mouse.y - size.height / 2))
        panel.orderFrontRegardless()
        NSApp.activate(ignoringOtherApps: true)

        // AVRoutePickerView has no public "open" call, so press its button.
        guard let button = firstButton(in: view) else {
            hidePicker()
            return emit(["event": "error", "message": "Couldn't open the AirPlay menu."])
        }
        button.performClick(nil)

        hidePickerTimer?.invalidate()
        hidePickerTimer = Timer.scheduledTimer(withTimeInterval: 60, repeats: false) { [weak self] _ in self?.hidePicker() }
    }

    private func hidePicker() {
        hidePickerTimer?.invalidate()
        pickerWindow?.orderOut(nil)
    }

    private func firstButton(in view: NSView) -> NSButton? {
        if let button = view as? NSButton { return button }
        for sub in view.subviews {
            if let found = firstButton(in: sub) { return found }
        }
        return nil
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let helper = AirPlayHelper()

// Commands arrive on stdin; when the app quits, stdin closes and so do we.
var buffer = Data()
FileHandle.standardInput.readabilityHandler = { handle in
    let chunk = handle.availableData
    if chunk.isEmpty {
        DispatchQueue.main.async { exit(0) }
        return
    }
    buffer.append(chunk)
    while let newline = buffer.firstIndex(of: 0x0A) {
        let line = buffer.subdata(in: buffer.startIndex..<newline)
        buffer.removeSubrange(buffer.startIndex...newline)
        if let object = try? JSONSerialization.jsonObject(with: line) as? [String: Any] {
            DispatchQueue.main.async { helper.handle(object) }
        }
    }
}

app.run()
