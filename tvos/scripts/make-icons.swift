// Draws the Apple TV app icon layers and top shelf images from build/icon.png
// into Resources/Assets.xcassets. Run from the tvos folder:
//   swift scripts/make-icons.swift
import AppKit

let root = FileManager.default.currentDirectoryPath
let icon = NSImage(contentsOfFile: "\(root)/../build/icon.png")!
let brand = "\(root)/Resources/Assets.xcassets/App Icon & Top Shelf Image.brandassets"
let fm = FileManager.default

func png(_ w: Int, _ h: Int, _ draw: (CGRect) -> Void) -> Data {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: w, pixelsHigh: h, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    draw(CGRect(x: 0, y: 0, width: w, height: h))
    NSGraphicsContext.restoreGraphicsState()
    return rep.representation(using: .png, properties: [:])!
}

func background(_ r: CGRect) {
    NSGradient(starting: NSColor(red: 0.07, green: 0.13, blue: 0.17, alpha: 1), ending: NSColor(red: 0.043, green: 0.055, blue: 0.075, alpha: 1))!.draw(in: r, angle: -60)
}

func logo(_ r: CGRect, height: CGFloat, centerX: CGFloat) {
    icon.draw(in: CGRect(x: centerX - height / 2, y: r.midY - height / 2, width: height, height: height))
}

func write(_ data: Data, _ path: String) {
    try! fm.createDirectory(atPath: (path as NSString).deletingLastPathComponent, withIntermediateDirectories: true)
    try! data.write(to: URL(fileURLWithPath: path))
}

func json(_ object: Any, _ path: String) {
    write(try! JSONSerialization.data(withJSONObject: object, options: [.prettyPrinted, .sortedKeys]), path)
}

let info = ["author": "xcode", "version": 1] as [String: Any]

func imageset(_ dir: String, _ name: String, scales: [Int], w: Int, h: Int, draw: @escaping (CGRect) -> Void) {
    var images: [[String: String]] = []
    for s in scales {
        let file = s == 1 ? "\(name).png" : "\(name)@\(s)x.png"
        write(png(w * s, h * s, draw), "\(dir)/\(file)")
        images.append(["filename": file, "idiom": "tv", "scale": "\(s)x"])
    }
    json(["images": images, "info": info], "\(dir)/Contents.json")
}

func imagestack(_ name: String, w: Int, h: Int, scales: [Int]) {
    let dir = "\(brand)/\(name).imagestack"
    imageset("\(dir)/Front.imagestacklayer/Content.imageset", "front", scales: scales, w: w, h: h) { r in
        logo(r, height: r.height * 0.78, centerX: r.midX)
    }
    json(["info": info], "\(dir)/Front.imagestacklayer/Contents.json")
    imageset("\(dir)/Back.imagestacklayer/Content.imageset", "back", scales: scales, w: w, h: h) { r in background(r) }
    json(["info": info], "\(dir)/Back.imagestacklayer/Contents.json")
    json(["info": info, "layers": [["filename": "Front.imagestacklayer"], ["filename": "Back.imagestacklayer"]]], "\(dir)/Contents.json")
}

func topShelf(_ r: CGRect) {
    background(r)
    let h = r.height * 0.5
    logo(r, height: h, centerX: r.minX + r.width * 0.12 + h / 2)
    let text = NSAttributedString(string: "FIELDHOUSE", attributes: [
        .font: NSFont.systemFont(ofSize: r.height * 0.2, weight: .heavy),
        .foregroundColor: NSColor.white,
        .kern: r.height * 0.008,
    ])
    let size = text.size()
    text.draw(at: CGPoint(x: r.minX + r.width * 0.12 + h * 1.15, y: r.midY - size.height / 2))
}

try? fm.removeItem(atPath: brand)
imagestack("App Icon", w: 400, h: 240, scales: [1, 2])
imagestack("App Icon - App Store", w: 1280, h: 768, scales: [1])
imageset("\(brand)/Top Shelf Image.imageset", "top", scales: [1, 2], w: 1920, h: 720, draw: topShelf)
imageset("\(brand)/Top Shelf Image Wide.imageset", "wide", scales: [1, 2], w: 2320, h: 720, draw: topShelf)
json(["info": info, "assets": [
    ["filename": "App Icon - App Store.imagestack", "idiom": "tv", "role": "primary-app-icon", "size": "1280x768"],
    ["filename": "App Icon.imagestack", "idiom": "tv", "role": "primary-app-icon", "size": "400x240"],
    ["filename": "Top Shelf Image Wide.imageset", "idiom": "tv", "role": "top-shelf-image-wide", "size": "2320x720"],
    ["filename": "Top Shelf Image.imageset", "idiom": "tv", "role": "top-shelf-image", "size": "1920x720"],
]], "\(brand)/Contents.json")
json(["info": info], "\(root)/Resources/Assets.xcassets/Contents.json")
print("Icons written to Resources/Assets.xcassets")
