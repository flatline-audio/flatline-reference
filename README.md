# FlatLine Reference

A Sonarworks SoundID Reference & FabFilter Pro-Q4 inspired **headphone calibration, reference simulation, and unlimited parametric EQ studio** for macOS.

## Features
- **8,850+ AutoEq Headphone & IEM Profiles** — Searchable catalog (`oratory1990`, `crinacle`, `Rtings`, `Innerfidelity`, etc.) with offline caching.
- **Native Zero-Driver System Audio (macOS 14.2+)** — Uses Apple's CoreAudio Process Tap (`AudioHardwareCreateProcessTap`) to calibrate Spotify, Apple Music, YouTube, and all Mac apps straight into any headphones, Bluetooth IEMs, USB DAC, or studio interface—no BlackHole required.
- **Headphone-to-Headphone Simulation** — Flatten your worn earphones/headphones and simulate another model's tuning (e.g., Shure SE215 → Audeze LCD-2).
- **Unlimited Pro-Q4 Parametric EQ** — Double-click to add bands, drag Freq/Gain, scroll wheel for Q, 8 filter shapes (`Bell`, `Low Shelf`, `High Shelf`, `Low Cut`, `High Cut`, `Notch`, `Band Pass`, `Tilt`), `12–48 dB/oct` slopes, Band Solo, and double-click-to-reset on every control.
- **Perceptual `Auto-Loud` + Transparent Limiter** — Matches bypass loudness with a clean `-0.5 dBFS` stereo-linked brickwall peak limiter.
- **Live FFT Spectrum with History Peaks** — `Slow / Normal / Fast` response speeds + `Auto Decay` and `Max Hold ∞` peak history.
- **6 Studio Themes** — `Obsidian Dark`, `macOS Light`, `Black (OLED)`, `Warm Taupe`, `Direct (Metering)`, and `Custom…` with automatic WCAG font contrast and correlated curve colors.
- **Focus Mode & `?` Interactive Help Hints** — Press `S` for a full-width graph with left-edge hover sidebar reveal, and toggle `?` for contextual hover cards.

## Download & Install (macOS Apple Silicon, macOS 14.2+)
1. Download **`FlatLine-Reference-v1.0.0.pkg`** from the **Releases** page.
2. Double-click the `.pkg` to install **`FlatLine Reference.app`** into `/Applications`.
3. Open **FlatLine Reference** from Applications or Spotlight.
4. For system-wide Mac audio: switch to **System macOS → Direct Tap**, select your headphones/DAC, click **Start DSP**, and allow **System Audio Recording** when prompted by macOS.

## Building & Updating Releases
```bash
# Build FlatLine Reference.app, install to /Applications, and package .pkg + .zip archives:
./build_app.sh 1.0.0
```
Saved presets and cached AutoEq profiles live in `~/Library/Application Support/FlatLineReference/` so upgrades never erase your data. See [CHANGELOG.md](CHANGELOG.md) for release history.
