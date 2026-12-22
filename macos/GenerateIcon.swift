import AppKit
import CoreGraphics
import Foundation

private func rgba(_ r: CGFloat, _ g: CGFloat, _ b: CGFloat, _ a: CGFloat = 1.0) -> CGColor {
    CGColor(red: r, green: g, blue: b, alpha: a)
}

private struct IconPalette {
    let shadow: CGColor
    let base: CGColor
    let bgTop: CGColor
    let bgBot: CGColor
    let ghost: CGColor
    let line: CGColor
    let dotFill: CGColor
    let bezel: CGColor

    static let light = IconPalette(
        shadow: rgba(0, 0, 0, 0.22),
        base: rgba(0.94, 0.95, 0.97),
        bgTop: rgba(0.975, 0.980, 0.990),
        bgBot: rgba(0.885, 0.900, 0.928),
        ghost: rgba(0.36, 0.42, 0.52, 0.36),
        line: rgba(0.09, 0.10, 0.13),
        dotFill: rgba(0.93, 0.94, 0.96),
        bezel: rgba(0, 0, 0, 0.10)
    )

    static let dark = IconPalette(
        shadow: rgba(0, 0, 0, 0.48),
        base: rgba(0.06, 0.065, 0.08),
        bgTop: rgba(0.105, 0.110, 0.130),
        bgBot: rgba(0.047, 0.051, 0.063),
        ghost: rgba(0.45, 0.51, 0.62, 0.46),
        line: rgba(0.97, 0.98, 0.99),
        dotFill: rgba(0.055, 0.06, 0.075),
        bezel: rgba(1, 1, 1, 0.12)
    )
}

// Renders Option 6 ("Stealth Reference") in both Dark and Light 1024x1024 macOS squircle icons
func renderStealthIcon(isLight: Bool, outPath: String) throws {
    let size = 1024
    let pal: IconPalette = isLight ? .light : .dark
    let colorSpace = CGColorSpaceCreateDeviceRGB()
    guard let ctx = CGContext(
        data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: size * 4,
        space: colorSpace, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    ) else { throw NSError(domain: "IconGen", code: 1) }

    let cardRect = CGRect(x: 0, y: 0, width: size, height: size).insetBy(dx: 78, dy: 78)
    let cardPath = CGPath(roundedRect: cardRect, cornerWidth: 196, cornerHeight: 196, transform: nil)
    let leftX = cardRect.minX + 128, rightX = cardRect.maxX - 128, midY: CGFloat = 512

    // Drop shadow + base fill
    ctx.saveGState()
    ctx.setShadow(offset: CGSize(width: 0, height: -18), blur: 32, color: pal.shadow)
    ctx.addPath(cardPath)
    ctx.setFillColor(pal.base)
    ctx.fillPath()
    ctx.restoreGState()

    // Clip inside squircle for gradient, wave, flat line, center node, and bezel
    ctx.saveGState()
    ctx.addPath(cardPath)
    ctx.clip()

    if let grad = CGGradient(colorsSpace: colorSpace, colors: [pal.bgTop, pal.bgBot] as CFArray, locations: [0, 1]) {
        ctx.drawLinearGradient(grad, start: CGPoint(x: 512, y: cardRect.maxY), end: CGPoint(x: 512, y: cardRect.minY), options: [])
    }

    // Muted ghost wave (CoreGraphics Y grows upward, mirroring the exact Option 6 curve)
    let ghost = CGMutablePath()
    ghost.move(to: CGPoint(x: leftX, y: midY - 68))
    ghost.addCurve(to: CGPoint(x: 495, y: midY + 170), control1: CGPoint(x: leftX + 120, y: midY - 68), control2: CGPoint(x: 360, y: midY + 170))
    ghost.addCurve(to: CGPoint(x: rightX, y: midY + 52), control1: CGPoint(x: 635, y: midY + 170), control2: CGPoint(x: 668, y: midY - 154))
    ctx.addPath(ghost)
    ctx.setStrokeColor(pal.ghost)
    ctx.setLineWidth(20)
    ctx.setLineCap(.round)
    ctx.strokePath()

    // Crisp horizontal flat reference line (0 dB)
    ctx.setStrokeColor(pal.line)
    ctx.setLineWidth(26)
    ctx.move(to: CGPoint(x: leftX, y: midY))
    ctx.addLine(to: CGPoint(x: rightX, y: midY))
    ctx.strokePath()

    // Hollow precision center node dot
    let dotRect = CGRect(x: 512 - 34, y: midY - 34, width: 68, height: 68)
    ctx.setFillColor(pal.dotFill)
    ctx.fillEllipse(in: dotRect)
    ctx.setStrokeColor(pal.line)
    ctx.setLineWidth(20)
    ctx.strokeEllipse(in: dotRect)

    // Fine bezel border
    ctx.addPath(cardPath)
    ctx.setStrokeColor(pal.bezel)
    ctx.setLineWidth(6)
    ctx.strokePath()
    ctx.restoreGState()

    guard let cgImg = ctx.makeImage(),
          let pngData = NSBitmapImageRep(cgImage: cgImg).representation(using: .png, properties: [:]) else {
        throw NSError(domain: "IconGen", code: 2)
    }
    let outURL = URL(fileURLWithPath: outPath)
    try FileManager.default.createDirectory(at: outURL.deletingLastPathComponent(), withIntermediateDirectories: true)
    try pngData.write(to: outURL)
    print("Generated \(isLight ? "light" : "dark") icon -> \(outPath)")
}

let darkPath = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "assets/icon.png"
let lightPath = CommandLine.arguments.count > 2 ? CommandLine.arguments[2] : "assets/icon-light.png"
try renderStealthIcon(isLight: false, outPath: darkPath)
try renderStealthIcon(isLight: true, outPath: lightPath)
