# FlatLine Reference — Roadmap & Notes

## Next Up (v1.1.0)
- **Standalone Windows `.exe` Installer (via GitHub Actions `windows-latest`)**
  - Add native Windows desktop wrapper (Edge WebView2 window + Windows WASAPI audio device routing + `%APPDATA%\FlatLineReference` preset storage + Stealth Reference `.ico` icon).
  - Add `.github/workflows/build-windows.yml` to compile `FlatLine-Reference-vX.Y.Z-Windows-Setup.exe` (via PyInstaller + Inno Setup) on GitHub's free Windows runners and attach it automatically to GitHub Releases.
  - Note: `https://flatline-audio.github.io/` already auto-detects `.exe` release assets and switches the button to **Download for Windows (.exe)** automatically.
- **Responsive Window Resizing & Text Clutter Fixes**
  - Fix text crowding/clutter when resizing the app window to smaller widths, and optimize fluid typography, control spacing, and breakpoint scaling across all window sizes.
- **Mini-Window Mode (Yellow Minimize Button)**
  - Clicking the yellow minimize button (or toggling mini-mode) morphs the app into a compact floating mini-window showing a live miniature parameter/EQ curve graph mirroring the full studio window (with quick bypass & expand back to full size).
- **Dedicated In-App Settings Tab**
  - Add a structured Settings view/tab inside the app (`General`, `Audio`, `Appearance`, `Shortcuts`, `Updates/About`) to organize audio buffer/routing, themes, help hints, and preferences cleanly—keeping the main EQ workspace even cleaner.

## Current Release Info
- **Latest Version:** `v1.0.1`
- **Website:** https://flatline-audio.github.io/
- **GitHub Repo:** https://github.com/flatline-audio/flatline-reference
- **Project Folder:** `/Users/radhi/.gemini/antigravity/scratch/flatline-reference`
- **Rebuild Command:** `./build_app.sh <version>`
