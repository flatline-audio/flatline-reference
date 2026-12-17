import AppKit
import CoreGraphics
import Foundation

// Renders Option 6 ("Stealth Reference") in both Dark and Light 1024x1024 macOS squircle icons
func renderStealthIcon(isLight: Bool, outPath: String) throws {
    let size = 1024
    let colorSpace = CGColorSpaceCreateDeviceRGB()
    guard let ctx = CGContext(
        data: nil,
        width: size,
        height: size,
        bitsPerComponent: 8,
        bytesPerRow: size * 4,
        space: colorSpace,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    ) else {
        throw NSError(domain: "IconGen", code: 1)
    }

    let rect = CGRect(x: 0, y: 0, width: size, height: size)
    let pad: CGFloat = 78
    let cardRect = rect.insetBy(dx: pad, dy: pad)
    let radius: CGFloat = 196
    let cardPath = CGPath(roundedRect: cardRect, cornerWidth: radius, cornerHeight: radius, transform: nil)

    // Subtle drop shadow
    ctx.saveGState()
    ctx.setShadow(
        offset: CGSize(width: 0, height: -18),
        blur: 32,
        color: CGColor(red: 0, green: 0, blue: 0, alpha: isLight ? 0.22 : 0.48)
    )
    ctx.addPath(cardPath)
    ctx.setFillColor(isLight
        ? CGColor(red: 0.94, green: 0.95, blue: 0.97, alpha: 1.0)
        : CGColor(red: 0.06, green: 0.065, blue: 0.08, alpha: 1.0))
    ctx.fillPath()
    ctx.restoreGState()

    // Clip inside squircle
    ctx.saveGState()
    ctx.addPath(cardPath)
    ctx.clip()

    // Subtle matte background gradient
    let bgColors: CFArray = (isLight
        ? [
            CGColor(red: 0.975, green: 0.980, blue: 0.990, alpha: 1.0),
            CGColor(red: 0.885, green: 0.900, blue: 0.928, alpha: 1.0),
          ]
        : [
            CGColor(red: 0.105, green: 0.110, blue: 0.130, alpha: 1.0),
            CGColor(red: 0.047, green: 0.051, blue: 0.063, alpha: 1.0),
          ]) as CFArray
    if let grad = CGGradient(colorsSpace: colorSpace, colors: bgColors, locations: [0.0, 1.0]) {
        ctx.drawLinearGradient(
            grad,
            start: CGPoint(x: 512, y: cardRect.maxY),
            end: CGPoint(x: 512, y: cardRect.minY),
            options: []
        )
    }

    // Muted ghost wave (CoreGraphics Y grows upward, so mirror the exact Option 6 curve!)
    let ghost = CGMutablePath()
    let leftX = cardRect.minX + 128
    let rightX = cardRect.maxX - 128
    let midY: CGFloat = 512
    ghost.move(to: CGPoint(x: leftX, y: midY - 68))
    ghost.addCurve(
        to: CGPoint(x: 495, y: midY + 170),
        control1: CGPoint(x: leftX + 120, y: midY - 68),
        control2: CGPoint(x: 360, y: midY + 170)
    )
    ghost.addCurve(
        to: CGPoint(x: rightX, y: midY + 52),
        control1: CGPoint(x: 635, y: midY + 170),
        control2: CGPoint(x: 668, y: midY - 154)
    )

    ctx.saveGState()
    ctx.addPath(ghost)
    ctx.setStrokeColor(isLight
        ? CGColor(red: 0.36, green: 0.42, blue: 0.52, alpha: 0.36)
        : CGColor(red: 0.45, green: 0.51, blue: 0.62, alpha: 0.46))
    ctx.setLineWidth(20)
    ctx.setLineCap(.round)
    ctx.strokePath()
    ctx.restoreGState()

    // Crisp minimalist horizontal flat line (0 dB)
    let lineColor = isLight
        ? CGColor(red: 0.09, green: 0.10, blue: 0.13, alpha: 1.0)
        : CGColor(red: 0.97, green: 0.98, blue: 0.99, alpha: 1.0)

    ctx.saveGState()
    ctx.setStrokeColor(lineColor)
    ctx.setLineWidth(26)
    ctx.setLineCap(.round)
    ctx.move(to: CGPoint(x: leftX, y: midY))
    ctx.addLine(to: CGPoint(x: rightX, y: midY))
    ctx.strokePath()
    ctx.restoreGState()

    // Hollow precision center node dot
    let nodeR: CGFloat = 34
    ctx.saveGState()
    ctx.setFillColor(isLight
        ? CGColor(red: 0.93, green: 0.94, blue: 0.96, alpha: 1.0)
        : CGColor(red: 0.055, green: 0.06, blue: 0.075, alpha: 1.0))
    ctx.fillEllipse(in: CGRect(x: 512 - nodeR, y: midY - nodeR, width: nodeR * 2, height: nodeR * 2))
    ctx.setStrokeColor(lineColor)
    ctx.setLineWidth(20)
    ctx.strokeEllipse(in: CGRect(x: 512 - nodeR, y: midY - nodeR, width: nodeR * 2, height: nodeR * 2))
    ctx.restoreGState()

    // Fine bezel border
    ctx.addPath(cardPath)
    ctx.setStrokeColor(isLight
        ? CGColor(red: 0.0, green: 0.0, blue: 0.0, alpha: 0.10)
        : CGColor(red: 1.0, green: 1.0, blue: 1.0, alpha: 0.12))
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
