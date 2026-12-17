import AppKit
import CoreGraphics
import Foundation

// Renders a crisp 1024x1024 Apple-HIG macOS squircle studio icon for FlatLine Reference
let size = 1024
let outPath = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "assets/icon.png"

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
    fputs("Failed to create CGContext\n", stderr)
    exit(1)
}

let rect = CGRect(x: 0, y: 0, width: size, height: size)
let pad: CGFloat = 78
let cardRect = rect.insetBy(dx: pad, dy: pad)
let radius: CGFloat = 196

// Clip to Apple squircle-style rounded square
let cardPath = CGPath(roundedRect: cardRect, cornerWidth: radius, cornerHeight: radius, transform: nil)

// Subtle drop shadow around icon body
ctx.saveGState()
ctx.setShadow(offset: CGSize(width: 0, height: -18), blur: 34, color: CGColor(red: 0, green: 0, blue: 0, alpha: 0.45))
ctx.addPath(cardPath)
ctx.setFillColor(CGColor(red: 0.06, green: 0.07, blue: 0.10, alpha: 1.0))
ctx.fillPath()
ctx.restoreGState()

ctx.saveGState()
ctx.addPath(cardPath)
ctx.clip()

// Obsidian Studio matte dark gradient
let bgColors = [
    CGColor(red: 0.125, green: 0.145, blue: 0.195, alpha: 1.0),
    CGColor(red: 0.055, green: 0.065, blue: 0.095, alpha: 1.0),
] as CFArray
if let grad = CGGradient(colorsSpace: colorSpace, colors: bgColors, locations: [0.0, 1.0]) {
    ctx.drawLinearGradient(grad, start: CGPoint(x: 512, y: cardRect.maxY), end: CGPoint(x: 512, y: cardRect.minY), options: [])
}

// Subtle radial cyan studio glow in center
let glowColors = [
    CGColor(red: 0.22, green: 0.74, blue: 0.97, alpha: 0.22),
    CGColor(red: 0.22, green: 0.74, blue: 0.97, alpha: 0.0),
] as CFArray
if let rGrad = CGGradient(colorsSpace: colorSpace, colors: glowColors, locations: [0.0, 1.0]) {
    ctx.drawRadialGradient(rGrad, startCenter: CGPoint(x: 512, y: 512), startRadius: 20, endCenter: CGPoint(x: 512, y: 512), endRadius: 420, options: [])
}

// Subtle precision EQ grid lines
ctx.setStrokeColor(CGColor(red: 0.28, green: 0.34, blue: 0.46, alpha: 0.26))
ctx.setLineWidth(3)
for x in stride(from: cardRect.minX + 120, through: cardRect.maxX - 120, by: 126) {
    ctx.move(to: CGPoint(x: x, y: cardRect.minY + 90))
    ctx.addLine(to: CGPoint(x: x, y: cardRect.maxY - 90))
}
for y in stride(from: cardRect.minY + 140, through: cardRect.maxY - 140, by: 120) {
    ctx.move(to: CGPoint(x: cardRect.minX + 80, y: y))
    ctx.addLine(to: CGPoint(x: cardRect.maxX - 80, y: y))
}
ctx.strokePath()

// Raw uncalibrated coral dashed curve (before)
let rawCurve = CGMutablePath()
rawCurve.move(to: CGPoint(x: cardRect.minX + 74, y: 420))
rawCurve.addCurve(
    to: CGPoint(x: 420, y: 650),
    control1: CGPoint(x: 230, y: 410),
    control2: CGPoint(x: 310, y: 665)
)
rawCurve.addCurve(
    to: CGPoint(x: 690, y: 370),
    control1: CGPoint(x: 530, y: 635),
    control2: CGPoint(x: 590, y: 360)
)
rawCurve.addCurve(
    to: CGPoint(x: cardRect.maxX - 74, y: 580),
    control1: CGPoint(x: 780, y: 380),
    control2: CGPoint(x: 820, y: 595)
)
ctx.saveGState()
ctx.addPath(rawCurve)
ctx.setStrokeColor(CGColor(red: 0.98, green: 0.44, blue: 0.52, alpha: 0.72))
ctx.setLineWidth(14)
ctx.setLineCap(.round)
ctx.setLineDash(phase: 0, lengths: [24, 20])
ctx.strokePath()
ctx.restoreGState()

// Calibrated FlatLine cyan glowing straight reference line (0 dB flat!)
let flatY: CGFloat = 512
ctx.saveGState()
ctx.setShadow(offset: .zero, blur: 36, color: CGColor(red: 0.22, green: 0.74, blue: 0.97, alpha: 0.85))
ctx.setStrokeColor(CGColor(red: 0.22, green: 0.74, blue: 0.97, alpha: 1.0))
ctx.setLineWidth(24)
ctx.setLineCap(.round)
ctx.move(to: CGPoint(x: cardRect.minX + 74, y: flatY))
ctx.addLine(to: CGPoint(x: cardRect.maxX - 74, y: flatY))
ctx.strokePath()
ctx.restoreGState()

// Pro-Q style glowing calibration center node dot
let nodeCenter = CGPoint(x: 512, y: flatY)
ctx.saveGState()
ctx.setFillColor(CGColor(red: 0.22, green: 0.74, blue: 0.97, alpha: 0.26))
ctx.fillEllipse(in: CGRect(x: nodeCenter.x - 68, y: nodeCenter.y - 68, width: 136, height: 136))
ctx.setFillColor(CGColor(red: 0.22, green: 0.74, blue: 0.97, alpha: 1.0))
ctx.fillEllipse(in: CGRect(x: nodeCenter.x - 38, y: nodeCenter.y - 38, width: 76, height: 76))
ctx.setStrokeColor(CGColor(red: 1.0, green: 1.0, blue: 1.0, alpha: 1.0))
ctx.setLineWidth(10)
ctx.strokeEllipse(in: CGRect(x: nodeCenter.x - 38, y: nodeCenter.y - 38, width: 76, height: 76))
ctx.restoreGState()

// Crisp metallic bezel border
ctx.addPath(cardPath)
ctx.setStrokeColor(CGColor(red: 1.0, green: 1.0, blue: 1.0, alpha: 0.14))
ctx.setLineWidth(6)
ctx.strokePath()
ctx.restoreGState()

guard let cgImg = ctx.makeImage() else {
    fputs("Failed to make CGImage\n", stderr)
    exit(1)
}

let rep = NSBitmapImageRep(cgImage: cgImg)
guard let pngData = rep.representation(using: .png, properties: [:]) else {
    fputs("Failed to encode PNG\n", stderr)
    exit(1)
}

let outURL = URL(fileURLWithPath: outPath)
try FileManager.default.createDirectory(at: outURL.deletingLastPathComponent(), withIntermediateDirectories: true)
try pngData.write(to: outURL)
print("Generated icon at \(outPath)")
