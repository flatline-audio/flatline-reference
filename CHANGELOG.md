# Changelog

All notable releases of **FlatLine Reference** are archived here.  
Runnable app snapshots (`.zip`) and macOS installers (`.pkg`) are stored in `releases/` and tagged in Git.

---

## [v1.4.1] — 2026-12-28 — Efficiency Patch: Lazy SQLite OPRA Index, View-Scoped Telemetry & Native Occlusion Pause

### Efficiency, Memory & Battery (Zero Visual Loss @ 60 FPS)
- **Lazy SQLite OPRA Index (`autoeq.py`):** Replaced in-memory decoding of all 12,594 full parametric filter lists with a streaming on-disk SQLite index (`opra_index_v1.sqlite3`) + 32-entry LRU profile cache. Drops OPRA `tracemalloc` footprint from **71.3 MB live / 128.4 MB peak** down to **10.10 MB / 10.10 MB** (**-85.8% live, -92.1% peak**), cuts warm load from ~250 ms to **64.3 ms**, and keeps search at **2.51 ms**.
- **View-Scoped WebSocket Telemetry & Shared Serialization Cache (`server.py`, `dsp.py`, `static/app.js`):** Upgraded `/ws/telemetry?view=<main|strip|notch>` with dynamic client subscriptions (`spec`, `vec`, `wf`, `paused`, `hz`), compact JSON separators, heartbeat deduplication, and zero-copy `NativeTapEngine.get_telemetry()`. Cuts idle Notch payload from **5,886 B → 504 B** (**-91.4%**, **-96.9% bandwidth** @ 20 Hz) and Main Window payload from **5,886 B → 901 B** (**-84.7%**).
- **Native macOS Window Occlusion Pause (`macos/FlatLineApp.swift`):** Added `windowDidChangeOcclusionState`, `windowDidMiniaturize`, `windowDidDeminiaturize`, and Notch Space visibility hooks to pause `requestAnimationFrame` painting and throttle WS telemetry whenever a window is 100% covered or minimized—while preserving background Waveform/Spectrogram history ring ingestion.
- **Spectrogram, Goniometer, RTA & Pro-Q GPU Hygiene:**
  - `SpectrogramCanvas`: Replaced up to 7,040 per-frame `fillRect` calls across `hd_crisp`, `soft_blur`, `contour`, and `peak_heat` with a single preallocated `ImageData` + RGB LUT blit.
  - `GoniometerCanvas`: Capped offscreen phosphor trail DPR to `1.0` (2.25× less fill-rate), eliminated per-pixel `[r,g,b]` allocations in Topographic mode, added 32-entry Nebula color LUT, and skipped silent redraws once phosphor decays.
  - `RtaMeterCanvas`: Switched narrow bars (`barW ≤ 6`) from `roundRect` to fast `fillRect`.
  - `ProQCanvas`: Added idle dirty-check when audio is stopped and nothing changed.
  - `static/styles.css`: Removed redundant CSS `backdrop-filter` double-blur on the 6 floating top/pill chrome elements sitting over the 60 FPS EQ canvas on native macOS (hardware `NSVisualEffectView` vibrancy already renders them).
  - `tickFrame`: Properly schedules collapsed Notch updates at 50 ms (66 ms in Eco Mode) and Eco Mode at the remaining 33 ms delta instead of spinning `rAF` at 60 Hz.

---

## [v1.4.0] — 2026-12-28 — OPRA Open Database, Zero-Norm RAW IN Metering, HD 5-Mode Goniometer & Free 2D Reorder

### Licensing, Calibration & Commercial Readiness
- **Migrated Built-In Library to OPRA (`opra-project/OPRA`, CC BY-SA 4.0):**
  - Replaced legacy bundled AutoEq files (`data/INDEX.md`, `data/autoeq_cache/`, `data/custom_profiles.json`) with the official offline compressed OPRA database (`data/opra_database_v1.jsonl.gz`, 1.17 MB — **12,594 parametric EQ profiles** across **6,230 products** & **714 vendors**, loading in ~250 ms with zero network calls).
  - Bundled `OPRA_LICENSE_CC_BY_SA_4.0.md` and `static/opra_logo.png`, with full CC BY-SA 4.0 attribution in the Spotlight Library footer, per-profile author credits, and **Settings → Shortcuts & About**.
  - Added `/api/opra/search`, `/api/opra/profile/{id}`, and `POST /api/opra/sync` (**Sync OPRA** button in **Settings → General & Data**), keeping custom EqualizerAPO / Squiglink `.txt` import (`+ Import`) fully intact.

### Metering Accuracy & HD Visualization
- **Pre/Post-Calibration Meter Source Toggle (`POST CAL` ↔ `RAW IN`, Zero Normalization):**
  - Added zero-overhead lock-free tap-point multiplexing across `FlatLineTap.swift`, `dsp.py`, and `static/dsp-web.js` (`meter_source: "pre" | "post"`), while keeping DAC output, clip detection (`> 0.989`), and the `±0.999` safety clamp strictly post-calibration.
  - Added `#strip-meter-src-btn` (`POST` / `RAW`) inside `#strip-ghost-bar` and the two-pane Metering menu (`Output Metering → Meter Source Tap`), persisted via `flatline_meter_source_v1` and synced across windows.
  - In **`RAW IN`** mode, all display scaling/normalization is bypassed: `GoniometerCanvas` forces pure 1:1 linear M/S (`0 dBFS = full radius`), `WaveformCanvas` locks `trimMul = 1.0`, `1.0×` RMS, and `pinkPowerGain = 1.0`, and `StereoVuCanvas` disables reference-baseline offset shifting.
- **HD 5-Mode Goniometer Replacement + 256-Pair Stereo Vector Stream:**
  - Upgraded the real-time stereo vector stream from **32 decimated pairs** (`k * 8`) to **256 consecutive audio-rate L/R pairs** across `FlatLineTap.swift`, `dsp.py`, and `dsp-web.js`.
  - Replaced all 5 legacy modes with true-signal HD scopes: **CRT Phosphor Lissajous**, **Spectral Nebula Cloud**, **True Polar Vector Histogram** (`180°` ↔ `360°`), **3-Band Crossover Stereo Field** (real `<180 Hz` / `180–2500 Hz` / `>2500 Hz` stereo crossover), and **Topographic Stereo Density Map** (with toggleable iso-contours) — removing `Math.tanh()` distortion.
  - Added persistent **`Ultra-Fine` / `Fine` / `Balanced` / `Coarse`** granularity controls, **Trail / Persistence** slider (`5–95%`), and linear **`Fit`** vs **`RAW 1:1`** scaling.

### Usability, Bug Fixes & Whole-App Proportions
- **Fixed Clipped Bottom of Metering Window Two-Pane Module Menu:** Added dynamic panel height calculation and scrollable `.left` category pane inside `FlatLineApp.swift` so `Meter Color ▸` and all categories render cleanly with zero bottom clipping.
- **Free 2D Module Drag-and-Drop Reorder (Left / Right / Up / Down):** Replaced 1D `clientX`-only reordering with full 2D `(clientX, clientY)` hit-testing, 4-direction drop indicators, safe cross-row insertion (eliminating `DOMException: NotFoundError` in Bento Workstation mode), `pointercancel` cleanup, and persistent `flatline_bento_rows_v1` row memory (including custom presets).
- **Whole-App Proportion & Responsive Scaling Sweep:** Made `#notch-gonio-canvas` scale fluidly inside the Notch UI (removed hardcoded `88×88 px` clamp), made `.strip-web-popover.two-pane` viewport-safe, kept `#layers-btn` & `#scale-menu-btn` reachable at `≤ 980 px` with tighter `.horizon-dock` scaling, clamped `#sidebar` & `#band-inspector` at `560 px` min height, enabled clean wrapping in Settings at `640×460`, and added clean ellipsis truncation in the Menu Bar popover.

---

## [v1.3.21] — 2026-12-27 — Full-Bleed Ghost Edge Controls, 4-Edge Zero-Lag Resizing & All-17-Module Proportion Polish

### Metering Window Redesign, Clean UI & Universal Resizing
- **Full-Bleed Ghost Edge Right Controls (All Presets):**
  - Replaced the always-on 415 px right control bar and the 40 px Bento top header bar with a slim `14 px` right-edge trigger (`#strip-ghost-edge` with live green/rose DSP status LED and hover grip).
  - Hovering or clicking the right edge smoothly slides out `#strip-ghost-bar` anchored at `right: 20px` (zero overlap with the edge rail), including a persistent **Lock Open (`🔒`)** toggle (`flatline_strip_ghost_lock_v1`), `400ms` hover-to-click debounce, and auto-hold while any preset/profile/modules menu is open. Reclaims **~390+ px width** in Compact Strip and **40 px vertical height** across every Bento preset.
- **Removed Floating `px`/`%` Resize Badges & Metering Toast Popups:**
  - Deleted `.strip-size-badge`, `.strip-split-badge`, and `#strip-height-badge` completely so resize overlays never get stuck on meters.
  - Suppressed `#toast` popups inside `VIEW_MODE === 'strip'` (`display: none !important` in `body.strip-mode` + early return in `showToast`) so bottom status pills (e.g., `Meter Decay: Normal...`) never cover the Metering Window.
- **All-Sides Zero-Lag Module Resizing (`left`, `right`, `top`, `bottom`):**
  - Added invisible-until-hover handles across all 4 module edges with non-overlapping seam hit zones (`0 px` overlap between adjacent `.is-right` and `.is-left` handles) and `overflow: visible !important` on `.strip-mod` so the full seam is grabbable across every utility and analyzer card.
  - Eliminated drag lag by updating only the 1–2 touched DOM nodes and canvases inside `rAF` (no full DOM rebuild mid-drag), expanded `STRIP_RESIZE_LIMITS` up to `1600–1800 px`, and guaranteed cleanup on `pointerup`, `pointercancel`, and `lostpointercapture`.
- **All-17-Module Proportion & Cohesion Polish:**
  - Redesigned **`STATS` (`loudness`)** with 3 cohesive framed inset tiles (`LUFS` / `dBTP` / `PLR`) paired with a tick-marked `LoudnessStripCanvas` (`-24 / -14 / -6` dB ticks) across Compact Strip (`is-compact-h`, crisp `9 px` strip), Horizontal Bento, and Vertical Bento (`is-vert`, 3 stacked tiles + full-height vertical strip).
  - Kept **`meter`** stacked cleanly with compact `.meter-mode-tag` chips (zero overflow at `96 px` Strip width) and proportionally scaling vertical bars (`8–34 px`).
  - Framed **`dsp_hud`** (`LAT` / `LOAD` / `XRUN`) with smarter `is-vert` threshold (`2.4`) — zero clipping even at `1680×420` Ultrawide; added `-1 / 0 / +1` micro-scale labels on **`corr`**, full-width slider wrapping on vertical **`controls`**, full-bleed grids on **`translation` / `ab_phase` / `target`**, and narrow-width label guards across `RtaMeterCanvas`, `MacroDynamicsCanvas`, `StereoWidthRadarCanvas`, `ImpulseResponseCanvas`, and `.strip-canvas-tag`.

---

## [v1.3.20] — 2026-12-27 — Bulletproof DSP Lifecycle, Live Stereo Correlation, Zero-Alloc 60/120Hz Metering & Proportional Bento Polish

### Automated Diagnostic & Engineering Hardening Pass (4 Verified Batches)
- **Bulletproof DSP Start / Stop / Restart Lifecycle:**
  - Added `_lifecycle_lock = threading.RLock()` around `NativeTapEngine.start()` / `stop()`, non-blocking `select.select` handshake timeout (`4.0s`), and clean teardown escalation (`{"cmd":"stop"}` 0.8s → `SIGTERM` 0.6s → `SIGKILL` 0.5s + pipe cleanup) — eliminates concurrent double-start orphan leaks, lingering slow-stop processes, and startup deadlocks.
  - Replaced audio-thread Swift `Array` allocations & ARC inside `FlatLineTap.swift` with preallocated raw buffers (`pendingSecBuf`, `activeSecBuf`, `pendingFirBuf`, `z1L`/`z2L`/`z1R`/`z2R` + `LinearPhaseConvolver.setKernelPtr`), added re-entrancy-safe `teardownAndExit()` locking, and registered CoreAudio `kAudioDevicePropertyDeviceIsAlive` & `kAudioDevicePropertyNominalSampleRate` listeners for clean recovery on unplug or sample-rate changes.
  - Added `_sysAudioBusy` double-click guard and `try/catch/finally` across both stop/start paths in `toggleSystemAudio()`, reconciled `state.systemRunning` automatically from WebSocket telemetry, and throttled idle `/ws/telemetry` heartbeats from `60 Hz → 2 Hz`.
- **Fixed Stereo Correlation & Exact FFT Calibration:**
  - Fixed the frozen Metering Window correlation module — `tickFrame()` now updates `#strip-corr-dot` (`left`, `background`, `boxShadow`) and `#strip-corr-val` text live at the 12 Hz DOM throttle (`BroadcastChannel` verified `+1.00` → `+0.71`).
  - Added full stereo telemetry (`corr`, `rms_l/r`, `tp_l/r`, `vu_l/r`, `lufs`, 32-bin stereo `rta`, `vec`, `wf_slices`, `sample_rate`, `buf_frames`) to Manual/BlackHole `SystemAudioEngine`.
  - Switched `FlatLineTap.swift` FFT windowing from `vDSP_HANN_NORM` to `vDSP_HANN_DENORM` with ENBW (`1.5×`) calibration (exact `-6.0 dBFS` sine readouts instead of `+4.3 dB` hot) and switched band integration to averaged stereo power `0.5*(|FFT(L)|² + |FFT(R)|²)` so out-of-phase (`L = -R`) content never cancels to `-90 dB`.
- **Zero-Alloc 60/120 Hz Metering & Proportional Bento Polish:**
  - Fixed compound CSS selectors (`.strip-mod.is-vert.strip-*`) across `corr`, `translation`, `dsp_hud`, `controls`, and `loudness` — eliminated `dsp_hud` (`+54 px`), `controls` (`±32 px`), and `640×80` Compact Strip (`+18.51 px` → `-8 px` clean gap) overflows, and restored a crisp `7 px` horizontal `.corr-track` inside vertical Bento cells.
  - Capped `ProQCanvas` backing DPR at `1.5×` (matching all meters), cached its compact strip `CanvasGradient`, and added narrow-width label collision guards in `ProQCanvas` (`-18` vs `100` Hz) and `StereoPanFieldCanvas` (`PAN`/`16k` & `40`/`L`).
  - Normalized ballistics with `dtAlpha(a60, dt)` across all 8 smoothed renderers (`RtaMeterCanvas`, `VerticalMeterCanvas`, `StereoVuCanvas`, `LoudnessStripCanvas`, `StereoPanFieldCanvas`, `StereoWidthRadarCanvas`, `ProQCanvas`), eliminated hot `rAF` heap allocations (`DspHudCanvas` `Float32Array` ring, `GoniometerCanvas` XY scratch, `WaveformCanvas` quantized color LUTs, `MacroDynamicsCanvas` LRA scratch, `tickFrame` reusable payload structs), and unified `rAF` scheduling behind a single `_rafId` / `_rafTimer` guard.
- **Whole-App Stability & Leak Fixes:**
  - Moved Apple Music artwork extraction completely off the macOS main thread (`osascript` temp-file helper with `defer` cleanup, eliminating `DispatchQueue.main.sync` UI freezes), removed all `NotificationCenter` / `NSWorkspace` / `DistributedNotificationCenter` observers in `applicationWillTerminate`, deduplicated `_wsReconnectTimer` in `connectTelemetryWS()`, and persisted `mono_check` across preset save/load.

---

## [v1.3.19] — 2026-12-26 — Metering Window Overhaul, Individual Resizing, Crash Fixes & Instant Now Playing

### Root-Cause Fixes (Crash Reports, Now Playing, Per-Module Bento Resizing & Compact Strip)
- **Fixed Unexpected Quit Crashes (`SIGSEGV` + `SIGABRT`):**
  - Replaced `window.performMiniaturize(nil)` with `window.miniaturize(nil)` inside `handleYellowMinimize()` — fixes the infinite recursion stack overflow crash (`FlatLineApp-2026-12-26-152009.ips` & `FlatLineApp-2026-12-25-194758.ips`) whenever minimizing with Metering closed or disabled.
  - Added recursive `sanitizeForJSON()` + `JSONSerialization.isValidJSONObject()` guard inside `jsonLiteral()` — fixes the `NSJSONSerialization` `SIGABRT` crash (`FlatLineApp-2026-12-20-202541.ips`).
- **Fixed Now Playing Detection (Dual-Layer Spotify & Apple Music + Timeout-Safe `osascript`):**
  - Fixed the AppleScript `-2741` syntax error (`set st to ...` → `set isPlaying to ...`) that silently broke Spotify & Apple Music detection, switched scripts to `tell application id "<bundleId>"` wrapped in `with timeout of 1 seconds`, and moved execution to timeout-guarded `/usr/bin/osascript` (zero off-main-thread `NSAppleScript` hangs/crashes).
  - Added instant `DistributedNotificationCenter` observers for `com.spotify.client.PlaybackStateChanged`, `com.apple.Music.playerInfo`, and `com.apple.iTunes.playerInfo` so streaming track changes update immediately without waiting on polls or Automation permission.
- **Individual Per-Module Resizing (Fluid Neighbors) + Row Divider:** Restored per-module drag handles across **all 17 modules** in both Compact Strip and Workstation Bento modes (surrounding modules follow fluidly, double-click resets row/module width) and added a draggable horizontal `.strip-row-divider` seam alongside the center `✥` crosshair puck.
- **Proportional Module Cards:** Fixed cramped/wonky proportions on **Correlation Phase**, **Translation Check Matrix**, **DSP HUD**, **STATS Loudness**, **Output Metering**, and **Quick Controls** so every card scales cleanly inside any cell aspect ratio (`H` and `V`).
- **Compact Strip Default Size + Preset Width & Height Snap:** Tightened Compact Strip default size from `1040×110` to `760×80` and added per-preset width+height snapping (`Strip` `760×80`, `Mastering` `1020×360`, `Mixing` `980×340`, `Transient` `920×310`).
- **Direct Minimize Button on Metering Window:** Added a dedicated `—` minimize/hide button (`#strip-minimize-btn`) directly in the Metering Window header bar.

---

## [v1.3.18] — 2026-12-26 — 2D Bento Metering Grid, Crosshair Resizer, 4-Edge Magnetic Snapping, STATS Loudness Strip & Notch Space Fix

### Layout, Native Windowing, Metering & Now Playing Fixes
- **Aspect-Aware 2D Bento Metering Grid:** Replaced fixed-height workstation `flex-wrap` rows with a 100%-height 2-row CSS Grid Bento engine (`#strip-modules-scroll`), eliminating dead bottom void across all presets and auto-adapting internal layouts (`is-vert` ↔ `is-horiz`), including vertically stacked **L / R** dials on `StereoVuCanvas` when `w / h < 1.35`.
- **MasterBar-Style Universal Center Crosshair Resizer (`✥`):** Added `#strip-center-puck` (`✥`) at `(colSplit%, rowSplit%)` with alignment guide lines and a live `% × %` badge to resize all active modules universally at 60fps (double-click resets to `54% × 58%`).
- **Custom User Metering Presets:** Save, load, and delete named Metering Window layouts (active modules, order, height, Bento split) directly in the Metering Window preset switcher (`flatline_metering_custom_presets_v1`).
- **Adaptive `STATS` Loudness Strip + Fast / Normal / Slow Decay:** Added `LoudnessStripCanvas` (auto `H`/`V` with target baseline threshold line and floating peak-hold tick) inside `STATS`, plus selectable **Fast** (`24 dB/s · 250ms`), **Normal** (`12 dB/s · 650ms`), and **Slow** (`4.5 dB/s · 1400ms`) ballistics across `STATS`, `VU+TP`, and Vertical `dBTP` / `LUFS` meters.
- **4-Edge Magnetic Window Snapping + Higher-Layer Main Z-Order:** Added native AppKit `15 px` edge snapping across all 4 sides (`above`, `below`, `left`, `right`) plus flush alignment and screen borders with optional **Magnetic Group Follow**. Main Window now stays on the higher Z-layer than Metering Window whenever FlatLine Pro is active (never covering Close/Minimize/Fullscreen traffic lights), while Metering still floats above other apps when pinned.
- **Notch Desktop Space Policy & Proportion Rebalance:** Added **Notch Desktop Space Behavior** (`FlatLine Space Only` vs `Pinned to Camera Bezel (All Spaces)` with `.screenSaver` pinning so it never drifts sideways during 3-finger swipes) and rebalanced padding/artwork heights across `Both`, `Now Playing Only`, and `Metering Only`.
- **Now Playing `-1743` Recovery & Browser Media Fix:** Added active-tab-first scanning (plus Microsoft Edge & Vivaldi), explicit macOS Automation `-1743` (`errAEEventNotPermitted`) detection with inline **`Grant Automation →`** recovery via documented `AEDeterminePermissionToAutomateTarget`, and FlatLine Pro Standalone track fallback.

---

## [v1.3.17] — 2026-12-25 — Adaptive Metering Window & Signature DSP Suite

### Adaptive Metering Window, Visual Polish & Signature Active-DSP Features (Part 3 of 3)
- **Renamed to Metering Window + Mini 3-Bar Peak Icon:** Renamed all visible toggles, menus, tooltips, window titles, and Settings tabs from Strip Window to **Metering Window** (preserving internal `localStorage` keys) and replaced the icon with a crisp 3-bar vertical meter + peak line across the Main Window and Notch.
- **Adaptive Morphing Metering Window (Strip ↔ Full Workstation + 4 Presets):** Dragging height past `180 px` (up to `640 px`, double-click handle to toggle `84 ↔ 340 px`) seamlessly morphs the compact horizontal Strip into a multi-row **Full Metering Workstation** with 1-click presets (**Strip**, **Mastering**, **Mixing**, **Transient**).
- **Spectrogram Speed Link & 5 Visual Render Styles:** Added **Link / Detach Waveform Speed** (`wfZoomSec`) plus 5 styles (**HD Crisp**, **Soft Blur**, **Contour / Ridge**, **Peak Heatmap**, **Tiled Block Matrix**).
- **True Proportional Goniometer Scaling:** Removed fixed clamp ratios so the live Goniometer scope scales cleanly to fill resized modules up to `460 px`.
- **Instant Full-History Module Recoloring (Zero Split Seam):** Upgraded `SpectrogramCanvas` to a `1,024`-frame raw typed-array ring and `WaveformCanvas` to dynamic `_lo/_md/_hi` palette mapping so changing color recolors 100% of visible history in a single frame with zero vertical color split.
- **1-Click Translation Check Matrix (Active DSP Edge):** Switch your real output live between **Flat 0 dB**, **Yamaha NS-10**, **Car Stereo**, **Phone Speaker**, **Club PA**, and **AirPods Pro** without mutating your EQ bands.
- **Click-to-Fix Reference Delta EQ (Active DSP Edge):** Overlay a target balance curve (`Balanced Master`, `Modern Pop`, `Club / EDM`, `Acoustic`) inside the FFT menu and click any surplus/deficit hotspot badge to spawn a real 64-bit correction band immediately.
- **Macro-Dynamics LUFS + PSR Timeline:** New 45s scrolling Short-Term LUFS + Peak-to-Short-Term Ratio (`PSR`) & `LRA` history module flagging over-compression (amber) and clipping (crimson).
- **3-Band Stereo Width & Sub-Phase Safety Radar:** Split **Sub / Mid / Air** stereo width & correlation bars with an automatic sub-bass mono-cancellation warning paired with a 1-click **MONO** check button.
- **Release Headlines & v2.0 Note:** Added concise update headlines to every archived release in `CHANGELOG.md` and the GitHub Pages archive, and queued the one-time **What's New** update summary modal for `v2.0`.

---

## [v1.3.16] — 2026-12-25 — Dynamic Studio Island Overhaul & Album Art

### Dynamic Studio Island Overhaul (Part 2 of 3) — Hover Trigger, Expanded Content Modes, Live Resizing, Real Artwork & Smooth Auto-Vanishing Volume Ear
- **Reliable "Hover to Show" Trigger (`NotchHoverContainerView`):** Wrapped the Notch WebView in an always-active AppKit `NSTrackingArea(.activeAlways)` container so hovering the camera notch expands the Island reliably even when Settings or another app has focus.
- **Expanded Content Mode Setting:** Added **Both (Now Playing + Meter)**, **Now Playing Only**, and **Metering Module Only** in `Settings → Appearance → Dynamic Studio Island`, synced instantly across Settings, Notch, and native panel height constraints.
- **On-the-Spot Live Notch Resizing:** Added drag handles on the bottom edge and both bottom corners (`360–680 × 136–340 px`, double-click to reset) with a live size pill and `ResizeObserver`-scaled Goniometer/canvases across all content modes.
- **Cleaner Left Ear (Icon-Only FFT Pulse):** Removed the module text tag beside the left-ear mini spectral bars so only the 5-bar pulse is shown.
- **Real Now Playing Artwork & Accurate Media Sources:** Added cached `96×96` album artwork fetching for Spotify (HTTPS artwork URL) and Apple Music (raw AppleScript artwork bytes), locale-safe decimal parsing, and smart browser tab media detection across Chrome, Arc, Safari, and Brave (YouTube, YouTube Music, Spotify Web, SoundCloud, Tidal, Bandcamp, Twitch, Vimeo, Netflix).
- **Auto-Vanishing Right-Ear Volume Bar + Idle Display Options:** Volume bar & `%` now smoothly appear only when adjusting volume/mute or expanded, and fade away at rest to reveal the user-selectable **Right Ear Idle Display**: **Status Dot + Clip Flash**, **Sample Rate / Engine Chip**, or **Pure Empty Stealth**.
- **Butter-Smooth Volume Peek Animation:** Fixed snappy/jittery `NSWindow.animator()` frame fighting CSS transitions by keeping the Ambient Ears `NSPanel` fixed-width during volume peeks and using a delayed non-animated shrink in Stealth mode so animations run 100% on GPU CSS.

---

## [v1.3.15] — 2026-12-25 — Lock-Free DSP Engine & Battery Optimization

### Performance & Engine (Part 1 of 3) — Lock-Free Real-Time Audio Pipeline, Silence Throttle, Double-Blur Removal, Typed-Array Waveform Ring & Core Fixes
- **Lock-Free Real-Time Audio→UI Pipeline (`FlatLineTap.swift` & `dsp.py`):** Replaced blocking `os_unfair_lock_lock` inside `processBlock` with a non-blocking `trylock` config mailbox and lock-free double-buffered `ScalarSnapshot` (`OSMemoryBarrier()`), and swapped `SystemAudioEngine`'s callback to an atomic immutable config tuple (`_active_cfg`) — zero mutex stalls or XRuns during heavy EQ drags.
- **Zero-Latency Silence Throttle (`FlatLineTap.swift`):** Automatically drops telemetry JSON output from `60 Hz → 5 Hz` after ~3s of silence (`< -70 dBFS`), waking back to `60 Hz` in `< 16ms` on the first sample.
- **10–15 Hz Numeric Readout Throttle & Preallocated `WaveformCanvas` Ring:** Throttled numeric text labels (`LUFS`, `dBTP`, `PLR`, `CORR`, `LAT`, `LOAD`, `IN/OUT dB`) to `~12 Hz` (`85ms`) while keeping all bars, needles, and canvases at native `60/120 Hz`; replaced `WaveformCanvas`'s JS object array with a zero-allocation `16,384`-sample typed-array circular buffer (`Float64Array`/`Float32Array`/`Uint8Array`).
- **GPU Double-Blur Elimination & `1.5×` DPR Cap:** Disabled redundant CSS `backdrop-filter: blur(...)` on native macOS windows already backed by hardware `NSVisualEffectView`, removed duplicate Notch CSS rules, and capped live meter canvas DPR at `1.5×`.
- **Desktop Space Background Ring Ingestion:** Kept `WaveformCanvas` and `SpectrogramCanvas` ingesting WebSocket ring history while `document.hidden` (0 GPU draw while away, uninterrupted graphs when returning).
- **Auto-Follow Direct Tap Output:** Automatically retargets `FlatLineTap` to the new macOS default output device UID when **Auto-Switch** detects a headphone/speaker change.
- **Core UX & Safety Fixes:** Fixed Menu Bar icon toggle-off race (clicking icon again cleanly closes popover), added **Quick Profile / Preset Switcher** inside the SF Pro Menu Bar popover, fixed yellow minimize reopening an explicitly closed Strip Window (`stripExplicitlyClosed`), and added a **single-instance launch guard**.

---

## [v1.3.14] — 2026-12-24 — Notch Clipping Fix, Now Playing & SF Pro Menu Bar

### Fixed & Polished — Notch Clipping & Now Playing, Live Menu Bar Sync, Unified SF Pro Font, Strip Close Fix & Lower Idle Power
- **Notch Analyzer Clipping & Missing Buttons Fix:** Fixed `.notch-mod-canvas` intrinsic sizing stretching `.notch-stage` and pushing bottom controls off-screen by adding `min-height: 0; overflow: hidden` on `.notch-body`/`.notch-stage`, `position: absolute; inset: 0` on canvases, and raising expanded Notch height to `196px` so the Now Playing strip, analyzer stage, and bottom buttons all fit proportionally.
- **Notch Now Playing Fix (`NSAppleEventsUsageDescription` + Browser & Media-Key Fallback):** Added the missing `NSAppleEventsUsageDescription` key to `Info.plist`, expanded polling to cover Spotify, Apple Music, and active Chrome/Safari/Arc/Brave tabs, and added native `NX_KEYTYPE_PLAY`/`NEXT`/`PREVIOUS` media-key fallback.
- **Menu Bar Popover Live Sync & Proportional Redesign:** Fixed `Main EQ` staying highlighted after hiding/minimizing the Main Window, kept the popover open during window/mode toggles for instant feedback, and reconstructed the popover (`304×346`) with balanced Control Center spacing.
- **Unified SF Pro Typography:** Replaced remaining `ui-monospace` / `Menlo` declarations inside the Menu Bar popover, floating menus, and Strip meter canvas labels with `SF Pro Text` + `tabular-nums`.
- **Strip Window Ghost-Reopen Fix & Real Idle Power Savings:** Destroyed `stripWindow` + `stripWebView` cleanly on close (~105 MB RAM freed immediately), guarded `handleYellowMinimize()` against double-opens, propagated `window.__onMainWindowVisibility(false)` directly to the Main Window so its 60fps `rAF` loop pauses immediately when hidden/minimized, and removed deprecated `WKProcessPool` (zero Swift compiler warnings).

---

## [v1.3.13] — 2026-12-24 — Auto-Switch, Per-App Bypass, Hotkeys & Now Playing

### Added & Fixed — 4 macOS-Native Features (Auto-Switch, Per-App Bypass, Menu Bar Quick Popover & Hotkeys, Notch Now Playing), Universal Strip Scrolling & Protected Drag-to-Reorder
- **Auto-Switch Profile by Audio Output (CoreAudio UID):** Automatically remembers and restores your last-used headphone profile, target, and phase engine per macOS output device UID (`Settings → Audio & DSP`).
- **Per-App Direct Tap Bypass (`CATapDescription`):** Native running-app picker in `Settings → Audio & DSP` lets you bypass DAWs (Logic Pro, Ableton) or voice calls (Zoom, Discord) via `--exclude-pids` in `FlatLineTap` while calibrating music & browser apps in 64-bit.
- **Interactive Menu Bar Quick Popover & Global Hotkeys:** Upgraded the menu bar tray icon to a sleek frosted studio popover matching the prototype (`ON/OFF`, `MONO`, `A/B`, `Phase Engine`, live `MIX` & `TRIM` sliders, `Eco Mode`, `Main EQ`, `Strip`, `Settings`, `Quit`) plus zero-permission Carbon global hotkeys (`⌃⌥B` Bypass, `⌃⌥M` Mono Check, `⌃⌥A` A/B Compare).
- **Mono Check Across All DSP Engines:** Added zero-allocation L+R mono summing to `FlatLineTap.swift`, `dsp.py` (`SystemAudioEngine` + `DirectTapEngine`), `server.py`, and `static/dsp-web.js` (`WebAudioEngine`).
- **Notch Now Playing (Apple Music & Spotify):** Added a compact Now Playing strip inside the expanded **Dynamic Studio Island** with track title, artist, progress bar, and play/pause/skip controls (polls only while expanded — 0% idle CPU and never auto-launches players).
- **Universal Strip Page-Scrolling Bug Fix:** Added vertical-to-horizontal `wheel` scroll translation across `#strip-modules-scroll` and gated Spectrogram/Goniometer wheel shortcuts behind `Option (⌥)` so hovering over ANY Strip module (including Waveform) scrolls smoothly like a page.
- **Protected Strip Module Drag-to-Reorder with Memory:** Added a hover-only `⋮⋮` drag grip on every Strip module so you can reorder modules intentionally without accidental moves or dragging the window, saved persistently in `localStorage` with a **Reset Module Order** option in the `⊞` menu.

---

## [v1.3.12] — 2026-12-24 — FlatLine Pro Rebrand & Flatten-the-Curve Intro

### Rebrand, UX & Fixes — FlatLine Pro Rebrand, "Flatten the Curve" Launch Intro, 4 macOS Volume-Override Fixes & Strip Window Smoothness
- **FlatLine Pro Rebrand (Internal IDs Preserved):** Renamed all visible app surfaces, menus, window titles, installers (`FlatLine-Pro-v1.3.12.{pkg,zip}`), README, Industrial DSP Manual PDF, and GitHub Pages site to **FlatLine Pro** as one clean unified name while keeping `CFBundleIdentifier` (`com.flatlinereference.studio`), `Application Support` data, and `localStorage` keys completely untouched.
- **Proportionally Sized "Flatten the Curve" Launch Intro:** Replaced the old quote splash with a crisp, non-overlapping **FlatLine Pro** wordmark and live 60fps canvas animation sweeping a jagged raw curve into a razor-flat `0 dB` line (~1.0s, click/key to skip, auto-skipped in Eco Mode).
- **4 macOS Volume-Override Fixes (`FlatLineApp.swift` + Settings):**
  - Added live Accessibility/tap status badge (`● Active` / `● Needs Accessibility` / `● Retrying…`) beside **Replace macOS Volume Pop-up** with automatic `1.5s` polling retry after prompting.
  - Added self-healing `CGEventTap` verification & recreation on `didBecomeActive` and macOS wake (`NSWorkspace.didWakeNotification`).
  - Added `canControlSystemVolume()` pass-through so volume keys still go to macOS when an output device/DAC isn't CoreAudio-settable.
  - Added `forcePeek` so explicit volume key presses still show the Notch volume peek at `0%` and `100%`.
- **Strip Window Zero-Drop Smoothness:** Cached 32-band RTA bar colors per palette, quantized & deduplicated `WaveformCanvas` `ctx.fillStyle` changes, converted `GoniometerCanvas` heatmap/trail rendering to zero-allocation loops + O(1) ring indexing, skipped Main-only `updateMeters()` in Strip/Notch views, and `rAF`-coalesced the Strip `ResizeObserver`.

---

## [v1.3.11] — 2026-12-22 — Eco Mode Battery Toggle & Smoother Notch Transitions

### Performance & UX — Shared WebKit Pool, Eco Mode Battery Toggle, Smoother Notch Transitions, Click-Outside Collapse & Main Window Strip Toggle Ring
- **Always-On RAM & CPU Savings (Full 60fps Preserved):**
  - Shared a single `WKProcessPool` across Main, Strip, Settings, Notch, and floating menu WebViews instead of spawning separate WebKit processes per window.
  - Destroyed closed `settingsWindow` and `stripMenuPanel` `WKWebView` instances on close to release idle RAM immediately.
  - Scoped canvas allocation strictly to each window's `VIEW_MODE` and lazily instantiated the 6 Notch analyzer canvases on first expanded render.
  - Paused the Notch render loop in collapsed `Stealth` mode, throttled idle `Ambient Ears` bars to `30 Hz` (`15 Hz` in Eco Mode), and disabled `TopEdgeTrackingView` mouse tracking when Auto-Hide Top Bar is off.
- **Opt-In Low-Power / Eco Mode (`Settings → Appearance`):** Added a **Low-Power / Eco Mode** switch that caps live analyzers at `30 fps` (`15 Hz` idle notch) and disables heavy GPU `backdrop-filter` glass blur while keeping 64-bit audio DSP untouched.
- **Smoother Notch Animations & Click-Anywhere Collapse:** Animated Notch expand/collapse and volume peek/retract frames with `NSAnimationContext` (`240ms`, ease-out cubic-bezier `(0.22, 1, 0.36, 1)`) matching CSS transitions, and added local + global click monitors so clicking anywhere outside the expanded Notch collapses it immediately.
- **Main Window Strip Toggle & Active Ring:** Updated `#strip-mode-btn` on the Main Window to toggle the Strip Metering Window on/off cleanly and added a high-contrast circular active border (`#strip-mode-btn.strip-active-ring`) synced across Main, Strip, Notch, and the Menu Bar tray.

---

## [v1.3.10] — 2026-12-22 — Rounded Camera Notch & Native Volume Meter Peek

### Fixed & Added — Rounded MacBook Camera Notch Corners, Minimalistic Live Volume Meter, Right-Only Volume Peek, Optional macOS Volume OSD Replacement & 4 Notch/Window Bug Fixes
- **True Rounded Notch Corners & Concave Shoulders:** Fixed the opaque `html` background behind `body.view-notch` (`html.view-notch, html:has(body.view-notch), body.view-notch { background: transparent !important; }`), set `document.documentElement.style.background = 'transparent'` immediately on boot, and enabled `WKWebView.underPageBackgroundColor = .clear` (macOS 12+) so all Notch states (`Stealth`, `Idle Ears`, and `Expanded`) render crisp rounded bottom corners and seamless `12×12` concave top shoulders.
- **Minimalistic Right-Ear Volume Meter (Replaces LUFS):** Replaced the right-ear `LUFS` readout with a native-style speaker icon + slim horizontal volume bar (`transform: scaleX(...)`). Adjusting volume or muting smoothly reveals the exact `%` (or `MUTE`) for `1.6s`, keeping `Stealth` and `Idle Ears` strictly `32px` tall with zero bottom pop-down.
- **Asymmetric Right-Only Peek & Zero Overlap:** Anchored the Notch frame to the physical MacBook camera width (`auxiliaryTopLeftArea` / `auxiliaryTopRightArea`). In `Stealth`, the left ear stays hidden and only the right side peeks out on volume changes or mute; in `Idle Ears`, the left ear stays completely stationary while only the right wing widens. Added scroll-wheel volume adjustment on `.notch-ear-right` and click-to-mute on the speaker icon.
- **Optional macOS Volume Pop-up Replacement (`CGEventTap`):** Added an opt-in **Replace macOS Volume Pop-up** switch in `Settings → Appearance` that intercepts media volume keys (`NX_KEYTYPE_SOUND_UP` / `DOWN` / `MUTE`) to suppress Apple's Control Center OSD when macOS Accessibility permission is granted, with automatic fallback to passive CoreAudio live volume tracking.
- **4 Notch & Multi-Window Bug Fixes:**
  - Fixed `setNotchIsland` forcing `expanded: false` (and `handleScreenChange` resetting expanded state) when settings changed while the Notch was open.
  - Added `toggleStripMode` bridge action and `window.__onStripWindowVisibility` sync so the Notch `⊞` button toggles the Strip Window cleanly with live active-state highlighting instead of only opening it.
  - Prevented secondary windows (`?view=strip`, `?view=settings`, `?view=notch`) from racing `setNotchIsland` on startup or `storage` events (`syncNative = VIEW_MODE === 'main'`).
  - Removed the dead `#notch-ear-lufs` update in `tickFrame()` and synced initial system volume plus Main/Strip window visibility immediately on Notch `webView(_:didFinish:)`.

---

## [v1.3.9] — 2026-12-22 — 60fps Vsync Engine, 50% Refactor & Resizable Goniometer

### Performance, Refactor & Added — 50% Codebase Refactor, 60fps / Vsync Smoothness Engine, 5 Latent Bug Fixes & Resizable Stereo Goniometer
- **~50% Codebase Refactor (18,530 → ~9,300 lines):** Consolidated Python backend, HTML/CSS/JS studio modules, native Swift apps (`FlatLineApp`, `FlatLineTap`, `GenerateIcon`), and shell scripts with full DSP, API, `localStorage`, and Swift↔JS contract parity.
- **60fps / Vsync Performance Engine:**
  - **60 Hz Telemetry Pipeline:** Upgraded `FlatLineTap` timer to `1/60`s on a dedicated serial queue with `2ms` leeway and preallocated reusable ring/FFT scratch buffers; added monotonic `seq` tracking in `dsp.py` and shared single-encode JSON broadcasting in `server.py` `/ws/telemetry`.
  - **`ProQCanvas` Caching & Coalesced Drag:** Cached CSS variables, static grid/labels onto an offscreen canvas, EQ curves, and phase overlay behind `state._dspRev`; replaced `shadowBlur` in `phaseFocusMode` with a fast translucent stroke; cached `getBoundingClientRect()` and coalesced `pointermove` band dragging to `requestAnimationFrame`.
  - **Strip Meters & Deduplication:** Added cached strip theme/module palettes (`invalidateStripPaletteCache()`), `seq`-deduplicated ingestion for `WaveformCanvas`, `GoniometerCanvas`, and `SpectrogramCanvas`, an offscreen 1-px scrolling `SpectrogramCanvas` blit with 32-entry color LUT, O(1) `_head` ring indexing + gradient-free `silk_hd` rendering in `WaveformCanvas`, and reused typed arrays/gradients in `RtaMeterCanvas` & `VerticalMeterCanvas`.
  - **Render Loop & Hot-Plug Hygiene:** Skipped WebSocket, `rAF`, and hot-plug polling in `?view=settings`; paused rendering when `document.hidden` or the Main Window is hidden; added a 2.5s TTL cache to `list_outputs()` and restricted hot-plug polling to the Main Window at `6s`; dirty-checked meter DOM writes and called `normTelem()` once per frame.
  - **GPU Compositing & Glass Tuning:** Switched `.meter-fill` to `transform: scaleX(...)` with `will-change: transform`, removed conflicting `left` transitions on `.meter-tp-tick` and `.corr-dot`, added `contain: layout style paint` and `translateZ(0)` on canvases, and tuned `backdrop-filter` blur radii (`24–36px` → `14–18px`).
- **Resizable Stereo Goniometer (`M/S`):** Added a drag resize handle (`72–360 px`, default `110 px`, double-click to reset) to the Strip Goniometer module, removed the fixed square lock, and persisted width in `stripWidths`.
- **5 Latent Bug Fixes:**
  - Fixed undefined `applySingleModuleColor('spectrogram', ...)` → `setModuleColorMode('spectrogram', ...)` in `static/app.js`.
  - Hoisted `applyPhaseMode`, `applyFftSpeed`, `applyDbScale`, and `syncFftBtnLabel` to module scope for `handleStripPopupSelection`.
  - Fixed `applyPreset(preset)` passing an object instead of string `pid`.
  - Fixed dead `.app-shell` selectors in `static/styles.css` (`body.view-settings/strip/notch` → `.studio-app`).
  - Fixed `autoeq.py` `_load_custom_profiles()` duplicate entries by rebuilding `self.entries` from `self.by_id.values()`.

---

## [v1.3.8] — 2026-12-22 — Zero Gain-Spike Lock, 5 Goniometer Modes & Notch Polish

### Fixed & Added — Zero Gain-Spike Multi-Window DSP Lock, Single-Space Strip Window, 5 Frequency-Aware Goniometer Modes, Modular Dock Icon, Waveform Quick Dropdown & Upgraded MacBook Camera Notch
- **Zero Microsecond Loud Gain Spike (Strip / Settings / Notch):** Locked CoreAudio `POST /api/dsp/update` strictly to the authoritative Main Window (`VIEW_MODE === 'main'`); secondary windows now sync user edits via `BroadcastChannel` without ever sending stale `0 dB` headroom frames on open or settings toggle.
- **Strip Window Single Desktop Space:** Removed `.canJoinAllSpaces` from `stripWindow.collectionBehavior` so the Strip Metering Window stays cleanly on the single macOS Desktop Space where you placed it.
- **5 Frequency-Aware Stereo Goniometer Modes (`M/S`):** Added **1. Classic Phosphor Lissajous**, **2. 3-Band Polar Rings (Red Low · Green Mid · Blue High)**, **3. Spectral Polar Fan**, **4. Half-Circle Mastering Radar (180°)**, and **5. Persistence Density Heatmap** — switchable via both the `⊞` Strip Quick Menu (`Goniometer Mode`) and the hover pill (`#strip-gonio-mode-chip`) on the Strip Goniometer module.
- **Modular Dock (`01`) Strip Window Icon:** Replaced the old arrow+pill icon on the Main Window top bar with the crisp **Modular Dock** vector icon.
- **Waveform Quick HD Mode Dropdown:** Added an inline `#strip-wf-shape-sel` dropdown right on the Strip Waveform module to switch all 8 HD Waveform modes without opening Settings.
- **MacBook Camera Notch Dynamic Studio Island Polish:**
  - **Zero Cropping:** Expanded Notch height to `176px` with fixed `92px` meter stage + `28px` bottom controls so `VU`, `WAVE`, `RTA`, `SPEC`, `EQ`, and `M/S` never clip off the bottom edge.
  - **Authentic Rounded Cutout & Concave Shoulders:** Enabled transparent `WKWebView` layer backing, `14px` idle / `24px` expanded bottom corners, and `12×12` concave top shoulder curves so the Notch Island melts seamlessly into the MacBook display bezel.
  - **Live Width Sliders & Interactive Preview Model (`Settings → Appearance`):** Added **Idle Ambient Ears Width (`270–440 px`)** and **Expanded Island Width (`380–620 px`)** sliders paired with a live interactive Notch preview right inside Settings.

---

## [v1.3.7] — 2026-12-20 — MacBook Camera Notch Dynamic Studio Island

### Added & Fixed — MacBook Camera Notch Dynamic Studio Island, Draggable Settings Window & Main Window Toggle Upgrades
- **MacBook Camera Notch — Dynamic Studio Island (`?view=notch`):**
  - Native borderless floating `NSPanel` anchored seamlessly to MacBook Air M2/M3/M4 & MacBook Pro 14"/16" camera cutouts (`NSScreen.safeAreaInsets.top > 0`), auto-hiding cleanly on external non-notch displays.
  - **6 Rotatable Live Studio Modules (No Headphone Name Clutter):** Rotate right inside the Dynamic Island via `‹ / Module / ›` across **HD Waveform (`WAVE`)**, **32-Band Live RTA (`RTA`)**, **Spectrogram (`SPEC`)**, **Stereo Analog VU (`VU`)**, **Reference EQ (`EQ`)**, and **Stereo Goniometer (`M/S`)** — each proportionally framed inside the island.
  - **Ambient Ears & Stealth Modes:** Left ear shows a 5-bar live spectral pulse + active module tag; Right ear shows live `LUFS` + instant crimson `CLIP!` flash.
  - **Full Settings Controls (`Settings → Appearance`):** Opt-in master toggle with parent-anchored dependency locking for **Idle Appearance (`Ambient Ears` / `Stealth`)**, **Expand Trigger (`Hover to Show` / `Click to Show`)**, and **Default Preview Module**.
- **Freely Draggable Independent Settings Window:** Wired `.settings-header` and `.settings-nav` empty space to native macOS `performDrag(with:)` so the independent Settings window moves smoothly across any display.
- **3 Main Window Toggle Upgrades:**
  - **Menu Bar Live Checkmarks:** `✓ Main Studio Window (⌘1)` and `✓ Toggle Strip Metering Module (⌘⇧M)` both show live synced checkmarks.
  - **Strip Window `EQ` Toggle Pill:** Replaced the ambiguous `⤢` arrow on the Strip Window with a clear glowing **`EQ`** button to toggle the Main Window on/off.
  - **Dock Icon Reopen:** Clicking the FlatLine Reference Dock icon always brings the Main Window to front, even when only the Strip Window is visible.

---

## [v1.3.6] — 2026-12-20 — 3 Independent Native Windows & Direct Tap Output Fix

### Added & Fixed — 3 Independent Native Windows (Main + Strip + Settings) & Direct Tap Auto-Physical Output Fix
- **3 Independent Native macOS Windows (View Main + Strip Simultaneously!):**
  - **Main Studio Window (`?view=main`), Floating Strip Metering Window (`?view=strip`), and Dedicated Settings Window (`?view=settings`)** now run as 3 completely independent native macOS windows (`NSWindow`).
  - You can keep **both** the Main Parametric EQ Window and the Floating Strip Window open side-by-side while mixing, or close either one independently!
  - Opening **Settings (`⌘,`)** from the Strip Window, Main Window, or macOS Menu Bar always launches a crisp, uncropped `780×580` native Settings Window.
  - Added real-time cross-window sync (`BroadcastChannel` + `storage` events) so changes to EQ, profiles, themes, Waveform HD tuning, FFT styles, or Output Metering update all open windows instantaneously at 60 FPS.
- **Direct Tap Auto-Physical Output Fix:** Sorted physical audio outputs above virtual drivers (`BlackHole 2ch`, `ZoomAudioDevice`) and prioritized your active macOS default physical output (`is_default && !is_virtual`, labeled `(Active)`) so Direct Tap Live always routes processed audio straight to your active headphones or speakers instead of silently routing to a virtual sink.

---

## [v1.3.5] — 2026-12-20 — 8 HD Waveform Shapes, 5 FFT Styles & Option 01 Settings

### Added & Fixed — FlatLine Pro HD 60 FPS Audio-Rate Waveform (8 Shapes), Vertical Output Meters, 5 FFT Styles, Apple-Grouped Option 01 Settings, Option B Tray Menu & Unified Dark Profile Menu
- **FlatLine Pro HD 60 FPS Audio-Rate Waveform (8 Mastering & Mixing Shapes):**
  - Streams true sub-millisecond `128`-sample bipolar `[min, max, rms]` audio-rate slices (~375 slices/sec) from both Standalone Web Audio and macOS CoreAudio Direct Tap, anchored with a `45 ms` lookback buffer for jitter-free 60/120 Hz V-Sync scrolling at 1px Retina sharpness.
  - Replaced Waveform's color modes with **8 exclusive HD Audio-Rate Modes** (each with a short 1-sentence description): `Audio-Rate Bipolar (MiniMeters+ HD)`, `Dual-Envelope HD`, `Silk Luminous Core`, `Mastering Split`, `Multiband 3-Layer HD`, `Crest & Dynamics HD`, `Mid / Side Width Overlay`, and `Sub-Bass Isolation HD`.
  - Upgraded to the **5-Zone Perceptual Full-Spectrum Luminous Color Engine** (Red Sub → Gold Low-Mid → Mint/Emerald Mids → Ice Cyan/Blue Highs → Lavender/Pink Air) with 4 live tuning sliders (`Visual Trim`, `Green / Mid Pop`, `Pastel Luminosity`, `Color Contrast`), Channels (`Mono`, `Stereo L·R`, `Mid · Side`), and Time Windows (`1s`–`2m`).
  - **Background Window-Switch "Flat Tail" Fix:** Added a strict `> 120 ms` gap-break guard so switching windows never stretches a flat horizontal tail across throttled frames.
- **Full-Width Edge-to-Edge Strip Expansion & Zero-Gap Proportional Scaling:** Expanded Strip Window max bounds to full screen width × `280px` height and gave stretchable modules proportional `flex-grow` weights so resizing wider expands all modules evenly alongside Waveform with zero blank gaps; fixed horizontal trackpad scrubbing over Waveform (`Option + Vertical Scroll` or `− / +` pills for Trim).
- **Output Metering Redesign:** Placed the `VU+TP` cycle toggle cleanly **beneath** Twin Analog VU needles; upgraded **4× dBTP** and **EBU R128 LUFS** to **vertical stereo meters** with the toggle **beside** them and glowing visual **Threshold Lines** (`-23` to `-8 LUFS` and `-1.0 / -0.3 / 0.0 dBTP`).
- **FFT / RTA 5 Visual Styles & History Speeds:** Added `Bars`, `Smooth Filled Curve`, `LED Segmented Rack`, `Mirrored Dual-Axis`, and `Line + Peak Ghost Ribbon` plus `Fast / Normal / Slow` history speeds in both `⊞` Strip Quick Menu and Settings.
- **Option 01 Main Settings Redesign:** Reorganized Settings into **6 Apple-grouped inset tabs** (`Audio & DSP`, `Appearance`, `EQ & Graph`, `Metering & Strip`, `General & Data`, `Shortcuts & About`) with collapsible `Waveform HD` & `Strip Modules` accordions and **strict parent-anchored dependency disabling**.
- **Unified Dark Frosted Glass Headphone Dropdown & Unclipped Strip Toast:** Matched the Strip Profile/Preset switcher to the dark frosted `⊞` panel, and anchored Strip mode toasts as a compact unclipped bottom-center micro-pill.
- **macOS Menu Bar Tray Option B:** Grouped `✓ Calibration Active` and `✓ Toggle Strip Metering Module` (`⌘⇧M`) together with live synced checkmarks, plus quick `Profile / Preset ▸` and `Phase Engine ▸` submenus.
- **True Stereo `Reference Groove`:** Fixed Standalone Reference Groove right-channel routing with stereo chord & hi-hat spread so all stereo meters test accurately out of the box.

---

## [v1.3.4] — 2026-12-19 — Pink-Compensated RGB Waveform & Zero-Flash Resize

### Fixed & Added — Balanced Pink-Compensated RGB Waveform, 60 FPS Continuous Interpolation, Zero-Flash Resize, LUFS Goniometer AGC, Per-Module Shortcuts & Tight Strip Menu
- **Balanced Pink-Noise Compensated Waveform RGB:** Added `+4.5 dB/oct` pink-noise slope compensation (`(f / 1000)^1.45`) before summing Linear LR4 crossover bands so Red (Low), Green (Mid), and Blue (High) sit on equal visual footing instead of bass dominating red.
- **Butter-Smooth 60 FPS Continuous Waveform:** Removed `30 ms` capture throttle and added sub-pixel linear interpolation with overlapping slices so `2s` / `5s` short zooms render as a cohesive continuous ribbon with zero stuttering or comb-tooth gaps; moved `L`/`R` (`M`/`S`) channel tags to the left edge so they never collide with top-right badges.
- **Zero-Flash Live Strip Window Resizing:** Guarded canvas pixel reallocation across all Strip modules and synchronously repaint the last cached telemetry frame inside `resize()` + `ResizeObserver`, eliminating black flashes while dragging Strip Window edges.
- **LUFS-Calibrated Larger Stereo Goniometer (`M/S`):** Added LUFS-baseline calibrated Auto-Gain (`AGC`) with soft `tanh` outer-ring protection, luminous phosphor sample dots, and scroll-wheel scope zoom (`-6..+18 dB`) so normal music fills ~75% of the stereo circle cleanly.
- **Per-Module Inline Hover, Scroll & Click Shortcuts:** Zero-clutter micro-chips fade in on module hover (`WAVE` live trim `−/0dB/+`, scroll-wheel trim, zoom & channel pills; `RTA` speed & dbl-click clear; `SPEC` palette & scroll floor dB; `M/S` AGC & scroll zoom; `PAN` drift hold & dbl-click clear; `EQ` ±dB scale; `VU` & `LUFS` baseline cycle; `IR` click to cycle Phase Engine; `DSP HUD` dbl-click to reset XRuns).
- **Flush & Reliable Two-Pane Strip Menu (`⊞`):** Anchored the floating dark glass panel flush (`2px` gap) above or below the Strip Window with dynamic `flex-end`/`flex-start` alignment, and added global mouse-click monitoring + app-resign + move/resize auto-close so the menu never gets stuck open.

---

## [v1.3.3] — 2026-12-19 — Spectral Core RGB, Per-Module Colors & Two-Pane Menu

### Added — FlatLine Pro Spectral Core RGB, Per-Module Colors, LUFS Baseline, Waveform Upgrades & Custom Floating Two-Pane Menu
- **FlatLine Pro True Spectral Core RGB (Linear LR4 Crossover):** Upgraded multi-band coloring from log-dB averages to true **4th-order Linkwitz-Riley (`LR4`) linear RMS power integration** (`240 Hz` / `2.4 kHz`) with dominant transient peak halo, linear RMS tonal body, and high-frequency air core.
- **Per-Module Independent Color Palettes:** Every Strip Window module now has its own independent color selector (e.g., `FlatLine Pro Spectral Core` on Waveform + `Thermal / Inferno` on Spectrogram simultaneously), alongside the quick Global Color preset.
- **Selectable LUFS / 0 VU Baseline (`-23`, `-18`, `-16`, `-14`, `-12`, `-9 LUFS`):** Calibrates `0 VU` on both Main Window & Strip Window Stereo Analog VU meters and target coloring on the Studio Loudness Block so modern tracks hover cleanly around `0 VU` instead of pinning red.
- **Waveform Pro Controls:**
  - **Channels:** `Mono (L+R)`, `Stereo Split (L / R)`, and `Mid / Side (M / S)`
  - **Visual Amplitude Trim:** `-12 dB` to `+18 dB` display gain (never alters audio)
  - **Time Zoom:** `2 sec`, `5 sec`, `15 sec`, `30 sec`, `1 min`, and `2 min` circular time-bucket history
- **Fixated Strip Window on Module Resize + Memorized Position/Size:** Resizing a module inside the Strip Window now grows/shrinks only that module without moving the outer Strip Window frame; Strip Window `x, y, width, height` is automatically memorized and restored across toggles.
- **Custom Dark Two-Pane Floating Strip Menu (`⊞`):** Replaced generic macOS system `NSMenu` with a sleek custom borderless dark two-pane floating glass panel (`NSPanel`) featuring active blue category pills, blue `✓` checkmarks, multi-toggle without closing, and inline Waveform Trim slider.

---

## [v1.3.2] — 2026-12-19 — True Additive RGB & 4 Studio Debug Modules

### Added & Fixed — Option A True Additive RGB, 4 Pro Debug Modules, Grouped Minimal Strip Menu & Pinned Actions Fix
- **Option A — True Additive RGB (Serato / MiniMeters):** Replaced green-heavy 1D centroid RGB with true 3-channel additive mixing (`R = Low`, `G = Mid × 0.76` Rec.709 luminance tamed, `B = High × 1.48` pink-slope compensated) so simultaneous Bass + Air blends cleanly into vivid **Magenta/Violet** instead of green.
- **4 New Studio Debug & Visualization Modules in Strip Window:**
  - **Live Scrolling Spectrogram (`SPEC`):** 20 Hz–20 kHz waterfall heat-map revealing resonances, hum, and Bluetooth codec cutoffs.
  - **Stereo Pan & Driver-Balance Field (`PAN`):** Per-frequency `L ↔ R` balance & stereo width field for checking mono sub-bass and headphone driver matching.
  - **Live Impulse Response Debugger (`IR`):** Real-time impulse visualizer comparing causal zero-pre-ringing (`Natural 2×` / `Zero Latency`) vs. symmetric `Linear Phase FIR` pre-ringing.
  - **Real-Time DSP & Latency Diagnostics HUD (`LAT / LOAD / XRUN`):** Live CoreAudio callback timing, total pipeline latency (`ms`), CPU load sparkline, and dropout counter.
- **Concept 01 — Ultra-Minimal 5-Row Grouped Strip Menu (`⊞`):** Collapsed all 14 modules + 8 color modes into 5 clean grouped native macOS submenus (`Analyzers ▸`, `Stereo & Phase ▸`, `Metering & Debug ▸`, `Quick Controls ▸`, `Meter Color ▸`).
- **UI Bug Fix — Pinned Strip Actions:** Wrapped Strip modules inside a dedicated horizontal scroll track (`.strip-modules-scroll`) so **`Profile ▾`, `ON`, `⊞`, `📌`, and `⤢`** stay permanently pinned on the right edge and never clip off-screen even when many modules are enabled or stretched wide.

---

## [v1.3.1] — 2026-12-19 — Elastic Per-Module Resizing & 8 Color Modes

### Added — Elastic Per-Module Resizing, Vertical Strip Scaling & 8 Pro Meter Color Modes
- **Per-Module Resize Handles (`⋮`) + Automatic Strip Window Following:** Drag the right edge of **EQ Preview**, **32-Band RTA**, **Scrolling Waveform** (stretch up to `760 px`!), or **Output Meter** directly—the native macOS Strip Window automatically expands/contracts in lockstep with zero empty gaps. Double-click any handle to reset.
- **Vertical Strip Window Resizing (`68 px → 200 px`):** Drag the bottom edge (or native macOS window border) to expand the Strip Window into a tall studio metering rack. EQ & RTA reveal dB/Hz scale labels, Goniometer scales proportionally as a true square, and custom widths/height persist automatically.
- **Adaptive Centered Stereo Analog VU Canvas:** Replaced fixed-height SVG VU dials with a dedicated centered HiDPI canvas (`StereoVuCanvas`) anchored cleanly to radius so the twin VU meters never sink when resized tall.
- **8 Pro Meter Color Modes (Synced Across Every Strip Module):**
  - **RGB (Spectral)** — real-time frequency-mapped Low/Mid/High colors from live 32-band RTA energy
  - **3-Band Split (DJ)** — layered Crimson Low · Warm Amber Mid · Electric Blue High
  - **Greyscale**, **Thermal / Inferno**, **Phosphor Scope**, **Nordic Ice**, **Theme Sync**, and **Custom…** (live Low / Mid / High / Peak pickers)
  - Accessible both via the **`⊞` Strip Window menu → `Meter Color ▸`** native macOS submenu AND **Settings → Appearance & Window → Strip Meter Color Mode**.

---

## [v1.3.0] — 2026-12-19 — Modular Pro Metering Strip Window & RMS FFT

### Added — Modular Pro Metering Strip Window, Native Strip Menus & Studio RMS FFT Engine
- **Modular Strip Window (`⊞` Shortcut + Dedicated Settings Panel):**
  - **Reference EQ Preview (`eq`, elastic):** Clean Final Result curve only—FFT is completely separated into its own dedicated RTA module.
  - **32-Band Live RTA / FFT (`rta`, elastic):** IEC 61260 1/3-octave Hann-windowed FFT with RMS band energy integration, ballistic decay, and floating peak caps.
  - **Stereo Goniometer (`goniometer`):** Real-time 45° M/S Lissajous vectorscope (`(L−R)/√2`, `(L+R)/√2`) with phosphor persistence decay and out-of-phase tinting.
  - **Scrolling Live Waveform (`waveform`, elastic):** Dual-envelope Peak + RMS scrolling time-domain trace with red inter-sample clip markers.
  - **Studio Loudness Block (`loudness`):** Simultaneous ITU-R BS.1770-4 / EBU R128 Momentary LUFS, 4× Catmull-Rom True Peak (`dBTP`), and Peak-to-Loudness Ratio (`PLR`) dynamic range.
  - **Output Metering (`meter`)** & **Stereo Phase Correlation (`corr`)**: Toggleable independently.
  - **Quick Mix & Trim Micro-Sliders (`controls`)**, **Instant A/B & Phase Engine Switcher (`ab_phase`)**, and **Target / Simulation Quick Cycle (`target`)**.
- **Smart Zero-Gap Elastic Resizing:** When only fixed compact modules are enabled, the Strip Window locks cleanly to their exact width (zero empty gaps). When elastic visual analyzers (`EQ`, `RTA`, `Waveform`) or extra modules are enabled, resizing unlocks automatically so pulling the strip longer stretches the analyzers seamlessly.
- **Native macOS Strip Menus (Zero Clipping Outside `68px` Bar):**
  - **`⊞` Strip Modules Button:** Opens a native macOS menu right on the Strip Window showing every module with checkmarks AND its short algorithm description—no need to open Settings.
  - **Fixed Profile & Preset Switcher (`▾`):** Clicking the active headphone pill in the Strip Window now opens a native macOS switcher listing all **Saved Presets**, **Quick Headphones**, and **Open Full 8,850+ Library…**.
- **Live FFT Fix & RMS Band Integration:** Upgraded `FlatLineTap.swift` from single-bin FFT sampling to true RMS band energy integration + Hann coherent-gain compensation, added crisp contour strokes to main-window Live FFT for both Light & Dark Liquid Glass visibility, and persisted FFT ON/OFF state.

---

## [v1.2.1] — 2026-12-19 — Strip Window FFT Fix & Zero-Jitter Sliders

### Fixed — Strip Window FFT, Final-Result-Only Graph, Locked Size & Static Zero-Jitter Sliders
- **Fixed Inverted FFT in Strip Window:** Updated `_drawWebSpectrum`, `_drawSystemSpectrum`, and peak-hold renderers to use compact Strip padding instead of full-window padding so live FFT rises cleanly upward from the bottom edge.
- **Clean Final-Result-Only Strip Graph:** Strip Window now displays only the clean **Final Result** curve (plus optional Live FFT behind it) so it stays uncluttered even when all reference curves are shown on the main window.
- **Non-Resizable Compact Strip Window:** Locked the short compact Strip Window (`760 × 68 px`) so stretching it never creates empty gaps (ready to unlock dynamically when future strip extensions are added).
- **Balanced Strip Window Toggle Icon:** Redesigned the top-right Strip Window SVG icon with clean breathing space between the downward arrow and the compact pill bar below it.
- **Static Zero-Jitter Sliders:** Locked `#drywet-val`, `#trim-val`, and `#headroom-val` to fixed tabular widths (`font-variant-numeric: tabular-nums`) so scrubbing `Mix` (`0%`–`100%`) or `Trim` never shifts the slider track or neighboring dock controls under the cursor.

---

## [v1.2.0] — 2026-12-19 — Floating Strip Window Mode & Smooth Sliders

### Added — Strip Window Mode, Butter-Smooth Sliders & Click-to-Edit Numeric Readouts
- **Strip Window Mode (`◳`, `⌘⇧M`, Menu Bar Tray, or Yellow Minimize):**
  - Morphs FlatLine Reference into a compact floating `740 × 68px` Always-on-Top **Strip Window** (`NSWindow.Level.floating`, toggleable Pin `📌`, draggable anywhere, instant `⤢` expand).
  - Features a **true 1:1 live mirror** of the main EQ canvas—reflecting every toggled layer (Raw Headphone, Target/Sim, AutoEq Correction, Parametric EQ + band dots, Live FFT + Peak Hold, Phase Response Overlay including Linear Phase `0°`, and Tonal Tilt Slope).
  - Includes Stereo Twin Analog VU Needles (or clickable `VU+TP` / `dBTP` / `LUFS` bars + `CLIP · Fix`), live Stereo Phase Correlation (`-1 ↔ +1`), 1-click preset cycling, and `ON / OFF` bypass.
  - Optional **"Minimize to Strip Window"** toggle in `Settings → Appearance & Window` lets the yellow macOS minimize button morph straight into Strip Window.
- **Butter-Smooth Sliders (`0%`–`100%`):**
  - Replaced native range snagging with custom smooth slider tracks/thumbs and `requestAnimationFrame`-throttled DSP updates so dragging `Mix` or `Trim` to `0%` and `100%` stays fluid at 60+ fps.
- **Click-to-Edit Numeric Readouts + Double-Click-to-Reset:**
  - Click `Mix` (`100%`) or `Trim` (`0.0 dB`) directly to type an exact custom number (`Enter` to apply, `Esc` to cancel), while double-clicking any adjacent slider still resets cleanly to its default point.

---

## [v1.1.6] — 2026-12-19 — Twin Analog Stereo VU Needle Meters

### Refined
- **Stereo Twin Analog VU Needle Meters (`[ L ] [ R ]`):** Replaced the single VU arc with two precision side-by-side stereo analog VU windows matched to FlatLine Reference's Liquid Glass aesthetic—complete with polar-aligned radial ticks (`-20`, `-7`, `0`, `+3`), red overload arcs, and cleanly clipped needles whose pivots sit below the bezel so nothing ever pokes outside the meter.

---

## [v1.1.5] — 2026-12-19 — Analog VU, Phase Response Overlay & Focus Mode

### Added & Refined — Analog VU Needle Meter, Phase Focus Mode, FFT Dropdown & Spotlight Fix
- **Analog VU Needle Meter (`VU+TP`):** Upgraded `Analog VU + True Peak` into a compact dual-needle analog VU dial (`-20` to `+3 VU` with red overload arc & `300 ms` ballistics), while `True Peak (dBTP)` and `Momentary LUFS (R128)` continue using sleek horizontal stereo bars.
- **Phase Response Overlay (`-180°` ↔ `+180°`), Tonal Balance Tilt Slope & Phase Focus Mode:**
  - Toggle **Phase Response Overlay** and **Tonal Balance Tilt Slope** (`-3.0 / -4.5 / Flat dB/oct`) inside `Settings → Graph & Analyzer`.
  - When Phase Overlay is **ON**, a separate **`Phase °`** pill appears to the left of the Phase/Layers/FFT capsule; when **OFF**, it hides completely so the latency & A/B capsules stay dead-center.
  - Clicking **`Phase °`** switches the bottom dock into **Phase Focus Mode** with live **Stereo Phase Correlation (`-1` ↔ `+1`)** and Tilt Slope controls; clicking again returns to the general dock.
- **Collapsible FFT Dropdown in Settings:** Grouped Live FFT, History Peaks, and Response Speed into one clean expandable dropdown—and automatically un-toggles/disables History Peaks & Response Speed whenever Live FFT is turned off.
- **Fixed Spotlight Library Cut-Off on Small Windows:** Shortened the Spotlight card height (`calc(100vh - 148px)`) so it always ends cleanly above the floating bottom dock with zero overlap.

---

## [v1.1.4] — 2026-12-18 — Mode Visibility Fix & Floating Undo/Redo Capsule

### Fixed
- **Fixed Standalone / System Mode Visibility & Small-Window Gap Bug:** Fixed a CSS specificity override where both `Standalone` (`Play`, `Reference Groove`, `Load…`) and `System macOS` controls appeared simultaneously and stretched on narrow windows. `Play / Reference Groove / Load…` now appear strictly in `Standalone` mode with zero empty gaps at any window width.
- **Fixed `● Direct Tap Live` Pill Sizing:** Locked `width: max-content` and `flex: 0 0 auto` across all dock controls so the emerald `● Direct Tap Live` text never overflows its pill and device dropdowns never crowd `↻`.
- **Separated Floating `Undo / Redo / A-B` Capsule:** Moved `↶`, `↷`, and `A / B` into their own separate floating Liquid Glass pill positioned cleanly to the right of the `Phase / Layers / FFT / Scale` capsule.

---

## [v1.1.3] — 2026-12-18 — Unified Single-Row Dock & Emerald Direct Tap Pill

### Refined — Option 01 Unified Scrollable Bottom Dock & Emerald Direct Tap Live Pill
- **Unified Single-Row Horizontally Scrollable Bottom Dock:** Merged the Parametric EQ numbered band dots (`1`, `2`, `3`…), `+ Band`, `Clear`, `↶ ↷ A`, and `Save` right into the floating bottom glass dock.
- **Fixed Compact Dock Height Across All Window Sizes (`54px`):** The bottom dock never wraps into a tall multi-row box on small windows—simply swipe or scroll horizontally to glide smoothly through all controls at the exact same sleek proportion as full-screen.
- **Option 01 `● Direct Tap Live` Pill:** Active System macOS Direct Tap now lights up as a crisp emerald **`● Direct Tap Live`** pill beside `System macOS`, matching the Horizon Canvas prototype.

---

## [v1.1.2] — 2026-12-18 — True-Center Island & Borderless Liquid Glass

### Refined — True Centering, Borderless Liquid Glass & Option 01 Single-Row Dock
- **True 50% Centered Top Architecture:** Centered the Dynamic-Island Signal Pill dead-center in the window (`1fr auto 1fr`) and centered the Phase / Layers / FFT / Scale pill directly beneath it.
- **Borderless Window & Floating Glass:** Removed the stray `.graph-container` outer border behind the macOS traffic lights and removed heavy outer borders across floating capsules in favor of pure translucent Liquid Glass depth.
- **Option 01 Single-Row Bottom Dock:** Streamlined the floating bottom dock into a sleek, compact single-row pill with rounded controls, inline Mix/Trim sliders, and zero verbose status lines (showing the scrubber only when a local audio file is loaded).
- **1-Click Metering Mode Toggle:** Clicking the **`VU+TP` / `dBTP` / `LUFS`** badge right inside the stereo meter now cycles all 3 industry-standard metering engines live.

---

## [v1.1.1] — 2026-12-18 — Effortless Drag/Resize & Unified Launch Intro

### Polished
- **Effortless Window Moving & Resizing:** Restored full empty-area window dragging across the top bar, inset the EQ canvas cleanly (`10px`) from the window bezel so macOS resize edges are effortless to grab, and removed the stray inner graph border line behind the traffic lights.
- **Concentric Circular Top-Left & Top-Right Capsules:** Made the Search, Brand Mark, `?`, and `⚙` buttons perfectly concentric circles (`28×28`, `999px` radius) inside their outer floating pills.
- **Single Unified Launch Intro (~5.8s, Icon-Free):** Removed the duplicate pre-load splash and icon mark so the app greets you once with clean SF Pro typography and **`by DHI`** for ~5.8 seconds (click or press any key to enter early).

---

## [v1.1.0] — 2026-12-18 — Horizon Canvas Full-Bleed Redesign

### Major Redesign — Horizon Canvas Interface · Industry-Standard Metering · Apple HIG Dock Icons
- **Horizon Canvas Architectural Redesign:**
  - Replaced the traditional sidebar/dock layout with a **100% edge-to-edge full-bleed Parametric EQ canvas**.
  - Added a floating **Dynamic-Island Signal Pill** at top-center (`Headphone ▾ → Target / Sim ▾ · Presets · ACTIVE`) — click any segment or press **`⌘K`** to open the translucent **Spotlight Library** overlay (8,850+ headphones, Target/Simulation, Saved Presets, `+ Import .txt`).
  - Added a floating **Liquid Glass Bottom Instrument Dock** (Audio Mode, Transport / Direct Tap, Cal/Mix/EQ/Headroom/Trim, Stereo Meters + `CLIP · Fix`), a floating **Band Strip**, and a collision-free floating **Band Inspector** above it.
  - Strict collision-free responsive breakpoints (`1200px`, `980px`, `840px`) so zero UI elements overlap when resizing to any window size.
- **3 Selectable Industry-Standard Metering Engines (`Settings → Graph & Analyzer`):**
  - **Analog VU + True Peak *(Default)*:** Smooth `300 ms` moving-coil Analog VU bar (`0 VU = -18 dBFS`) paired with a crisp `4×` oversampled True Peak (`dBTP`) safety tick.
  - **True Peak (`dBTP` · ITU-R BS.1770-4 `4×`):** `4×` oversampled inter-sample peak metering catching real DAC clipping, powering even more accurate **`CLIP +X.X · Fix`** restoration.
  - **Momentary LUFS (`EBU R128`):** `400 ms` K-weighted perceived human loudness (`LUFS`) paired with a True Peak safety tick.
- **Normalized Light & Dark Mode Dock Icons:** Re-rendered both `AppIconLight.icns` and `AppIcon.icns` to exact Apple macOS HIG proportions (`824×824` squircle inside `1024×1024`) so Light Mode's Dock icon matches Finder and Safari pixel-for-pixel.
- **Clean CoreAudio Tap Shutdown:** Quitting or updating the app cleanly stops any active CoreAudio Process Tap first so macOS audio never stays muted.
- **Original Terminology:** Replaced all legacy third-party EQ references across the app and website with **`Parametric EQ`**.

---

## [v1.0.6] — 2026-12-18 — Polished Audio Routing & DSP Stability

### Fixed & Added — Studio Polish, Menu Bar Tray, Undo/Redo, A/B Compare & Profile Importer
- **Fixed Settings Sidebar Layout Across All Window Sizes:** Kept the Settings navigation pinned cleanly on the left sidebar even when resizing the window narrow—eliminating the tall horizontal header bug.
- **macOS Top-Right Menu Bar Tray Icon & Background Mode:** Added a monochrome Stealth Reference icon to the macOS Menu Bar with quick **Active / Bypass**, **Open Window**, **Settings… (`⌘,`)**, and **Quit** controls. Closing the red `×` window now keeps System-Wide DSP running silently in the background.
- **Automatic Session Persistence:** Remembers your last worn headphone, target/simulated model, custom Pro-Q bands, Dry/Wet, Trim, Headroom mode, and `Standalone / System macOS` mode across app restarts.
- **EQ Undo / Redo (`⌘Z` / `⌘⇧Z`) & `A / B` Compare:** Added full custom EQ undo/redo history (wired to `Edit → Undo / Redo` and graph footer buttons) plus a 1-click **`A / B`** compare slot (double-click to copy slot).
- **1-Click Custom `.txt` Profile Importer (`+ Import`):** Import any EqualizerAPO, Squiglink, or AutoEq ParametricEQ `.txt` file directly from the Headphones tab into your permanent library.
- **Click-Free Bypass & Profile Crossfade + Audio Device Hot-Plug:** Added a 15 ms cosine/linear crossfade ramp across native `FlatLineTap` and Web Audio DSP (zero audible clicks on bypass/profile switches) plus automatic CoreAudio output device hot-plug detection.

---

## [v1.0.5] — 2026-12-17 — Preset Library & Calibration Refinements

### Added
- **Minimal Launch Introduction Screen:** Greets the user on app startup with a 1-sentence studio introduction and **`by DHI`** signature before smoothly fading into the EQ console (click or press any key to enter immediately).
- **Native macOS Menu Bar `Settings…` (`⌘,`):** Added **`FlatLine Reference → Settings… (⌘,)`** right beside the Apple (``) logo in the native macOS menu bar to toggle the 5-tab Settings window from anywhere in the app.

---

## [v1.0.4] — 2026-12-17 — AutoEq Search & Parametric EQ Workflow

### Added & Upgraded — Liquid Glass macOS Window · Auto-Hide Chrome · 5-Tab Settings · Unified SF Pro
- **Native macOS Liquid Glass Window (`NSVisualEffectView`):**
  - Replaced the static opaque macOS titlebar with a unified edge-to-edge full-size content window (`titlebarAppearsTransparent`, translucent vibrancy backing, frosted glass topbar/sidebar/dock surfaces).
  - Toggleable between **Liquid Glass** (translucent) and **Solid** in Settings → `Appearance & Window`, with full Custom Theme glass support.
- **Auto-Hide Top Bar & Traffic Lights (Red/Yellow/Green):**
  - New toggle in Settings → `Appearance & Window` hides the Liquid Glass top bar and the 3 native macOS window traffic lights for a pure edge-to-edge EQ canvas, revealing both smoothly when hovering the top edge of the window.
- **Dedicated 5-Tab In-App Settings (`⚙` or `⌘,`)**:
  - `Audio & DSP`: Phase Engine, Calibration Headroom Mode, CoreAudio Routing Mode, and Reset to Defaults.
  - `Appearance & Window`: 6 Studio Themes + inline Custom Theme Studio, Liquid Glass toggle, Auto-Hide Top Bar & Traffic Lights, Auto-Hide Sidebar Focus Mode.
  - `Graph & Analyzer`: Live FFT Spectrum, Peak Hold History, FFT Speed, Vertical dB Scale.
  - `General & Data`: Interactive `?` Hover Hints, Export EqualizerAPO `.txt`, Export Presets Backup `.json`, Setup Guide.
  - `Shortcuts & About`: Full Keyboard & Mouse Cheat Sheet + App Version & Engine specs.
- **Responsive Window Resizing & Dock Separator Fix:**
  - Fixed the uneven bottom-dock vertical separator gap between `↻` and `● Cal` by moving `.dock` to balanced flex spacing with symmetric dividers and clean responsive breakpoints (`1180px`, `980px`, `820px`) so text never crowds or clips when resizing.
- **Unified Apple `SF Pro` Typography:**
  - Switched all UI text and tabular numeric readouts across the app and EQ graph from Helvetica/Menlo to Apple `SF Pro` with `tabular-nums`.

---

## [v1.0.3] — 2026-12-17 — macOS Native Shell & System Audio Setup

### Upgraded — Mastering DSP Engine v2 (Uncompressed · Analog-Matched · 3 Phase Modes)
- **Removed Always-On Limiter / Zero Compression:** Pure 64-bit floating-point path across Direct Tap, Manual CoreAudio, and Standalone Web Audio—100% preserved transient punch and zero dynamic pumping.
- **Vicanek Analog-Matched Cramping-Free Biquads:** Upgraded bell filters from standard RBJ bilinear transform to Martin Vicanek's analog-matched formulas (`5.8e-15 dB` boost/cut symmetry, eliminating high-frequency Nyquist cramping up to `20 kHz`).
- **3 Selectable Studio Phase Engines:**
  - `Natural Analog (2×)` *(Default)* — 15-tap linear-phase half-band 2× oversampling (`96 kHz` internal processing, ~`2.7 ms` latency) for silky, open analog treble & phase accuracy.
  - `Zero Latency` — 1× Vicanek analog-matched IIR (~`2.2 ms` latency).
  - `Linear Phase` — True zero-phase 2049-tap symmetric Kaiser-windowed FIR convolution via Apple Accelerate `vDSP` 4096-point overlap-add (~`21 ms` latency).
- **Decoupled Uncompressed Headroom + Honest Clip Watch:**
  - `Smart Musical` computes static calibration headroom strictly from the Headphone Calibration / Simulation stage so **Custom Pro-Q bands never duck the rest of the mix**.
  - Added real-time **`CLIP +X.X · Fix`** badge in the meter footer for 1-click clean Output Trim adjustment.

---

## [v1.0.2] — 2026-12-17 — Headphone Calibration Engine Tuning

### Added
- **Moondrop NiceBuds Studio Calibration Profiles (3 Measured Variants):**
  - `Moondrop NiceBuds (with foam)` (0.10 dB RMS fit error 50 Hz–10 kHz)
  - `Moondrop NiceBuds (no foam)` (0.12 dB RMS fit error 50 Hz–10 kHz)
  - `Moondrop NiceBuds (sealed fit)` (0.16 dB RMS fit error 50 Hz–10 kHz)
  - Fitted via 10-band Parametric EQ optimization from UnheardLab's coupler measurements against neutral Harman OE Linear reference, with AutoEq treble smoothing and safe sub-bass excursion protection for 15.4mm open flathead drivers.
- **Extensible Custom Profiles Architecture (`data/custom_profiles.json` + `~/Library/Application Support/FlatLineReference/custom_profiles.json`):** Allows adding newly measured earphones & headphones outside the core AutoEq index cleanly.

---

## [v1.0.1] — 2026-12-17 — Early Stability & UI Fixes

### Changed
- **New Minimalist "Stealth Reference" App Icon (Option 6)** with live **Dynamic Dark / Light Mode Dock Icon**:
  - Automatically switches `FlatLine Reference`'s Dock icon between matte dark obsidian (`AppIcon.icns`) and clean light ceramic (`AppIconLight.icns`) whenever macOS changes between Dark Mode and Light Mode.
  - Updated the in-app top-bar brand mark to match the Stealth Reference emblem across all 6 studio themes.

---

## [v1.0.0] — 2026-12-17 — Initial FlatLine Reference Release

### Added
- **Standalone macOS App (`FlatLine Reference.app`) & `.pkg` Installer**
  - Native Cocoa `WKWebView` macOS application with Obsidian Studio app icon, native menus, file open dialog, and clean background DSP lifecycle.
  - Self-contained macOS installer package (`FlatLine-Reference-v1.0.0.pkg`) installing directly into `/Applications/FlatLine Reference.app`.
  - Persistent user storage in `~/Library/Application Support/FlatLineReference/` so future updates never overwrite saved presets or cached AutoEq profiles.
- **Native Zero-Driver CoreAudio Process Tap (`FlatLineTap`)**
  - Compiled Apple Silicon Swift DSP engine using macOS 14.2+ `AudioHardwareCreateProcessTap` (`CATapDescription` with `.mutedWhenTapped`)—calibrates Spotify, Apple Music, YouTube, and all Mac audio directly into any headphones, Bluetooth IEMs, USB DAC, or studio interface without requiring BlackHole.
  - Retains optional `Manual / BlackHole` routing mode as a fallback.
- **Searchable 8,850+ AutoEq Database**
  - Instant search & form-factor filtering (`Over-Ear`, `In-Ear`, `Earbud`) across 8,850+ measured headphone/IEM profiles (`oratory1990`, `crinacle`, `Rtings`, `Innerfidelity`, etc.) with local offline caching.
- **Headphone-to-Headphone Reference Simulation**
  - Flattens your worn headphones/IEMs and imprints any second headphone's exact acoustic signature (e.g., Shure SE215 → Audeze LCD-2), alongside `Flat (0 dB)`, `Harman`, `Warm Tilt`, and `Bright Check` targets.
- **FabFilter Pro-Q4-Inspired Unlimited Parametric EQ & Preset Memory**
  - Double-click graph to add unlimited bands; drag for Freq/Gain; scroll wheel on node for Q; right-click to bypass; double-click any control or node to reset to its base point.
  - Compact SVG curve-shape icon Band Inspector supporting `Bell`, `Low Shelf`, `High Shelf`, `Low Cut`, `High Cut`, `Notch`, `Band Pass`, `Tilt`, `12–48 dB/oct` slopes, and `Solo` audition.
  - Persistent Preset Memory + EqualizerAPO `.txt` export.
- **Perceptual Loudness Matching & Transparent Brickwall Peak Limiter**
  - Selectable `Gain Mode` dropdown (`Auto-Loud`, `Safe Peak`, `Unity 0 dB`), wider `-12 to +12 dB` output trim, and a bit-transparent `-0.5 dBFS` stereo-linked peak limiter with live gain reduction telemetry.
- **Studio Console UI, 6 Themes & Live FFT Analyzer**
  - 6 visual themes: `Obsidian Dark`, `macOS Light`, `Black (OLED)`, `Warm Taupe`, `Direct (Metering)`, and `Custom…` with automatic WCAG contrast & correlated reference-curve saturation.
  - Auto-Hide Sidebar Focus Mode (`S` / left-edge hover reveal), FabFilter-style `?` interactive hover help hints toggle, and live FFT spectrum with `Slow / Normal / Fast` response speed + `Peak Hold (History)` (`Auto Decay` & `Max Hold ∞`).
- **Standalone Built-In Audio Player**
  - Drag-and-drop `FLAC / WAV / MP3 / M4A` playback plus built-in `Reference Groove`, `Pink Noise`, `White Noise`, and `Log Sweep (20 Hz–20 kHz)` test signals.
