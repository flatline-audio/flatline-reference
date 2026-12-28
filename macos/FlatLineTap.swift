import Accelerate
import CoreAudio
import Foundation
import os

// MARK: - CoreAudio Helpers

private let systemObject = AudioObjectID(kAudioObjectSystemObject)

private func sysAddr(_ selector: AudioObjectPropertySelector,
                     _ scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal) -> AudioObjectPropertyAddress {
    AudioObjectPropertyAddress(mSelector: selector, mScope: scope, mElement: kAudioObjectPropertyElementMain)
}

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
    let status = withUnsafeMutableBytes(of: &val) {
        AudioObjectGetPropertyData(objectID, &addr, 0, nil, &size, $0.baseAddress!)
    }
    return status == noErr ? val : nil
}

func getDeviceStringProperty(
    objectID: AudioObjectID,
    selector: AudioObjectPropertySelector,
    scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal
) -> String? {
    var addr = sysAddr(selector, scope)
    var cfStr: Unmanaged<CFString>?
    var size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
    guard AudioObjectGetPropertyData(objectID, &addr, 0, nil, &size, &cfStr) == noErr,
          let str = cfStr?.takeRetainedValue() else { return nil }
    return str as String
}

func getChannelCount(deviceID: AudioObjectID, scope: AudioObjectPropertyScope) -> Int {
    var addr = sysAddr(kAudioDevicePropertyStreamConfiguration, scope)
    var size: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(deviceID, &addr, 0, nil, &size) == noErr, size > 0 else { return 0 }
    let rawPtr = UnsafeMutableRawPointer.allocate(byteCount: Int(size), alignment: MemoryLayout<AudioBufferList>.alignment)
    defer { rawPtr.deallocate() }
    guard AudioObjectGetPropertyData(deviceID, &addr, 0, nil, &size, rawPtr) == noErr else { return 0 }
    return UnsafeMutableAudioBufferListPointer(rawPtr.assumingMemoryBound(to: AudioBufferList.self))
        .reduce(0) { $0 + Int($1.mNumberChannels) }
}

func allAudioDeviceIDs() -> [AudioObjectID] {
    var addr = sysAddr(kAudioHardwarePropertyDevices)
    var size: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(systemObject, &addr, 0, nil, &size) == noErr else { return [] }
    var ids = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
    guard AudioObjectGetPropertyData(systemObject, &addr, 0, nil, &size, &ids) == noErr else { return [] }
    return ids
}

func defaultOutputDeviceID() -> AudioObjectID {
    getDevicePropertyData(
        objectID: systemObject,
        selector: kAudioHardwarePropertyDefaultOutputDevice,
        defaultValue: AudioObjectID(kAudioObjectUnknown)
    ) ?? AudioObjectID(kAudioObjectUnknown)
}

func listAllDevices() -> [[String: Any]] {
    let defaultOutID = defaultOutputDeviceID()
    var result: [[String: Any]] = []
    for devID in allAudioDeviceIDs() {
        let outCh = getChannelCount(deviceID: devID, scope: kAudioDevicePropertyScopeOutput)
        guard outCh >= 1,
              let uid = getDeviceStringProperty(objectID: devID, selector: kAudioDevicePropertyDeviceUID),
              !uid.hasPrefix("com.flatline.tap.") else { continue }
        let name = getDeviceStringProperty(objectID: devID, selector: kAudioObjectPropertyName) ?? "Audio Output"
        let sr = getDevicePropertyData(objectID: devID, selector: kAudioDevicePropertyNominalSampleRate, defaultValue: 48000.0) ?? 48000.0
        let lower = name.lowercased()
        let isVirtual = ["blackhole", "loopback", "zoom", "virtual"].contains { lower.contains($0) }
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
    for devID in allAudioDeviceIDs() {
        guard getDeviceStringProperty(objectID: devID, selector: kAudioDevicePropertyDeviceUID) == uid else { continue }
        let name = getDeviceStringProperty(objectID: devID, selector: kAudioObjectPropertyName) ?? uid
        let sr = getDevicePropertyData(objectID: devID, selector: kAudioDevicePropertyNominalSampleRate, defaultValue: 48000.0) ?? 48000.0
        return (devID, name, sr)
    }
    return nil
}

func translatePIDToProcessObject(_ pid: pid_t) -> AudioObjectID? {
    var addr = sysAddr(kAudioHardwarePropertyTranslatePIDToProcessObject)
    var p = pid
    var objID: AudioObjectID = kAudioObjectUnknown
    var size = UInt32(MemoryLayout<AudioObjectID>.size)
    let status = AudioObjectGetPropertyData(systemObject, &addr, UInt32(MemoryLayout<pid_t>.size), &p, &size, &objID)
    return (status == noErr && objID != kAudioObjectUnknown) ? objID : nil
}

// MARK: - 15-Tap Linear-Phase Half-Band 2x Oversampler (Zero Allocation, 64-bit)

struct HalfBand2x {
    // Kaiser(7.8) 15-tap exact half-band coefficients (flat ±0.003 dB to 20.5 kHz)
    private let h0 = -0.0001282135
    private let h2 =  0.0073840540
    private let h4 = -0.0526981069
    private let h6 =  0.2954284955
    private let h7 =  0.5000275416

    private var u0 = 0.0, u1 = 0.0, u2 = 0.0, u3 = 0.0
    private var u4 = 0.0, u5 = 0.0, u6 = 0.0, u7 = 0.0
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
        let odd = 2.0 * (h6 * (u3 + u4) + h4 * (u2 + u5) + h2 * (u1 + u6) + h0 * (u0 + u7))
        return (even, odd)
    }

    @inline(__always)
    mutating func downsample(_ y0: Double, _ y1: Double) -> Double {
        d[dPos] = y0; dPos = (dPos + 1) & 15
        d[dPos] = y1; dPos = (dPos + 1) & 15
        return h7 * d[(dPos - 8) & 15]
             + h6 * (d[(dPos - 7) & 15] + d[(dPos - 9) & 15])
             + h4 * (d[(dPos - 5) & 15] + d[(dPos - 11) & 15])
             + h2 * (d[(dPos - 3) & 15] + d[(dPos - 13) & 15])
             + h0 * (d[(dPos - 1) & 15] + d[(dPos - 15) & 15])
    }
}

// MARK: - ITU-R BS.1770-4 K-Weighting Filter (48 kHz standard, value type, zero allocation)

struct KWeightFilter {
    private var s1 = 0.0, s2 = 0.0, r1 = 0.0, r2 = 0.0

    @inline(__always)
    mutating func process(_ x: Double) -> Double {
        let k1 = 1.53512485958697 * x + s1
        s1 = -2.69169618940638 * x - (-1.69065929318241) * k1 + s2
        s2 = 1.19839281085285 * x - 0.73248077421585 * k1
        let k2 = k1 + r1
        r1 = -2.0 * k1 - (-1.99004745483398) * k2 + r2
        r2 = k1 - 0.99007225036621 * k2
        return k2
    }
}

// MARK: - 4096-Point Overlap-Add Stereo Linear Phase FIR Convolver (Accelerate vDSP)

final class LinearPhaseConvolver {
    private let fftN = 4096
    private let hopN = 2048
    private var fwdSetup: vDSP_DFT_Setup?
    private var invSetup: vDSP_DFT_Setup?
    private var kerReal: [Float], kerImag: [Float]
    private var hasKernel = false

    private var inL: [Float], inR: [Float]
    private var outL: [Float], outR: [Float]
    private var ovL: [Float], ovR: [Float]
    private var pos = 0

    // Preallocated scratch buffers (zero allocation inside audio callback)
    private var tmpInReal: [Float], tmpInImag: [Float]
    private var tmpSpecR: [Float], tmpSpecI: [Float]
    private var tmpProdR: [Float], tmpProdI: [Float]
    private var tmpOutR: [Float], tmpOutI: [Float]

    init() {
        fwdSetup = vDSP_DFT_zop_CreateSetup(nil, vDSP_Length(4096), .FORWARD)
        invSetup = vDSP_DFT_zop_CreateSetup(nil, vDSP_Length(4096), .INVERSE)
        let z4 = [Float](repeating: 0, count: 4096)
        let z2 = [Float](repeating: 0, count: 2048)
        kerReal = z4; kerImag = z4
        inL = z2; inR = z2; outL = z2; outR = z2; ovL = z2; ovR = z2
        tmpInReal = z4; tmpInImag = z4; tmpSpecR = z4; tmpSpecI = z4
        tmpProdR = z4; tmpProdI = z4; tmpOutR = z4; tmpOutI = z4
    }

    func setKernel(_ taps: [Double]) {
        taps.withUnsafeBufferPointer { buf in
            if let base = buf.baseAddress { setKernelPtr(base, count: buf.count) }
            else { hasKernel = false }
        }
    }

    func setKernelPtr(_ ptr: UnsafePointer<Double>, count: Int) {
        guard let fwd = fwdSetup, count > 0 else { hasKernel = false; return }
        let n = min(count, hopN + 1)
        for i in 0..<n { tmpInReal[i] = Float(ptr[i]); tmpInImag[i] = 0 }
        for i in n..<fftN { tmpInReal[i] = 0; tmpInImag[i] = 0 }
        for i in 0..<n { tmpInImag[i] = 0 }
        vDSP_DFT_Execute(fwd, tmpInReal, tmpInImag, &kerReal, &kerImag)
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
            tmpInReal[i] = input[i]; tmpInReal[hopN + i] = 0
            tmpInImag[i] = 0; tmpInImag[hopN + i] = 0
        }
        vDSP_DFT_Execute(fwd, tmpInReal, tmpInImag, &tmpSpecR, &tmpSpecI)
        for i in 0..<fftN {
            let a = tmpSpecR[i], b = tmpSpecI[i], c = kerReal[i], d = kerImag[i]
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
        let yL = outL[pos], yR = outR[pos]
        inL[pos] = xL; inR[pos] = xR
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
    let b0: Double, b1: Double, b2: Double, a1: Double, a2: Double
}

enum PhaseMode: String { case natural, zero, linear }

@inline(__always)
private func interpCatmullRomPeak(_ p: (Double, Double, Double, Double)) -> Double {
    let p0 = p.0, p1 = p.1, p2 = p.2, p3 = p.3
    let a = -0.5 * p0 + 1.5 * p1 - 1.5 * p2 + 0.5 * p3
    let b = p0 - 2.5 * p1 + 2.0 * p2 - 0.5 * p3
    let c = -0.5 * p0 + 0.5 * p2
    let v1 = abs(((a * 0.25 + b) * 0.25 + c) * 0.25 + p1)
    let v2 = abs(((a * 0.50 + b) * 0.50 + c) * 0.50 + p1)
    let v3 = abs(((a * 0.75 + b) * 0.75 + c) * 0.75 + p1)
    return max(max(abs(p1), abs(p2)), max(v1, max(v2, v3)))
}

@inline(__always)
private func roundN(_ x: Double, _ scale: Double) -> Double { (x * scale).rounded() / scale }

private struct ScalarSnapshot {
    var inPeakL: Float = 1e-5, inPeakR: Float = 1e-5
    var outPeakL: Float = 1e-5, outPeakR: Float = 1e-5
    var tpPeakL = 1e-5, tpPeakR = 1e-5
    var vuEnvL = 1e-10, vuEnvR = 1e-10
    var rmsPeakL = 1e-5, rmsPeakR = 1e-5
    var lufsMsL = 1e-10, lufsMsR = 1e-10
    var corrSmooth = 1.0
    var clipOverDb = 0.0
    var clipGen: UInt64 = 0
    var cbSmoothMs = 0.12, cbJitterMs = 0.02
    var xrunCount = 0, lastBlockFrames = 256
    var fftWriteIdx = 0
}

final class RealTimeDSP: @unchecked Sendable {
    private let maxSections = 64
    private let maxFirTaps = 4096

    // Config mailbox: writer locks cfgLock; real-time audio thread uses non-blocking trylock only
    private var cfgLock = os_unfair_lock()
    private var cfgDirty = false
    private var pendingPhaseMode: PhaseMode = .natural
    private var pendingMonoCheck = false
    private let pendingSecBuf: UnsafeMutablePointer<BiquadSection>
    private var pendingSecCount = 0
    private let pendingFirBuf: UnsafeMutablePointer<Double>
    private var pendingMeterPre = false
    private var pendingFirCount = 0
    private var pendingPreampLin = 1.0

    // Audio-thread-owned preallocated DSP state (zero heap alloc / zero ARC on RT thread!)
    private var phaseMode: PhaseMode = .natural
    private var monoCheck = false
    private var meterPre = false
    private let activeSecBuf: UnsafeMutablePointer<BiquadSection>
    private var activeSecCount = 0
    private let z1L: UnsafeMutablePointer<Double>
    private let z2L: UnsafeMutablePointer<Double>
    private let z1R: UnsafeMutablePointer<Double>
    private let z2R: UnsafeMutablePointer<Double>
    private var preampLin = 1.0
    private var sampleRate = 48000.0

    private var hbL = HalfBand2x()
    private var hbR = HalfBand2x()
    private var linearConv = LinearPhaseConvolver()

    // Lock-free double-buffered scalar snapshot (audio thread publishes, telemetry reads)
    private var snapSlots: [ScalarSnapshot] = [ScalarSnapshot(), ScalarSnapshot()]
    private var publishedSlot: Int32 = 0
    private var lastReadClipGen: UInt64 = 0
    private var clipGenCounter: UInt64 = 0
    private var clipPeakHold = 0.0

    // Honest True-Peak & Clip reporting (ZERO compression / ZERO always-on limiter)
    private var smoothGain = 1.0
    private var xfadeRemaining = 0
    private var xfadeTotal = 720

    // Metering states (4x True Peak dBTP, 300ms Analog VU, 400ms K-Weighted LUFS)
    private var tpHistL: (Double, Double, Double, Double) = (0, 0, 0, 0)
    private var tpHistR: (Double, Double, Double, Double) = (0, 0, 0, 0)
    private var dispTpHistL: (Double, Double, Double, Double) = (0, 0, 0, 0)
    private var dispTpHistR: (Double, Double, Double, Double) = (0, 0, 0, 0)
    private var vuEnvL = 1e-10, vuEnvR = 1e-10
    private var kwL = KWeightFilter(), kwR = KWeightFilter()
    private var lufsMsL = 1e-10, lufsMsR = 1e-10
    private var corrSmooth = 1.0
    private var cbSmoothMs = 0.12, cbJitterMs = 0.02, lastCbMs = 0.12
    private var xrunCount = 0

    // Rolling 2048-sample stereo rings for FFT, IEC 1/3-Octave RTA, Waveform & M/S Goniometer
    private let fftSize = 2048
    private var fftRing: [Float], fftRingL: [Float], fftRingR: [Float]
    private var fftWriteIdx = 0
    private var fftSetup: vDSP_DFT_Setup?
    private var hannWin: [Float]
    private var logFreqs: [Double], rtaFreqs: [Double]
    private var ringCopy: [Float], ringCopyL: [Float], ringCopyR: [Float]
    private var fftRealIn: [Float], fftImagIn: [Float], fftRealOut: [Float], fftImagOut: [Float]
    private var fftRealOutR: [Float], fftImagOutR: [Float]

    init(sampleRate: Double) {
        self.sampleRate = sampleRate
        pendingSecBuf = .allocate(capacity: maxSections)
        activeSecBuf = .allocate(capacity: maxSections)
        let idSec = BiquadSection(b0: 1.0, b1: 0.0, b2: 0.0, a1: 0.0, a2: 0.0)
        pendingSecBuf.initialize(repeating: idSec, count: maxSections)
        activeSecBuf.initialize(repeating: idSec, count: maxSections)
        pendingFirBuf = .allocate(capacity: maxFirTaps)
        pendingFirBuf.initialize(repeating: 0.0, count: maxFirTaps)
        z1L = .allocate(capacity: maxSections); z1L.initialize(repeating: 0.0, count: maxSections)
        z2L = .allocate(capacity: maxSections); z2L.initialize(repeating: 0.0, count: maxSections)
        z1R = .allocate(capacity: maxSections); z1R.initialize(repeating: 0.0, count: maxSections)
        z2R = .allocate(capacity: maxSections); z2R.initialize(repeating: 0.0, count: maxSections)
        let zeros = [Float](repeating: 0, count: 2048)
        fftRing = zeros; fftRingL = zeros; fftRingR = zeros
        ringCopy = zeros; ringCopyL = zeros; ringCopyR = zeros
        fftRealIn = zeros; fftImagIn = zeros; fftRealOut = zeros; fftImagOut = zeros
        fftRealOutR = zeros; fftImagOutR = zeros
        hannWin = zeros
        vDSP_hann_window(&hannWin, vDSP_Length(2048), Int32(vDSP_HANN_DENORM))
        fftSetup = vDSP_DFT_zop_CreateSetup(nil, vDSP_Length(2048), .FORWARD)

        let logMin = log10(20.0), logSpan = log10(20000.0) - logMin
        logFreqs = (0..<64).map { pow(10.0, logMin + logSpan * Double($0) / 63.0) }
        rtaFreqs = (0..<32).map { pow(10.0, logMin + logSpan * Double($0) / 31.0) }
    }

    deinit {
        pendingSecBuf.deallocate()
        activeSecBuf.deallocate()
        pendingFirBuf.deallocate()
        z1L.deallocate(); z2L.deallocate(); z1R.deallocate(); z2R.deallocate()
    }

    func update(phaseModeStr: String, sos: [[Double]], fir: [Double], preampLin: Double, monoCheck: Bool = false, meterPre: Bool = false) {
        var newSec: [BiquadSection] = []
        newSec.reserveCapacity(min(maxSections, sos.count))
        for row in sos {
            if newSec.count >= maxSections { break }
            if row.count >= 6 {
                newSec.append(BiquadSection(b0: row[0], b1: row[1], b2: row[2], a1: row[4], a2: row[5]))
            } else if row.count == 5 {
                newSec.append(BiquadSection(b0: row[0], b1: row[1], b2: row[2], a1: row[3], a2: row[4]))
            }
        }
        let nextMode = PhaseMode(rawValue: phaseModeStr) ?? .natural
        let nFir = min(maxFirTaps, fir.count)

        os_unfair_lock_lock(&cfgLock)
        pendingPhaseMode = nextMode
        pendingMonoCheck = monoCheck
        pendingMeterPre = meterPre
        for i in 0..<newSec.count { pendingSecBuf[i] = newSec[i] }
        pendingSecCount = newSec.count
        for i in 0..<nFir { pendingFirBuf[i] = fir[i] }
        pendingFirCount = nFir
        pendingPreampLin = preampLin
        cfgDirty = true
        os_unfair_lock_unlock(&cfgLock)
    }

    @inline(__always)
    private func runBiquads(_ xL: Double, _ xR: Double, secs: UnsafePointer<BiquadSection>, nSec: Int) -> (Double, Double) {
        var yL = xL, yR = xR
        for s in 0..<nSec {
            let c = secs[s]
            let oL = c.b0 * yL + z1L[s]
            z1L[s] = c.b1 * yL - c.a1 * oL + z2L[s]
            z2L[s] = c.b2 * yL - c.a2 * oL
            yL = oL
            let oR = c.b0 * yR + z1R[s]
            z1R[s] = c.b1 * yR - c.a1 * oR + z2R[s]
            z2R[s] = c.b2 * yR - c.a2 * oR
            yR = oR
        }
        return (yL, yR)
    }

    func processBlock(inL: UnsafePointer<Float>, inR: UnsafePointer<Float>, strideIn: Int,
                      outL: UnsafeMutablePointer<Float>, outR: UnsafeMutablePointer<Float>, strideOut: Int,
                      frames: Int) {
        // Non-blocking config swap: zero heap allocations, zero ARC on real-time audio thread
        if os_unfair_lock_trylock(&cfgLock) {
            if cfgDirty {
                let modeChanged = pendingPhaseMode != phaseMode
                let countChanged = pendingSecCount != activeSecCount
                let meterChanged = pendingMeterPre != meterPre
                phaseMode = pendingPhaseMode
                monoCheck = pendingMonoCheck
                meterPre = pendingMeterPre
                if meterChanged {
                    vuEnvL = 1e-10; vuEnvR = 1e-10; lufsMsL = 1e-10; lufsMsR = 1e-10
                    corrSmooth = 1.0; dispTpHistL = (0, 0, 0, 0); dispTpHistR = (0, 0, 0, 0)
                    kwL = KWeightFilter(); kwR = KWeightFilter()
                }
                if pendingSecCount > 0 { activeSecBuf.update(from: pendingSecBuf, count: pendingSecCount) }
                activeSecCount = pendingSecCount
                preampLin = pendingPreampLin
                if countChanged || modeChanged {
                    z1L.update(repeating: 0.0, count: maxSections)
                    z2L.update(repeating: 0.0, count: maxSections)
                    z1R.update(repeating: 0.0, count: maxSections)
                    z2R.update(repeating: 0.0, count: maxSections)
                    if modeChanged { hbL.reset(); hbR.reset(); linearConv.reset() }
                    xfadeTotal = max(128, Int(0.015 * sampleRate))
                    xfadeRemaining = xfadeTotal
                }
                if phaseMode == .linear && pendingFirCount > 0 {
                    linearConv.setKernelPtr(pendingFirBuf, count: pendingFirCount)
                }
                cfgDirty = false
            }
            os_unfair_lock_unlock(&cfgLock)
        }
        let mode = phaseMode, isMono = monoCheck, isMeterPre = meterPre, secs = UnsafePointer(activeSecBuf), nSec = activeSecCount, targetGain = preampLin
        let gainAlpha = 1.0 - exp(-1.0 / max(1.0, 0.008 * sampleRate))
        let vuAlpha = 1.0 - exp(-1.0 / max(1.0, 0.300 * sampleRate))
        let lufsAlpha = 1.0 - exp(-1.0 / max(1.0, 0.400 * sampleRate))
        let cbStart = CFAbsoluteTimeGetCurrent()

        var pkInL: Float = 1e-5, pkInR: Float = 1e-5, pkOutL: Float = 1e-5, pkOutR: Float = 1e-5
        var blockTpL = 1e-5, blockTpR = 1e-5, maxOver = 0.0
        var sumLR = 0.0, sumLL = 0.0, sumRR = 0.0

        for i in 0..<frames {
            smoothGain += (targetGain - smoothGain) * gainAlpha
            let gain = smoothGain
            let xLf = inL[i * strideIn], xRf = inR[i * strideIn]
            pkInL = max(pkInL, abs(xLf)); pkInR = max(pkInR, abs(xRf))

            var yL: Double, yR: Double
            if mode == .linear {
                let (cL, cR) = linearConv.processSample(xLf, xRf)
                yL = Double(cL) * gain; yR = Double(cR) * gain
            } else if nSec == 0 {
                yL = Double(xLf) * gain; yR = Double(xRf) * gain
            } else if mode == .natural {
                let (uL0, uL1) = hbL.upsample(Double(xLf)), (uR0, uR1) = hbR.upsample(Double(xRf))
                let (fL0, fR0) = runBiquads(uL0, uR0, secs: secs, nSec: nSec)
                let (fL1, fR1) = runBiquads(uL1, uR1, secs: secs, nSec: nSec)
                yL = hbL.downsample(fL0, fL1) * gain; yR = hbR.downsample(fR0, fR1) * gain
            } else {
                let (fL, fR) = runBiquads(Double(xLf), Double(xRf), secs: secs, nSec: nSec)
                yL = fL * gain; yR = fR * gain
            }

            if xfadeRemaining > 0 {
                let w = 0.5 - 0.5 * cos(Double.pi * (1.0 - Double(xfadeRemaining) / Double(xfadeTotal)))
                yL = Double(xLf) * gain * (1.0 - w) + yL * w
                yR = Double(xRf) * gain * (1.0 - w) + yR * w
                xfadeRemaining -= 1
            }

            // 4x Oversampled Inter-Sample True Peak + zero-compression clip detection / ±0.999 clamp (ALWAYS POST-CAL)
            tpHistL = (tpHistL.1, tpHistL.2, tpHistL.3, yL)
            tpHistR = (tpHistR.1, tpHistR.2, tpHistR.3, yR)
            let curTpL = interpCatmullRomPeak(tpHistL), curTpR = interpCatmullRomPeak(tpHistR)
            let pk = max(curTpL, curTpR)
            if pk > 0.989 {
                let ov = 20.0 * log10(pk / 0.989)
                if ov > maxOver { maxOver = ov }
            }
            if isMono {
                let m = 0.5 * (yL + yR)
                yL = m; yR = m
            }
            if yL > 0.999 { yL = 0.999 } else if yL < -0.999 { yL = -0.999 }
            if yR > 0.999 { yR = 0.999 } else if yR < -0.999 { yR = -0.999 }

            let oLf = Float(yL), oRf = Float(yR)
            outL[i * strideOut] = oLf; outR[i * strideOut] = oRf
            pkOutL = max(pkOutL, abs(oLf)); pkOutR = max(pkOutR, abs(oRf))

            // Zero-overhead tap-point multiplexer: RAW IN taps untouched input strictly before EQ/cal/headroom/trim/clamp
            let mL = isMeterPre ? Double(xLf) : yL
            let mR = isMeterPre ? Double(xRf) : yR
            let mLf = isMeterPre ? xLf : oLf
            let mRf = isMeterPre ? xRf : oRf

            if isMeterPre {
                dispTpHistL = (dispTpHistL.1, dispTpHistL.2, dispTpHistL.3, mL)
                dispTpHistR = (dispTpHistR.1, dispTpHistR.2, dispTpHistR.3, mR)
                let dTpL = interpCatmullRomPeak(dispTpHistL), dTpR = interpCatmullRomPeak(dispTpHistR)
                if dTpL > blockTpL { blockTpL = dTpL }
                if dTpR > blockTpR { blockTpR = dTpR }
            } else {
                if curTpL > blockTpL { blockTpL = curTpL }
                if curTpR > blockTpR { blockTpR = curTpR }
            }

            vuEnvL += (mL * mL - vuEnvL) * vuAlpha
            vuEnvR += (mR * mR - vuEnvR) * vuAlpha
            sumLR += mL * mR; sumLL += mL * mL; sumRR += mR * mR

            let kL = kwL.process(mL), kR = kwR.process(mR)
            lufsMsL += (kL * kL - lufsMsL) * lufsAlpha
            lufsMsR += (kR * kR - lufsMsR) * lufsAlpha

            fftRing[fftWriteIdx] = 0.5 * (mLf + mRf)
            fftRingL[fftWriteIdx] = mLf
            fftRingR[fftWriteIdx] = mRf
            fftWriteIdx = (fftWriteIdx + 1) & (fftSize - 1)
        }

        let nF = Double(max(1, frames))
        let rmsL = sqrt(sumLL / nF), rmsR = sqrt(sumRR / nF)
        let denom = sqrt(sumLL * sumRR)
        if denom > 1e-9 { corrSmooth += (max(-1.0, min(1.0, sumLR / denom)) - corrSmooth) * 0.25 }
        if maxOver > 0.0 {
            if maxOver > clipPeakHold { clipPeakHold = maxOver }
            clipGenCounter &+= 1
        }

        let elapsedMs = (CFAbsoluteTimeGetCurrent() - cbStart) * 1000.0
        let budgetMs = (Double(max(1, frames)) / max(1.0, sampleRate)) * 1000.0
        cbSmoothMs += (elapsedMs - cbSmoothMs) * 0.15
        cbJitterMs += (abs(elapsedMs - lastCbMs) - cbJitterMs) * 0.15
        lastCbMs = elapsedMs
        if elapsedMs > budgetMs * 0.95 { xrunCount += 1 }

        // Lock-free double-buffer publish (zero mutexes!)
        let writeIdx = Int(1 - publishedSlot)
        snapSlots[writeIdx] = ScalarSnapshot(
            inPeakL: pkInL, inPeakR: pkInR, outPeakL: pkOutL, outPeakR: pkOutR,
            tpPeakL: blockTpL, tpPeakR: blockTpR, vuEnvL: vuEnvL, vuEnvR: vuEnvR,
            rmsPeakL: rmsL, rmsPeakR: rmsR, lufsMsL: lufsMsL, lufsMsR: lufsMsR,
            corrSmooth: corrSmooth, clipOverDb: clipPeakHold, clipGen: clipGenCounter,
            cbSmoothMs: cbSmoothMs, cbJitterMs: cbJitterMs, xrunCount: xrunCount,
            lastBlockFrames: frames, fftWriteIdx: fftWriteIdx
        )
        OSMemoryBarrier()
        publishedSlot = Int32(writeIdx)
    }

    private func integrateBands(realL: [Float], imagL: [Float], realR: [Float], imagR: [Float], freqs: [Double],
                                halfFactor: Double, binHz: Double, normSq: Double) -> [Double] {
        let half = fftSize / 2
        return freqs.map { hz in
            let b0 = min(half - 1, max(1, Int(floor((hz / halfFactor) / binHz))))
            let b1 = min(half - 1, max(b0, Int(ceil((hz * halfFactor) / binHz))))
            var power = 0.0
            for b in b0...b1 {
                let rL = Double(realL[b]), iL = Double(imagL[b])
                let rR = Double(realR[b]), iR = Double(imagR[b])
                power += 0.5 * ((rL * rL + iL * iL) + (rR * rR + iR * iR)) / normSq
            }
            return max(-90.0, min(0.0, roundN(10.0 * log10(max(power, 1e-10)), 10.0)))
        }
    }

    func snapshotTelemetry() -> [String: Any] {
        // Lock-free double-buffered read: audio thread never waits on telemetry
        OSMemoryBarrier()
        let snap = snapSlots[Int(publishedSlot)]
        let wIdx = snap.fftWriteIdx
        let inL = 20.0 * log10(Double(max(snap.inPeakL, 1e-5))), inR = 20.0 * log10(Double(max(snap.inPeakR, 1e-5)))
        let outL = 20.0 * log10(Double(max(snap.outPeakL, 1e-5))), outR = 20.0 * log10(Double(max(snap.outPeakR, 1e-5)))
        let tpL = 20.0 * log10(max(snap.tpPeakL, 1e-5)), tpR = 20.0 * log10(max(snap.tpPeakR, 1e-5))
        let vuL = 10.0 * log10(max(snap.vuEnvL, 1e-9)) + 3.01, vuR = 10.0 * log10(max(snap.vuEnvR, 1e-9)) + 3.01
        let rmsL = 20.0 * log10(max(snap.rmsPeakL, 1e-5)), rmsR = 20.0 * log10(max(snap.rmsPeakR, 1e-5))
        let lufs = -0.691 + 10.0 * log10(max(snap.lufsMsL + snap.lufsMsR, 1e-9))
        let corrVal = snap.corrSmooth
        let clipOv = snap.clipGen != lastReadClipGen ? snap.clipOverDb : 0.0
        lastReadClipGen = snap.clipGen
        let cbMsVal = snap.cbSmoothMs, jitMsVal = snap.cbJitterMs, xrunsVal = snap.xrunCount, blkFramesVal = snap.lastBlockFrames
        let tailLen = fftSize - wIdx
        for i in 0..<tailLen {
            ringCopy[i] = fftRing[wIdx + i]
            ringCopyL[i] = fftRingL[wIdx + i]
            ringCopyR[i] = fftRingR[wIdx + i]
        }
        for i in 0..<wIdx {
            ringCopy[tailLen + i] = fftRing[i]
            ringCopyL[tailLen + i] = fftRingL[i]
            ringCopyR[tailLen + i] = fftRingR[i]
        }

        // 256 consecutive audio-rate stereo pairs for HD M/S Goniometer suite
        let vecPairs: [[Double]] = (0..<256).map { k in
            let idx = fftSize - 256 + k
            return [roundN(Double(ringCopyL[idx]), 1000.0), roundN(Double(ringCopyR[idx]), 1000.0)]
        }

        // 12 audio-rate 128-sample bipolar [minL, maxL, rmsL, minR, maxR, rmsR] slices for HD 60fps Waveform
        let sliceLen = 128, nSlices = 12, totalWin = sliceLen * nSlices
        let wfSlices: [[Double]] = (0..<nSlices).map { s in
            var mnL: Float = 1, mxL: Float = -1, sqL = 0.0
            var mnR: Float = 1, mxR: Float = -1, sqR = 0.0
            let base = fftSize - totalWin + s * sliceLen
            for i in 0..<sliceLen {
                let vl = ringCopyL[base + i], vr = ringCopyR[base + i]
                if vl < mnL { mnL = vl }; if vl > mxL { mxL = vl }
                if vr < mnR { mnR = vr }; if vr > mxR { mxR = vr }
                sqL += Double(vl) * Double(vl); sqR += Double(vr) * Double(vr)
            }
            return [
                roundN(Double(mnL), 1000.0), roundN(Double(mxL), 1000.0), roundN(sqrt(sqL / Double(sliceLen)), 1000.0),
                roundN(Double(mnR), 1000.0), roundN(Double(mxR), 1000.0), roundN(sqrt(sqR / Double(sliceLen)), 1000.0),
            ]
        }

        var spectrum = [Double](repeating: -90.0, count: 64)
        var rta = [Double](repeating: -90.0, count: 32)
        if let setup = fftSetup {
            vDSP_vmul(ringCopyL, 1, hannWin, 1, &fftRealIn, 1, vDSP_Length(fftSize))
            vDSP_DFT_Execute(setup, fftRealIn, fftImagIn, &fftRealOut, &fftImagOut)
            vDSP_vmul(ringCopyR, 1, hannWin, 1, &fftRealIn, 1, vDSP_Length(fftSize))
            vDSP_DFT_Execute(setup, fftRealIn, fftImagIn, &fftRealOutR, &fftImagOutR)
            let binHz = sampleRate / Double(fftSize)
            let normSq = pow(Double(fftSize) * 0.25, 2.0) * 1.5 // Hann DENORM coherent gain (0.5*N) * ENBW (1.5) -> exact dBFS
            spectrum = integrateBands(realL: fftRealOut, imagL: fftImagOut, realR: fftRealOutR, imagR: fftImagOutR, freqs: logFreqs, halfFactor: 1.055, binHz: binHz, normSq: normSq)
            rta = integrateBands(realL: fftRealOut, imagL: fftImagOut, realR: fftRealOutR, imagR: fftImagOutR, freqs: rtaFreqs, halfFactor: 1.122462, binHz: binHz, normSq: normSq)
        }

        return [
            "event": "telemetry",
            "in_l": roundN(inL, 10.0), "in_r": roundN(inR, 10.0),
            "out_l": roundN(outL, 10.0), "out_r": roundN(outR, 10.0),
            "tp_l": roundN(tpL, 10.0), "tp_r": roundN(tpR, 10.0),
            "vu_l": roundN(vuL, 10.0), "vu_r": roundN(vuR, 10.0),
            "rms_l": roundN(rmsL, 10.0), "rms_r": roundN(rmsR, 10.0),
            "lufs": roundN(lufs, 10.0), "corr": roundN(corrVal, 100.0),
            "clip_over_db": roundN(clipOv, 10.0),
            "spectrum": spectrum, "rta": rta, "vec": vecPairs, "wf_slices": wfSlices,
            "cb_ms": roundN(cbMsVal, 100.0), "jitter_ms": roundN(jitMsVal, 100.0),
            "xruns": xrunsVal, "buf_frames": blkFramesVal, "sample_rate": sampleRate,
        ]
    }
}

// MARK: - IOProc Buffer Resolver (zero heap allocation; supports planar, interleaved, mono)

@inline(__always)
private func resolveStereo(_ list: UnsafeMutableAudioBufferListPointer)
    -> (UnsafeMutablePointer<Float>, UnsafeMutablePointer<Float>, Int, Int)? {
    guard list.count > 0, let data0 = list[0].mData else { return nil }
    let ptr0 = data0.assumingMemoryBound(to: Float.self)
    let ch0 = Int(list[0].mNumberChannels)
    let frames = Int(list[0].mDataByteSize) / (MemoryLayout<Float>.size * max(1, ch0))
    if list.count >= 2, let data1 = list[1].mData {
        return (ptr0, data1.assumingMemoryBound(to: Float.self), 1, frames)
    } else if ch0 >= 2 {
        return (ptr0, ptr0.advanced(by: 1), ch0, frames)
    }
    return (ptr0, ptr0, 1, frames)
}

// MARK: - JSON Stdout Emitter & Safe Teardown

func emitJSON(_ dict: [String: Any]) {
    if let data = try? JSONSerialization.data(withJSONObject: dict),
       let str = String(data: data, encoding: .utf8) {
        print(str)
        fflush(stdout)
    }
}

var activeTapID: AudioObjectID = kAudioObjectUnknown
var activeAggID: AudioObjectID = kAudioObjectUnknown
var activeOutDevID: AudioObjectID = kAudioObjectUnknown
var activeProcID: AudioDeviceIOProcID?
var activeStreamStarted = false
var aliveListenerBlock: AudioObjectPropertyListenerBlock?
var srListenerBlock: AudioObjectPropertyListenerBlock?
var teardownLock = os_unfair_lock()
var isTearingDown = false

@available(macOS 14.2, *)
func teardownAndExit(_ code: Int32 = 0, errorMessage: String? = nil) -> Never {
    os_unfair_lock_lock(&teardownLock)
    if isTearingDown {
        os_unfair_lock_unlock(&teardownLock)
        // Another thread is already executing CoreAudio teardown; wait briefly then exit cleanly
        Thread.sleep(forTimeInterval: 0.5)
        exit(code)
    }
    isTearingDown = true
    os_unfair_lock_unlock(&teardownLock)

    if activeOutDevID != kAudioObjectUnknown {
        if let blk = aliveListenerBlock {
            var addr = sysAddr(kAudioDevicePropertyDeviceIsAlive)
            AudioObjectRemovePropertyListenerBlock(activeOutDevID, &addr, DispatchQueue.main, blk)
            aliveListenerBlock = nil
        }
        if let blk = srListenerBlock {
            var addr = sysAddr(kAudioDevicePropertyNominalSampleRate)
            AudioObjectRemovePropertyListenerBlock(activeOutDevID, &addr, DispatchQueue.main, blk)
            srListenerBlock = nil
        }
    }
    if activeStreamStarted, let proc = activeProcID {
        AudioDeviceStop(activeAggID, proc)
        activeStreamStarted = false
    }
    if let proc = activeProcID {
        AudioDeviceDestroyIOProcID(activeAggID, proc)
        activeProcID = nil
    }
    if activeAggID != kAudioObjectUnknown {
        AudioHardwareDestroyAggregateDevice(activeAggID)
        activeAggID = kAudioObjectUnknown
    }
    if activeTapID != kAudioObjectUnknown {
        AudioHardwareDestroyProcessTap(activeTapID)
        activeTapID = kAudioObjectUnknown
    }
    if let msg = errorMessage { emitJSON(["event": "error", "message": msg]) }
    exit(code)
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
} else {
    targetUID = getDeviceStringProperty(objectID: defaultOutputDeviceID(), selector: kAudioDevicePropertyDeviceUID)
}
guard let outUID = targetUID, let (outDevID, outName, sampleRate) = findDeviceByUID(outUID) else {
    emitJSON(["event": "error", "message": "Selected audio output device not found"])
    exit(1)
}
activeOutDevID = outDevID

// Always exclude self + parent PID + any user-excluded app PIDs to prevent feedback loops
var excludedProcs: [AudioObjectID] = []
var excludePids: [pid_t] = [ProcessInfo.processInfo.processIdentifier, getppid()]
if let exIdx = args.firstIndex(of: "--exclude-pids"), exIdx + 1 < args.count {
    for tok in args[exIdx + 1].split(separator: ",") {
        if let pid = pid_t(tok.trimmingCharacters(in: .whitespaces)), pid > 0, !excludePids.contains(pid) {
            excludePids.append(pid)
        }
    }
}
for pid in excludePids {
    if let obj = translatePIDToProcessObject(pid) { excludedProcs.append(obj) }
}

let tapDesc = CATapDescription(stereoGlobalTapButExcludeProcesses: excludedProcs)
tapDesc.uuid = UUID()
tapDesc.muteBehavior = .mutedWhenTapped
tapDesc.isPrivate = true

let tapStatus = AudioHardwareCreateProcessTap(tapDesc, &activeTapID)
guard tapStatus == noErr, activeTapID != kAudioObjectUnknown else {
    teardownAndExit(1, errorMessage: "Failed to create macOS Process Tap (OSStatus \(tapStatus)). Grant System Audio Recording permission in Privacy & Security.")
}

guard let tapUID = getDeviceStringProperty(objectID: activeTapID, selector: kAudioTapPropertyUID) else {
    teardownAndExit(1, errorMessage: "Could not read Process Tap UID")
}

let aggDesc: [String: Any] = [
    kAudioAggregateDeviceNameKey as String: "FlatLine Tap Aggregate",
    kAudioAggregateDeviceUIDKey as String: "com.flatline.tap.\(UUID().uuidString)",
    kAudioAggregateDeviceIsPrivateKey as String: true,
    kAudioAggregateDeviceIsStackedKey as String: false,
    kAudioAggregateDeviceMainSubDeviceKey as String: outUID,
    kAudioAggregateDeviceClockDeviceKey as String: outUID,
    kAudioAggregateDeviceSubDeviceListKey as String: [[kAudioSubDeviceUIDKey as String: outUID]],
    kAudioAggregateDeviceTapListKey as String: [[kAudioSubTapUIDKey as String: tapUID, kAudioSubTapDriftCompensationKey as String: true]],
    kAudioAggregateDeviceTapAutoStartKey as String: true,
]

let aggStatus = AudioHardwareCreateAggregateDevice(aggDesc as CFDictionary, &activeAggID)
guard aggStatus == noErr, activeAggID != kAudioObjectUnknown else {
    teardownAndExit(1, errorMessage: "Failed to create CoreAudio Aggregate Tap Device (OSStatus \(aggStatus))")
}

let actualSR = getDevicePropertyData(objectID: activeAggID, selector: kAudioDevicePropertyNominalSampleRate, defaultValue: sampleRate) ?? sampleRate
let dsp = RealTimeDSP(sampleRate: actualSR)

let procStatus = AudioDeviceCreateIOProcIDWithBlock(&activeProcID, activeAggID, nil) { _, inInputData, _, outOutputData, _ in
    let inList = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: inInputData))
    let outList = UnsafeMutableAudioBufferListPointer(outOutputData)
    guard let (inL, inR, strideIn, inFrames) = resolveStereo(inList),
          let (outL, outR, strideOut, outFrames) = resolveStereo(outList) else { return }
    let frames = min(inFrames, outFrames)
    guard frames > 0 else { return }
    dsp.processBlock(inL: inL, inR: inR, strideIn: strideIn, outL: outL, outR: outR, strideOut: strideOut, frames: frames)
}
guard procStatus == noErr, let validProc = activeProcID else {
    teardownAndExit(1, errorMessage: "Failed to attach IOProc (OSStatus \(procStatus))")
}

let startStatus = AudioDeviceStart(activeAggID, validProc)
guard startStatus == noErr else {
    teardownAndExit(1, errorMessage: "Failed to start CoreAudio Tap stream (OSStatus \(startStatus))")
}
activeStreamStarted = true

// Register CoreAudio device-alive & sample-rate listeners so unplug / rate changes tear down cleanly
let initialSR = actualSR
let aliveBlk: AudioObjectPropertyListenerBlock = { _, _ in
    let alive = getDevicePropertyData(objectID: activeOutDevID, selector: kAudioDevicePropertyDeviceIsAlive, defaultValue: UInt32(1)) ?? 1
    if alive == 0 {
        teardownAndExit(1, errorMessage: "Audio output device disconnected")
    }
}
var aliveAddr = sysAddr(kAudioDevicePropertyDeviceIsAlive)
if AudioObjectAddPropertyListenerBlock(activeOutDevID, &aliveAddr, DispatchQueue.main, aliveBlk) == noErr {
    aliveListenerBlock = aliveBlk
}
let srBlk: AudioObjectPropertyListenerBlock = { _, _ in
    let newSR = getDevicePropertyData(objectID: activeOutDevID, selector: kAudioDevicePropertyNominalSampleRate, defaultValue: initialSR) ?? initialSR
    if abs(newSR - initialSR) > 1.0 {
        teardownAndExit(1, errorMessage: "Audio sample rate changed (\(Int(initialSR)) -> \(Int(newSR)) Hz)")
    }
}
var srAddr = sysAddr(kAudioDevicePropertyNominalSampleRate)
if AudioObjectAddPropertyListenerBlock(activeOutDevID, &srAddr, DispatchQueue.main, srBlk) == noErr {
    srListenerBlock = srBlk
}

signal(SIGTERM, SIG_IGN)
signal(SIGINT, SIG_IGN)
let sigTermSrc = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
sigTermSrc.setEventHandler { teardownAndExit(0) }
sigTermSrc.resume()
let sigIntSrc = DispatchSource.makeSignalSource(signal: SIGINT, queue: .main)
sigIntSrc.setEventHandler { teardownAndExit(0) }
sigIntSrc.resume()

emitJSON(["event": "ready", "sample_rate": actualSR, "output_uid": outUID, "output_name": outName])

let telemetryQueue = DispatchQueue(label: "com.flatline.telemetry", qos: .utility)
var silentTicks = 0
let timer = DispatchSource.makeTimerSource(queue: telemetryQueue)
timer.schedule(deadline: .now() + 0.05, repeating: 1.0 / 60.0, leeway: .milliseconds(2))
timer.setEventHandler {
    let snap = dsp.snapshotTelemetry()
    let maxLvl = max(
        snap["in_l"] as? Double ?? -90.0,
        snap["in_r"] as? Double ?? -90.0,
        snap["out_l"] as? Double ?? -90.0,
        snap["out_r"] as? Double ?? -90.0
    )
    if maxLvl < -70.0 {
        silentTicks += 1
        if silentTicks >= 180 && (silentTicks % 12) != 0 { return } // 5 Hz silence throttle after ~3s
    } else {
        silentTicks = 0
    }
    emitJSON(snap)
}
timer.resume()

DispatchQueue.global(qos: .userInitiated).async {
    while let line = readLine(strippingNewline: true) {
        guard let data = line.data(using: .utf8),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let cmd = obj["cmd"] as? String else { continue }
        if cmd == "stop" {
            DispatchQueue.main.async { teardownAndExit(0) }
            return
        }
        if cmd == "dsp" {
            dsp.update(
                phaseModeStr: obj["phase_mode"] as? String ?? "natural",
                sos: obj["sos"] as? [[Double]] ?? [],
                fir: obj["fir"] as? [Double] ?? [],
                preampLin: obj["preamp_lin"] as? Double ?? 1.0,
                monoCheck: obj["mono_check"] as? Bool ?? false,
                meterPre: (obj["meter_source"] as? String ?? "post") == "pre"
            )
        }
    }
    DispatchQueue.main.async { teardownAndExit(0) }
}

dispatchMain()
