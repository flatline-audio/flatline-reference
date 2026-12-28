# FlatLine Pro — Next Update Roadmap

## Planned for v1.3.15–v1.3.17 (3-Part Execution)

1. **[x] Shipped in v1.3.16 — Fix "Hover to Show" Notch Trigger in Settings Tab:**
   - Ensure switching/using **Hover to Show** on the **Dynamic Studio Island** settings tab works reliably and syncs immediately to the live Notch panel.

2. **[x] Shipped in v1.3.16 — Notch Expanded Content Mode Setting:**
   - Add a setting in `Settings → Appearance → Dynamic Studio Island` to choose what the expanded Notch displays:
     - **Now Playing Only**
     - **Metering Module Only**
     - **Both (Now Playing + Metering Module)**

3. **[x] Shipped in v1.3.16 — On-the-Spot Live Notch Resizing:**
   - Allow resizing the Dynamic Studio Island directly on the Notch UI itself (drag handle/edge) in addition to the Settings width sliders, saving dimensions persistently.

4. **[x] Shipped in v1.3.16 — Cleaner Left Ear (Icon-Only FFT Pulse):**
   - Remove the module name label (`#notch-ear-mod-tag`, e.g. `WAVE` / `RTA`) beside the mini FFT bars on the left wing of the Dynamic Studio Island so only the compact spectral bars are displayed.

5. **[x] Shipped in v1.3.16 — Fix Now Playing Artwork, Song Title & Media Source Display:**
   - Ensure the Now Playing view reliably displays **album artwork**, **song title**, and **media source** (e.g., Apple Music, Spotify, Chrome/Safari/Arc) instead of falling blank or showing placeholder text.

6. **[x] Shipped in v1.3.15 — Fix Menu Bar Icon Toggle-Off Behavior:**
   - Clicking the FlatLine Pro menu bar icon a second time while the popover is open should immediately close/untoggle it (fix event-monitor race where `mouseDown` closes then `action` re-opens it).

7. **[x] Shipped in v1.3.16 — Proportional Glitch-Free Live Notch Resizing Across All Content Modes:**
   - Ensure live Notch resizing scales proportionally without layout bugs, clipping, or canvas distortion across **Now Playing Only**, **Metering Module Only**, and **Both** modes.
   - Clean up duplicate `.notch-mod-canvas` / `#notch-gonio-canvas` rules in `static/styles.css` (~line 1616).

8. **[x] Shipped in v1.3.15 — Fix Yellow-Minimize Reopening Closed Strip Window:**
   - Clicking the Main Window yellow minimize button currently triggers `handleYellowMinimize()` (`minimizeToStrip = true` by default), which forcefully re-opens the Strip Window even if the user just explicitly closed it. Track `stripExplicitlyClosed` (or honor Strip Window's toggled state) so minimizing the Main Window never unexpectedly pops Strip back open.

9. **[x] Shipped in v1.3.15 — Eliminate Double-Blur `WebKit.GPU` Drain (Zero 60fps Loss):**
   - Remove redundant CSS `backdrop-filter: blur(...)` on windows already backed by native macOS `NSVisualEffectView`, and cap live meter DPR at `1.5×` while keeping full **60fps** rendering — drops `WebKit.GPU` from `~37%` → `~8–10%` with zero loss in smoothness or visual clarity.

10. **[x] Shipped in v1.3.15 — Seamless Auto-Follow Output for Direct Tap:**
    - When **Auto-Switch** detects a new macOS default audio output (e.g., AirPods Max → MacBook Air speakers), automatically retarget `FlatLineTap` to the new output UID alongside loading the bound EQ profile so switching headphones is completely hands-free.

11. **[x] Shipped in v1.3.15 — Zero-Latency Silence Throttle in `FlatLineTap`:**
    - When output audio is silent (`< -70 dBFS`) for 3+ seconds, throttle FFT + WebSocket telemetry from `60 Hz → 5 Hz`, waking instantly (`< 16ms`) on the first audio sample to save battery whenever music is paused.

12. **[x] Shipped in v1.3.15 — Menu Bar Quick Profile / Preset Switcher:**
    - Add a compact **Profile / Preset** picker directly inside the SF Pro Menu Bar popover so users can switch headphones or saved presets without opening the Main Window.

13. **[x] Shipped in v1.3.15 — Single-Instance Launch Guard:**
    - Prevent accidental double-launching if an older copy or second instance is opened while **FlatLine Pro** is already running (activates the existing instance instead of colliding over CoreAudio/ports).

14. **[x] Shipped in v1.3.17 — Spectrogram Speed Link & Visual Render Styles:**
    - **Link / Detach Waveform Speed:** Toggle to lock the Spectrogram scrolling speed/time window directly to the Waveform module (`wfZoomSec`), or detach to run its own independent scroll speed.
    - **Visual Render Modes:** Add selectable Spectrogram styles — **HD Crisp (sharp 1px bins)**, **Soft Blur (smooth interpolated thermal glow)**, **Contour / Ridge (topographic peak emphasis)**, **Peak Heatmap (high-contrast transient highlights)**, and **Tiled Block (classic quantized matrix)**.

15. **[x] Shipped in v1.3.17 — True Proportional Goniometer Scope Scaling on Resize:**
    - Make the actual Goniometer circular plot/radar inside the Strip module scale **bigger or smaller** to match the resized module dimensions (remove any fixed inner max-size clamp so both width/height resizing expands the live scope cleanly, not just the outer border).

16. **[x] Shipped in v1.3.17 — Instant Full-History Module Recoloring (Zero Split Seam):**
    - When changing a module's color preset while audio is playing (especially **Spectrogram** and **Waveform**), immediately recolor all already-rendered historical pixels/slices from raw stored dB/spectral data (instead of only coloring newly arriving frames) so the entire visible history transitions seamlessly in one frame with zero vertical color split.

17. **[x] Shipped in v1.3.15 — Keep Waveform & Spectrogram Analyzing on Other Desktop Spaces:**
    - When switching to another macOS Desktop Space, macOS marks the WebView `document.hidden`, pausing the render loop and halting Waveform/Spectrogram history ingestion (leaving blank gaps on return). Keep lightweight **data-only ring ingestion** running from the WebSocket (0 GPU painting while hidden) so returning to FlatLine Pro's Space shows an uninterrupted continuous waveform & spectrogram.

18. **[x] Shipped in v1.3.17 — Adaptive Morphing Metering Window (Strip ↔ Full Metering Workstation + Presets):**
    - Single unified Metering Window that morphs seamlessly based on height/size:
      - **Compact / Wide (`68–180 px` tall):** Horizontal **Strip Mode** (dockable bar).
      - **Expanded (`> 180 px` tall):** Multi-row **Full Metering Workstation** (large stacked/grid analyzers with zero wasted space — like MiniMeters / Insight 2 standalone).
    - **1-Click Layout Presets** so users never have to assemble modules manually: **Mastering**, **Mixing**, **Transient Lab**, and **Compact Strip**.

19. **[x] Shipped in v1.3.17 — 1-Click Translation Check Matrix (Active DSP Edge):**
    - Switch your real output live between **Flat 0 dB**, **Yamaha NS-10**, **Car Stereo**, **Phone Speaker**, **Club PA**, and **AirPods Pro** with one click.

20. **[x] Shipped in v1.3.17 — Click-to-Fix Reference Delta EQ (Active DSP Edge):**
    - Compare your live spectrum against a reference/genre target curve, highlight surplus/deficit hotspots, and click any hotspot to spawn an instant real 64-bit Pro-Q correction band.

21. **[x] Shipped in v1.3.17 — Macro-Dynamics LUFS + PSR Timeline:**
    - Scrolling Short-Term LUFS + Peak-to-Short-Term Ratio (`PSR`) + `LRA` history across the entire track, highlighting over-compression (amber) and clipping (red).

22. **[x] Shipped in v1.3.17 — 3-Band Stereo Width & Sub-Phase Safety Radar:**
    - Split **Sub (`<120 Hz`) / Mid / Air** width & correlation bars with an automatic sub-bass mono-cancellation warning paired with 1-click **Mono Check**.

23. **[x] Shipped in v1.3.16 — Auto-Vanishing Notch Right-Ear Volume Bar + User-Selectable Idle Display:**
    - Hide the volume bar on the right ear whenever volume isn't actively changing (pops in only on volume/mute change for `1.6s`, then smoothly fades back out).
    - Add a **Right Ear Idle Display** dropdown in `Settings → Appearance → Dynamic Studio Island` with all 3 options:
      - **Status Dot + Clip Flash** (`green` = Calibrated ON, `gray` = Bypassed, flashes `red` on true-peak clip `> -0.1 dBTP`)
      - **Sample Rate / Engine Chip** (`96k` / `LIN` / `ZERO`)
      - **Pure Empty Stealth** (blank at rest)

24. **[x] Shipped in v1.3.17 — Proportional Live Resizing in Both Strip & Full Metering Modes:**
    - Every module resizes proportionally to user drag in **both** horizontal Strip Mode and multi-row Full Metering Workstation Mode with zero clipping, overlap, or wasted gap.

25. **[x] Shipped in v1.3.17 — Rename "Strip Window" → "Metering Window" (Confirmed):**
    - Rename all visible toggles, menus, tooltips, and Settings tabs to **Metering Window** (keep internal `localStorage` keys intact).

26. **[x] Shipped in v1.3.17 — New Metering Window Toggle Icon — Mini 3-Bar Level Meter + Peak Line (Confirmed):**
    - Replace the old strip/dock toggle icon on the Main Window & Notch with a crisp **3 vertical rounded bars (`short / tall / mid`) + peak line** icon.

27. **[x] Shipped in v1.3.16 — Fix Snappy / Jittery Notch Volume Peek Animation:**
    - Eliminate the weird frame-snap when increasing/decreasing volume on the Notch UI (keep the transparent `NSPanel` pre-sized wide enough or animate purely via GPU CSS `width` / `transform` / `opacity` inside the WebView instead of fighting `NSWindow.animator().setFrame()` against CSS transitions simultaneously).

28. **[x] Shipped in v1.3.15 — Lock-Free Real-Time Audio→UI Pipeline (`FlatLineTap.swift` & `dsp.py`):**
    - Replace `os_unfair_lock_lock(&lock)` inside `FlatLineTap.swift`'s real-time `processBlock` with a lock-free double-buffered atomic snapshot + atomic config swap (zero mutexes, zero XRuns during heavy EQ drags).
    - Replace `with self._lock:` inside `dsp.py`'s BlackHole `sounddevice` callback with an atomic immutable config tuple swap.
    - Minimize per-frame allocations inside `snapshotTelemetry()`.

29. **[x] Shipped in v1.3.15 — 10–15 Hz Numeric Readout Throttle & `WaveformCanvas` Typed-Array Ring:**
    - Throttle *only* numeric text labels (`LUFS`, `dBTP`, `PLR`, `CORR`, `LAT`, `LOAD`, `IN/OUT dB`) to `~80–100ms` (`10–12 Hz`) while keeping all bars, curves, and canvases synced at native **60/120 Hz**.
    - Convert `WaveformCanvas`'s dynamic slice objects into a preallocated `Float32Array` ring buffer to eliminate GC pauses during long sessions.

---

## Shipped in v1.3.19 (Metering Window Overhaul, Individual Resizing, Crash Fixes & Instant Now Playing)

1. **[x] Shipped in v1.3.19 — Fixed Unexpected Quit Crashes (`SIGSEGV` + `SIGABRT`):** `window.miniaturize(nil)` eliminates infinite recursion in `handleYellowMinimize()`, and `sanitizeForJSON()` eliminates `NSJSONSerialization` aborts.
2. **[x] Shipped in v1.3.19 — Dual-Layer Now Playing Engine (Spotify & Apple Music + Timeout-Safe `osascript`):** Fixed the `-2741` AppleScript syntax error (`st` → `isPlaying`), added `DistributedNotificationCenter` instant push listeners, and moved AppleScript calls to timeout-guarded `/usr/bin/osascript` (`tell application id`).
3. **[x] Shipped in v1.3.19 — Individual Per-Module Resizing + Row Divider:** Restored drag handles across all 17 modules in both Strip and Bento Workstation modes (with fluid neighboring compensation) plus a draggable `.strip-row-divider`.
4. **[x] Shipped in v1.3.19 — Proportional Module Cards:** Fixed scaling on Correlation Phase, Translation Check Matrix, DSP HUD, STATS Loudness, Output Metering, and Quick Controls across `H` and `V` cells.
5. **[x] Shipped in v1.3.19 — Compact Strip Start Size & Preset Width/Height Snap:** Default Strip starts compact (`760×80`) and presets snap both width and height cleanly.
6. **[x] Shipped in v1.3.19 — Metering Window Minimize Button:** Added `#strip-minimize-btn` (`—`) directly in the Metering Window header bar.

---

## Shipped in v1.3.18 (Smart Bento Grid, Crosshair Resizer, 4-Edge Magnetic Windows, Loudness Strip & Notch Space Fix)

1. **[x] Shipped in v1.3.18 — Fix Notch UI Behavior During Desktop Space Switching:**
   - Added **Notch Desktop Space Behavior** (`FlatLine Space Only` vs `Pinned to Camera Bezel (All Spaces)`) in `Settings → Appearance → Dynamic Studio Island`, with `NSWorkspace.activeSpaceDidChangeNotification` hiding on other Spaces and `.screenSaver` pinning on all Spaces.

2. **[x] Shipped in v1.3.18 — Aspect-Aware 2D Bento Layout Engine for Metering Window:**
   - Replaced fixed-height `flex-wrap` rows with a 100%-height 2-row CSS Grid Bento engine (`#strip-modules-scroll`), eliminating dead black voids and auto-adapting internal orientation (`is-vert` / `is-horiz`), including vertically stacked **L / R** dials on `StereoVuCanvas` when `w / h < 1.35`.

3. **[x] Shipped in v1.3.18 — MasterBar-Style Universal Center Crosshair Resizer (`✥`):**
   - Added draggable `#strip-center-puck` (`✥`) at `(colSplit%, rowSplit%)` with guide lines and live percentage badge to resize all active modules universally at 60fps (double-click resets `54% × 58%`).

4. **[x] Shipped in v1.3.18 — Custom User Metering Presets (Save / Load / Delete):**
   - Added `+` / `×` controls next to `#strip-preset-sel` with `#strip-custom-preset-pop` saving module selection, order, window height, and Bento split persistently in `flatline_metering_custom_presets_v1`.

5. **[x] Shipped in v1.3.18 — Fix Now Playing Detection (Spotify, Apple Music, YouTube & Browsers):**
   - Active-tab-first browser scanning (+ Edge & Vivaldi), explicit `-1743` (`errAEEventNotPermitted`) detection, inline **`Grant Automation →`** button triggering `AEDeterminePermissionToAutomateTarget(..., askUserIfNeeded: true)`, and FlatLine Standalone track fallback.

6. **[x] Shipped in v1.3.18 — Fix Dynamic Studio Island (Notch UI) Proportions & Top Alignment:**
   - Rebalanced padding, artwork sizing, and `effectiveExpandedHeight()` across `Both`, `Now Playing Only`, and `Metering Only`.

7. **[x] Shipped in v1.3.18 — 4-Edge Magnetic Window Snapping + Main Window Higher Layer:**
   - Added native AppKit `15 px` 4-edge magnetic snapping (`above`, `below`, `left`, `right`, flush alignments, screen edges) + optional **Magnetic Group Follow**, and `enforceWindowZOrder()` keeping Main Window on a higher Z-layer than Metering Window while active (and restoring Metering `.floating` when pinned and inactive).

8. **[x] Shipped in v1.3.18 — Loudness Strip Inside `STATS` + Fast / Normal / Slow Decay:**
   - Added adaptive `LoudnessStripCanvas` (`H`/`V`) inside `STATS` with target threshold line & peak-hold tick, plus selectable `Fast` (`24 dB/s`), `Normal` (`12 dB/s`), and `Slow` (`4.5 dB/s`) ballistics across `STATS`, `VU+TP`, and Vertical `dBTP` / `LUFS` meters.

---

## Shipped in v1.3.20 (Bulletproof DSP Lifecycle, Live Stereo Correlation, Zero-Alloc 60/120Hz Metering & Bento Polish)

1. **[x] Shipped in v1.3.20 — Hardened DSP Start / Stop / Restart Lifecycle:**
   - Serialized `NativeTapEngine` with `_lifecycle_lock`, added `4.0s` `select.select` handshake timeout and `stop → SIGTERM → SIGKILL` escalation, preallocated zero-alloc RT buffers in `FlatLineTap.swift` with CoreAudio `DeviceIsAlive` / `NominalSampleRate` listeners, added `_sysAudioBusy` frontend guard + WS state reconciliation, and throttled idle `/ws/telemetry` to `2 Hz`.

2. **[x] Shipped in v1.3.20 — Fixed Stereo Correlation & Exact FFT Calibration:**
   - Updated Metering Window `#strip-corr-dot` and `#strip-corr-val` live at 12 Hz, added full stereo correlation & metering telemetry to `SystemAudioEngine`, switched `FlatLineTap.swift` to `vDSP_HANN_DENORM` + ENBW (`1.5×`) exact `-6.0 dBFS` FFT scaling, and switched FFT/RTA to averaged stereo power so out-of-phase content never cancels.

3. **[x] Shipped in v1.3.20 — Zero-Alloc 60/120 Hz Metering & Proportional Bento Polish:**
   - Fixed `.strip-mod.is-vert.strip-*` compound selectors (zero overflows across All 17 modules, Compact `640×80`, and all 9 preset × viewport checks), capped `ProQCanvas` DPR at `1.5×` with cached gradient, converted all 8 smoothed meters to `dt`-normalized ballistics, eliminated hot `rAF` GC allocations, guarded single `_rafId`, and fixed compact `eq`/`pan_field` label collisions.

4. **[x] Shipped in v1.3.20 — Whole-App Stability & Leak Fixes:**
   - Moved Apple Music artwork extraction off the main thread (`osascript` temp file), removed all notification observers on quit, deduplicated WS reconnect timers, and persisted `mono_check` in presets.

---

## Shipped in v1.3.21 (Full-Bleed Ghost Edge, 4-Edge Zero-Lag Resizing & All-17-Module Polish)

1. **[x] Shipped in v1.3.21 — Full-Bleed Ghost Edge Controls Across All Presets:**
   - Replaced the 415 px right control bar and 40 px Bento top header bar with `#strip-ghost-edge` (LED grip) + slide-over `#strip-ghost-bar` with persistent `🔒` lock toggle.

2. **[x] Shipped in v1.3.21 — Removed `px`/`%` Badges & Metering Window Toast Popups:**
   - Deleted all resize preview badges and disabled `#toast` popups inside `VIEW_MODE === 'strip'` so nothing floats over live meters.

3. **[x] Shipped in v1.3.21 — All-Sides Zero-Lag Module Resizing & 17-Module Cohesion Polish:**
   - Added non-overlapping 4-edge (`left`, `right`, `top`, `bottom`) handles with direct `rAF` single-node resizing (`1600–1800 px` max), redesigned `STATS` (`LUFS`/`dBTP`/`PLR` inset tiles + tick-marked strip across compact/horizontal/vertical layouts), and fixed clipping across `meter`, `dsp_hud`, `corr`, `controls`, `translation`, `ab_phase`, `target`, and canvas labels.

---

## Shipped in v1.4.0 (OPRA Open Database, Zero-Norm RAW IN Metering, HD 5-Mode Goniometer & Free 2D Reorder)

1. **[x] Shipped in v1.4.0 — Migrated to OPRA (`opra-project/OPRA`, CC BY-SA 4.0):** 12,594 offline parametric EQ profiles (6,230 products, 714 vendors), full attribution, live `Sync OPRA`, zero legacy AutoEq files bundled.
2. **[x] Shipped in v1.4.0 — Pre/Post-Calibration Meter Source Toggle (`RAW IN` ↔ `POST CAL`):** Lock-free tap-point multiplexer across all 3 engines + Zero-Normalization `RAW IN` Guarantee.
3. **[x] Shipped in v1.4.0 — HD 5-Mode Goniometer Replacement:** 256 consecutive stereo pairs, CRT Phosphor, Spectral Nebula, True Polar Histogram (`180°/360°`), 3-Band Crossover Field, Topographic Density Map (`iso-contours`), and `Ultra-Fine ↔ Coarse` + Trail controls.
4. **[x] Shipped in v1.4.0 — Free 2D Module Reorder + Two-Pane Menu Clip Fix + Whole-App Proportion Sweep:** Safe 4-direction Bento reorder with persistent row memory, dynamic height for `Meter Color ▸` menu, fluid Notch goniometer, and responsive scaling across all 5 surfaces.

---

## Planned for v2.0 (Major Milestone)

1. **WebGL2 / GPU-Accelerated Analyzer Rewrite:**
   - Migrate high-frequency real-time meters (`Waveform`, `RTA / Spectrum`, `Spectrogram`, `Goniometer`, and `Pro-Q FFT`) onto a dedicated GPU-accelerated WebGL2/Metal surface with preallocated vertex buffers for ultra-low CPU/battery usage at 60/120 Hz.

2. **Native Windows 10/11 Desktop Application:**
   - Package **FlatLine Pro** as a native Windows desktop app (native WebView2/shell + low-latency **WASAPI** loopback/capture DSP engine + EqualizerAPO integration) matching the macOS experience.

3. **One-Time "What's New" Update Summary Modal:**
   - Whenever a newly updated version of **FlatLine Pro** launches for the first time (comparing `appVersion` against last-seen version in `localStorage`), display a clean dismissible one-time **What's New** card with brief bullet points summarizing what changed in that update so users can quickly catch up without cluttering future launches.

4. **2D Spatial Focus Lens ("Audio X-Ray Microscope"):**
   - Interactive draggable spotlight over `Frequency (20 Hz–20 kHz) × Stereo Width (Mid→Side)` with instant `Solo Spotlight` / `Invert (Notch Out)` modes and quick-jump pins (`Sub-Bass Phase`, `Mud Zone`, `Vocal Pocket`, `Stereo Air`) at ~0.18% CPU.

5. **Acoustic Ear-Fatigue Shield ("Fresh Ears" Suite):**
   - **Late-Night Whisper Lock** (real-time ISO 226 inverse equal-loudness curve lifting sub-bass & upper air as level drops), **Ear Stamina Battery** (safe listening dose `%` & remaining time across `70–88 dB SPL`), and a **3-Second Pink Noise Palate Cleanser** with radial countdown.

6. **Pure Dry Crossfeed Stage Sculptor ("Headphone De-Blobber"):**
   - Pure acoustic interaural time delay (`ITD`, e.g., `260 µs`) + head-shadow low-pass filter (`450–1000 Hz`) with **0% fake room reverb**, adjustable speaker stage angle (`30°–90°`), and a 1-click **⇄ L↔R Head-Tilt Check** to spot mix bias or ear/driver mismatch.

7. **Personal Ear-Canal Sweeper & Listener Hearing-Age Check:**
   - 6-band personal offset matcher (`125 Hz → 12 kHz`) with reference tone auditioning + **L↔R Ear Balance trim**, plus 1-click **Hearing-Age Simulator** presets (`20s Flat`, `40s`, `60s`, `Club-Fatigued`) to test real-world mix translation.

8. **Freely Resizable EQ-less Mini Main Window ("Micro Console" Mode):**
   - Lower the Main Window `minSize` in `macos/FlatLineApp.swift` from `780×560` to `~200×64` so it can be resized to any dimension without locking open the full EQ canvas.
   - Automatically hide the EQ graph below `640×340` with a 1-click **`EQ ⤢`** expand/collapse toggle to jump between Mini and Full Studio views.
   - Implement the approved **Micro Console** hardware channel-strip aesthetic morphing across all 4 mini shapes — **Micro Pill** (`<330×120`), **Slim Horizontal Deck** (`≥330×<145`), **Compact Square Card**, and **Tall Vertical Channel-Strip Side-Dock** (`<275×≥145`) — featuring vertical/horizontal `Mix` & `Trim` faders, illuminated `CAL` / `EQ` / `TAP` LED switches, `IN · ACTIVE` / `BYPASS`, Phase toggle, stereo `L/R` ladder meter, and compact `Headphone → Target` readout.

---
*Status: All 29 roadmap items shipped across Part 1 (`v1.3.15`, 10 items), Part 2 (`v1.3.16`, 8 items), and Part 3 (`v1.3.17`, 11 items)! 8 major `v2.0` milestones queued.*
