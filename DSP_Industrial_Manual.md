# FlatLine Pro — Industrial DSP Technical & User Manual

> **Document Classification:** Technical Reference, System Architecture & Operator Manual  
> **System Under Documentation:** FlatLine Pro (`com.flatlinereference.studio`)  
> **Release Baseline:** `v1.3.20` (Bulletproof DSP Lifecycle, Live Stereo Correlation, Zero-Alloc 60/120Hz Metering & Proportional Bento Polish)  
> **Effective Date:** 2026-12-26

---

## Table of Contents

1. [Document Control & Revision History](#1-document-control--revision-history)
2. [System Overview & Architecture](#2-system-overview--architecture)
3. [Signal Flow & DSP Processing Engine](#3-signal-flow--dsp-processing-engine)
4. [Installation, Setup & Calibration](#4-installation-setup--calibration)
5. [User Interface & Control Reference](#5-user-interface--control-reference)
6. [API / CLI / Integration Reference](#6-api--cli--integration-reference)
7. [Troubleshooting & Diagnostics](#7-troubleshooting--diagnostics)
8. [Maintenance & Specifications](#8-maintenance--specifications)

---

## 1. Document Control & Revision History

### 1.1 Document Metadata

| Field | Value |
| --- | --- |
| **Document ID** | `FLR-MAN-DSP-001` |
| **Document Title** | FlatLine Pro — Industrial DSP Technical & User Manual |
| **System Name** | FlatLine Pro |
| **Bundle Identifier** | `com.flatlinereference.studio` |
| **Package Identifier** | `com.flatlinereference.studio.pkg` |
| **Software Version** | `1.3.20` (`CFBundleShortVersionString` / `CFBundleVersion`) |
| **Source Commit / Tag** | `v1.3.20` |
| **Target Platform** | macOS 14.2+ (`arm64-apple-macosx14.2`, Apple Silicon) + Chromium/WebKit Browser |
| **Release Date** | 2026-12-26 |
| **Repository** | `https://github.com/flatline-audio/flatline-reference` |
| **Authoring Format** | GitHub-Flavored Markdown with Mermaid Diagrams & KaTeX Equations (PDF-ready) |

### 1.2 Standards & Compliance Notes

FlatLine Pro implements and references the following acoustic, metering, and filter-design standards directly in code:

| Standard / Reference | Implementation Location | Notes / Exact Deviations |
| --- | --- | --- |
| **ITU-R BS.1770-4 (K-Weighting & Loudness)** | `macos/FlatLineTap.swift` (`struct KWeightFilter`), `static/dsp-web.js` (`WebAudioEngine.getLiveTelemetry`) | Native tap uses exact 48 kHz Stage 1 high-shelf and Stage 2 RLB high-pass biquad coefficients with 400 ms mean-square smoothing (`lufs = -0.691 + 10·log10(lufsMsL + lufsMsR)`). Note: coefficients are fixed for 48 kHz in `FlatLineTap`; Web Audio engine computes unweighted dual-channel RMS energy approximation (`-0.691 + 10·log10(msL + msR)` smoothed). |
| **ITU-R BS.1770-4 (4× Inter-Sample True Peak)** | `macos/FlatLineTap.swift` (`interpCatmullRomPeak`), `static/dsp-web.js` (`catmullRomMax`) | Implemented via 4-point Catmull-Rom cubic interpolation at fractional sample phases `t ∈ {0.25, 0.50, 0.75}` for zero-allocation real-time inter-sample peak detection. |
| **EBU R128 (Momentary Loudness)** | `macos/FlatLineTap.swift`, `static/app.js`, `static/strip-meters.js` | 400 ms integration window (`1 - exp(-1 / (0.400 * fs))`), configurable target baselines from `-23 LUFS` (Broadcast) to `-8 LUFS` (Ultra-Loud). |
| **ANSI C16.5 (Analog VU Ballistics)** | `macos/FlatLineTap.swift`, `static/app.js` (`vuToAngle`), `static/strip-meters.js` (`StereoVuCanvas`) | 300 ms exponential mean-square envelope (`1 - exp(-1 / (0.300 * fs))`), sine-calibrated `+3.01 dB` offset (`10·log10(vuEnv) + 3.01`), deflection `-38°` to `+38°` across `-20` to `+3 VU`. |
| **IEC 61260 (1/3-Octave Filter Bank / RTA)** | `macos/FlatLineTap.swift` (`integrateBands`), `static/dsp-web.js` | 32 log-spaced center frequencies from `20 Hz` to `20 kHz` using half-band factor `2^(1/6) ≈ 1.122462` over a 2048-point Hann-windowed FFT. |
| **Martin Vicanek Analog-Matched Biquads** | `dsp.py` (`_vicanek_bell_boost`), `static/dsp-web.js` (`vicanekBellBoost`) | Zero-cramping peaking boost matched to analog magnitude at DC, Nyquist, and center frequency; cuts are exact reciprocal pole-zero inversions. |
| **RBJ Audio EQ Cookbook** | `dsp.py` (`design_biquad_sos`), `static/dsp-web.js` (`designBiquadSections`) | Unified bilinear-transform formulas for Low Shelf, High Shelf, Low Cut (HPF), High Cut (LPF), Notch, Band-Pass, and Dual-Shelf Tilt. |
| **EqualizerAPO Parametric EQ Format** | `autoeq.py` (`parse_parametric_eq`), `server.py` (`export_apo`) | Interoperable `.txt` import/export supporting `PK`, `LSC`, `HSC`, `HPQ`, `LPQ`, `NO`, `BP` filter directives and `Preamp:` headers. |
| **macOS CoreAudio Process Tap Privacy** | `macos/FlatLineTap.swift`, `build_app.sh` (`Info.plist`) | Requires macOS 14.2+ `NSAudioCaptureUsageDescription` and `NSMicrophoneUsageDescription`; private tap excludes both tap PID and parent PID to guarantee feedback-loop immunity. |
| **Zero-Compression Mastering Guarantee** | `macos/FlatLineTap.swift`, `dsp.py`, `static/dsp-web.js` | **No hidden dynamics compressor or always-on brickwall limiter.** Signal exceeds `-0.1 dBFS` (`0.989`) → honest clip telemetry reported; hard DAC overflow safety clamp engages strictly at `±0.999`. |

### 1.3 Revision History

| Version | Date | Key Engineering Changes |
| --- | --- | --- |
| `v1.0.0` | 2026-12-17 | Initial native macOS studio release with AutoEq catalog, Pro-Q parametric EQ, Standalone Web Audio engine, and CoreAudio backend. |
| `v1.0.1–v1.0.6` | 2026-12-17 – 2026-12-18 | CoreAudio stability refinements, Direct Process Tap integration, EqualizerAPO import/export, and UI ergonomics. |
| `v1.1.0–v1.1.6` | 2026-12-18 – 2026-12-19 | Horizon edge-to-edge UI, Liquid Glass macOS vibrancy, multi-window chrome, and dynamic dark/light Dock icons. |
| `v1.2.0–v1.2.1` | 2026-12-19 | Expanded metering modules, Strip Window layout persistence, and preset management polish. |
| `v1.3.0–v1.3.4` | 2026-12-19 | Pink-compensated RGB waveform, smooth zoom, zero-flash resize, LUFS goniometer AGC, inline module chips, and flush auto-closing Strip menu. |
| `v1.3.5` | 2026-12-20 | FlatLine Pro HD 60fps Audio-Rate Waveform (8 shapes), Vertical dBTP/LUFS bars + threshold lines, 5 FFT styles, Option 01 Settings UI, Option B tray menu, unified dark profile dropdown. |
| `v1.3.6` | 2026-12-20 | 3 independent native windows (Main + Strip + Settings) with live `BroadcastChannel` sync & Direct Tap auto-physical output routing. |
| `v1.3.7` | 2026-12-20 | MacBook Camera Notch Dynamic Studio Island (`?view=notch`, 6 rotatable modules), draggable Settings window, Main Window toggle upgrades. |
| `v1.3.8` | 2026-12-22 | Zero gain-spike multi-window DSP lock (`VIEW_MODE === 'main'` authoritative), single-Space Strip window, 5 Goniometer modes, Modular Dock icon, Waveform quick dropdown, upgraded Notch Island width sliders & concave shoulders. |
| **`v1.3.9`** | **2026-12-22** | **~50% codebase refactor (18,530 → ~9,300 lines), 60fps / Vsync performance overhaul (60 Hz telemetry, offscreen caching, `seq` deduplication, GPU `scaleX` meters, hidden-window pause), 5 latent bug fixes, and drag-resizable Stereo Goniometer (`72–360 px`).** |

---

## 2. System Overview & Architecture

### 2.1 High-Level Purpose

**FlatLine Pro** is an uncompressed, 64-bit floating-point headphone calibration, reference headphone simulation, parametric EQ, and real-time metering suite for macOS (Apple Silicon) and modern web browsers. It solves three primary acoustic monitoring problems:

1. **Headphone Calibration (Flattening):** Applies AutoEq / custom EqualizerAPO correction profiles (`8,850+` indexed models plus user-imported `.txt` profiles) to neutralize transducer coloration.
2. **Target & Reference Simulation:** Shapes the flattened response to Harman, Warm Tilt, Bright Check, or the inverse measurement curve of another headphone (e.g., Shure SE215 → Audeze LCD-2) using adjustable Dry/Wet blending (`0–100%`).
3. **Surgical Mastering EQ & Uncompressed Monitoring:** Adds an interactive Pro-Q-style parametric EQ overlay (8 filter types, 3 phase engines, band solo, A/B compare, undo/redo) with **zero hidden compression**, decoupled static calibration headroom, and 14 real-time 60fps analysis modules.

### 2.2 Multi-Process System Architecture

```mermaid
flowchart TD
    subgraph NativeHost["macOS Native Host (FlatLineApp.swift)"]
        APP["FlatLineAppDelegate<br/>NSStatusItem · NSMenu · Dock Icon"]
        WIN_MAIN["Main Studio Window<br/>WKWebView (?view=main)<br/>TopEdgeTrackingView + NSVisualEffectView"]
        WIN_STRIP["Strip Metering Window<br/>WKWebView (?view=strip)<br/>Single Desktop Space · Always-on-Top opt."]
        WIN_SET["Settings Window<br/>WKWebView (?view=settings)<br/>6 Tabbed Configuration Panes"]
        WIN_NOTCH["Dynamic Studio Island<br/>Borderless NSPanel (?view=notch)<br/>MacBook Safe-Area Notch"]
        WIN_MENU["Floating Menu Panel<br/>Borderless NSPanel (WKWebView)<br/>Strip & Profile Popups"]
    end

    subgraph Backend["Python DSP & Control Backend (FastAPI / Uvicorn)"]
        API["server.py<br/>HTTP REST + /ws/telemetry (60 Hz)"]
        AUTOEQ["autoeq.py (AutoEqCatalog)<br/>INDEX.md + GitHub Fetch + Custom Profiles"]
        PRESETS["presets.py (PresetStore)<br/>presets.json Persistence"]
        DSP_PY["dsp.py<br/>Vicanek/RBJ/FIR Filter Builder"]
        TAP_MGR["NativeTapEngine<br/>Subprocess Supervisor + 2.5s Device Cache"]
        PA_ENG["SystemAudioEngine<br/>sounddevice / PortAudio 2D (N,2) Loopback"]
    end

    subgraph NativeTap["Real-Time CoreAudio Engine (FlatLineTap.swift)"]
        CATAP["CATapDescription<br/>Global Stereo Process Tap<br/>(Excludes Self + Parent PID)"]
        AGG["Private Aggregate Device<br/>Output Device + Drift-Compensated Tap"]
        RT_DSP["RealTimeDSP (64-bit)<br/>HalfBand2x · Biquad · LinearPhaseConvolver<br/>KWeightFilter · 4x True Peak · 2048 FFT"]
        TQ["Serial Telemetry Queue<br/>60 Hz JSON Emitter (2 ms leeway)"]
    end

    subgraph WebDSP["Standalone Browser Audio Engine (dsp-web.js)"]
        WA["WebAudioEngine (Web Audio API)<br/>IIRFilterNode Chain · AnalyserNodes<br/>Groove / Pink / White / Sweep / File"]
    end

    APP --> WIN_MAIN & WIN_STRIP & WIN_SET & WIN_NOTCH & WIN_MENU
    APP -- "Spawns uvicorn (port 8765 / 18765-18790)" --> API
    API --> AUTOEQ & PRESETS & DSP_PY & TAP_MGR & PA_ENG
    TAP_MGR -- "stdin JSON (dsp / stop)" --> RT_DSP
    TQ -- "stdout JSON (ready / telemetry / error)" --> TAP_MGR
    CATAP --> AGG --> RT_DSP --> TQ
    API <-- "HTTP REST + WS /ws/telemetry" --> WIN_MAIN
    API <-- "WS /ws/telemetry" --> WIN_STRIP & WIN_NOTCH
    WIN_MAIN --> WA
```

### 2.3 Multi-Window Synchronization Topology

To prevent stale secondary windows from sending uncalibrated `0 dB` headroom payloads to CoreAudio, **only `VIEW_MODE === 'main'` is authoritative for `POST /api/dsp/update`**. All other views communicate through `BroadcastChannel`, `localStorage`, and the native `flatlineWindow` bridge:

```mermaid
flowchart LR
    MAIN["Main Window<br/>(?view=main)<br/>AUTHORITATIVE DSP"]
    STRIP["Strip Window<br/>(?view=strip)"]
    SET["Settings Window<br/>(?view=settings)<br/>No WS / No rAF"]
    NOTCH["Notch Island<br/>(?view=notch)"]
    SWIFT["FlatLineAppDelegate<br/>(flatlineWindow bridge)"]
    PY["FastAPI Backend<br/>POST /api/dsp/update"]

    MAIN -- "Authoritative DSP sync" --> PY
    MAIN <-- "BroadcastChannel('flatline_sync_v1')<br/>dsp_sync / standalone_telemetry" --> STRIP
    MAIN <-- "BroadcastChannel('flatline_sync_v1')" --> NOTCH
    SET -- "localStorage write -> storage event" --> MAIN & STRIP & NOTCH
    MAIN & STRIP & SET & NOTCH <-- "flatlineWindow actions /<br/>window.__* callbacks" --> SWIFT
```

### 2.4 Hardware & Software Requirements

| Category | Requirement / Version | Purpose |
| --- | --- | --- |
| **Operating System** | macOS **14.2** (Sonoma) or newer | Required for `CATapDescription` / `AudioHardwareCreateProcessTap` (zero-driver Direct Tap). |
| **Processor Architecture** | Apple Silicon (`arm64`) | Target triple in `build_app.sh`: `arm64-apple-macosx14.2`. |
| **Audio Hardware** | Any CoreAudio stereo/mono output (built-in speakers, wired headphones, USB DAC, Bluetooth IEMs) | Output endpoint; `FlatLineTap` supports planar, interleaved, and mono buffer layouts. |
| **Optional Virtual Audio** | BlackHole 2ch (or Loopback / ZoomAudioDevice) | Only required when using **Manual / BlackHole** loopback mode instead of Direct Tap. |
| **Display (Notch Feature)** | MacBook Air M2/M3/M4 or MacBook Pro 14"/16" (`NSScreen.safeAreaInsets.top > 0`) | Dynamic Studio Island auto-hides cleanly on external/non-notch displays. |
| **Python Runtime** | Python 3.x virtual environment (`.venv/bin/python`) | Hosts FastAPI backend & SciPy/NumPy DSP engine. |
| **Python Dependencies** | `fastapi>=0.115.0`, `uvicorn>=0.30.0`, `numpy>=2.0.0`, `scipy>=1.14.0`, `sounddevice>=0.5.0`, `websockets>=13.0`, `httpx>=0.27.0` | Exact manifest from `requirements.txt`. |
| **Build Toolchain** | Swift compiler (`swiftc`) + macOS frameworks (`AppKit`, `WebKit`, `CoreAudio`, `Accelerate`, `Foundation`) + `sips`, `iconutil`, `codesign`, `pkgbuild`, `ditto` | Used by `build_app.sh` to compile binaries, generate `.icns`, sign, and package `.pkg`/`.zip`. |
| **Network Access** | Optional HTTPS to `raw.githubusercontent.com` | Only required when fetching uncached AutoEq `ParametricEQ.txt` profiles on first use. |

### 2.5 Repository & Runtime File Layout

| Path | Lines (`v1.3.9`) | Role |
| --- | ---: | --- |
| `dsp.py` | 580 | Filter design (Vicanek/RBJ/FIR), `build_chain_state()`, `SystemAudioEngine`, `NativeTapEngine` supervisor |
| `server.py` | 279 | FastAPI REST API, Pydantic models, EqualizerAPO export, 60 Hz shared-JSON `/ws/telemetry` |
| `autoeq.py` | 221 | `AutoEqCatalog`, `INDEX.md` parser, GitHub fetcher, local cache, EqualizerAPO `.txt` importer |
| `presets.py` | 101 | `PresetStore`, 3 factory `DEFAULT_PRESETS`, `presets.json` CRUD |
| `static/index.html` | 509 | Zero-FOUC outer shells for Main, Strip, Settings, Notch, Spotlight, and Help Tooltip |
| `static/app.js` | 2,298 | Synchronous DOM boot builder (`hydrateStaticDom()`), 45-key `PREFS` registry, event bindings, 60fps render loop |
| `static/dsp-web.js` | 529 | JS Vicanek/RBJ mirror math + `WebAudioEngine` standalone player & test-signal generator |
| `static/proq-canvas.js` | 532 | Interactive Pro-Q EQ canvas with offscreen grid/curve/phase caching & `rAF`-coalesced drag |
| `static/strip-meters.js` | 756 | `BaseMeterCanvas` + 8 analyzer/meter classes + 5-zone color engine + cached palette manager |
| `static/styles.css` | 1,627 | Consolidated v1.3.9 CSS with 6 themes, Liquid Glass, GPU `scaleX` meters, and responsive view rules |
| `macos/FlatLineApp.swift` | 1,113 | Multi-window WKWebView macOS host, Tray icon, Menus, Notch `NSPanel`, Floating Menu panels |
| `macos/FlatLineTap.swift` | 744 | Real-time 64-bit CoreAudio Process Tap binary, Accelerate vDSP FIR convolver, 60 Hz telemetry emitter |
| `macos/GenerateIcon.swift` | 119 | Procedural 1024×1024 Dark/Light squircle icon generator ("Stealth Reference" Option 6) |
| `build_app.sh` | 81 | Full `.app` bundle builder, ad-hoc code signer, `.pkg` and `.zip` packager |
| `publish_github.sh` | 20 | Git tag push + GitHub Release uploader (`gh release create`) |
| `start.sh` / `Launch_FlatLine.command` | 4 / 7 | Headless / clickable development launchers on `http://127.0.0.1:8765` |

**Runtime User Data Directory** (`FLATLINE_DATA_DIR`, defaulting to `~/Library/Application Support/FlatLineReference`):
- `presets.json` — User-saved calibration & EQ presets.
- `custom_profiles.json` — User-imported EqualizerAPO `.txt` headphone profiles.
- `autoeq_cache/<id>.json` — Locally cached profiles downloaded from AutoEq GitHub.

---

## 3. Signal Flow & DSP Processing Engine

### 3.1 End-to-End Signal Chain

```mermaid
flowchart LR
    IN["Audio Input<br/>(Stereo Float32/64)"]
    SPLIT["Pre-EQ Tap<br/>(Standalone FFT only)"]
    CHECK{"master_bypass?"}
    SOLO{"solo_active?"}
    BP["Band-Pass Audition<br/>Q = max(0.5, solo.q)"]

    subgraph EQ_STAGE["Combined SOS Filter Cascade (design_fs)"]
        direction LR
        SRC["Source Flattening<br/>gain_scale = +dry_wet"]
        SIM["Target / Sim Stage<br/>Sim: -dry_wet | Preset: +dry_wet"]
        CUS["Custom Pro-Q EQ<br/>gain_scale = 1.0"]
        SRC --> SIM --> CUS
    end

    subgraph PHASE["Phase Processing Engine"]
        direction TB
        NAT["Natural Analog (natural)<br/>2x HalfBand2x Up -> 64-bit Biquad -> Down"]
        ZER["Zero Latency (zero)<br/>1x 64-bit Vicanek/RBJ Biquad"]
        LIN["Linear Phase (linear)<br/>2049-tap Kaiser FIR<br/>4096-pt Overlap-Add FFT (hop=2048)"]
    end

    XFADE["15 ms Raised-Cosine Crossfade<br/>(on mode/section count change)"]
    GAIN["Gain Stage (8 ms smooth)<br/>preamp_db = headroom_db + output_gain_db"]
    TP["4x Catmull-Rom True Peak<br/>& Clip Detect (> 0.989 / -0.1 dBFS)"]
    CLAMP["DAC Safety Clamp<br/>±0.999 (Zero Compression)"]
    OUT["CoreAudio Output<br/>(Float32)"]
    MET["Parallel Metering<br/>300ms VU · 400ms K-Weighted LUFS<br/>Pearson Corr · 2048 FFT · 12×128 Wave"]

    IN --> SPLIT --> CHECK
    CHECK -- "Yes" --> XFADE
    CHECK -- "No" --> SOLO
    SOLO -- "Yes" --> BP --> PHASE
    SOLO -- "No" --> EQ_STAGE --> PHASE
    PHASE --> XFADE --> GAIN --> TP --> CLAMP --> OUT
    CLAMP --> MET
```

### 3.2 Filter Design Mathematics

All filter coefficients are identically implemented in Python (`dsp.py`) and JavaScript (`static/dsp-web.js`), verified to `< 1e-10` numerical parity.

**Global Input Clamping:**
- Center/corner frequency: $f_c = \mathrm{clip}(f,\ 10.0,\ 0.48 \cdot f_s)$
- Quality factor: $Q = \mathrm{clip}(q,\ 0.05,\ 30.0)$
- Angular frequency: $\omega_0 = \dfrac{2\pi f_c}{f_s}$, $\alpha = \dfrac{\sin(\omega_0)}{2Q}$
- Coefficient normalization (`_norm_sos` / `norm`): divides `[b0, b1, b2, a0, a1, a2]` by `a0` so $a_0 = 1.0$.

#### 3.2.1 Peaking / Bell (`bell`, `pk`, `peaking`) — Martin Vicanek Analog-Matched

For $|g_{\text{dB}}| < 10^{-5}$, returns identity SOS `[1, 0, 0, 1, 0, 0]`.

For boost ($g_{\text{dB}} > 0$):
- Linear gain: $G = 10^{g_{\text{dB}}/20}$, pole damping $q_p = \dfrac{1}{2 Q \sqrt{G}}$
- Denominator coefficients:
  $$a_2 = e^{-2 q_p \omega_0}, \qquad a_1 = -2 e^{-q_p \omega_0} \cdot \begin{cases} \cos\!\left(\omega_0\sqrt{1 - q_p^2}\right) & q_p \le 1 \\ \cosh\!\left(\omega_0\sqrt{q_p^2 - 1}\right) & q_p > 1 \end{cases}$$
- Analog Nyquist gain squared ($u_{\text{nyq}} = \pi / \omega_0$, $u_2 = (1 - u_{\text{nyq}}^2)^2$):
  $$g_{\text{nyq}}^2 = \frac{u_2 + \left(u_{\text{nyq}} \sqrt{G} / Q\right)^2}{u_2 + \left(u_{\text{nyq}} / (Q\sqrt{G})\right)^2}$$
- Basis terms: $\phi_1 = \sin^2(\omega_0 / 2)$, $\phi_0 = 1 - \phi_1$, $\phi_2 = 4\phi_0\phi_1$
- $A_0 = (1 + a_1 + a_2)^2$, $A_1 = (1 - a_1 + a_2)^2$, $A_2 = -4 a_2$
- $B_0 = A_0$, $B_1 = A_1 g_{\text{nyq}}^2$, $B_2 = \dfrac{G^2 (A_0\phi_0 + A_1\phi_1 + A_2\phi_2) - B_0\phi_0 - B_1\phi_1}{\phi_2}$
- Numerator coefficients ($W = \frac{1}{2}(\sqrt{B_0} + \sqrt{B_1})$):
  $$b_0 = \frac{1}{2}\left(W + \sqrt{W^2 + B_2}\right), \qquad b_1 = \frac{1}{2}\left(\sqrt{B_0} - \sqrt{B_1}\right), \qquad b_2 = -\frac{B_2}{4 b_0}$$

For cut ($g_{\text{dB}} < 0$), compute boost SOS for $-g_{\text{dB}}$ and apply exact reciprocal pole-zero inversion:
$$\text{SOS}_{\text{cut}} = \left[\frac{1}{b_0},\ \frac{a_1}{b_0},\ \frac{a_2}{b_0},\ 1,\ \frac{b_1}{b_0},\ \frac{b_2}{b_0}\right]$$

#### 3.2.2 Low Shelf & High Shelf (`low_shelf`, `lsc`, `high_shelf`, `hsc`) — Unified RBJ

Using sign parameter $s = -1$ (Low Shelf) or $s = +1$ (High Shelf), $A = 10^{g_{\text{dB}}/40}$, and $S_t = 2\sqrt{A}\,\alpha$:
- $b_0 = A\big[(A + 1) + s(A - 1)\cos\omega_0 + S_t\big]$
- $b_1 = -2sA\big[(A - 1) + s(A + 1)\cos\omega_0\big]$
- $b_2 = A\big[(A + 1) + s(A - 1)\cos\omega_0 - S_t\big]$
- $a_0 = (A + 1) - s(A - 1)\cos\omega_0 + S_t$
- $a_1 = 2s\big[(A - 1) - s(A + 1)\cos\omega_0\big]$
- $a_2 = (A + 1) - s(A - 1)\cos\omega_0 - S_t$

Normalized by $a_0$. Returns identity if $|g_{\text{dB}}| < 10^{-5}$.

#### 3.2.3 Low Cut / High Cut (`low_cut`, `hpf`, `highpass`, `high_cut`, `lpf`, `lowpass`)

Sign parameter $s = +1$ (Low Cut / HPF) or $s = -1$ (High Cut / LPF). Number of cascaded 2nd-order stages:
$$\text{stages} = \mathrm{clip}\!\left(\mathrm{round}\!\left(\frac{\text{slope}}{12}\right),\ 1,\ 4\right) \quad \text{(12, 24, 36, or 48 dB/oct)}$$
For stage index `idx`: $Q_{\text{idx}} = Q$ if `idx == 0`, else Butterworth $0.70710678$. With $c = 1 + s\cos\omega_0$ and $\alpha_{\text{idx}} = \sin\omega_0 / (2 Q_{\text{idx}})$:
$$[b_0, b_1, b_2, a_0, a_1, a_2] = \left[\frac{c}{2},\ -sc,\ \frac{c}{2},\ 1 + \alpha_{\text{idx}},\ -2\cos\omega_0,\ 1 - \alpha_{\text{idx}}\right]$$

#### 3.2.4 Notch, Band-Pass, and Tilt

- **Notch (`notch`):** `[1, -2*cos(w0), 1, 1 + alpha, -2*cos(w0), 1 - alpha]` normalized by `1 + alpha`.
- **Band-Pass (`band_pass`, `bandpass`):** `[alpha, 0, -alpha, 1 + alpha, -2*cos(w0), 1 - alpha]` normalized by `1 + alpha`.
- **Tilt (`tilt`):** Cascade of a Low Shelf at $-g_{\text{dB}}/2$ and a High Shelf at $+g_{\text{dB}}/2$, both with clamped $Q_t = \mathrm{clip}(Q, 0.35, 1.2)$.

#### 3.2.5 Built-In Target Presets (`TARGET_PRESETS`)

| `target_mode` | Filter Definitions |
| --- | --- |
| `flat` | `[]` (Pure 0 dB reference target) |
| `harman` | Low Shelf `105.0 Hz`, `+3.5 dB`, `Q=0.70` + High Shelf `10000.0 Hz`, `-1.5 dB`, `Q=0.70` |
| `warm` | Tilt `1000.0 Hz`, `-2.5 dB`, `Q=0.60` |
| `bright` | Tilt `1000.0 Hz`, `+2.0 dB`, `Q=0.60` |
| `simulate` | Compiles `sim_filters` with **`gain_scale = -dry_wet`** (inverts the simulated headphone's correction curve to impose its native acoustic signature). |

#### 3.2.6 Band Solo Audition Mode

When any enabled custom band has `solo: true` (and `custom_eq_enabled && !master_bypass`), the entire EQ cascade is replaced by a single Band-Pass filter centered at `solo_band.freq` with `Q = max(0.5, solo_band.q)` (`gain = 0.0 dB`). Smart Headroom is forced to `0.0 dB` during soloing.

### 3.3 The Three Phase Processing Engines

| Engine ID | Label | `design_fs` | Filtering Architecture | Linear/Minimum Phase |
| --- | --- | --- | --- | --- |
| `natural` | Natural Analog (2× · 96 kHz) | $2 f_s$ (96 kHz @ 48 kHz) | 15-tap Kaiser(7.8) half-band upsample → 64-bit DF-II-T biquad cascade at $2 f_s$ → 15-tap downsample | Minimum-phase, cramping-free |
| `zero` | Zero Latency (1× Vicanek) | $f_s$ (48 kHz) | 64-bit DF-II-T Vicanek/RBJ biquad cascade directly at base rate | Minimum-phase, lowest latency |
| `linear` | Linear Phase (2049-tap FIR) | $2 f_s$ (design mag) | 2049-tap symmetric FIR synthesized from analog-rate magnitude spectrum, convolved via 4096-pt overlap-add FFT | Zero phase (`0°` shift), pre-ringing present |

#### Half-Band 2× Oversampler (`_HALFBAND_15` / `HalfBand2x`)

15-tap Kaiser($\beta = 7.8$) symmetric half-band FIR filter, flat to `±0.003 dB` up to `20.5 kHz`. Exact coefficients in `macos/FlatLineTap.swift`:

```
h0 = -0.0001282135    h2 =  0.0073840540    h4 = -0.0526981069
h6 =  0.2954284955    h7 =  0.5000275416
```

Zero-value odd taps (`h1, h3, h5`) enable polyphase zero-allocation evaluation in `FlatLineTap.swift`:
- **Upsample:** `even = 2 * h7 * u3`, `odd = 2 * (h6*(u3+u4) + h4*(u2+u5) + h2*(u1+u6) + h0*(u0+u7))`
- **Downsample:** 16-sample circular ring indexed with `& 15`.
- In `dsp.py` (`SystemAudioEngine`), oversampling is vectorized across 2D `(frames, 2)` NumPy arrays using `scipy.signal.lfilter(..., axis=0, zi=...)` with `_up_zi`/`_dn_zi` shape `(14, 2)`.

#### Linear Phase FIR Synthesis (`synthesize_linear_phase_fir`) & Convolution (`LinearPhaseConvolver`)

1. Evaluate $|H(f)|$ of `sos_analog` on `fft_n = 4096` real-FFT bins (`np.fft.rfftfreq(4096, d=1/fs)`). Clamp DC bin: `mag[0] = mag[1]`.
2. Compute zero-phase impulse via `irfft(mag, n=4096)`, circularly shift by `num_taps // 2 = 1024`, truncate to `num_taps = 2049`.
3. Multiply by Kaiser($\beta = 7.5$) window (`np.kaiser(2049, 7.5)`).
4. In `FlatLineTap.swift`, `LinearPhaseConvolver` pre-transforms the kernel via `vDSP_DFT_zop_CreateSetup(..., 4096, .FORWARD)` and runs 4096-pt overlap-add stereo convolution with `hopN = 2048` using exclusively preallocated scratch buffers (zero heap allocation in the IOProc).

### 3.4 Gain Staging, Headroom & Zero-Compression Policy

**Core Principle:** FlatLine Pro imposes **zero always-on compression or limiting**. Gain staging uses static, decoupled calibration headroom plus honest clip detection.

#### Musical Peak Envelope (`_MUSIC_PEAK_ENV_DB`)

Log-frequency interpolated across 256 points (`PLOT_FREQS`, 20 Hz–20 kHz) from 11 breakpoints:

| Freq (Hz) | 20 | 35 | 60 | 250 | 600 | 1,500 | 3,500 | 6,000 | 9,000 | 14,000 | 20,000 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Envelope (dB) | -3.5 | -1.0 | 0.0 | 0.0 | -1.5 | -3.5 | -6.5 | -9.0 | -11.5 | -14.5 | -18.0 |

#### Headroom Modes (`loudness_mode`)

| Mode (`loudness_mode`) | Legacy Alias | Exact Formula | Clamp / Behavior |
| --- | --- | --- | --- |
| `smart` (default) | `loud` | $\text{eff} = \max\big(\text{cal\_db} + \text{MUSIC\_PEAK\_ENV\_DB}\big)$; if $\text{eff} > 0.05$: $-(\text{eff} + 0.4)$ | Clamped `[-8.5, 0.0] dB`. **Decoupled:** Custom Pro-Q EQ bands never affect `headroom_db`. Returns `0.0 dB` when `cal_sos` empty or solo active. |
| `safe` | — | If `peak_boost > 0.05`: $-( \text{peak\_boost} + 0.3 )$ | Worst-case protection across both calibration + custom EQ (`total_sos`). |
| `manual` | `off` | `0.0 dB` | No automatic attenuation; user controls `output_gain_db` manually. |

- **Total Preamp:** `preamp_db = headroom_db + output_gain_db` where `output_gain_db` is clamped `[-24.0, +12.0] dB` in backend (`[-12, +12] dB` on UI sliders).
- **Gain Smoothing (`FlatLineTap`):** $\alpha_{\text{gain}} = 1 - e^{-1 / \max(1,\ 0.008 f_s)}$ (`8 ms` time constant).
- **Click-Free Crossfade (`FlatLineTap`):** `15 ms` raised-cosine window `w = 0.5 - 0.5 * cos(π * t)` over `xfadeTotal = max(128, int(0.015 * fs))` whenever filter section count or phase mode changes. In `WebAudioEngine`, `15 ms` linear gain ramp crossfade with `45 ms` deferred disconnect.
- **Clip Detection & DAC Safety Clamp:**
  - Clip threshold: `pk > 0.989` (`≈ -0.096 dBFS` / `-0.1 dBFS` nominal). Over-amount: `20 * log10(pk / 0.989)` dB.
  - Hard safety clamp strictly to `[-0.999, +0.999]` (prevents integer DAC wrap-around without dynamic compression).

### 3.5 Real-Time Metering, FFT & Telemetry Specifications

#### 4× Inter-Sample True Peak (`interpCatmullRomPeak` / `catmullRomMax`)
Given 4 consecutive samples $(p_0, p_1, p_2, p_3)$:
$$a = -0.5 p_0 + 1.5 p_1 - 1.5 p_2 + 0.5 p_3, \quad b = p_0 - 2.5 p_1 + 2.0 p_2 - 0.5 p_3, \quad c = -0.5 p_0 + 0.5 p_2$$
$$\text{TP} = \max\!\left(|p_1|, |p_2|, \max_{t \in \{0.25, 0.5, 0.75\}} \big|((a t + b) t + c) t + p_1\big|\right)$$

#### ITU-R BS.1770-4 K-Weighting (`KWeightFilter`, 48 kHz standard)
- **Stage 1 (High-Shelf):** $b = [1.53512485958697,\ -2.69169618940638,\ 1.19839281085285]$, $a_1 = -1.69065929318241$, $a_2 = 0.73248077421585$
- **Stage 2 (RLB High-Pass):** $b = [1.0,\ -2.0,\ 1.0]$, $a_1 = -1.99004745483398$, $a_2 = 0.99007225036621$
- **Momentary LUFS:** $\alpha_{\text{lufs}} = 1 - e^{-1 / (0.400 f_s)}$, $\text{LUFS} = -0.691 + 10\log_{10}(\max(ms_L + ms_R,\ 10^{-9}))$

#### Analog VU, RMS, Correlation & Telemetry Framing (`FlatLineTap.swift`)
- **Analog VU:** $\alpha_{\text{vu}} = 1 - e^{-1 / (0.300 f_s)}$, $\text{VU}_{\text{dB}} = 10\log_{10}(\max(env,\ 10^{-9})) + 3.01$
- **Pearson Correlation:** $\rho_{\text{inst}} = \dfrac{\sum L R}{\sqrt{\sum L^2 \cdot \sum R^2}}$ (when denominator $> 10^{-9}$), smoothed with factor `0.25`.
- **2048-pt Hann FFT (`vDSP_HANN_NORM`):** Coherent gain compensation `normSq = (2048 * 0.25)^2`.
  - **64-band log spectrum:** `20 Hz–20 kHz`, half-band factor `1.055`, clamped `[-90.0, 0.0] dB`.
  - **32-band IEC 61260 RTA:** `20 Hz–20 kHz`, half-band factor `1.122462` ($2^{1/6}$), clamped `[-90.0, 0.0] dB`.
- **M/S Goniometer Pairs (`vec`):** 32 stereo `[L, R]` pairs decimated (`step = 8`) from the most recent `256` samples.
- **HD Waveform Slices (`wf_slices`):** 12 audio-rate slices × 128 samples (`1,536` samples = `32 ms` @ 48 kHz), each `[minL, maxL, rmsL, minR, maxR, rmsR]` rounded to `0.001`.
- **Lock-Free Real-Time Audio→UI Pipeline (`v1.3.15`):** `FlatLineTap.swift` replaces blocking `os_unfair_lock_lock` inside `processBlock` with a non-blocking `os_unfair_lock_trylock(&cfgLock)` config mailbox and double-buffered `ScalarSnapshot` (`OSMemoryBarrier()`), while `dsp.py` (`SystemAudioEngine`) swaps DSP parameters via an atomic immutable tuple `_active_cfg`. Zero mutex stalls or XRuns occur during heavy EQ drags.
- **Zero-Latency Silence Throttle & `12 Hz` Numeric Readout Throttle (`v1.3.15`):** When output remains `< -70 dBFS` for 180 consecutive ticks (~3 s), `FlatLineTap` drops telemetry from `60 Hz → 5 Hz` and wakes in `< 16 ms` on the first audio sample. On the UI side, numeric text labels (`LUFS`, `dBTP`, `PLR`, `CORR`, `LAT`, `LOAD`, `IN/OUT dB`) throttle to `~12 Hz` (`85 ms`) while all bars, needles, and canvases stay at native `60/120 Hz` (DPR capped at `1.5×`, redundant CSS `backdrop-filter` disabled on native `NSVisualEffectView` windows).
- **Preallocated Typed-Array Rings & Background Space Ingestion (`v1.3.15` & `v1.3.17`):** `WaveformCanvas` uses a `16,384`-sample flat typed-array ring (`Float64Array`/`Float32Array`/`Uint8Array`) and `SpectrogramCanvas` uses a `1,024`-frame raw dB typed-array ring (`Float32Array` + `Float64Array`). Both continue lightweight data-only `ingest()` when `document.hidden` (zero GPU draw while on other Desktop Spaces) and recolor 100% of visible history in one frame with zero split seam.
- **Mono Check Summing (`v1.3.13`):** Zero-allocation `(L + R) * 0.5` mono fold-down is supported identically across `FlatLineTap.swift`, `dsp.py`, and `static/dsp-web.js` (`⌃⌥M`).

### 3.6 Buffer Sizes, Sample Rates & Latency Formulas

| Engine / Mode | Base Sample Rate | Internal Rate | Buffer / Hop Size | Latency Formula / Reported Value |
| --- | --- | --- | --- | --- |
| **Direct Tap — `zero`** | Device native (typ. `48 kHz`) | $1\times f_s$ | CoreAudio IOProc (typ. `128–256`) | Reported status: **`2.2 ms`**; HUD formula: `bufMs` |
| **Direct Tap — `natural`** | Device native (`48 kHz`) | $2\times f_s$ (`96 kHz`) | CoreAudio IOProc + 15-tap HalfBand2x | Reported status: **`2.7 ms`**; HUD formula: `bufMs + 0.5 ms` |
| **Direct Tap — `linear`** | Device native (`48 kHz`) | $1\times f_s$ (FIR @ $2f_s$ design) | 2049-tap FIR / 4096-pt FFT, `hopN = 2048` | Reported status: **`21.3 ms`**; HUD formula: `bufMs + (1024 / fs) * 1000` (plus overlap-add block fill) |
| **Manual / BlackHole (`SystemAudioEngine`)** | `out_dev.default_samplerate` | `natural`/`linear`: $2\times$; `zero`: $1\times$ | `block_size` clipped `[64, 2048]`, default `256` | `(block_size / fs) * 1000 ms` (`5.33 ms` @ 256 / 48 kHz) |
| **Standalone (`WebAudioEngine`)** | Browser `AudioContext` (typ. `48 kHz`) | $1\times f_s$ | `fftSize = 2048` (spec), `1024` (L/R time), `bufFrames = 128` | `latencyHint: 'interactive'` |

*Note on XRun Detection (`FlatLineTap`):* Increments `xruns` whenever `elapsedMs > budgetMs * 0.95`, where `budgetMs = (frames / sampleRate) * 1000`.

### 3.7 Standalone `WebAudioEngine` Built-In Sources

- `groove`: 4-chord progression (`Cmaj9 – Am7 – Fmaj9 – G6`, `240 ms`/step), sine kick sweep (`135 → 42 Hz`), stereo-panned saw/triangle pads (`pans = [0, -0.48, 0.48, -0.28, 0.34]`), and 6.5 kHz high-passed noise hi-hats.
- `pink`: 4-second stereo Paul Kellet 7-state pink noise loop (`* 0.045`).
- `white`: 4-second stereo uniform white noise loop (`* 0.18`).
- `sweep`: Continuous `22 Hz → 18,500 Hz` exponential sine sweep (`6.0 s` ramp, `6.2 s` period, gain `0.22`).
- `file`: Browser-decoded local audio file (`FLAC`, `WAV`, `MP3`, `M4A`, etc.) with looping & seek (`0–1000` slider).

---

## 4. Installation, Setup & Calibration

### 4.1 Deployment Options

#### Option A — Prebuilt macOS Installer (Recommended)
1. Download `FlatLine-Reference-v1.3.9.pkg` (or `.zip`) from the GitHub Release page.
2. Run the `.pkg` installer to deploy `FlatLine Pro.app` into `/Applications/`.
3. Launch **FlatLine Pro** from Applications or Spotlight. Because the app is ad-hoc signed (`codesign --force --deep --sign -`), if Gatekeeper prompts on first launch, right-click → **Open** (or allow under **System Settings → Privacy & Security**).

#### Option B — Build from Source (`build_app.sh`)
```bash
git clone https://github.com/flatline-audio/flatline-reference.git
cd flatline-reference
python3 -m venv .venv
./.venv/bin/pip install -r requirements.txt
./build_app.sh 1.3.9
```
`build_app.sh` executes:
1. Generates `assets/icon.png` and `assets/icon-light.png` via `GenerateIcon.swift` (if missing) and compiles `AppIcon.icns` / `AppIconLight.icns` using `sips` + `iconutil`.
2. Compiles `FlatLineTap` and `FlatLineApp` with `swiftc -O -target arm64-apple-macosx14.2`.
3. Assembles `build/FlatLine Reference.app`, bundles Python sources + `static/` + `data/INDEX.md` + `.venv`, writes `Info.plist`.
4. Ad-hoc signs the bundle, creates `releases/FlatLine-Reference-v1.3.9.pkg` (`pkgbuild`) and `.zip` (`ditto`), and copies the bundle into `/Applications/FlatLine Reference.app`.

#### Option C — Development / Browser Mode
- Headless server: `./start.sh` (binds `uvicorn server:app --host 127.0.0.1 --port 8765`).
- Clickable launcher: `./Launch_FlatLine.command` (clears port `8765`, opens default browser after `1.2 s`, runs `uvicorn`).

### 4.2 Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `FLATLINE_DATA_DIR` | `~/Library/Application Support/FlatLineReference` | Overrides storage directory for `presets.json`, `custom_profiles.json`, and `autoeq_cache/`. |
| `FLATLINE_TAP_BIN` | `<repo>/build/FlatLineTap` (or `<App>/Contents/MacOS/FlatLineTap` set by `FlatLineApp`) | Path to compiled `FlatLineTap` binary. |
| `FLATLINE_APP_VERSION` | `"1.0.0"` (set from `CFBundleShortVersionString` by `FlatLineApp`) | Reported by `GET /api/health` and displayed in **Settings → Shortcuts & About**. |
| `PYTHONUNBUFFERED` | `"1"` (set by `FlatLineApp`) | Ensures immediate stdout/stderr flushing. |

### 4.3 Audio Interface Setup

#### Direct CoreAudio Process Tap (Zero-Driver Default, macOS 14.2+)
1. Switch the bottom dock engine selector to **System macOS**.
2. Leave **Capture Mode** set to **Direct Tap**.
3. Select your physical headphones, IEMs, USB DAC, or speakers in the **Output Audio Interface** dropdown (`#sys-tap-out-select`). Virtual loopback devices are automatically sorted last.
4. Click **Start DSP** (`#sys-toggle-btn`).
5. On first run, grant **System Audio Recording** permission under **System Settings → Privacy & Security → Screen & System Audio Recording** and restart FlatLine Reference if prompted.
6. *macOS Sound Settings stay untouched:* `FlatLineTap` creates a private drift-compensated aggregate device containing your chosen output plus a global tap excluding both its own PID and its parent PID.

#### Manual / BlackHole Loopback Mode (Optional Fallback)
1. Install **BlackHole 2ch** (`brew install blackhole-2ch` or vendor installer).
2. Set macOS System Output to **BlackHole 2ch** (or a Multi-Output device if desired).
3. In FlatLine Reference, switch **Capture Mode** to **Manual / BlackHole**, choose `IN: BlackHole 2ch` (`#sys-in-select`) and your physical `OUT:` interface (`#sys-out-select`), and click **Start DSP**.

### 4.4 Initial Calibration Workflow

1. **Select Source Headphone:** Click the Source pill (`#island-source-btn` or press `⌘K`), search `8,850+` AutoEq models (e.g., `Shure SE215`, `Sennheiser HD 600`, `Moondrop NiceBuds`), or click **Import (.txt)** (`#import-profile-btn`) to upload an EqualizerAPO profile.
2. **Verify Flattening:** Ensure **Cal** (`#cal-toggle`) is lit and **Mix** (`#drywet-slider`) is at `100%`. Toggle **ACTIVE / BYPASS** (`B`) to audition before/after.
3. **Optional Target / Simulation:** Open Target (`#island-target-btn`) to choose `Flat Reference (0 dB)`, `Harman Target`, `Warm Tilt`, `Bright Check`, or switch to **Simulate** to audition another headphone model.
4. **Select Phase Engine:** Default is **Natural Analog (2× · 96 kHz)** for zero high-frequency cramping and minimal latency (`2.7 ms`). Switch to **Zero Latency** for live instrument tracking or **Linear Phase** for surgical mastering checks.
5. **Confirm Headroom:** Default **Smart Musical** protects calibration peaks without ducking custom EQ boosts. Watch `#headroom-val` on the dock and `#clip-fix-btn` for any inter-sample overs above `-0.1 dBFS`.
6. **Save Preset:** Click **Save** (`#quick-save-btn`) to store your headphone, target, Dry/Wet, headroom mode, and custom EQ bands to `presets.json`.

---

## 5. User Interface & Control Reference

### 5.1 Multi-Window Architecture

| URL Query View | Native Container | Purpose | Telemetry / Loop Behavior |
| --- | --- | --- | --- |
| `?view=main` | `NSWindow` (`1380×860`, min `780×560`) | Full calibration studio, Pro-Q EQ canvas, dock, Spotlight | **Authoritative DSP**, WS + 60fps `rAF` + 6s hot-plug monitor (pauses when hidden) |
| `?view=strip` | `NSWindow` (`min 460×68`, `max height 720`, single Space) | **Adaptive Metering Window** (Strip `≤180 px` ↔ Full Workstation `>180 px`) | WS + 60fps `rAF` (background ring `ingest()` on other Spaces), reads `BroadcastChannel` standalone telemetry |
| `?view=settings` | `NSWindow` (`780×580`, min `640×460`, max `1040×820`) | Draggable 6-tab configuration window (destroyed on close) | **Zero WS / Zero `rAF` / Zero hot-plug polling**; writes `localStorage` |
| `?view=notch` | Borderless `NSPanel` (`NotchHoverContainerView`, all Spaces) | MacBook camera-notch **Dynamic Studio Island** | WS + 60fps `rAF` (pauses in collapsed `Stealth`; skips meter canvas in `Now Playing Only`) |
| Menu Bar Popover | Borderless `NSPanel` (`304×382`, SF Pro Text) | Quick tray controls + Profile/Preset switcher | Zero polling; synced live via `syncTray` & `⌃⌥B`/`⌃⌥M`/`⌃⌥A` Carbon hotkeys |

*Single-Instance Launch Guard (`v1.3.15`):* Launching a second copy checks `NSRunningApplication.runningApplications(withBundleIdentifier:)` and activates the existing instance instead of colliding over CoreAudio or local ports.

### 5.2 Main Studio, Calibration & EQ Controls

| Control / Element ID | State Key | Default | Range / Options | Unit | Function |
| --- | --- | --- | --- | --- | --- |
| `#master-bypass-btn` | `masterBypass` | `false` | `true` / `false` | bool | Global ACTIVE / BYPASS toggle (`B`). |
| `#cal-toggle` | `calibrationEnabled` | `true` | `true` / `false` | bool | Enables/bypasses Source flattening + Target/Sim stage independently of custom EQ. |
| `#eq-toggle` | `customEqEnabled` | `true` | `true` / `false` | bool | Enables/bypasses custom Pro-Q Parametric EQ bands. |
| `#drywet-slider` | `dryWet` | `100` | `0–100` (step `1`) | `%` | Blends calibration/simulation strength (`0%` native → `100%` full curve). |
| `#trim-slider` | `outputGainDb` | `0.0` | `-12.0` to `+12.0` (step `0.1`; backend `-24..+12`) | `dB` | Uncompressed post-headroom output trim. |
| `#settings-phase-select` | `phaseMode` | `'natural'` | `natural`, `zero`, `linear` | enum | Selects 2× Analog, 1× Zero Latency, or 2049-tap Linear Phase FIR. |
| `#loudness-mode-select` | `loudnessMode` | `'smart'` | `smart`, `safe`, `manual` | enum | Headroom strategy (see Section 3.4). |
| `#settings-capture-select` | `systemCaptureMode` | `'tap'` | `tap`, `manual` | enum | Direct CoreAudio Tap vs BlackHole/PortAudio manual routing. |
| `#target-mode-grid` | `targetMode` | `'flat'` | `flat`, `harman`, `warm`, `bright`, `simulate` | enum | Selects tonal target preset or inverse headphone simulation. |
| `#mode-standalone` / `#mode-system` | `engineMode` | `'standalone'` | `standalone`, `system` | enum | Switches between Web Audio player and CoreAudio system processing. |
| `#settings-scale-select` | `dbRange` | `18` | `12`, `18`, `24` | `±dB` | Vertical zoom range of `ProQCanvas`. |
| `#settings-fft-switch` | `layers.spectrum` | `true` | `true` / `false` | bool | Toggles live FFT spectrum overlay behind EQ curves. |
| `#settings-peak-switch` | `layers.peakHold` | `true` | `true` / `false` | bool | Toggles peak-hold envelope trace (`1100 ms` hold, `4.8 dB/s` decay). |
| `#settings-fft-speed` | `fftSpeed` | `'normal'` | `slow`, `normal`, `fast` | enum | Spectrum smoothing (`slow`: 0.11/0.04, `normal`: 0.36/0.14, `fast`: 0.78/0.36). |
| `#settings-phase-overlay-switch` | `phaseOverlayEnabled` | `false` | `true` / `false` | bool | Renders live `-180°` to `+180°` phase shift curve (cached by `_dspRev`). |
| `#settings-slope-switch` / `#settings-slope-select` | `tonalSlopeEnabled` / `tonalSlopeDbOct` | `false` / `-4.5` | `-3`, `-4.5`, `0` | `dB/oct` | Overlays mastering tonal-balance tilt reference guide. |
| `#eq-undo-btn` / `#eq-redo-btn` | `eqUndoStack` / `eqRedoStack` | `[]` | History stack | — | Undo/Redo custom EQ band edits (`⌘Z` / `⌘⇧Z`). |
| `#eq-ab-btn` | `abActive` | `'A'` | `'A'`, `'B'` | slot | Instant A/B comparison of two independent custom EQ band sets (`⌃⌥A`). |
| `#delta-target-select` | `deltaTargetMode` | `'off'` | `off`, `pink_master`, `modern_pop`, `edm_club`, `acoustic` | enum | **Click-to-Fix Reference Delta EQ:** overlays reference balance curve & clickable correction hotspot badges on `ProQCanvas`. |
| `#settings-eco-mode-switch` | `ecoMode` | `false` | `true` / `false` | bool | Low-Power / Eco Mode (`30 fps`, `15 Hz` idle notch, blur off; 64-bit DSP untouched). |
| `#settings-autoswitch-switch` | `autoSwitchDevice` | `true` | `true` / `false` | bool | Restores bound profile/target/phase per CoreAudio output UID and auto-follows `FlatLineTap`. |
| `#settings-excluded-apps-list` | `excludedApps` | `[]` | Running app PIDs | list | **Per-App Direct Tap Bypass** via `CATapDescription` (`--exclude-pids`). |
| Menu Bar / Radar `MONO` | `monoCheck` | `false` | `true` / `false` | bool | Sums L+R to mono across all DSP engines (`⌃⌥M`). |

### 5.3 Parametric EQ Band Inspector Controls

| Control / Element ID | Band Property | Default | Range / Options | Unit | Function |
| --- | --- | --- | --- | --- | --- |
| `#insp-types` (8 SVG buttons) | `type` | `'bell'` | `bell`, `low_shelf`, `high_shelf`, `low_cut`, `high_cut`, `notch`, `band_pass`, `tilt` | enum | Selects filter topology (gain controls hide for `low_cut`, `high_cut`, `notch`, `band_pass`). |
| `#insp-freq-num` | `freq` | `1000` | `20–20000` (step `1`; DSP clamp `10..0.48·fs`) | `Hz` | Center/corner frequency. Auto-picks `low_cut` (`f<65, g<-5`), `low_shelf` (`f<85`), `high_shelf` (`f>9500`), else `bell` on double-click add. |
| `#insp-gain-slider` / `#insp-gain-num` | `gain` | `0.0` | `-24.0` to `+24.0` (step `0.1`) | `dB` | Filter boost/cut gain. |
| `#insp-q-slider` / `#insp-q-num` | `q` | `1.2` (`0.71` shelf/cut) | `0.10–18.00` (step `0.05`; DSP clamp `0.05..30`) | `Q` | Bandwidth factor. Mouse wheel on node adjusts ×`1.08` (Shift: ×`1.02`). |
| `#insp-slope-select` | `slope` | `12` | `12`, `24`, `36`, `48` | `dB/oct` | Cascaded stage count (`1–4`) for `low_cut` / `high_cut`. |
| `#insp-solo-btn` | `solo` | `false` | `true` / `false` | bool | Exclusive band-pass audition (`Q = max(0.5, q)`). |
| `#insp-power-btn` | `enabled` | `true` | `true` / `false` | bool | Enables/bypasses individual band (also right-click node). |
| `#insp-delete-btn` | — | — | — | — | Deletes selected band (also `Backspace` / `Delete`). |

### 5.4 Adaptive Metering Window Modules (17 Modules + 4 Presets)

Renamed from *Strip Window* to **Metering Window** (`v1.3.17`) with a new **Mini 3-Bar Level Meter + Peak Line** toggle icon on the Main Window and Notch. Resizing height past `180 px` (up to `640 px` drag / `720 px` native clamp) seamlessly morphs the compact horizontal **Strip** into a multi-row **Full Metering Workstation** with 4 one-click presets (`#strip-preset-sel`: **Compact Strip** `84 px`, **Mastering** `348 px`, **Mixing** `332 px`, **Transient Lab** `304 px`). Every idle module supports horizontal page scrolling (`Option+Scroll` preserves inline tuning) and protected `⋮⋮` drag-to-reorder persistence (`flatline_strip_order_v1`).

| Module ID (`data-strip-mod`) | Category | Default | Stretch | Width Min / Def / Max (px) | Algorithm & Inline Controls |
| --- | --- | :---: | :---: | :---: | --- |
| `eq` | Analyzers | **ON** | Yes | `100 / 162 / 640` | Compact Reference EQ preview (`#strip-eq-scale-chip`: `±12 / ±18 / ±24 dB`). |
| `rta` | Analyzers | **ON** | Yes | `110 / 170 / 720` | 32-band IEC 61260 RTA (`#strip-rta-style-chip`, `#strip-rta-speed-chip`, dblclick clears peaks). |
| `spectrogram` | Analyzers | OFF | Yes | `120 / 180 / 760` | Raw-ring scrolling waterfall with **5 visual styles** (`hd_crisp`, `soft_blur`, `contour`, `peak_heat`, `tiled`), **Waveform speed link**, instant full-history recolor & `⌥+Scroll` floor `-60..-90 dB`. |
| `goniometer` | Stereo | OFF | **Yes** | **`72 / 110 / 460`** | **True proportional** drag-resizable 5-mode M/S Lissajous (`#strip-gonio-mode-chip`, `#strip-gonio-agc-chip`, `⌥+Scroll` gain, dblclick resets to AGC). |
| `pan_field` | Stereo | OFF | Yes | `110 / 160 / 520` | Per-band L↔R balance & width (`#strip-pan-hold-chip`, dblclick clears drift hold). |
| `waveform` | Analyzers | OFF | Yes | `140 / 260 / 1600` | 60fps typed-array HD waveform with **instant full-history recolor**, `#strip-wf-shape-sel`, `− / 0dB / +` trim, zoom chip, `L·R / M·S / M` chip, `⌥+Scroll` trim. |
| `impulse` | Metering | OFF | Yes | `110 / 160 / 520` | Causal vs Linear-Phase FIR impulse debugger (click cycles Phase Engine). |
| `meter` | Metering | **ON** | No | `148 / 176 / 320` | Twin Analog VU or Vertical 4× dBTP / LUFS (`#strip-meter-tag`, `#strip-lufs-base-chip`, `#strip-clip-btn`). |
| `loudness` | Metering | OFF | No | fixed (`~156`) | Simultaneous Momentary LUFS, 4× dBTP, and PLR (`maxTp - lufs`). |
| `macro_lufs` | Metering | OFF | Yes | `160 / 220 / 760` | **Macro-Dynamics LUFS + PSR Timeline:** 45 s scrolling Short-Term LUFS, `PSR` compression flags (amber `<6`, crimson clip), and `LRA`. |
| `stereo_radar` | Stereo | OFF | Yes | `150 / 186 / 520` | **3-Band Stereo Width & Sub-Phase Safety Radar:** Sub/Mid/Air spread bars, phase correlation warning (`< +0.15`), and 1-click **MONO** check button. |
| `corr` | Stereo | **ON** | No | fixed (`~96`) | Pearson stereo phase correlation (`-1.00` to `+1.00`) dot & numeric readout. |
| `controls` | Controls | OFF | No | fixed (`~168`) | Inline Dry/Wet Mix (`0–100%`) & Output Trim (`-12..+12 dB`) micro-sliders. |
| `ab_phase` | Controls | OFF | No | fixed (`~90`) | Instant A/B slot toggle (`#strip-ab-btn`) & Phase cycle (`#strip-phase-btn`). |
| `target` | Controls | OFF | No | fixed (`~102`) | 1-click target/simulation cycle (`#strip-target-btn`). |
| `translation` | Controls | OFF | No | fixed (`~164`) | **1-Click Translation Check Matrix:** live voicing across `Flat`, `NS-10`, `Car`, `Phone`, `Club PA`, and `AirPods Pro` without mutating custom EQ bands. |
| `dsp_hud` | Metering | OFF | No | fixed (`~218`) | Latency (`ms`), Callback CPU Load (`%` + 60-pt sparkline), and XRun counter. |

**Metering Window Height:** Drag `#strip-height-handle` vertically (`68–640 px`, double-click toggles `84 ↔ 340 px`).

### 5.5 Analyzer Style & Tuning Controls

- **9 Strip Color Palettes (`STRIP_COLOR_MODES`):** `spectral_pro` (default), `rgb`, `dj3`, `thermal`, `greyscale`, `phosphor`, `nordic`, `theme` (mirrors active studio theme), `custom` (4 color pickers: Low `#f43f5e`, Mid `#a855f7`, High `#38bdf8`, Peak `#fde047`).
- **5 RTA Visual Styles (`FFT_VISUAL_STYLES`):** `bars`, `curve`, `led`, `mirror`, `ribbon`.
- **5 Goniometer Modes (`GONIOMETER_MODES`):** `classic` (Phos), `rings3` (3-Bnd), `polar_fan` (Fan), `half_radar` (Radar 180°), `heatmap` (Heat, 160-point density trail).
- **8 HD Waveform Modes (`WAVEFORM_HD_MODES`):** `bipolar_hd`, `dual_hd`, `silk_hd`, `mastering_hd`, `multiband_hd`, `crest_hd`, `ms_overlay_hd`, `sub_iso_hd`.
- **Waveform Tuning Sliders (`Settings → Metering & Strip`):**

| Element ID | State Key | Default | Range (step) | Unit | Function |
| --- | --- | --- | --- | --- | --- |
| `#settings-wf-channels` | `wfChannels` | `'stereo'` | `mono`, `stereo`, `ms` | enum | Channel display layout. |
| `#settings-wf-zoom` | `wfZoomSec` | `3` | `1, 3, 5, 15, 30, 60, 120` | `sec` | Rolling time window (`WAVEFORM_ZOOMS` quick chips: `2, 5, 15, 30, 60, 120 s`). |
| `#settings-wf-trim` | `wfTrimDb` | `0` | `-12` to `+18` (step `1`) | `dB` | Visual amplitude scaling only (zero audio effect). |
| `#settings-wf-midpop` | `wfMidPop` | `1.30` | `0.50–2.50` (step `0.05`) | `×` | Boosts mid/vocal green prominence in 5-zone color engine. |
| `#settings-wf-pastel` | `wfPastelLum` | `0.24` | `0.00–0.55` (step `0.02`) | ratio | Luminosity lift on pure black background. |
| `#settings-wf-contrast` | `wfContrast` | `1.45` | `0.60–2.40` (step `0.05`) | exp | Power exponent separating Sub/Mid/High/Air hues. |
| `#settings-lufs-baseline` | `lufsBaseline` | `-14` | `-23, -18, -16, -14, -12, -9, -8` | `LUFS` | Calibrates `0 VU` reference and Vertical LUFS threshold line. |
| `#settings-dbtp-ceiling` | `dbtpCeiling` | `-1.0` | `-1.0, -0.3, 0.0` | `dBTP` | Reference ceiling line on Vertical 4× dBTP bars. |

### 5.6 Dynamic Studio Island (`?view=notch`) Controls

| Element ID | State Key | Default | Range / Options | Unit | Function |
| --- | --- | --- | --- | --- | --- |
| `#settings-notch-enable-switch` | `notchEnabled` | `false` | `true` / `false` | bool | Shows/hides native borderless `NSPanel` (`NotchHoverContainerView`) on notched MacBooks. |
| `#settings-notch-idle` | `notchIdleMode` | `'ears'` | `ears`, `stealth` | enum | Ambient Ears (icon-only 5-bar left FFT pulse + auto-vanishing right volume bar) vs Stealth. |
| `#settings-notch-right-idle` | `notchRightIdle` | `'status_dot'` | `status_dot`, `engine_chip`, `stealth` | enum | Right-ear idle display when volume is not changing: **Status Dot + Clip Flash**, **Sample Rate / Engine Chip**, or **Pure Empty Stealth**. |
| `#settings-notch-trigger` | `notchTrigger` | `'hover'` | `hover`, `click` | enum | Always-active `NSTrackingArea(.activeAlways)` hover trigger or click toggle; click anywhere outside collapses. |
| `#settings-notch-content-mode` | `notchContentMode` | `'both'` | `both`, `now_playing`, `metering` | enum | Expanded layout: **Both (Now Playing + Meter)**, **Now Playing Only**, or **Metering Module Only**. |
| `#settings-notch-mod` | `notchModule` | `'waveform'` | `waveform`, `rta`, `spectrogram`, `vu`, `eq`, `goniometer` | enum | Default preview module (rotatable inline via `‹ / ›`). |
| `#settings-notch-vol-osd-switch` | `notchReplaceVolOsd` | `false` | `true` / `false` | bool | Opt-in `CGEventTap` macOS Volume Pop-up replacement (live Accessibility badge + wake/active recovery + DAC pass-through). |
| `#settings-notch-idle-w` | `notchIdleWidth` | `348` | `270–440` (step `4`) | `px` | Width of fixed-width Ambient Ears (+`24 px` for concave shoulders; zero jitter during volume peeks). |
| `#settings-notch-exp-w` | `notchExpWidth` | `484` | `360–680` (step `4`) | `px` | Expanded width — also resizable live via either bottom corner drag handle (dblclick resets). |
| `#settings-notch-exp-h` | `notchExpHeight` | `208` | `136–340` (step `4`) | `px` | Expanded height — also resizable live via bottom edge drag handle (dblclick resets). |

*Now Playing Artwork & Sources (`v1.3.16`):* Fetches cached `96×96` album artwork from Spotify (HTTPS URL) and Apple Music (raw AppleScript bytes) and detects media tabs across Chrome, Arc, Safari, and Brave (YouTube, YouTube Music, Spotify Web, SoundCloud, Tidal, Bandcamp, Twitch, Vimeo, Netflix) with `NX_KEYTYPE` media-key fallback.

### 5.7 Appearance, Themes & Keyboard Shortcuts

- **6 Studio Themes (`#theme-select`):** `obsidian` (default Dark), `macos` (Light), `black` (OLED), `taupe` (Warm Light), `direct` (Metering UI), `custom` (HSL/WCAG auto-contrast generator with `#custom-bg-picker`, `#custom-accent-picker`, `#custom-sat-slider` `35–135%`).
- **Window Chrome:** `#toggle-glass-btn` (Liquid Glass vibrancy), `#toggle-autohide-top-btn` (auto-hide top chrome + traffic lights until top `52 px` hover), `#toggle-min-strip-btn` (yellow minimize morphs Main Window into Strip), `#toggle-autohide-side-btn` (`S`), `#settings-help-switch` (contextual hover tooltips).

| Shortcut | Action |
| --- | --- |
| `⌘ K` | Open/close Spotlight headphone library (closes Strip if active) |
| `⌘ ⇧ M` | Toggle **Metering Window** (Strip ↔ Full Workstation) |
| `⌃ ⌥ B` | **Global Hotkey:** Toggle Master Bypass system-wide |
| `⌃ ⌥ M` | **Global Hotkey:** Toggle L/R Mono Check system-wide |
| `⌃ ⌥ A` | **Global Hotkey:** Toggle A/B Compare slot system-wide |
| `⌘ 1` | Toggle Main Studio Window (native menu bar) |
| `⌘ ,` | Open/toggle Settings window |
| `⌘ Z` / `⌘ ⇧ Z` | Undo / Redo custom EQ band changes |
| `B` | Toggle Master Bypass (`ACTIVE` / `BYPASS`) |
| `S` | Toggle auto-hide sidebar |
| `Space` | Play / Stop Standalone audio engine |
| `Backspace` / `Delete` | Delete selected custom EQ band |
| `Escape` | Close popovers, Settings modal, or Spotlight |
| `Double-Click` (Graph / Control) | Add EQ band / reset control to default value |
| `Right-Click` (EQ Node) | Bypass / enable individual band |
| `Scroll` (EQ Node / Goniometer / Spec) | Adjust Q bandwidth / Goniometer zoom / Spectrogram floor |
| `⌥ + Scroll` (Waveform) | Adjust visual amplitude trim (`-12` to `+18 dB`) |

### 5.8 Complete `localStorage` Registry (All 61 `PREFS` Keys)

| Key Name | Default | Key Name | Default |
| --- | --- | --- | --- |
| `flatline_theme` | `'obsidian'` | `flatline_wf_midpop_v1` | `1.30` |
| `flatline_custom_theme` | `{"bg":"#14161f","accent":"#ff6b35","satScale":100}` | `flatline_wf_pastel_v1` | `0.24` |
| `flatline_glass` | `true` | `flatline_wf_contrast_v1` | `1.45` |
| `flatline_autohide_top` | `false` | `flatline_strip_rta_speed_v1` | `'normal'` |
| `flatline_sidebar_autohide` | `false` | `flatline_strip_rta_style_v1` | `'bars'` |
| `flatline_help_hints` | `true` | `flatline_notch_enabled_v1` | `false` |
| `flatline_meter_mode` | `'vu_tp'` | `flatline_notch_idle_v1` | `'ears'` |
| `flatline_phase_overlay` | `false` | `flatline_notch_trigger_v1` | `'hover'` |
| `flatline_tonal_slope` | `false` | `flatline_notch_mod_v1` | `'waveform'` |
| `flatline_tonal_slope_val` | `-4.5` | `flatline_notch_idle_w_v1` | `348` |
| `flatline_strip_ontop` | `true` | `flatline_notch_exp_w_v1` | `484` |
| `flatline_min_to_strip` | `true` | `flatline_notch_exp_h_v1` | `208` |
| `flatline_strip_modules_v1` | `eq, rta, meter, corr: true` | `flatline_notch_content_mode_v1` | `'both'` |
| `flatline_strip_layout_v1` | `{widths: DEF_WIDTHS, height: 68}` | `flatline_notch_right_idle_v1` | `'status_dot'` |
| `flatline_strip_color_mode_v1` | `'spectral_pro'` | `flatline_notch_replace_vol_osd_v1` | `false` |
| `flatline_strip_mod_colors_v1` | `DEF_MOD_COLS` | `flatline_eco_mode_v1` | `false` |
| `flatline_strip_custom_colors_v1` | `DEF_CUST_COLS` | `flatline_auto_switch_device_v1` | `true` |
| `flatline_lufs_baseline_v1` | `-14` | `flatline_device_bindings_v1` | `{}` |
| `flatline_dbtp_ceiling_v1` | `-1.0` | `flatline_excluded_apps_v1` | `[]` |
| `flatline_wf_channels_v1` | `'stereo'` | `flatline_strip_order_v1` | `[]` |
| `flatline_wf_zoom_v1` | `3` | `flatline_mono_check_v1` | `false` |
| `flatline_wf_trim_v1` | `0` | `flatline_strip_spec_floor_v1` | `-75` |
| `flatline_wf_shape_v1` | `'bipolar_hd'` | `flatline_strip_spec_style_v1` | `'hd_crisp'` |
| `flatline_strip_gonio_agc_v1` | `true` | `flatline_strip_spec_link_wf_v1` | `false` |
| `flatline_strip_gonio_gain_v1` | `0` | `flatline_strip_spec_speed_v1` | `'normal'` |
| `flatline_strip_gonio_mode_v1` | `'classic'` | `flatline_translation_mode_v1` | `'flat'` |
| `flatline_strip_pan_hold_v1` | `true` | `flatline_delta_target_v1` | `'off'` |
| `flatline_phase_mode` | `'natural'` | `flatline_metering_preset_v1` | `'strip'` |
| `flatline_fft_on` | `true` | `flatline_fft_speed` | `'normal'` |
| `flatline_fft_peak_hold` | `true` | `flatline_fft_peak_mode` | `'decay'` |
| `flatline_notch_space_mode_v1` | `'flatline_only'` | `flatline_metering_split_v1` | `{"col":54,"row":58}` |
| `flatline_metering_custom_presets_v1` | `[]` | `flatline_meter_decay_v1` | `'normal'` |
| `flatline_bento_weights_v1` | `{}` | `flatline_magnetic_snap_v1` | `true` |
| `flatline_magnetic_follow_v1` | `true` | | |
| `flatline_session_v1` | active session JSON | | |

---

## 6. API / CLI / Integration Reference

### 6.1 FastAPI REST & WebSocket Endpoints (16 HTTP + 1 WebSocket)

Base URL: `http://127.0.0.1:8765` (native macOS fallback ports: `18765–18790`). Static assets under `/static/` return `Cache-Control: no-store, no-cache, must-revalidate`.

| # | Method & Path | Request Body / Query Params | Response / Status |
| ---: | --- | --- | --- |
| 1 | `GET /` | — | `static/index.html` (`200 OK`) |
| 2 | `GET /api/health` | — | `{"ok": true, "version": "1.3.9", "catalog_count": int, "tap_available": bool, "system_audio": status}` |
| 3 | `GET /api/autoeq/search` | `q` (`<=120` chars), `form` (`all`/`over-ear`/`in-ear`/`earbud`), `limit` (`1–200`, default `60`) | `{"total_catalog": int, "count": int, "items": [...]}` |
| 4 | `GET /api/autoeq/profile/{entry_id}` | path param `entry_id` | Full profile JSON with `filters[]`, `preamp`, `cached: true`; `404` missing, `502` GitHub fetch error |
| 5 | `POST /api/profiles/import` | `ProfileImportRequest` (`name`, `form`, `text`) | Saved custom profile JSON (`id: "usr-<10hex>"`); `400` if no valid filters |
| 6 | `POST /api/dsp/update` | `DspUpdateRequest` (**`dry_wet`: `0.0–1.0`**) | `{"headroom_db": float, "preamp_db": float, "phase_mode": str, "sections": int, "solo_active": bool}` |
| 7 | `POST /api/dsp/clear-clip` | — | `{"cleared": true}` |
| 8 | `POST /api/dsp/export-apo` | `DspUpdateRequest` | `text/plain` EqualizerAPO `.txt` filter file |
| 9 | `GET /api/audio/devices` | — | `available`, `inputs[]`, `outputs[]`, `blackhole_detected`, `status`, `tap_available`, `tap_outputs[]`, `tap_status` |
| 10 | `POST /api/audio/start` | `SystemStartRequest` (`input_device: int`, `output_device: int`, `block_size: int = 256`) | Stops tap, starts PortAudio loopback, returns status; `400` on error |
| 11 | `POST /api/audio/stop` | — | Stops both tap & loopback, returns status |
| 12 | `POST /api/audio/tap/start` | `TapStartRequest` (`output_uid?: str`, `excluded_pids?: list[int]`) | Stops loopback, starts `FlatLineTap`, returns status; `400` on error |
| 13 | `POST /api/audio/tap/stop` | — | Stops `FlatLineTap`, returns status |
| 14 | `GET /api/presets` / `POST /api/presets` / `DELETE /api/presets/{preset_id}` | `PresetSaveRequest` (**`dry_wet`: `0–100`**) / `preset_id` | `{"presets": [...]}` / saved preset / `{"deleted": true, "id": str}` (`404` if missing) |
| 15 | `WS /ws/telemetry` | WebSocket upgrade | **60 Hz** (`1/60`s) pre-serialized JSON telemetry frames |

> **Critical Scale Asymmetry Notice:**  
> `DspUpdateRequest.dry_wet` uses normalized float scale **`0.0–1.0`** (default `1.0`), whereas `PresetSaveRequest.dry_wet` uses percentage scale **`0–100`** (default `100`). Both models preserve the legacy `safe_headroom: bool = True` field alongside `loudness_mode: str = "smart"` (legacy values `"loud"` → `"smart"`, `"off"` → `"manual"`).

#### Example Payloads

**`POST /api/dsp/update`:**
```json
{
  "source_filters": [{"type": "bell", "freq": 100.0, "gain": -2.4, "q": 1.4, "enabled": true, "slope": 12}],
  "sim_filters": [],
  "custom_bands": [{"id": "b1", "type": "low_shelf", "freq": 55.0, "gain": 2.5, "q": 0.71, "slope": 12, "enabled": true, "solo": false}],
  "target_mode": "flat",
  "dry_wet": 1.0,
  "calibration_enabled": true,
  "custom_eq_enabled": true,
  "master_bypass": false,
  "safe_headroom": true,
  "loudness_mode": "smart",
  "phase_mode": "natural",
  "output_gain_db": 0.0,
  "mono_check": false
}
```

**`WS /ws/telemetry` frame (Direct Tap running):**
```json
{
  "running": true,
  "seq": 1482,
  "in_l": -12.4, "in_r": -12.1, "out_l": -14.2, "out_r": -13.9,
  "tp_l": -13.8, "tp_r": -13.5, "vu_l": -16.2, "vu_r": -16.0,
  "rms_l": -18.5, "rms_r": -18.3, "lufs": -14.6, "corr": 0.92,
  "clip_over_db": 0.0, "phase_mode": "natural",
  "spectrum": [-42.1, "...64 values..."],
  "rta": [-39.4, "...32 values..."],
  "vec": [[0.12, 0.11], "...32 pairs..."],
  "wf_slices": [[-0.21, 0.23, 0.09, -0.19, 0.22, 0.08], "...12 slices..."],
  "cb_ms": 0.14, "jitter_ms": 0.02, "xruns": 0, "buf_frames": 256, "sample_rate": 48000.0
}
```

### 6.2 `FlatLineTap` Native CLI & Stdio Protocol

**CLI Invocation:**
- `FlatLineTap --list` → Prints `{"outputs": [{"uid", "name", "channels_out", "sample_rate", "is_default", "is_virtual"}, ...]}` and exits `0`.
- `FlatLineTap [--output-uid <CoreAudioDeviceUID>] [--exclude-pids <pid1,pid2,...>]` → Attaches global Process Tap (defaulting to current system output device if flag omitted, optionally bypassing specified PIDs via `CATapDescription`), streams JSON lines on stdout, accepts JSON line commands on stdin.

**stdin Commands:**
```json
{"cmd": "dsp", "phase_mode": "natural", "sos": [[1.0, 0.0, 0.0, 1.0, 0.0, 0.0]], "fir": [], "preamp_lin": 0.85}
{"cmd": "stop"}
```

**stdout Events:** `{"event": "ready", "sample_rate", "output_uid", "output_name"}`, `{"event": "telemetry", ...}`, `{"event": "error", "message": "..."}`.

### 6.3 Native macOS Swift ↔ JS Bridge

#### JS → Swift (`window.webkit.messageHandlers.flatlineWindow.postMessage`, All 19 Actions)

| Action | Payload Fields | Native Effect |
| --- | --- | --- |
| `setAutoHideTop` | `enabled: bool` | Toggles top-edge hover reveal & hides/shows traffic lights. |
| `setGlass` | `enabled: bool` | Toggles `NSVisualEffectView` vibrancy across Main/Strip/Settings. |
| `setAppearance` | `isLight: bool` | Sets `.aqua`/`.darkAqua` appearance & effect material. |
| `startDrag` | — | Calls `performDrag(with:)` on active window (Main/Strip/Settings). |
| `showMainWindow` | — | Brings Main Studio Window front & syncs visibility. |
| `toggleMainWindow` | — | Hides or shows Main Studio Window independently. |
| `openSettings` | `tab: str` | Opens or focuses independent Settings window on target tab. |
| `closeSettings` | — | Orders out Settings window. |
| `setNotchIsland` | `enabled, idleMode, trigger, contentMode, spaceMode, idleWidth, expWidth, expHeight, replaceVolOsd` | Creates/shows/hides Notch `NSPanel`, applies Space policy & updates `CGEventTap` volume override. |
| `setNotchExpanded` | `expanded, idleMode, trigger, contentMode, idleWidth, expWidth, expHeight` | Resizes Notch `NSPanel` between idle height and effective expanded height. |
| `resizeNotchLive` | `expWidth, expHeight, resizing` | Non-animated live corner/edge resize during drag (guards hover collapse). |
| `mediaControl` | `cmd` (`playpause` / `next` / `prev`) | Controls Spotify/Apple Music via AppleScript or `NX_KEYTYPE` media keys. |
| `requestAutomationPermission` | `bundleId: str?` | Triggers documented `AEDeterminePermissionToAutomateTarget(..., askUserIfNeeded: true)` or opens macOS Automation Settings on `-1743`. |
| `setMagneticWindows` | `enabled: bool, groupFollow: bool` | Configures native AppKit 4-edge `15 px` magnetic snapping, optional group follow, and higher-layer Main Z-order. |
| `getRunningApps` | — | Lists regular running GUI apps (PID + bundle ID) for Per-App Direct Tap Bypass. |
| `trayAction` | `cmd, val` | Dispatches Menu Bar popover commands (`toggleBypass`, `selectProfile`, etc.). |
| `toggleStripMode` | — | Toggles Metering Window on/off cleanly and syncs active ring. |
| `adjustSystemVolume` / `toggleSystemMute` | `delta` / — | Adjusts CoreAudio system output volume or toggles mute with Notch peek. |
| `openManual` | — | Opens bundled `DSP_Industrial_Manual.pdf` in macOS Preview. |
| `syncTray` | `label, bypassed, stripMode, monoCheck, abSlot, ecoMode, phaseMode, dryWet, outputGainDb, profileItems` | Updates `NSStatusItem` popover state & profile picker. |
| `setStripMode` | `enabled, alwaysOnTop` | Shows/hides single-Space Metering Window (destroys WebView on close). |
| `setAlwaysOnTop` | `enabled: bool` | Switches Metering Window level `.floating` vs `.normal`. |
| `setMinimizeToStrip` | `enabled: bool` | Hooks yellow minimize button to morph Main → Metering Window (respects `stripExplicitlyClosed`). |
| `updateStripLayout` | `idealWidth?, idealHeight, resizeWidth?, resizeWindow, animate` | Clamps & updates Metering Window width and height (`460–screen × 68–720 px`). |
| `minimizeStripWindow` | — | Minimizes / hides the Metering Window directly from its header bar. |
| `showCustomStripMenu` | `payload: obj` | Opens dual-pane floating `NSPanel` Strip menu (`468×296`). |
| `closeCustomStripMenu` | — | Dismisses floating menu panel & removes event monitors. |
| `stripMenuSelect` | `kind, id, keepOpen` | Dispatches selection via `window.__onNativePopupSelect`. |
| `showNativePopupMenu` | `kind, items[]` | Shows custom dark profile panel (`304×344`) or native `NSMenu`. |

#### Swift → JS Callbacks (`window.__*`)
1. `window.__FLATLINE_NATIVE_MACOS__ = true` (injected at `.atDocumentStart`)
2. `window.__setTopChromeHover(hovering: boolean)`
3. `window.__onMainWindowVisibility(visible: boolean)` / `window.__onStripWindowVisibility(visible: boolean)`
4. `window.__toggleBypassFromNative()` / `window.__toggleMonoFromNative()` / `window.__toggleABFromNative()`
5. `window.__onNativePopupSelect(kind: string, id: string)`
6. `window.__eqUndo()` / `window.__eqRedo()` / `window.__switchSettingsTab(tab: string)`
7. `window.__onNotchExpandedFromNative(expanded: boolean)` / `window.__onNotchCollapsedFromNative()`
8. `window.__onSystemVolumeChange(pct: number, muted: boolean, showPct: boolean)` / `window.__onVolOsdStatus(active: boolean, trusted: boolean)`
9. `window.__onNowPlayingUpdate(info: object)`
10. `window.__onDefaultOutputChanged(uid: string, name: string, isSwitch: boolean)` / `window.__onRunningApps(apps: array)`
11. `window.__onTrayAction(cmd: string, val: any)`

#### Cross-Window `BroadcastChannel('flatline_sync_v1')` Schemas
- `dsp_sync`: `{type: 'dsp_sync', from, masterBypass, dryWet, outputGainDb, phaseMode, loudnessMode, targetMode, sourceId, simId}`
- `standalone_telemetry`: `{type: 'standalone_telemetry', from, data: {active, _seq, outL, outR, tpL, tpR, vuL, vuR, rmsL, rmsR, lufs, corr, clipOverDb, rta, vec, wf_slices, sampleRate}}`

### 6.4 EqualizerAPO `.txt` Import / Export Grammar

- **Import Regex (`autoeq.py`):**
  - `PREAMP_RE`: `^Preamp:\s+([+-]?[\d.]+)\s+dB`
  - `FILTER_RE`: `^Filter\s+\d+:\s+(ON|OFF)\s+(PK|LSC|HSC|LP|HP|LPQ|HPQ)\s+Fc\s+([\d.]+)\s+Hz\s+Gain\s+([+-]?[\d.]+)\s+dB\s+Q\s+([\d.]+)`
  - Mapped types (`TYPE_MAP`): `PK→bell`, `LSC→low_shelf`, `HSC→high_shelf`, `LP/LPQ→high_cut`, `HP/HPQ→low_cut`.
- **Export Mapping (`server.py` `APO_TYPE_MAP`):** `bell→PK`, `low_shelf→LSC`, `high_shelf→HSC`, `low_cut→HPQ`, `high_cut→LPQ`, `notch→NO`, `band_pass→BP` (Tilt expands to paired `LSC` + `HSC` lines; `HPQ/LPQ/NO/BP` omit `Gain` clause).

---

## 7. Troubleshooting & Diagnostics

| Symptom / Error | Exact Cause | Remediation |
| --- | --- | --- |
| **`"FlatLine Pro" may be damaged or incomplete`** | Partial/interrupted copy into `/Applications/FlatLine Pro.app` missing `Contents/Info.plist`. | Run `./build_app.sh 1.3.17` and verify `plutil -lint "/Applications/FlatLine Pro.app/Contents/Info.plist"` returns `OK` and `codesign -vv` returns `valid on disk`. |
| **Volume Pop-up Replacement shows `Needs Accessibility`** | `CGEventTap` requires macOS Accessibility permission to intercept media volume keys. | Grant **FlatLine Pro** in **System Settings → Privacy & Security → Accessibility**; the `1.5 s` retry timer automatically activates it once granted (DAC outputs that are not CoreAudio-settable pass through safely). |
| **Notch Now Playing shows blank / `Nothing Playing`** | macOS Automation permission not yet granted (`NSAppleEventsUsageDescription`). | Approve Automation prompts for Spotify/Music/browsers under **System Settings → Privacy & Security → Automation**; play/pause/skip still work via `NX_KEYTYPE` media keys. |
| **`Failed to create macOS Process Tap (OSStatus ...)`** | System Audio Recording permission denied or macOS `< 14.2`. | Enable FlatLine Reference under **System Settings → Privacy & Security → Screen & System Audio Recording**, then restart the app. On macOS `< 14.2`, use **Manual / BlackHole** mode. |
| **System audio muted after crash / force-kill** | Orphaned CoreAudio Process Tap with `muteBehavior = .mutedWhenTapped`. | Normal quit calls `POST /api/audio/stop` and `teardownAndExit()` runs `AudioDeviceStop → DestroyIOProcID → DestroyAggregateDevice → DestroyProcessTap`. If force-killed with `SIGKILL`, run `sudo killall coreaudiod` to reset audio immediately. |
| **`CLIP +X.X · Fix` badge flashes** | 4× interpolated True Peak exceeded `0.989` (`-0.1 dBFS`) — honest unclipped reporting (no limiter). | Click the badge to reduce Output Trim (`output_gain_db`) by the reported overage, or switch `loudness_mode` to `smart` / `safe`. |
| **XRuns increasing in `dsp_hud`** | IOProc callback execution exceeded `95%` of buffer budget (`cb_ms > budgetMs * 0.95`). | Switch from `linear` FIR to `natural` or `zero`, close background CPU hogs, or increase buffer size (`block_size` up to `512–1024`) in Manual mode. |
| **High-frequency EQ cramping (>10 kHz)** | Bilinear-transform warping in 1× rate filters (minimized by Vicanek bell matching). | Use **Natural Analog (`natural`, 2× 96 kHz)** or **Linear Phase (`linear`)** for shelf/cut accuracy above `10 kHz`. |
| **Pre-ringing on kick drums / transients** | Symmetric zero-phase FIR (`linear`) introduces symmetric pre-echo (~`10–21 ms` window). | Switch Phase Engine to **Natural Analog (`natural`)** for causal zero-pre-ring minimum-phase playback. |
| **UI stutter / choppy meters** | Old build running unsynchronized 40 Hz telemetry or multiple polling windows. | Ensure `v1.3.9` is running (60 Hz telemetry, cached `ProQCanvas` grid/curves, `seq` deduplication, GPU `scaleX` meters, and Settings loop disabled). Verify `#app-version-label` reads `v1.3.9`. |
| **Port `8765` already in use** | Existing development `uvicorn` process still bound to `8765`. | Native `FlatLineApp` automatically falls back to free port in `18765–18790`. For dev mode, run `./Launch_FlatLine.command` (clears `8765` before starting). |
| **GitHub AutoEq fetch error (`502`)** | Offline environment or GitHub raw URL timeout (`12.0 s`). | Cached profiles (`autoeq_cache/` & `custom_profiles.json`) work offline; use **Import (.txt)** for local EqualizerAPO files. |
| **Dynamic Studio Island does not appear** | External/non-notch display active (`NSScreen.safeAreaInsets.top == 0`). | Expected behavior; Island automatically activates only on MacBooks with a camera cutout notch. |

---

## 8. Maintenance & Specifications

### 8.1 Master Technical Specifications

| Specification | Value |
| --- | --- |
| **DSP Internal Precision** | 64-bit IEEE-754 double-precision (`Double` / `np.float64`); CoreAudio I/O 32-bit float |
| **Native Sampling Rates** | Device native (`44.1 / 48 / 96 kHz` etc.); `natural`/`linear` filter design at $2\times f_s$ |
| **Filter Topologies** | 8 (`bell`, `low_shelf`, `high_shelf`, `low_cut`, `high_cut`, `notch`, `band_pass`, `tilt`) |
| **Frequency / Q / Gain Bounds** | `10 Hz–0.48·fs` (UI `20 Hz–20 kHz`) · `Q 0.05–30.0` (UI `0.10–18.00`) · `Gain ±24.0 dB` |
| **Cut Slopes** | `12, 24, 36, 48 dB/oct` (1–4 cascaded biquads; Butterworth Q=`0.70710678` on stages ≥ 2) |
| **Linear Phase FIR** | `2049` taps, `4096`-pt overlap-add FFT, `2048`-sample hop, Kaiser($\beta = 7.5$) window |
| **Half-Band 2× Oversampler** | `15`-tap Kaiser($\beta = 7.8$) linear-phase FIR, passband flatness `±0.003 dB` to `20.5 kHz` |
| **Click-Free Transitions** | `15 ms` raised-cosine crossfade (`FlatLineTap`); `8 ms` exponential gain smoothing |
| **Clip Detection / Safety Clamp** | `> 0.989` (`-0.1 dBFS`) honest report; hard clamp `±0.999`; **zero compression** |
| **Smart Headroom Clamp** | `[-8.5, 0.0] dB` (decoupled strictly from Calibration/Simulation stage) |
| **FFT / RTA Analyzer** | `2048`-pt Hann-windowed DFT (`vDSP_HANN_NORM`), 64-band log spectrum + 32-band IEC 61260 RTA |
| **Metering Ballistics** | 4× Catmull-Rom dBTP · `300 ms` Analog VU (`+3.01 dB`) · `400 ms` BS.1770-4 K-Weighted LUFS |
| **Telemetry / Render Cadence** | `60 Hz` (`1/60`s, `2 ms` leeway) serial emitter → shared-JSON WebSocket → Vsync `rAF` |
| **Goniometer Module** | 5 modes, 32-pair M/S Lissajous decimation, LUFS-calibrated AGC, resizable `72–360 px` |
| **AutoEq Catalog Capacity** | `8,850+` indexed models + unlimited user-imported EqualizerAPO `.txt` profiles |
| **Client Persistence** | `45` `localStorage` keys + `BroadcastChannel('flatline_sync_v1')` |
| **API Surface** | `16` HTTP endpoints (`15` `/api/*` + `GET /`) + `1` WebSocket (`/ws/telemetry`) + `19` native bridge actions + `8` callbacks |

### 8.2 Backup, Restore & Reset Procedures

- **Backup Presets (UI):** Open **Settings → General & Data → Backup `.json`** (`#export-presets-btn`).
- **Backup All User Data (CLI):**
  ```bash
  cp -R "$HOME/Library/Application Support/FlatLineReference" "./flatline_backup_$(date +%Y%m%d)"
  ```
- **Restore:** Copy `presets.json`, `custom_profiles.json`, and `autoeq_cache/` back into `~/Library/Application Support/FlatLineReference/` and relaunch.
- **Export Active EQ to EqualizerAPO:** Open **Settings → General & Data → Export `.txt`** (`#export-apo-btn`), or `POST /api/dsp/export-apo`.
- **Reset UI Preferences:** Clear `flatline_*` keys in browser/WebKit `localStorage` and reload (does not delete `presets.json` or `custom_profiles.json`).

### 8.3 Build, Release & PDF Conversion Procedures

#### Standard Release Workflow
```bash
# 1. Verify syntax & parity (use temp FLATLINE_DATA_DIR to protect user data)
bash -n build_app.sh publish_github.sh start.sh Launch_FlatLine.command

# 2. Build, sign, package & install to /Applications/
./build_app.sh 1.3.9

# 3. Verify bundle integrity
plutil -lint "/Applications/FlatLine Reference.app/Contents/Info.plist"
codesign -vv "/Applications/FlatLine Reference.app"
"/Applications/FlatLine Reference.app/Contents/MacOS/FlatLineTap" --list

# 4. Tag & publish to GitHub Releases
git add -A && git commit -m "v1.3.9: ..." && git tag -a v1.3.9 -m "FlatLine Reference v1.3.9"
./publish_github.sh 1.3.9
```

#### Exporting This Manual to PDF
- **Typora / Obsidian / VS Code (Markdown PDF + Mermaid):** Open `DSP_Industrial_Manual.md` and export directly to PDF with Mermaid diagram rendering and KaTeX math enabled.
- **Pandoc (LaTeX / WeasyPrint):**
  ```bash
  pandoc DSP_Industrial_Manual.md -o DSP_Industrial_Manual.pdf --toc --number-sections --pdf-engine=xelatex
  ```
  *(Note: For Mermaid diagram rasterization with Pandoc, install `mermaid-filter` or `mmdc` and pass `--filter mermaid-filter`.)*

---

*End of Document — FlatLine Pro Industrial DSP Technical & User Manual (`FLR-MAN-DSP-001`, Rev `1.3.9`)*
