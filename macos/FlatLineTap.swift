import Accelerate
import CoreAudio
import Foundation
import os

// MARK: - CoreAudio Helpers

func getDevicePropertyData<T>(
    objectID: AudioObjectID,
    selector: AudioObjectPropertySelector,
    scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal,
    element: AudioObjectPropertyElement = kAudioObjectPropertyElementMain,
    defaultValue: T
) -> T? {
    var addr = AudioObjectPropertyAddress(mSelector: selector, mScope: scope, mElement: element)
    var val = defaultValue
    var size = UInt32(MemoryLayout<T>.size)
    let status = withUnsafeMutableBytes(of: &val) { rawBuf in
        AudioObjectGetPropertyData(objectID, &addr, 0, nil, &size, rawBuf.baseAddress!)
    }
    return status == noErr ? val : nil
}

func getDeviceStringProperty(
    objectID: AudioObjectID,
    selector: AudioObjectPropertySelector,
    scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal
) -> String? {
    var addr = AudioObjectPropertyAddress(
        mSelector: selector,
        mScope: scope,
        mElement: kAudioObjectPropertyElementMain
    )
    var cfStr: Unmanaged<CFString>?
    var size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
    let status = AudioObjectGetPropertyData(objectID, &addr, 0, nil, &size, &cfStr)
    guard status == noErr, let str = cfStr?.takeRetainedValue() else { return nil }
    return str as String
}

func getChannelCount(deviceID: AudioObjectID, scope: AudioObjectPropertyScope) -> Int {
    var addr = AudioObjectPropertyAddress(
        mSelector: kAudioDevicePropertyStreamConfiguration,
        mScope: scope,
        mElement: kAudioObjectPropertyElementMain
    )
    var size: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(deviceID, &addr, 0, nil, &size) == noErr, size > 0 else {
        return 0
    }
    let rawPtr = UnsafeMutableRawPointer.allocate(byteCount: Int(size), alignment: MemoryLayout<AudioBufferList>.alignment)
    defer { rawPtr.deallocate() }
    guard AudioObjectGetPropertyData(deviceID, &addr, 0, nil, &size, rawPtr) == noErr else {
        return 0
    }
    let abl = UnsafeMutableAudioBufferListPointer(rawPtr.assumingMemoryBound(to: AudioBufferList.self))
    return abl.reduce(0) { $0 + Int($1.mNumberChannels) }
}

func listAllDevices() -> [[String: Any]] {
    var addr = AudioObjectPropertyAddress(
        mSelector: kAudioHardwarePropertyDevices,
        mScope: kAudioObjectPropertyScopeGlobal,
        mElement: kAudioObjectPropertyElementMain
    )
    var size: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size) == noErr else {
        return []
    }
    let count = Int(size) / MemoryLayout<AudioObjectID>.size
    var ids = [AudioObjectID](repeating: 0, count: count)
    guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &ids) == noErr else {
        return []
    }

    let defaultOutID = getDevicePropertyData(
        objectID: AudioObjectID(kAudioObjectSystemObject),
        selector: kAudioHardwarePropertyDefaultOutputDevice,
        defaultValue: AudioObjectID(kAudioObjectUnknown)
    ) ?? AudioObjectID(kAudioObjectUnknown)

    var result: [[String: Any]] = []
    for devID in ids {
        let outCh = getChannelCount(deviceID: devID, scope: kAudioDevicePropertyScopeOutput)
        if outCh < 1 { continue }
        guard let uid = getDeviceStringProperty(objectID: devID, selector: kAudioDevicePropertyDeviceUID) else { continue }
        if uid.hasPrefix("com.flatline.tap.") { continue }
        let name = getDeviceStringProperty(objectID: devID, selector: kAudioObjectPropertyName) ?? "Audio Output"
        let sr = getDevicePropertyData(
            objectID: devID,
            selector: kAudioDevicePropertyNominalSampleRate,
            defaultValue: Double(48000.0)
        ) ?? 48000.0
        let lower = name.lowercased()
        let isVirtual = lower.contains("blackhole") || lower.contains("loopback") || lower.contains("zoom") || lower.contains("virtual")
        result.append([
            "uid": uid,
            "name": name,
            "channels_out": outCh,
            "sample_rate": sr,
            "is_default": devID == defaultOutID,
            "is_virtual": isVirtual,
        ])
    }
    return result
}

func findDeviceByUID(_ uid: String) -> (AudioObjectID, String, Double)? {
    var addr = AudioObjectPropertyAddress(
        mSelector: kAudioHardwarePropertyDevices,
        mScope: kAudioObjectPropertyScopeGlobal,
        mElement: kAudioObjectPropertyElementMain
    )
    var size: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size) == noErr else {
        return nil
    }
    let count = Int(size) / MemoryLayout<AudioObjectID>.size
    var ids = [AudioObjectID](repeating: 0, count: count)
    guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &ids) == noErr else {
        return nil
    }
    for devID in ids {
        if let dUid = getDeviceStringProperty(objectID: devID, selector: kAudioDevicePropertyDeviceUID), dUid == uid {
            let name = getDeviceStringProperty(objectID: devID, selector: kAudioObjectPropertyName) ?? uid
            let sr = getDevicePropertyData(
                objectID: devID,
                selector: kAudioDevicePropertyNominalSampleRate,
                defaultValue: Double(48000.0)
            ) ?? 48000.0
            return (devID, name, sr)
        }
    }
    return nil
}

func translatePIDToProcessObject(_ pid: pid_t) -> AudioObjectID? {
    var addr = AudioObjectPropertyAddress(
        mSelector: kAudioHardwarePropertyTranslatePIDToProcessObject,
        mScope: kAudioObjectPropertyScopeGlobal,
        mElement: kAudioObjectPropertyElementMain
    )
    var p = pid
    var objID: AudioObjectID = kAudioObjectUnknown
    var size = UInt32(MemoryLayout<AudioObjectID>.size)
    let status = AudioObjectGetPropertyData(
        AudioObjectID(kAudioObjectSystemObject),
        &addr,
        UInt32(MemoryLayout<pid_t>.size),
        &p,
        &size,
        &objID
    )
    if status == noErr && objID != kAudioObjectUnknown {
        return objID
    }
    return nil
}

// MARK: - 15-Tap Linear-Phase Half-Band 2x Oversampler (Zero Allocation, 64-bit)

struct HalfBand2x {
    // Kaiser(7.8) 15-tap exact half-band coefficients (flat ±0.003 dB to 20.5 kHz)
    private let h0 = -0.0001282135
    private let h2 =  0.0073840540
    private let h4 = -0.0526981069
    private let h6 =  0.2954284955
    private let h7 =  0.5000275416

    // Upsampler 8-sample input delay line
    private var u0 = 0.0, u1 = 0.0, u2 = 0.0, u3 = 0.0
    private var u4 = 0.0, u5 = 0.0, u6 = 0.0, u7 = 0.0

    // Downsampler 15-sample 2x-rate delay line
    private var d = [Double](repeating: 0.0, count: 16)
    private var dPos = 0

    mutating func reset() {
        u0 = 0; u1 = 0; u2 = 0; u3 = 0; u4 = 0; u5 = 0; u6 = 0; u7 = 0
        for i in 0..<16 { d[i] = 0.0 }
        dPos = 0
    }

    @inline(__always)
    mutating func upsample(_ x: Double) -> (Double, Double) {
        u7 = u6; u6 = u5; u5 = u4; u4 = u3
        u3 = u2; u2 = u1; u1 = u0; u0 = x
        let even = 2.0 * h7 * u3
        let odd = 2.0 * (
            h6 * (u3 + u4) +
            h4 * (u2 + u5) +
            h2 * (u1 + u6) +
            h0 * (u0 + u7)
        )
        return (even, odd)
    }

    @inline(__always)
    mutating func downsample(_ y0: Double, _ y1: Double) -> Double {
        d[dPos] = y0
        dPos = (dPos + 1) & 15
        d[dPos] = y1
        dPos = (dPos + 1) & 15

        // Most recent sample is at (dPos - 1) & 15
        let i0  = (dPos - 1) & 15
        let i2  = (dPos - 3) & 15
        let i4  = (dPos - 5) & 15
        let i6  = (dPos - 7) & 15
        let i7  = (dPos - 8) & 15
        let i8  = (dPos - 9) & 15
        let i10 = (dPos - 11) & 15
        let i12 = (dPos - 13) & 15
        let i14 = (dPos - 15) & 15

        return h7 * d[i7]
             + h6 * (d[i6] + d[i8])
             + h4 * (d[i4] + d[i10])
             + h2 * (d[i2] + d[i12])
             + h0 * (d[i0] + d[i14])
    }
}

// MARK: - 4096-Point Overlap-Add Stereo Linear Phase FIR Convolver (Accelerate vDSP)

final class LinearPhaseConvolver {
    private let fftN = 4096
    private let hopN = 2048
    private var fwdSetup: vDSP_DFT_Setup?
    private var invSetup: vDSP_DFT_Setup?

    // Pre-transformed kernel spectrum (real, imag)
    private var kerReal: [Float]
    private var kerImag: [Float]
    private var hasKernel = false

    // Stereo hop accumulation, output FIFO & overlap tail
    private var inL: [Float]
    private var inR: [Float]
    private var outL: [Float]
    private var outR: [Float]
    private var ovL: [Float]
    private var ovR: [Float]
    private var pos = 0

    // Scratch buffers (zero allocation inside audio callback)
    private var tmpInReal: [Float]
    private var tmpInImag: [Float]
    private var tmpSpecR: [Float]
    private var tmpSpecI: [Float]
    private var tmpProdR: [Float]
    private var tmpProdI: [Float]
    private var tmpOutR: [Float]
    private var tmpOutI: [Float]

    init() {
        fwdSetup = vDSP_DFT_zop_CreateSetup(nil, vDSP_Length(4096), .FORWARD)
        invSetup = vDSP_DFT_zop_CreateSetup(nil, vDSP_Length(4096), .INVERSE)
        kerReal = [Float](repeating: 0, count: 4096)
        kerImag = [Float](repeating: 0, count: 4096)
        inL = [Float](repeating: 0, count: 2048)
        inR = [Float](repeating: 0, count: 2048)
        outL = [Float](repeating: 0, count: 2048)
        outR = [Float](repeating: 0, count: 2048)
        ovL = [Float](repeating: 0, count: 2048)
        ovR = [Float](repeating: 0, count: 2048)
        tmpInReal = [Float](repeating: 0, count: 4096)
        tmpInImag = [Float](repeating: 0, count: 4096)
        tmpSpecR = [Float](repeating: 0, count: 4096)
        tmpSpecI = [Float](repeating: 0, count: 4096)
        tmpProdR = [Float](repeating: 0, count: 4096)
        tmpProdI = [Float](repeating: 0, count: 4096)
        tmpOutR = [Float](repeating: 0, count: 4096)
        tmpOutI = [Float](repeating: 0, count: 4096)
    }

    func setKernel(_ taps: [Double]) {
        guard let fwd = fwdSetup, !taps.isEmpty else {
            hasKernel = false
            return
        }
        var padded = [Float](repeating: 0, count: fftN)
        let zeros = [Float](repeating: 0, count: fftN)
        let count = min(taps.count, hopN + 1)
        for i in 0..<count { padded[i] = Float(taps[i]) }
        vDSP_DFT_Execute(fwd, padded, zeros, &kerReal, &kerImag)
        hasKernel = true
    }

    func reset() {
        for i in 0..<hopN {
            inL[i] = 0; inR[i] = 0; outL[i] = 0; outR[i] = 0; ovL[i] = 0; ovR[i] = 0
        }
        pos = 0
    }

    private func convolveChannel(_ input: [Float], out: inout [Float], ov: inout [Float]) {
        guard let fwd = fwdSetup, let inv = invSetup else { return }
        for i in 0..<hopN {
            tmpInReal[i] = input[i]
            tmpInReal[hopN + i] = 0.0
            tmpInImag[i] = 0.0
            tmpInImag[hopN + i] = 0.0
        }
        vDSP_DFT_Execute(fwd, tmpInReal, tmpInImag, &tmpSpecR, &tmpSpecI)

        // Complex multiply: (a + bi)(c + di) = (ac - bd) + (ad + bc)i
        for i in 0..<fftN {
            let a = tmpSpecR[i], b = tmpSpecI[i]
            let c = kerReal[i], d = kerImag[i]
            tmpProdR[i] = a * c - b * d
            tmpProdI[i] = a * d + b * c
        }
        vDSP_DFT_Execute(inv, tmpProdR, tmpProdI, &tmpOutR, &tmpOutI)

        let invScale = Float(1.0 / Double(fftN))
        for i in 0..<hopN {
            out[i] = tmpOutR[i] * invScale + ov[i]
            ov[i] = tmpOutR[hopN + i] * invScale
        }
    }

    @inline(__always)
    func processSample(_ xL: Float, _ xR: Float) -> (Float, Float) {
        guard hasKernel else { return (xL, xR) }
        let yL = outL[pos]
        let yR = outR[pos]
        inL[pos] = xL
        inR[pos] = xR
        pos += 1
        if pos == hopN {
            convolveChannel(inL, out: &outL, ov: &ovL)
            convolveChannel(inR, out: &outR, ov: &ovR)
            pos = 0
        }
        return (yL, yR)
    }
}

// MARK: - 64-bit Uncompressed Mastering DSP Engine (Natural 2x | Zero Latency | Linear Phase)

struct BiquadSection {
    let b0: Double
    let b1: Double
    let b2: Double
    let a1: Double
    let a2: Double
}

enum PhaseMode: String {
    case natural
    case zero
    case linear
}

final class RealTimeDSP: @unchecked Sendable {
    private var lock = os_unfair_lock()
    private var phaseMode: PhaseMode = .natural
    private var sections: [BiquadSection] = []
    private var z1L: [Double] = []
    private var z2L: [Double] = []
    private var z1R: [Double] = []
    private var z2R: [Double] = []
    private var preampLin: Double = 1.0
    private var sampleRate: Double = 48000.0

    private var hbL = HalfBand2x()
    private var hbR = HalfBand2x()
    private var linearConv = LinearPhaseConvolver()

    // Telemetry state (honest True-Peak & Clip reporting — ZERO compression!)
    private var inPeakL: Float = 1e-5
    private var inPeakR: Float = 1e-5
    private var outPeakL: Float = 1e-5
    private var outPeakR: Float = 1e-5
    private var blockClipOverDb: Double = 0.0
    private var smoothGain: Double = 1.0
    private var xfadeRemaining: Int = 0
    private var xfadeTotal: Int = 720

    // Industry-standard metering states (4x True Peak dBTP, 300ms Analog VU, 400ms K-Weighted LUFS)
    private var tpHistL: (Double, Double, Double, Double) = (0, 0, 0, 0)
    private var tpHistR: (Double, Double, Double, Double) = (0, 0, 0, 0)
    private var tpPeakL: Double = 1e-5
    private var tpPeakR: Double = 1e-5
    private var vuEnvL: Double = 1e-10
    private var vuEnvR: Double = 1e-10
    // ITU-R BS.1770-4 K-Weighting (48 kHz standard coefficients: Stage 1 High-Shelf + Stage 2 RLB High-Pass)
    private var kw1L1: Double = 0, kw1L2: Double = 0, kw2L1: Double = 0, kw2L2: Double = 0
    private var kw1R1: Double = 0, kw1R2: Double = 0, kw2R1: Double = 0, kw2R2: Double = 0
    private var lufsMsL: Double = 1e-10
    private var lufsMsR: Double = 1e-10
    private var corrSmooth: Double = 1.0

    // Rolling 2048-sample stereo rings for FFT, IEC 1/3-Octave RTA, Waveform & M/S Goniometer
    private let fftSize = 2048
    private var fftRing: [Float]
    private var fftRingL: [Float]
    private var fftRingR: [Float]
    private var fftWriteIdx = 0
    private var fftSetup: vDSP_DFT_Setup?
    private var hannWin: [Float]
    private var logFreqs: [Double]
    private var rtaFreqs: [Double]
    private var rmsPeakL: Double = 1e-5
    private var rmsPeakR: Double = 1e-5
    private var cbSmoothMs: Double = 0.12
    private var cbJitterMs: Double = 0.02
    private var lastCbMs: Double = 0.12
    private var xrunCount: Int = 0
    private var lastBlockFrames: Int = 256

    init(sampleRate: Double) {
        self.sampleRate = sampleRate
        self.fftRing = [Float](repeating: 0, count: 2048)
        self.fftRingL = [Float](repeating: 0, count: 2048)
        self.fftRingR = [Float](repeating: 0, count: 2048)
        self.hannWin = [Float](repeating: 0, count: 2048)
        vDSP_hann_window(&self.hannWin, vDSP_Length(2048), Int32(vDSP_HANN_NORM))
        self.fftSetup = vDSP_DFT_zop_CreateSetup(nil, vDSP_Length(2048), .FORWARD)

        let logMin = log10(20.0)
        let logMax = log10(20000.0)
        self.logFreqs = (0..<64).map { i in
            pow(10.0, logMin + (logMax - logMin) * Double(i) / 63.0)
        }
        // IEC 61260 32-band 1/3-octave center frequencies (20 Hz -> 20 kHz)
        self.rtaFreqs = (0..<32).map { i in
            pow(10.0, logMin + (logMax - logMin) * Double(i) / 31.0)
        }
    }

    func update(phaseModeStr: String, sos: [[Double]], fir: [Double], preampLin: Double) {
        var newSec: [BiquadSection] = []
        newSec.reserveCapacity(sos.count)
        for row in sos {
            if row.count >= 6 {
                newSec.append(BiquadSection(b0: row[0], b1: row[1], b2: row[2], a1: row[4], a2: row[5]))
            } else if row.count == 5 {
                newSec.append(BiquadSection(b0: row[0], b1: row[1], b2: row[2], a1: row[3], a2: row[4]))
            }
        }
        let nextMode = PhaseMode(rawValue: phaseModeStr) ?? .natural

        os_unfair_lock_lock(&lock)
        let modeChanged = nextMode != phaseMode
        let countChanged = newSec.count != sections.count
        phaseMode = nextMode
        sections = newSec
        self.preampLin = preampLin

        if countChanged || modeChanged {
            z1L = [Double](repeating: 0.0, count: newSec.count)
            z2L = [Double](repeating: 0.0, count: newSec.count)
            z1R = [Double](repeating: 0.0, count: newSec.count)
            z2R = [Double](repeating: 0.0, count: newSec.count)
            if modeChanged {
                hbL.reset()
                hbR.reset()
                linearConv.reset()
            }
            // Trigger 15 ms click-free crossfade when switching bypass, profile, or phase engine
            xfadeTotal = max(128, Int(0.015 * sampleRate))
            xfadeRemaining = xfadeTotal
        }
        if nextMode == .linear && !fir.isEmpty {
            linearConv.setKernel(fir)
        }
        os_unfair_lock_unlock(&lock)
    }

    @inline(__always)
    private func runBiquads(_ xL: Double, _ xR: Double, secs: [BiquadSection], nSec: Int) -> (Double, Double) {
        var yL = xL
        var yR = xR
        for s in 0..<nSec {
            let c = secs[s]
            let outValL = c.b0 * yL + z1L[s]
            z1L[s] = c.b1 * yL - c.a1 * outValL + z2L[s]
            z2L[s] = c.b2 * yL - c.a2 * outValL
            yL = outValL

            let outValR = c.b0 * yR + z1R[s]
            z1R[s] = c.b1 * yR - c.a1 * outValR + z2R[s]
            z2R[s] = c.b2 * yR - c.a2 * outValR
            yR = outValR
        }
        return (yL, yR)
    }

    func processBlock(inL: UnsafePointer<Float>, inR: UnsafePointer<Float>, strideIn: Int,
                      outL: UnsafeMutablePointer<Float>, outR: UnsafeMutablePointer<Float>, strideOut: Int,
                      frames: Int) {
        os_unfair_lock_lock(&lock)
        let mode = phaseMode
        let secs = sections
        let nSec = secs.count
        let targetGain = preampLin
        let gainAlpha = 1.0 - exp(-1.0 / max(1.0, 0.008 * sampleRate))
        let cbStart = CFAbsoluteTimeGetCurrent()
        let vuAlpha = 1.0 - exp(-1.0 / max(1.0, 0.300 * sampleRate))
        let lufsAlpha = 1.0 - exp(-1.0 / max(1.0, 0.400 * sampleRate))

        var pkInL: Float = 1e-5
        var pkInR: Float = 1e-5
        var pkOutL: Float = 1e-5
        var pkOutR: Float = 1e-5
        var blockTpL: Double = 1e-5
        var blockTpR: Double = 1e-5
        var maxOver: Double = 0.0
        var sumLR: Double = 0.0
        var sumLL: Double = 0.0
        var sumRR: Double = 0.0

        for i in 0..<frames {
            smoothGain += (targetGain - smoothGain) * gainAlpha
            let gain = smoothGain
            let xLf = inL[i * strideIn]
            let xRf = inR[i * strideIn]
            let axL = abs(xLf)
            let axR = abs(xRf)
            if axL > pkInL { pkInL = axL }
            if axR > pkInR { pkInR = axR }

            var yL: Double
            var yR: Double

            if mode == .linear {
                let (cL, cR) = linearConv.processSample(xLf, xRf)
                yL = Double(cL) * gain
                yR = Double(cR) * gain
            } else if nSec == 0 {
                yL = Double(xLf) * gain
                yR = Double(xRf) * gain
            } else if mode == .natural {
                // 2x Oversampled Natural Analog processing at 2*fs!
                let (uL0, uL1) = hbL.upsample(Double(xLf))
                let (uR0, uR1) = hbR.upsample(Double(xRf))
                let (fL0, fR0) = runBiquads(uL0, uR0, secs: secs, nSec: nSec)
                let (fL1, fR1) = runBiquads(uL1, uR1, secs: secs, nSec: nSec)
                yL = hbL.downsample(fL0, fL1) * gain
                yR = hbR.downsample(fR0, fR1) * gain
            } else {
                // Zero Latency 1x Vicanek Analog-Matched IIR
                let (fL, fR) = runBiquads(Double(xLf), Double(xRf), secs: secs, nSec: nSec)
                yL = fL * gain
                yR = fR * gain
            }

            if xfadeRemaining > 0 {
                let t = 1.0 - (Double(xfadeRemaining) / Double(xfadeTotal))
                let w = 0.5 - 0.5 * cos(Double.pi * t)
                yL = Double(xLf) * gain * (1.0 - w) + yL * w
                yR = Double(xRf) * gain * (1.0 - w) + yR * w
                xfadeRemaining -= 1
            }

            // 4x Oversampled Inter-Sample True Peak (Catmull-Rom cubic interpolation at t=0.25, 0.5, 0.75)
            tpHistL = (tpHistL.1, tpHistL.2, tpHistL.3, yL)
            tpHistR = (tpHistR.1, tpHistR.2, tpHistR.3, yR)
            @inline(__always) func interpPeak(_ p: (Double, Double, Double, Double)) -> Double {
                let p0 = p.0, p1 = p.1, p2 = p.2, p3 = p.3
                var m = max(abs(p1), abs(p2))
                let a = -0.5 * p0 + 1.5 * p1 - 1.5 * p2 + 0.5 * p3
                let b = p0 - 2.5 * p1 + 2.0 * p2 - 0.5 * p3
                let c = -0.5 * p0 + 0.5 * p2
                let d = p1
                let v1 = abs(((a * 0.25 + b) * 0.25 + c) * 0.25 + d)
                let v2 = abs(((a * 0.50 + b) * 0.50 + c) * 0.50 + d)
                let v3 = abs(((a * 0.75 + b) * 0.75 + c) * 0.75 + d)
                if v1 > m { m = v1 }
                if v2 > m { m = v2 }
                if v3 > m { m = v3 }
                return m
            }
            let curTpL = interpPeak(tpHistL)
            let curTpR = interpPeak(tpHistR)
            if curTpL > blockTpL { blockTpL = curTpL }
            if curTpR > blockTpR { blockTpR = curTpR }

            // ZERO compression / ZERO always-on limiter! Honest True-Peak clip detection + DAC overflow clamp
            let pk = max(curTpL, curTpR)
            if pk > 0.989 {
                let ov = 20.0 * log10(pk / 0.989)
                if ov > maxOver { maxOver = ov }
            }
            if yL > 0.999 { yL = 0.999 } else if yL < -0.999 { yL = -0.999 }
            if yR > 0.999 { yR = 0.999 } else if yR < -0.999 { yR = -0.999 }

            // 300ms Analog VU ballistics (mean-square envelope) & stereo correlation accumulators
            vuEnvL += (yL * yL - vuEnvL) * vuAlpha
            vuEnvR += (yR * yR - vuEnvR) * vuAlpha
            sumLR += yL * yR
            sumLL += yL * yL
            sumRR += yR * yR

            // ITU-R BS.1770-4 K-Weighting (48kHz) -> 400ms Momentary LUFS
            let k1L = 1.53512485958697 * yL + kw1L1
            kw1L1 = -2.69169618940638 * yL - (-1.69065929318241) * k1L + kw1L2
            kw1L2 = 1.19839281085285 * yL - (0.73248077421585) * k1L
            let k2L = 1.0 * k1L + kw2L1
            kw2L1 = -2.0 * k1L - (-1.99004745483398) * k2L + kw2L2
            kw2L2 = 1.0 * k1L - (0.99007225036621) * k2L
            lufsMsL += (k2L * k2L - lufsMsL) * lufsAlpha

            let k1R = 1.53512485958697 * yR + kw1R1
            kw1R1 = -2.69169618940638 * yR - (-1.69065929318241) * k1R + kw1R2
            kw1R2 = 1.19839281085285 * yR - (0.73248077421585) * k1R
            let k2R = 1.0 * k1R + kw2R1
            kw2R1 = -2.0 * k1R - (-1.99004745483398) * k2R + kw2R2
            kw2R2 = 1.0 * k1R - (0.99007225036621) * k2R
            lufsMsR += (k2R * k2R - lufsMsR) * lufsAlpha

            let oLf = Float(yL)
            let oRf = Float(yR)
            outL[i * strideOut] = oLf
            outR[i * strideOut] = oRf

            let aoL = abs(oLf)
            let aoR = abs(oRf)
            if aoL > pkOutL { pkOutL = aoL }
            if aoR > pkOutR { pkOutR = aoR }

            fftRing[fftWriteIdx] = 0.5 * (oLf + oRf)
            fftRingL[fftWriteIdx] = oLf
            fftRingR[fftWriteIdx] = oRf
            fftWriteIdx = (fftWriteIdx + 1) & (fftSize - 1)
        }

        inPeakL = pkInL
        inPeakR = pkInR
        outPeakL = pkOutL
        outPeakR = pkOutR
        tpPeakL = blockTpL
        tpPeakR = blockTpR
        let nF = Double(max(1, frames))
        rmsPeakL = sqrt(sumLL / nF)
        rmsPeakR = sqrt(sumRR / nF)
        let denom = sqrt(sumLL * sumRR)
        if denom > 1e-9 {
            let blockCorr = max(-1.0, min(1.0, sumLR / denom))
            corrSmooth += (blockCorr - corrSmooth) * 0.25
        }
        if maxOver > blockClipOverDb { blockClipOverDb = maxOver }
        let elapsedMs = (CFAbsoluteTimeGetCurrent() - cbStart) * 1000.0
        let budgetMs = (Double(max(1, frames)) / max(1.0, sampleRate)) * 1000.0
        cbSmoothMs += (elapsedMs - cbSmoothMs) * 0.15
        cbJitterMs += (abs(elapsedMs - lastCbMs) - cbJitterMs) * 0.15
        lastCbMs = elapsedMs
        lastBlockFrames = frames
        if elapsedMs > budgetMs * 0.95 { xrunCount += 1 }
        os_unfair_lock_unlock(&lock)
    }

    func snapshotTelemetry() -> [String: Any] {
        var ringCopy = [Float](repeating: 0, count: fftSize)
        var vecPairs = [[Double]]()
        vecPairs.reserveCapacity(32)
        var wfSlices = [[Double]]()
        wfSlices.reserveCapacity(12)
        os_unfair_lock_lock(&lock)
        let wIdx = fftWriteIdx
        let inL = 20.0 * log10(Double(max(inPeakL, 1e-5)))
        let inR = 20.0 * log10(Double(max(inPeakR, 1e-5)))
        let outL = 20.0 * log10(Double(max(outPeakL, 1e-5)))
        let outR = 20.0 * log10(Double(max(outPeakR, 1e-5)))
        let tpL = 20.0 * log10(max(tpPeakL, 1e-5))
        let tpR = 20.0 * log10(max(tpPeakR, 1e-5))
        let vuL = 10.0 * log10(max(vuEnvL, 1e-9)) + 3.01
        let vuR = 10.0 * log10(max(vuEnvR, 1e-9)) + 3.01
        let rmsL = 20.0 * log10(max(rmsPeakL, 1e-5))
        let rmsR = 20.0 * log10(max(rmsPeakR, 1e-5))
        let lufs = -0.691 + 10.0 * log10(max(lufsMsL + lufsMsR, 1e-9))
        let corrVal = corrSmooth
        let clipOv = blockClipOverDb
        let cbMsVal = cbSmoothMs
        let jitMsVal = cbJitterMs
        let xrunsVal = xrunCount
        let blkFramesVal = lastBlockFrames
        blockClipOverDb = 0.0
        let tailLen = fftSize - wIdx
        for i in 0..<tailLen { ringCopy[i] = fftRing[wIdx + i] }
        for i in 0..<wIdx { ringCopy[tailLen + i] = fftRing[i] }
        // Decimate 32 stereo pairs from the most recent 256 samples for the M/S Lissajous Goniometer
        for k in 0..<32 {
            let idx = (wIdx - 256 + k * 8 + fftSize) & (fftSize - 1)
            let lv = (Double(fftRingL[idx]) * 1000.0).rounded() / 1000.0
            let rv = (Double(fftRingR[idx]) * 1000.0).rounded() / 1000.0
            vecPairs.append([lv, rv])
        }
        // 12 audio-rate 128-sample bipolar [minL, maxL, rmsL, minR, maxR, rmsR] slices for HD 60fps Waveform
        let sliceLen = 128
        let nSlices = 12
        let totalWin = sliceLen * nSlices
        for s in 0..<nSlices {
            var mnL: Float = 1.0, mxL: Float = -1.0, sqL: Double = 0.0
            var mnR: Float = 1.0, mxR: Float = -1.0, sqR: Double = 0.0
            let base = wIdx - totalWin + s * sliceLen
            for i in 0..<sliceLen {
                let idx = (base + i + fftSize) & (fftSize - 1)
                let vl = fftRingL[idx]
                let vr = fftRingR[idx]
                if vl < mnL { mnL = vl }
                if vl > mxL { mxL = vl }
                if vr < mnR { mnR = vr }
                if vr > mxR { mxR = vr }
                sqL += Double(vl) * Double(vl)
                sqR += Double(vr) * Double(vr)
            }
            let rL = sqrt(sqL / Double(sliceLen))
            let rR = sqrt(sqR / Double(sliceLen))
            wfSlices.append([
                (Double(mnL) * 1000.0).rounded() / 1000.0,
                (Double(mxL) * 1000.0).rounded() / 1000.0,
                (rL * 1000.0).rounded() / 1000.0,
                (Double(mnR) * 1000.0).rounded() / 1000.0,
                (Double(mxR) * 1000.0).rounded() / 1000.0,
                (rR * 1000.0).rounded() / 1000.0,
            ])
        }
        os_unfair_lock_unlock(&lock)

        var spectrum = [Double](repeating: -90.0, count: 64)
        var rta = [Double](repeating: -90.0, count: 32)
        if let setup = fftSetup {
            var realIn = [Float](repeating: 0, count: fftSize)
            let imagIn = [Float](repeating: 0, count: fftSize)
            var realOut = [Float](repeating: 0, count: fftSize)
            var imagOut = [Float](repeating: 0, count: fftSize)
            vDSP_vmul(ringCopy, 1, hannWin, 1, &realIn, 1, vDSP_Length(fftSize))
            vDSP_DFT_Execute(setup, realIn, imagIn, &realOut, &imagOut)

            let half = fftSize / 2
            let binHz = sampleRate / Double(fftSize)
            // Hann window coherent gain compensation (0.5 * N -> 0.25 * N for single-sided RMS)
            let normSq = pow(Double(fftSize) * 0.25, 2.0)

            // 64-band log-spaced RMS energy-integrated spectrum (studio-accurate across 20 Hz - 20 kHz)
            for (idx, hz) in logFreqs.enumerated() {
                let loHz = hz / 1.055
                let hiHz = hz * 1.055
                let b0 = min(half - 1, max(1, Int(floor(loHz / binHz))))
                let b1 = min(half - 1, max(b0, Int(ceil(hiHz / binHz))))
                var power = 0.0
                for b in b0...b1 {
                    let r = Double(realOut[b])
                    let im = Double(imagOut[b])
                    power += (r * r + im * im) / normSq
                }
                let db = 10.0 * log10(max(power, 1e-10))
                spectrum[idx] = max(-90.0, min(0.0, (db * 10.0).rounded() / 10.0))
            }

            // IEC 61260 32-band 1/3-octave RTA (2^(1/6) = 1.12246 half-band factor)
            for (idx, hz) in rtaFreqs.enumerated() {
                let loHz = hz / 1.122462
                let hiHz = hz * 1.122462
                let b0 = min(half - 1, max(1, Int(floor(loHz / binHz))))
                let b1 = min(half - 1, max(b0, Int(ceil(hiHz / binHz))))
                var power = 0.0
                for b in b0...b1 {
                    let r = Double(realOut[b])
                    let im = Double(imagOut[b])
                    power += (r * r + im * im) / normSq
                }
                let db = 10.0 * log10(max(power, 1e-10))
                rta[idx] = max(-90.0, min(0.0, (db * 10.0).rounded() / 10.0))
            }
        }

        return [
            "event": "telemetry",
            "in_l": (inL * 10.0).rounded() / 10.0,
            "in_r": (inR * 10.0).rounded() / 10.0,
            "out_l": (outL * 10.0).rounded() / 10.0,
            "out_r": (outR * 10.0).rounded() / 10.0,
            "tp_l": (tpL * 10.0).rounded() / 10.0,
            "tp_r": (tpR * 10.0).rounded() / 10.0,
            "vu_l": (vuL * 10.0).rounded() / 10.0,
            "vu_r": (vuR * 10.0).rounded() / 10.0,
            "rms_l": (rmsL * 10.0).rounded() / 10.0,
            "rms_r": (rmsR * 10.0).rounded() / 10.0,
            "lufs": (lufs * 10.0).rounded() / 10.0,
            "corr": (corrVal * 100.0).rounded() / 100.0,
            "clip_over_db": (clipOv * 10.0).rounded() / 10.0,
            "spectrum": spectrum,
            "rta": rta,
            "vec": vecPairs,
            "wf_slices": wfSlices,
            "cb_ms": (cbMsVal * 100.0).rounded() / 100.0,
            "jitter_ms": (jitMsVal * 100.0).rounded() / 100.0,
            "xruns": xrunsVal,
            "buf_frames": blkFramesVal,
            "sample_rate": sampleRate,
        ]
    }
}

// MARK: - JSON Stdout Emitter

func emitJSON(_ dict: [String: Any]) {
    if let data = try? JSONSerialization.data(withJSONObject: dict),
       let str = String(data: data, encoding: .utf8) {
        print(str)
        fflush(stdout)
    }
}

// MARK: - Main Entry

let args = CommandLine.arguments
if args.contains("--list") {
    emitJSON(["outputs": listAllDevices()])
    exit(0)
}

guard #available(macOS 14.2, *) else {
    emitJSON(["event": "error", "message": "CoreAudio Process Tap requires macOS 14.2 or newer"])
    exit(1)
}

var targetUID: String?
if let idx = args.firstIndex(of: "--output-uid"), idx + 1 < args.count {
    targetUID = args[idx + 1]
}
if targetUID == nil {
    let defaultOut = getDevicePropertyData(
        objectID: AudioObjectID(kAudioObjectSystemObject),
        selector: kAudioHardwarePropertyDefaultOutputDevice,
        defaultValue: AudioObjectID(kAudioObjectUnknown)
    ) ?? AudioObjectID(kAudioObjectUnknown)
    targetUID = getDeviceStringProperty(objectID: defaultOut, selector: kAudioDevicePropertyDeviceUID)
}

guard let outUID = targetUID, let (_, outName, sampleRate) = findDeviceByUID(outUID) else {
    emitJSON(["event": "error", "message": "Selected audio output device not found"])
    exit(1)
}

var excludedProcs: [AudioObjectID] = []
if let selfObj = translatePIDToProcessObject(ProcessInfo.processInfo.processIdentifier) {
    excludedProcs.append(selfObj)
}
if let parentObj = translatePIDToProcessObject(getppid()) {
    excludedProcs.append(parentObj)
}

let tapDesc = CATapDescription(stereoGlobalTapButExcludeProcesses: excludedProcs)
tapDesc.uuid = UUID()
tapDesc.muteBehavior = .mutedWhenTapped
tapDesc.isPrivate = true

var tapID: AudioObjectID = kAudioObjectUnknown
let tapStatus = AudioHardwareCreateProcessTap(tapDesc, &tapID)
guard tapStatus == noErr, tapID != kAudioObjectUnknown else {
    emitJSON([
        "event": "error",
        "message": "Failed to create macOS Process Tap (OSStatus \(tapStatus)). Grant System Audio Recording permission in Privacy & Security.",
    ])
    exit(1)
}

guard let tapUID = getDeviceStringProperty(objectID: tapID, selector: kAudioTapPropertyUID) else {
    AudioHardwareDestroyProcessTap(tapID)
    emitJSON(["event": "error", "message": "Could not read Process Tap UID"])
    exit(1)
}

let aggUID = "com.flatline.tap.\(UUID().uuidString)"
let aggDesc: [String: Any] = [
    kAudioAggregateDeviceNameKey as String: "FlatLine Tap Aggregate",
    kAudioAggregateDeviceUIDKey as String: aggUID,
    kAudioAggregateDeviceIsPrivateKey as String: true,
    kAudioAggregateDeviceIsStackedKey as String: false,
    kAudioAggregateDeviceMainSubDeviceKey as String: outUID,
    kAudioAggregateDeviceClockDeviceKey as String: outUID,
    kAudioAggregateDeviceSubDeviceListKey as String: [
        [kAudioSubDeviceUIDKey as String: outUID]
    ],
    kAudioAggregateDeviceTapListKey as String: [
        [
            kAudioSubTapUIDKey as String: tapUID,
            kAudioSubTapDriftCompensationKey as String: true,
        ]
    ],
    kAudioAggregateDeviceTapAutoStartKey as String: true,
]

var aggDeviceID: AudioObjectID = kAudioObjectUnknown
let aggStatus = AudioHardwareCreateAggregateDevice(aggDesc as CFDictionary, &aggDeviceID)
guard aggStatus == noErr, aggDeviceID != kAudioObjectUnknown else {
    AudioHardwareDestroyProcessTap(tapID)
    emitJSON(["event": "error", "message": "Failed to create CoreAudio Aggregate Tap Device (OSStatus \(aggStatus))"])
    exit(1)
}

let actualSR = getDevicePropertyData(
    objectID: aggDeviceID,
    selector: kAudioDevicePropertyNominalSampleRate,
    defaultValue: sampleRate
) ?? sampleRate

let dsp = RealTimeDSP(sampleRate: actualSR)

var ioProcID: AudioDeviceIOProcID?
let procStatus = AudioDeviceCreateIOProcIDWithBlock(&ioProcID, aggDeviceID, nil) { _, inInputData, _, outOutputData, _ in
    let inList = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: inInputData))
    let outList = UnsafeMutableAudioBufferListPointer(outOutputData)
    guard inList.count > 0, outList.count > 0 else { return }

    let inBuf0 = inList[0]
    guard let inData0 = inBuf0.mData else { return }
    let inPtr0 = inData0.assumingMemoryBound(to: Float.self)
    let inCh0 = Int(inBuf0.mNumberChannels)
    let inFrames = Int(inBuf0.mDataByteSize) / (MemoryLayout<Float>.size * max(1, inCh0))

    let inPtrL: UnsafePointer<Float>
    let inPtrR: UnsafePointer<Float>
    let strideIn: Int
    if inList.count >= 2, let inData1 = inList[1].mData {
        inPtrL = UnsafePointer(inPtr0)
        inPtrR = UnsafePointer(inData1.assumingMemoryBound(to: Float.self))
        strideIn = 1
    } else if inCh0 >= 2 {
        inPtrL = UnsafePointer(inPtr0)
        inPtrR = UnsafePointer(inPtr0.advanced(by: 1))
        strideIn = inCh0
    } else {
        inPtrL = UnsafePointer(inPtr0)
        inPtrR = UnsafePointer(inPtr0)
        strideIn = 1
    }

    let outBuf0 = outList[0]
    guard let outData0 = outBuf0.mData else { return }
    let outPtr0 = outData0.assumingMemoryBound(to: Float.self)
    let outCh0 = Int(outBuf0.mNumberChannels)
    let outFrames = Int(outBuf0.mDataByteSize) / (MemoryLayout<Float>.size * max(1, outCh0))
    let frames = min(inFrames, outFrames)
    guard frames > 0 else { return }

    if outList.count >= 2, let outData1 = outList[1].mData {
        let outPtrR = outData1.assumingMemoryBound(to: Float.self)
        dsp.processBlock(inL: inPtrL, inR: inPtrR, strideIn: strideIn,
                         outL: outPtr0, outR: outPtrR, strideOut: 1, frames: frames)
    } else if outCh0 >= 2 {
        dsp.processBlock(inL: inPtrL, inR: inPtrR, strideIn: strideIn,
                         outL: outPtr0, outR: outPtr0.advanced(by: 1), strideOut: outCh0, frames: frames)
    } else {
        dsp.processBlock(inL: inPtrL, inR: inPtrR, strideIn: strideIn,
                         outL: outPtr0, outR: outPtr0, strideOut: 1, frames: frames)
    }
}

guard procStatus == noErr, let validProc = ioProcID else {
    AudioHardwareDestroyAggregateDevice(aggDeviceID)
    AudioHardwareDestroyProcessTap(tapID)
    emitJSON(["event": "error", "message": "Failed to attach IOProc (OSStatus \(procStatus))"])
    exit(1)
}

let startStatus = AudioDeviceStart(aggDeviceID, validProc)
guard startStatus == noErr else {
    AudioDeviceDestroyIOProcID(aggDeviceID, validProc)
    AudioHardwareDestroyAggregateDevice(aggDeviceID)
    AudioHardwareDestroyProcessTap(tapID)
    emitJSON(["event": "error", "message": "Failed to start CoreAudio Tap stream (OSStatus \(startStatus))"])
    exit(1)
}

func cleanupAndExit(_ code: Int32 = 0) -> Never {
    AudioDeviceStop(aggDeviceID, validProc)
    AudioDeviceDestroyIOProcID(aggDeviceID, validProc)
    AudioHardwareDestroyAggregateDevice(aggDeviceID)
    AudioHardwareDestroyProcessTap(tapID)
    exit(code)
}

signal(SIGTERM, SIG_IGN)
signal(SIGINT, SIG_IGN)
let sigTermSrc = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
sigTermSrc.setEventHandler { cleanupAndExit(0) }
sigTermSrc.resume()
let sigIntSrc = DispatchSource.makeSignalSource(signal: SIGINT, queue: .main)
sigIntSrc.setEventHandler { cleanupAndExit(0) }
sigIntSrc.resume()

emitJSON([
    "event": "ready",
    "sample_rate": actualSR,
    "output_uid": outUID,
    "output_name": outName,
])

let timer = DispatchSource.makeTimerSource(queue: DispatchQueue.global(qos: .utility))
timer.schedule(deadline: .now() + 0.05, repeating: 0.025)
timer.setEventHandler {
    emitJSON(dsp.snapshotTelemetry())
}
timer.resume()

DispatchQueue.global(qos: .userInitiated).async {
    while let line = readLine(strippingNewline: true) {
        guard let data = line.data(using: .utf8),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let cmd = obj["cmd"] as? String else { continue }
        if cmd == "stop" {
            DispatchQueue.main.async { cleanupAndExit(0) }
            return
        }
        if cmd == "dsp" {
            let pMode = obj["phase_mode"] as? String ?? "natural"
            let sos = obj["sos"] as? [[Double]] ?? []
            let fir = obj["fir"] as? [Double] ?? []
            let preamp = obj["preamp_lin"] as? Double ?? 1.0
            dsp.update(phaseModeStr: pMode, sos: sos, fir: fir, preampLin: preamp)
        }
    }
    DispatchQueue.main.async { cleanupAndExit(0) }
}

dispatchMain()
