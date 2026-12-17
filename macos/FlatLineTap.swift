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

// MARK: - 64-bit Cascaded Biquad DSP + Transparent Peak Limiter

struct BiquadSection {
    let b0: Double
    let b1: Double
    let b2: Double
    let a1: Double
    let a2: Double
}

final class RealTimeDSP: @unchecked Sendable {
    private var lock = os_unfair_lock()
    private var sections: [BiquadSection] = []
    private var z1L: [Double] = []
    private var z2L: [Double] = []
    private var z1R: [Double] = []
    private var z2R: [Double] = []
    private var preampLin: Double = 1.0
    private var limiterGain: Double = 1.0
    private var sampleRate: Double = 48000.0

    // Telemetry state
    private var inPeakL: Float = 1e-5
    private var inPeakR: Float = 1e-5
    private var outPeakL: Float = 1e-5
    private var outPeakR: Float = 1e-5
    private var limiterGrDb: Double = 0.0

    // Rolling 2048-sample mono ring for FFT
    private let fftSize = 2048
    private var fftRing: [Float]
    private var fftWriteIdx = 0
    private var fftSetup: vDSP_DFT_Setup?
    private var hannWin: [Float]
    private var logFreqs: [Double]

    init(sampleRate: Double) {
        self.sampleRate = sampleRate
        self.fftRing = [Float](repeating: 0, count: 2048)
        self.hannWin = [Float](repeating: 0, count: 2048)
        vDSP_hann_window(&self.hannWin, vDSP_Length(2048), Int32(vDSP_HANN_NORM))
        self.fftSetup = vDSP_DFT_zop_CreateSetup(nil, vDSP_Length(2048), .FORWARD)

        let logMin = log10(20.0)
        let logMax = log10(20000.0)
        self.logFreqs = (0..<64).map { i in
            pow(10.0, logMin + (logMax - logMin) * Double(i) / 63.0)
        }
    }

    func update(sos: [[Double]], preampLin: Double) {
        var newSec: [BiquadSection] = []
        newSec.reserveCapacity(sos.count)
        for row in sos {
            if row.count >= 6 {
                newSec.append(BiquadSection(b0: row[0], b1: row[1], b2: row[2], a1: row[4], a2: row[5]))
            } else if row.count == 5 {
                newSec.append(BiquadSection(b0: row[0], b1: row[1], b2: row[2], a1: row[3], a2: row[4]))
            }
        }

        os_unfair_lock_lock(&lock)
        let countChanged = newSec.count != sections.count
        sections = newSec
        self.preampLin = preampLin
        if countChanged {
            z1L = [Double](repeating: 0.0, count: newSec.count)
            z2L = [Double](repeating: 0.0, count: newSec.count)
            z1R = [Double](repeating: 0.0, count: newSec.count)
            z2R = [Double](repeating: 0.0, count: newSec.count)
        }
        os_unfair_lock_unlock(&lock)
    }

    func processBlock(inL: UnsafePointer<Float>, inR: UnsafePointer<Float>, strideIn: Int,
                      outL: UnsafeMutablePointer<Float>, outR: UnsafeMutablePointer<Float>, strideOut: Int,
                      frames: Int) {
        os_unfair_lock_lock(&lock)
        let secs = sections
        let nSec = secs.count
        let gain = preampLin
        var g = limiterGain
        let ceiling = 0.944 // -0.5 dBFS
        let atkCoeff = exp(-1.0 / max(1.0, sampleRate * 0.0003))
        let relCoeff = exp(-1.0 / max(1.0, sampleRate * 0.065))

        var pkInL: Float = 1e-5
        var pkInR: Float = 1e-5
        var pkOutL: Float = 1e-5
        var pkOutR: Float = 1e-5
        var minLimG: Double = 1.0

        for i in 0..<frames {
            let xLf = inL[i * strideIn]
            let xRf = inR[i * strideIn]
            let axL = abs(xLf)
            let axR = abs(xRf)
            if axL > pkInL { pkInL = axL }
            if axR > pkInR { pkInR = axR }

            var yL = Double(xLf)
            var yR = Double(xRf)

            // Direct Form II Transposed 64-bit cascaded biquads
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

            yL *= gain
            yR *= gain

            // Transparent stereo-linked brickwall peak limiter
            let pk = max(abs(yL), abs(yR))
            let targetG = pk > ceiling ? (ceiling / pk) : 1.0
            if targetG < g {
                g = targetG + atkCoeff * (g - targetG)
            } else {
                g = targetG + relCoeff * (g - targetG)
            }
            if g < minLimG { minLimG = g }
            yL *= g
            yR *= g

            // Final digital safety guard
            if yL > 0.994 { yL = 0.994 } else if yL < -0.994 { yL = -0.994 }
            if yR > 0.994 { yR = 0.994 } else if yR < -0.994 { yR = -0.994 }

            let oLf = Float(yL)
            let oRf = Float(yR)
            outL[i * strideOut] = oLf
            outR[i * strideOut] = oRf

            let aoL = abs(oLf)
            let aoR = abs(oRf)
            if aoL > pkOutL { pkOutL = aoL }
            if aoR > pkOutR { pkOutR = aoR }

            fftRing[fftWriteIdx] = 0.5 * (oLf + oRf)
            fftWriteIdx = (fftWriteIdx + 1) & (fftSize - 1)
        }

        limiterGain = g
        inPeakL = pkInL
        inPeakR = pkInR
        outPeakL = pkOutL
        outPeakR = pkOutR
        limiterGrDb = minLimG < 0.999 ? (20.0 * log10(max(minLimG, 1e-4))) : 0.0
        os_unfair_lock_unlock(&lock)
    }

    func snapshotTelemetry() -> [String: Any] {
        var ringCopy = [Float](repeating: 0, count: fftSize)
        os_unfair_lock_lock(&lock)
        let wIdx = fftWriteIdx
        let inL = 20.0 * log10(Double(max(inPeakL, 1e-5)))
        let inR = 20.0 * log10(Double(max(inPeakR, 1e-5)))
        let outL = 20.0 * log10(Double(max(outPeakL, 1e-5)))
        let outR = 20.0 * log10(Double(max(outPeakR, 1e-5)))
        let gr = limiterGrDb
        let tailLen = fftSize - wIdx
        for i in 0..<tailLen { ringCopy[i] = fftRing[wIdx + i] }
        for i in 0..<wIdx { ringCopy[tailLen + i] = fftRing[i] }
        os_unfair_lock_unlock(&lock)

        var spectrum = [Double](repeating: -90.0, count: 64)
        if let setup = fftSetup {
            var realIn = [Float](repeating: 0, count: fftSize)
            let imagIn = [Float](repeating: 0, count: fftSize)
            var realOut = [Float](repeating: 0, count: fftSize)
            var imagOut = [Float](repeating: 0, count: fftSize)
            vDSP_vmul(ringCopy, 1, hannWin, 1, &realIn, 1, vDSP_Length(fftSize))
            vDSP_DFT_Execute(setup, realIn, imagIn, &realOut, &imagOut)

            let half = fftSize / 2
            let binHz = sampleRate / Double(fftSize)
            let norm = Double(fftSize) * 0.5
            for (idx, hz) in logFreqs.enumerated() {
                let bin = min(half - 1, max(1, Int(round(hz / binHz))))
                let r = Double(realOut[bin])
                let im = Double(imagOut[bin])
                let mag = sqrt(r * r + im * im) / norm
                let db = 20.0 * log10(max(mag, 1e-5))
                spectrum[idx] = (db * 10.0).rounded() / 10.0
            }
        }

        return [
            "event": "telemetry",
            "in_l": (inL * 10.0).rounded() / 10.0,
            "in_r": (inR * 10.0).rounded() / 10.0,
            "out_l": (outL * 10.0).rounded() / 10.0,
            "out_r": (outR * 10.0).rounded() / 10.0,
            "gr_db": (gr * 10.0).rounded() / 10.0,
            "spectrum": spectrum,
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

// Exclude ourselves & parent Python/App process from the global system tap to prevent feedback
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

    // Resolve input stereo pointers & stride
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

    // Resolve output stereo pointers & stride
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

// Graceful termination on SIGINT/SIGTERM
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

// Telemetry emitter at 40 Hz
let timer = DispatchSource.makeTimerSource(queue: DispatchQueue.global(qos: .utility))
timer.schedule(deadline: .now() + 0.05, repeating: 0.025)
timer.setEventHandler {
    emitJSON(dsp.snapshotTelemetry())
}
timer.resume()

// Read live DSP coefficient updates from stdin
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
            let sos = obj["sos"] as? [[Double]] ?? []
            let preamp = obj["preamp_lin"] as? Double ?? 1.0
            dsp.update(sos: sos, preampLin: preamp)
        }
    }
    // EOF on stdin -> parent closed, exit cleanly
    DispatchQueue.main.async { cleanupAndExit(0) }
}

dispatchMain()
