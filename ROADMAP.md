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

## Planned for v2.0 (Major Milestone)

1. **WebGL2 / GPU-Accelerated Analyzer Rewrite:**
   - Migrate high-frequency real-time meters (`Waveform`, `RTA / Spectrum`, `Spectrogram`, `Goniometer`, and `Pro-Q FFT`) onto a dedicated GPU-accelerated WebGL2/Metal surface with preallocated vertex buffers for ultra-low CPU/battery usage at 60/120 Hz.

2. **Native Windows 10/11 Desktop Application:**
   - Package **FlatLine Pro** as a native Windows desktop app (native WebView2/shell + low-latency **WASAPI** loopback/capture DSP engine + EqualizerAPO integration) matching the macOS experience.

3. **One-Time "What's New" Update Summary Modal:**
   - Whenever a newly updated version of **FlatLine Pro** launches for the first time (comparing `appVersion` against last-seen version in `localStorage`), display a clean dismissible one-time **What's New** card with brief bullet points summarizing what changed in that update so users can quickly catch up without cluttering future launches.

---
*Status: All 29 roadmap items shipped across Part 1 (`v1.3.15`, 10 items), Part 2 (`v1.3.16`, 8 items), and Part 3 (`v1.3.17`, 11 items)! 3 major `v2.0` milestones queued.*
