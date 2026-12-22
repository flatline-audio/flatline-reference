# FlatLine Reference — Roadmap & Notes

## Shipped — v1.3.8 (2026-12-22)
- Zero gain-spike multi-window DSP lock (`VIEW_MODE === 'main'` authoritative CoreAudio updates).
- Single macOS Desktop Space behavior for Strip Window.
- 5 Frequency-Aware Stereo Goniometer Modes (in both `⊞` dropdown & inline module pill).
- Modular Dock (`01`) Strip Window icon + inline Waveform HD mode dropdown.
- MacBook Camera Notch zero-cropping `176px` layout, authentic rounded cutout + concave top shoulders, and In-Settings live width sliders + interactive preview model.

## Shipped — v1.3.5 → v1.3.7 (Archived Notes)
### User-Requested Notes
1. **FlatLine Pro HD 60 FPS Audio-Rate Waveform & Full-Spectrum Color Engine (Approved Prototype Spec):**
   - **True Audio-Rate Bipolar Capture:** Stream sub-millisecond `128`-sample `[min, max, rms]` slices (~375 slices/sec) from both Standalone Web Audio and macOS CoreAudio Direct Tap, anchored with a `45 ms` lookback buffer for jitter-free **60 FPS** continuous scrolling at crisp **1px Retina** resolution (showing individual bass sine cycles & razor hi-hat needles).
   - **5-Zone Perceptual Full-Spectrum Luminous Color Glide:** Balanced `+3.0 dB/oct` pink-noise compensation (`hz / 950`) + log-width integration across **Sub (Red)**, **Low-Mid (Gold)**, **Mids (Mint/Emerald Green)**, **Highs (Ice Cyan/Blue)**, and **Air (Lavender/Pink)** with smooth horizontal color transitions.
   - **Replace Waveform Module Color/Style Options with the 8 HD Audio-Rate Modes (Waveform Only — Other Modules Keep Existing Color Palettes), each with a short 1-sentence functional description:**
     1. `Audio-Rate Bipolar (MiniMeters+ HD)` — Sub-millisecond positive/negative audio cycles at 1px precision for reading bass waves and sharp transients.
     2. `Dual-Envelope HD (Peak + RMS Core)` — Outer peak spikes layered over a solid RMS loudness body with luminous transient highlights.
     3. `Silk Luminous Core` — Audio-rate detail with a soft vertical luminance taper for reduced eye fatigue during long sessions.
     4. `Mastering Split (Peak + Shadow + Clip)` — Razor peak needles over a darkened RMS loudness floor with instant clip flags at -0.2 dBFS.
     5. `Multiband 3-Layer HD` — Simultaneous layered Bass (Red), Mids (Green), and Highs/Air (Blue) so kicks never hide vocals or hi-hats.
     6. `Crest & Dynamics HD` — Color-codes Peak-to-RMS crest factor in real time to spot punchy dynamics vs. brickwall over-compression.
     7. `Mid / Side Width Overlay` — Shows Center/Mono (Mid) in full-spectrum color with Stereo Width (Side) overlaid as a violet halo.
     8. `Sub-Bass Isolation HD` — Separates Sub/Low (< 180 Hz) as a solid crimson foundation against Mids + Air outer detail.
   - **V-Sync Locked Butter-Smooth Scrolling (Fix 60 FPS Micro-Stutter & Pixel Shimmer):**
     - Lock waveform scrolling to the **Audio Hardware Clock** (sample counter / `audioCtx.currentTime` rather than bursty `performance.now()` arrival timestamps).
     - Use a **GPU-accelerated Offscreen Canvas Bit-Blit Shift** (render each new audio-rate column *once* on the right edge, then shift the cached HiDPI bitmap left on every V-Sync tick at 60 Hz / 120 Hz ProMotion) — eliminates peak boiling/shimmer, cuts CPU usage ~10×, and stays silky smooth.
   - **Full User-Tunable Waveform Controls (in Waveform Quick Options & Settings):**
     - **Channels:** `Mono`, `Stereo L·R`, `Mid · Side`
     - **Time Window / Zoom:** `1s`, `3s`, `5s`, `15s`, `30s`, `1m`, `2m`
     - **Visual Trim:** `-12 dB` to `+18 dB` (default `0 dB`)
     - **Green / Mid Pop:** `0.50×` to `2.50×` (default `1.30×`)
     - **Pastel Luminosity:** `0.00` to `0.55` (default `0.24`)
     - **Color Contrast (Gamma):** `0.60` to `2.40` (default `1.45`)
   - **Background Window-Switch "Flat Tail" Fix (Low Memory):**
     - Prevent the waveform from stretching into a flat horizontal tail when switching away from the Strip Window (WKWebView `requestAnimationFrame` throttling). Add a strict `> 120 ms` gap-break guard on interpolation AND buffer compact audio-rate `min/max` slices in a tiny fixed-size (~12 KB) circular telemetry ring buffer so the waveform stays seamless in the background with near-zero RAM/CPU overhead.
2. **Full-Width Strip Expansion, Zero-Gap Proportional Module Scaling & Smooth Waveform Scrubbing:**
   - Allow the Strip Window to resize all the way across the screen (edge-to-edge width + up to `280px` height) so you can analyze a huge, wide HD Waveform whenever you want.
   - Give every stretchable module (`WAVE`, `RTA`, `SPEC`, `EQ`, `PAN`, `IR`) proportional `flex-grow` weights (following Waveform automatically) so stretching the Strip Window wider expands all modules evenly with **zero blank black gaps** between VU and the Headphone Profile pill.
   - Allow horizontal trackpad/mouse scrubbing over the Waveform module without getting blocked by the trim wheel listener.
3. **Fix Accidental Waveform Trim Reset/Change When Clicking Other Modules:**
   - Guard Waveform wheel-trim so horizontal swipes or stray micro-scrolls never alter `wfTrimDb`, and verify no other module click mutates Waveform trim state.
4. **Output Metering Redesign (VU Toggle Beneath + Vertical dBTP & LUFS + Threshold Bar):**
   - Place the mode cycle toggle (`VU+TP`) cleanly **beneath** the Stereo Analog VU needles.
   - Convert **4× dBTP** and **EBU R128 LUFS** meters to **vertical** stereo bars with the cycle toggle **beside** them.
   - Add selectable **Visual Threshold Line** options (`-14`, `-9`, `-8`, `-16`, `-18`, `-23 LUFS` and `-1.0`, `-0.3`, `0.0 dBTP`) inside the Output Metering quick dropdown.
5. **FFT / RTA Module Upgrades (History Speed + Visual Style Options):**
   - Add History / Decay Speed (`Fast`, `Normal`, `Slow`) inside the FFT/RTA quick dropdown.
   - Add selectable FFT visual modes beyond Bars (e.g., Smooth Filled Curve, LED Segmented, Mirrored Dual-Axis, Line + Peak Ghost Ribbon).
6. **Fix Clipped Toast Pop-Up in Strip Window:**
   - Reposition and size `#toast` cleanly inside Strip Window mode so it never clips against the top window border.
7. **Unified Dark Frosted Glass Headphone / Preset Dropdown:**
   - Replace the native light-mode `NSMenu` for the Strip Window Headphone/Preset switcher with the same dark frosted glass floating panel (`NSPanel`) used by the `⊞` Modules menu so both dropdowns match seamlessly.
8. **Website Update (`flatline-audio.github.io`):**
   - Add the **FlatLine Pro Full-Spectrum Spectral Core** color engine showcase and technical algorithm explanation to the website alongside the other DSP modules.
9. **Main Settings Redesign — Option 01 (Apple System Settings 6-Tab Grouped Inset Cards):**
   - Reorganize Settings into **6 focused tabs** (`Audio & DSP`, `Appearance`, `EQ & Graph`, `Metering & Strip`, `General & Data`, `Shortcuts & About`) using calm Apple-style inset hairline card groups and removing the unused `Auto-Hide Left Sidebar` toggle.
   - Pull Output Metering, LUFS/dBTP Thresholds, Waveform HD (8 modes + 4 sliders + short descriptions), and grouped Strip Modules into the dedicated **`Metering & Strip`** tab with collapsible accordions.
   - **Strict Parent-Anchored Dependency Disabling:** Whenever a parent toggle is OFF (e.g., `Live FFT`, `Tonal Balance Tilt`, `Waveform` module, etc.), all tied child controls automatically turn off/dim and cannot be enabled until the parent element is switched back ON.
10. **macOS Menu Bar / Tray Redesign — Option B (Native Menu + Quick Studio Submenus):**
    - Group `✓ Calibration Active` and `✓ Toggle Strip Metering Module` (`⌘⇧M`, renamed from "Toggle Strip Window") in the same top section with **live synced checkmarks** (fixing the missing checkmark when already in Strip mode).
    - Add quick native submenus for **Profile / Preset ▸** and **Phase Engine ▸** (`Natural 2×`, `Zero Latency`, `Linear Phase FIR`) right in the menu bar.
    - Keep `Open FlatLine Reference`, `Settings…` (`⌘,`), and `Quit FlatLine Reference` (`⌘Q`) cleanly separated into their own sections.
11. **CoreAudio Direct Tap Audio-Rate `[min, max]` Telemetry Stream:**
    - Stream compact `128`-sample `[minL, maxL, minR, maxR]` slices inside the CoreAudio telemetry stream (~12 KB circular ring buffer) so all 8 HD Waveform Shapes look just as razor-sharp on system audio (Spotify / Apple Music / YouTube) as in Standalone mode.
12. **True Stereo Built-In `Reference Groove` Fix:**
    - Fix the Standalone `Reference Groove` right channel so all stereo meters (`Twin VU`, `PAN`, `Goniometer`, `Stereo L·R Waveform`) receive a real stereo test signal.
13. **Sync All `v1.3.5` Controls Into the `⊞` Strip Quick Menu:**
    - Expose all 8 Waveform HD Shapes + 4 tuning sliders, Output Metering Thresholds (`LUFS` & `dBTP`), and FFT 5 Visual Styles + History Speed directly inside the dark frosted `⊞` Strip menu.
14. **Compact `68px` Strip Height Guard:**
    - Ensure the redesigned VU-with-toggle-beneath and Vertical `dBTP` / `LUFS` meters scale cleanly down to the `68px` minimum Strip height with zero clipping.
15. **Full `v1.3.5` State Persistence & Version Label Polish:**
    - Persist all new `v1.3.5` settings across restarts and remove the hardcoded `v1.2.0` fallback flash in `index.html`.

---

## Queued — Cross-Platform
- **Standalone Windows `.exe` Installer (via GitHub Actions `windows-latest`)**
  - Native Windows desktop wrapper (Edge WebView2 + Windows WASAPI audio routing + `%APPDATA%\FlatLineReference` preset storage + `.ico` icon) via `.github/workflows/build-windows.yml`.

## Current Release Info
- **Latest Version:** `v1.3.7`
- **v1.3.7 Highlights:** Draggable independent Settings window, Menu Bar `✓ Main Studio Window (⌘1)` + `✓ Strip Metering Module (⌘⇧M)` live checkmarks, Strip `EQ` Main Window toggle button, Dock icon reopen to Main Window, and **MacBook Camera Notch Dynamic Studio Island** (rotatable 6-module preview: `WAVE`, `RTA`, `SPEC`, `VU`, `EQ`, `M/S`; Settings toggle with parent-anchored options for `Ambient Ears / Stealth` and `Hover to Show / Click to Show`).
- **Website:** https://flatline-audio.github.io/
- **GitHub Repo:** https://github.com/flatline-audio/flatline-reference
- **Project Folder:** `/Users/radhi/.gemini/antigravity/scratch/flatline-reference`
- **Rebuild Command:** `./build_app.sh <version>`
