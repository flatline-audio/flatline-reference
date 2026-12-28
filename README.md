# FlatLine Pro

A native macOS studio headphone calibration, reference simulation, adaptive metering, and unlimited Parametric EQ app — built around an uncompressed 64-bit mastering DSP engine and the edge-to-edge Horizon Canvas interface.

**Official Download & Live Browser Demo:** https://flatline-audio.github.io/

---

## Support FlatLine Pro (Goal: $99 Apple Notarization)

FlatLine Pro is **free to download**. If it improves your listening or mixing workflow, consider backing the project on Polar.sh (Pay What You Want, **$0+ / $12 suggested**):

**[Back on Polar.sh — Founder's Support ($0+ / $12 suggested)](https://buy.polar.sh/polar_cl_4mQod1KoljA7IWpPaBoEGwLLsGI9L3WyqaLDS0Z58ce)**

- **100% of the first $99** goes directly toward the Apple Developer Program to ship officially signed, notarized macOS builds with one-click installs.
- Early supporters keep their Polar receipt for a **free Lifetime Pro upgrade** when paid Pro tiers launch.

---

## Features (v1.4.1)
- **12,594+ OPRA Headphone & IEM Profiles (CC BY-SA 4.0)** — Offline SQLite-indexed catalog covering 6,230 products across 714 vendors (<3 ms search, zero network calls), plus custom Parametric EQ `.txt` profile import.
- **Zero-Driver System Audio Calibration** — Calibrate all macOS audio in real time into any headphones, IEMs, wireless receivers, USB DAC, or studio interface using native **CoreAudio Process Tap** (macOS 14.2+), with an optional Manual Loopback fallback.
- **Headphone-to-Headphone Reference Simulation** — Flatten your current headphones or IEMs and imprint another target reference curve.
- **Unlimited Parametric EQ** — Double-click to add bands, drag Freq/Gain, scroll wheel for Q, 8 filter shapes (`Bell`, `Low Shelf`, `High Shelf`, `Low Cut`, `High Cut`, `Notch`, `Band Pass`, `Tilt`), `12–48 dB/oct` slopes, Band Solo, Undo/Redo, A/B compare, and double-click-to-reset on every control.
- **Three-Mode Studio Phase Engine** — Natural Analog (`2× 96 kHz` oversampled), Zero Latency (`1×`), and Linear Phase (`2049-tap` symmetric FIR).
- **Decoupled Uncompressed Headroom** — `Smart Musical`, `Safe Peak`, and `Manual 0 dB` headroom modes with honest clip detection (`> 0.989`) and a `±0.999` safety clamp.
- **Adaptive Metering Suite & Dynamic Studio Island (Notch HUD)** — Live LUFS / True Peak, FFT RTA, GPU-accelerated Spectrogram, 5-mode HD Goniometer, Oscilloscope/Waveform, and zero-norm `RAW IN` ↔ `POST CAL` tap switching.
- **6 Studio Themes & Interactive Help** — `Obsidian Dark`, `macOS Light`, `Black (OLED)`, `Warm Taupe`, `Direct (Metering)`, and `Custom…` with automatic WCAG font contrast, Focus Mode (`S`), and `?` contextual hover help cards.
- **DSP Industrial Manual (PDF)** — Full technical reference included with every release.

---

## Download & Install

### macOS (Apple Silicon, macOS 14.2+)
1. Download the latest **`FlatLine-Pro-v1.4.1.pkg`** from [flatline-audio.github.io](https://flatline-audio.github.io/) or the [Releases](https://github.com/flatline-audio/flatline-reference/releases) page.
2. Open the `.pkg` *(Right-Click → Open on first launch while we fund Apple Notarization)* to install **`FlatLine Pro.app`** into `/Applications`.
3. Launch **FlatLine Pro** from Applications or Spotlight.
4. For system-wide Mac audio: switch to **System macOS → Direct Tap**, pick your headphones or DAC, click **Start DSP**, and allow **System Audio Recording** when prompted.

### Cross-Platform Engine & Parametric EQ Export
The DSP engine, 12,594+ OPRA catalog, Parametric EQ studio UI, and `.txt` export run locally via Python:
```bash
git clone https://github.com/flatline-audio/flatline-reference.git
cd flatline-reference
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m uvicorn server:app --host 127.0.0.1 --port 8765
```
Open **`http://127.0.0.1:8765`** in your browser, or export your calibrated + Parametric EQ curve directly to standard `.txt` format (`Settings → General & Data → Export ParametricEQ (.txt)`).

---

## Building & Archiving Releases
```bash
# Build FlatLine Pro.app, update /Applications, and archive .pkg + .zip in releases/:
./build_app.sh 1.4.1
```
Saved presets and imported profiles live outside the app bundle so upgrades never erase your data. See [CHANGELOG.md](CHANGELOG.md) for the full version archive.

---

## Attribution
Built-in headphone calibration library powered by the [OPRA Project](https://github.com/opra-project/OPRA) under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
