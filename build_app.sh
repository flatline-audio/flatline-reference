#!/usr/bin/env bash
set -euo pipefail
VERSION="${1:-1.0.0}"
ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_NAME="FlatLine Pro"
BUNDLE_ID="com.flatlinereference.studio"
BUILD_DIR="$ROOT_DIR/build"
APP_BUNDLE="$BUILD_DIR/${APP_NAME}.app"
RELEASES_DIR="$ROOT_DIR/releases"
PKG_ROOT="$BUILD_DIR/pkg_root"
PKG_PATH="$RELEASES_DIR/FlatLine-Pro-v${VERSION}.pkg"
ZIP_PATH="$RELEASES_DIR/FlatLine-Pro-v${VERSION}.zip"

echo "==> Building ${APP_NAME} v${VERSION}"
mkdir -p "$BUILD_DIR" "$RELEASES_DIR"
[ -f "$ROOT_DIR/assets/icon.png" ] && [ -f "$ROOT_DIR/assets/icon-light.png" ] || \
  swift "$ROOT_DIR/macos/GenerateIcon.swift" "$ROOT_DIR/assets/icon.png" "$ROOT_DIR/assets/icon-light.png"

build_icns() {
  local src="$1" out="$2" set="$BUILD_DIR/$(basename "$2" .icns).iconset"
  rm -rf "$set" && mkdir -p "$set"
  for sz in 16 32 128 256 512; do
    sips -z "$sz" "$sz" "$src" --out "$set/icon_${sz}x${sz}.png" >/dev/null
    sips -z $((sz * 2)) $((sz * 2)) "$src" --out "$set/icon_${sz}x${sz}@2x.png" >/dev/null
  done
  iconutil -c icns "$set" -o "$out"
}
build_icns "$ROOT_DIR/assets/icon.png" "$BUILD_DIR/AppIcon.icns"
build_icns "$ROOT_DIR/assets/icon-light.png" "$BUILD_DIR/AppIconLight.icns"

echo "==> Compiling native Swift binaries (arm64-apple-macosx14.2)..."
swiftc -O -target arm64-apple-macosx14.2 "$ROOT_DIR/macos/FlatLineTap.swift" -framework CoreAudio -framework Accelerate -framework Foundation -o "$BUILD_DIR/FlatLineTap"
swiftc -O -target arm64-apple-macosx14.2 "$ROOT_DIR/macos/FlatLineApp.swift" -framework AppKit -framework WebKit -framework Foundation -framework CoreAudio -framework AudioToolbox -framework ApplicationServices -framework Carbon -o "$BUILD_DIR/FlatLineApp"

echo "==> Building Industrial DSP Manual PDF (v${VERSION})..."
if command -v weasyprint >/dev/null 2>&1 && [ -f "$ROOT_DIR/scripts/build_manual_pdf.py" ]; then
  "$ROOT_DIR/.venv/bin/python" "$ROOT_DIR/scripts/build_manual_pdf.py" --version "$VERSION" || \
    echo "WARNING: Manual PDF rebuild skipped (keeping existing PDF if present)."
fi

echo "==> Assembling ${APP_NAME}.app..."
rm -rf "$APP_BUNDLE"
BACKEND="$APP_BUNDLE/Contents/Resources/backend"
mkdir -p "$APP_BUNDLE/Contents/MacOS" "$BACKEND/data" "$BACKEND/static"
cp "$BUILD_DIR/FlatLineApp" "$BUILD_DIR/FlatLineTap" "$APP_BUNDLE/Contents/MacOS/"
cp "$BUILD_DIR/AppIcon.icns" "$BUILD_DIR/AppIconLight.icns" "$APP_BUNDLE/Contents/Resources/"
if [ -f "$ROOT_DIR/DSP_Industrial_Manual.pdf" ]; then
  cp "$ROOT_DIR/DSP_Industrial_Manual.pdf" "$APP_BUNDLE/Contents/Resources/DSP_Industrial_Manual.pdf"
  cp "$ROOT_DIR/DSP_Industrial_Manual.pdf" "$BACKEND/DSP_Industrial_Manual.pdf"
fi
cp "$ROOT_DIR"/{server.py,dsp.py,autoeq.py,presets.py,requirements.txt} "$BACKEND/"
cp -R "$ROOT_DIR/static/" "$BACKEND/static/"
cp "$ROOT_DIR/data/INDEX.md" "$BACKEND/data/"
[ -f "$ROOT_DIR/data/custom_profiles.json" ] && cp "$ROOT_DIR/data/custom_profiles.json" "$BACKEND/data/"
[ -d "$ROOT_DIR/data/autoeq_cache" ] && mkdir -p "$BACKEND/data/autoeq_cache" && cp -R "$ROOT_DIR/data/autoeq_cache/" "$BACKEND/data/autoeq_cache/" 2>/dev/null || true
cp -a "$ROOT_DIR/.venv" "$BACKEND/.venv"

cat > "$APP_BUNDLE/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleDevelopmentRegion</key><string>en</string>
  <key>CFBundleDisplayName</key><string>${APP_NAME}</string>
  <key>CFBundleExecutable</key><string>FlatLineApp</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundleIdentifier</key><string>${BUNDLE_ID}</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleName</key><string>${APP_NAME}</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${VERSION}</string>
  <key>CFBundleVersion</key><string>${VERSION}</string>
  <key>LSMinimumSystemVersion</key><string>14.2</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAudioCaptureUsageDescription</key><string>FlatLine Pro captures macOS system audio to apply real-time headphone calibration and Pro-Q parametric EQ.</string>
  <key>NSMicrophoneUsageDescription</key><string>FlatLine Pro uses audio input access for optional virtual loopback routing (such as BlackHole 2ch).</string>
  <key>NSAppleEventsUsageDescription</key><string>FlatLine Pro reads currently playing track metadata and sends play/pause/skip controls to Apple Music, Spotify, and supported browsers for the Dynamic Studio Island.</string>
</dict></plist>
EOF

echo "==> Signing & packaging..."
codesign --force --deep --sign - "$APP_BUNDLE"
rm -rf "$PKG_ROOT" && mkdir -p "$PKG_ROOT/Applications"
cp -a "$APP_BUNDLE" "$PKG_ROOT/Applications/${APP_NAME}.app"
pkgbuild --root "$PKG_ROOT" --identifier "${BUNDLE_ID}.pkg" --version "$VERSION" --install-location "/" "$PKG_PATH"
rm -f "$ZIP_PATH" && ditto -c -k --sequesterRsrc --keepParent "$APP_BUNDLE" "$ZIP_PATH"

if rm -rf "/Applications/${APP_NAME}.app" 2>/dev/null && cp -a "$APP_BUNDLE" "/Applications/${APP_NAME}.app" 2>/dev/null; then
  INSTALLED_LOC="/Applications/${APP_NAME}.app"
else
  INSTALLED_LOC="$APP_BUNDLE (run $PKG_PATH to update /Applications)"
fi
echo "SUCCESS: FlatLine Pro v${VERSION} -> ${INSTALLED_LOC} | ${PKG_PATH} | ${ZIP_PATH}"
