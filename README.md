# FlatLine Reference

A **cross-platform (macOS & Windows)** studio headphone calibration, reference simulation, and unlimited Parametric EQ app—built around an uncompressed 64-bit mastering DSP engine and the edge-to-edge Horizon Canvas interface.

**Official Download Page:** https://flatline-audio.github.io/

---

## Features
- **8,850+ AutoEq Headphone & IEM Profiles** — Searchable catalog (`oratory1990`, `crinacle`, `Rtings`, `Innerfidelity`, etc.) with local offline caching.
- **Zero-Driver System Audio Calibration** — Calibrate Spotify, Apple Music, YouTube, and DAWs directly into any headphones, Bluetooth IEMs, USB DAC, or studio interface (native **CoreAudio Process Tap** on macOS 14.2+, **WASAPI / EqualizerAPO** on Windows 10/11).
- **Headphone-to-Headphone Simulation** — Flatten your worn earphones/headphones and imprint another model's exact acoustic signature (e.g., Shure SE215 → Audeze LCD-2).
- **Unlimited Parametric EQ** — Double-click to add bands, drag Freq/Gain, scroll wheel for Q, 8 filter shapes (`Bell`, `Low Shelf`, `High Shelf`, `Low Cut`, `High Cut`, `Notch`, `Band Pass`, `Tilt`), `12–48 dB/oct` slopes, Band Solo, Undo/Redo, A/B compare, and double-click-to-reset on every control.
- **Perceptual `Auto-Loud` + Transparent Limiter** — Matches bypass loudness with a bit-transparent `-0.5 dBFS` stereo-linked brickwall peak limiter (`Auto-Loud`, `Safe Peak`, and `Unity 0 dB` modes).
- **Live FFT Spectrum with History Peaks** — `Slow / Normal / Fast` response speeds + `Auto Decay` and `Max Hold ∞` peak history.
- **6 Studio Themes** — `Obsidian Dark`, `macOS Light`, `Black (OLED)`, `Warm Taupe`, `Direct (Metering)`, and `Custom…` with automatic WCAG font contrast and correlated curve saturation.
- **Focus Mode & `?` Interactive Help Hints** — Press `S` for a full-width graph with left-edge hover sidebar reveal, and toggle `?` for contextual hover help cards.

---

## Download & Install

### macOS (Apple Silicon, macOS 14.2+)
1. Download the latest **`FlatLine-Reference-v*.pkg`** from [flatline-audio.github.io](https://flatline-audio.github.io/) or the [Releases](https://github.com/flatline-audio/flatline-reference/releases) page.
2. Open the `.pkg` *(right-click → Open if Gatekeeper prompts)* to install **`FlatLine Reference.app`** into `/Applications`.
3. Launch **FlatLine Reference** from Applications or Spotlight.
4. For system-wide Mac audio: switch to **System macOS → Direct Tap**, pick your headphones or DAC, click **Start DSP**, and allow **System Audio Recording** when prompted.

### Windows (Windows 10 / 11)
The DSP engine, 8,850+ AutoEq catalog, Parametric EQ studio UI, and EqualizerAPO `.txt` export are cross-platform:
```powershell
git clone https://github.com/flatline-audio/flatline-reference.git
cd flatline-reference
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
python -m uvicorn server:app --host 127.0.0.1 --port 8765
```
Open **`http://127.0.0.1:8765`** in Edge/Chrome, or export your calibrated + Parametric EQ curve directly into **EqualizerAPO** (`⚙ Settings → General & Data → Export ParametricEQ (.txt)`). *(A standalone Windows `.exe` installer is planned for upcoming releases.)*

---

## Building & Archiving Releases
```bash
# Build FlatLine Reference.app, update /Applications, and archive .pkg + .zip in releases/:
./build_app.sh 1.1.0
```
Saved presets and cached AutoEq profiles live outside the app bundle so upgrades never erase your data. See [CHANGELOG.md](CHANGELOG.md) for the full version archive.
