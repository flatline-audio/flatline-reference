# FlatLine Reference — Roadmap & Notes

## Upcoming — v1.3.4 (Waveform RGB Balance, Silky 60fps Cohesion & Inline Trim)
- **Fix Red-Dominant Waveform RGB (Pink-Noise Slope Compensation):**
  - Apply `+4.5 dB/oct` (`pow(hz / 1000, 0.75)`) pink-noise spectral tilt weighting BEFORE summing linear LR4 band power across the 32 log-spaced RTA bands so a balanced pink-noise master yields equal `1:1:1` R/G/B (putting Green/Mids and Blue/Highs on the exact same visual level as Red/Bass instead of letting sub-bass overpower everything).
- **Fix Stuttered / Comb-Toothed Waveform & Short-Zoom Cohesion (`2s` / `5s`):**
  - Remove the `30 ms` push throttle and sample at full **60 FPS** with **sub-pixel continuous time interpolation** (no discrete bucket popping or empty gaps when zoomed to `2s` / `5s`), rendering a cohesive, silky-smooth ribbon waveform at every zoom level (`2s → 2m`).
  - Fix top-right `15s · +7dB` text overlapping `L` in Stereo Split mode (move `L`/`R` cleanly to the left edge).
- **Real-Time In-Module Waveform Trim:**
  - Add a minimal hover-reveal inline trim control (`- / +dB / +` + mouse-wheel trim + double-click reset to `0 dB`) directly inside the Waveform module so visual amplitude can be dialed in real time without opening a menu.

## Queued — Cross-Platform
- **Standalone Windows `.exe` Installer (via GitHub Actions `windows-latest`)**
  - Native Windows desktop wrapper (Edge WebView2 + Windows WASAPI audio routing + `%APPDATA%\FlatLineReference` preset storage + `.ico` icon) via `.github/workflows/build-windows.yml`.

## Current Release Info
- **Latest Version:** `v1.3.3`
- **Website:** https://flatline-audio.github.io/
- **GitHub Repo:** https://github.com/flatline-audio/flatline-reference
- **Project Folder:** `/Users/radhi/.gemini/antigravity/scratch/flatline-reference`
- **Rebuild Command:** `./build_app.sh <version>`
