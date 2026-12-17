#!/usr/bin/env bash
set -euo pipefail

VERSION="${1:-1.0.0}"
ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_NAME="FlatLine Reference"
BUNDLE_ID="com.flatlinereference.studio"
BUILD_DIR="$ROOT_DIR/build"
APP_BUNDLE="$BUILD_DIR/${APP_NAME}.app"
RELEASES_DIR="$ROOT_DIR/releases"
PKG_ROOT="$BUILD_DIR/pkg_root"

echo "==> Building ${APP_NAME} v${VERSION}"
mkdir -p "$BUILD_DIR" "$RELEASES_DIR"

# 1. Generate icon.png if missing, then build AppIcon.icns
if [ ! -f "$ROOT_DIR/assets/icon.png" ]; then
  swift "$ROOT_DIR/macos/GenerateIcon.swift" "$ROOT_DIR/assets/icon.png"
fi

ICONSET="$BUILD_DIR/AppIcon.iconset"
rm -rf "$ICONSET"
mkdir -p "$ICONSET"
for sz in 16 32 128 256 512; do
  sips -z $sz $sz "$ROOT_DIR/assets/icon.png" --out "$ICONSET/icon_${sz}x${sz}.png" >/dev/null
  sz2=$((sz * 2))
  sips -z $sz2 $sz2 "$ROOT_DIR/assets/icon.png" --out "$ICONSET/icon_${sz}x${sz}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$BUILD_DIR/AppIcon.icns"

# 2. Compile native Swift binaries targeting macOS 14.2+ (compatible across Sonoma, Sequoia, Tahoe & newer!)
echo "==> Compiling native Swift CoreAudio Tap & Cocoa App (arm64-apple-macosx14.2)..."
swiftc -O -target arm64-apple-macosx14.2 "$ROOT_DIR/macos/FlatLineTap.swift" \
  -framework CoreAudio -framework Accelerate -framework Foundation \
  -o "$BUILD_DIR/FlatLineTap"

swiftc -O -target arm64-apple-macosx14.2 "$ROOT_DIR/macos/FlatLineApp.swift" \
  -framework AppKit -framework WebKit -framework Foundation \
  -o "$BUILD_DIR/FlatLineApp"

# 3. Assemble .app bundle
echo "==> Assembling ${APP_NAME}.app..."
rm -rf "$APP_BUNDLE"
mkdir -p "$APP_BUNDLE/Contents/MacOS"
mkdir -p "$APP_BUNDLE/Contents/Resources/backend/data"
mkdir -p "$APP_BUNDLE/Contents/Resources/backend/static"

cp "$BUILD_DIR/FlatLineApp" "$APP_BUNDLE/Contents/MacOS/FlatLineApp"
cp "$BUILD_DIR/FlatLineTap" "$APP_BUNDLE/Contents/MacOS/FlatLineTap"
cp "$BUILD_DIR/AppIcon.icns" "$APP_BUNDLE/Contents/Resources/AppIcon.icns"

# Copy Python backend + static frontend + AutoEq 8,850-model index + bundled venv
cp "$ROOT_DIR/server.py" "$ROOT_DIR/dsp.py" "$ROOT_DIR/autoeq.py" "$ROOT_DIR/presets.py" "$ROOT_DIR/requirements.txt" \
  "$APP_BUNDLE/Contents/Resources/backend/"
cp -R "$ROOT_DIR/static/" "$APP_BUNDLE/Contents/Resources/backend/static/"
cp "$ROOT_DIR/data/INDEX.md" "$APP_BUNDLE/Contents/Resources/backend/data/INDEX.md"
if [ -d "$ROOT_DIR/data/autoeq_cache" ]; then
  mkdir -p "$APP_BUNDLE/Contents/Resources/backend/data/autoeq_cache"
  cp -R "$ROOT_DIR/data/autoeq_cache/" "$APP_BUNDLE/Contents/Resources/backend/data/autoeq_cache/" 2>/dev/null || true
fi
cp -a "$ROOT_DIR/.venv" "$APP_BUNDLE/Contents/Resources/backend/.venv"

# Write Info.plist with macOS Audio Capture & Microphone usage descriptions
cat > "$APP_BUNDLE/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleDisplayName</key>
  <string>${APP_NAME}</string>
  <key>CFBundleExecutable</key>
  <string>FlatLineApp</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundleIdentifier</key>
  <string>${BUNDLE_ID}</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>${APP_NAME}</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>${VERSION}</string>
  <key>CFBundleVersion</key>
  <string>${VERSION}</string>
  <key>LSMinimumSystemVersion</key>
  <string>14.2</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>NSAudioCaptureUsageDescription</key>
  <string>FlatLine Reference captures macOS system audio to apply real-time headphone calibration and Pro-Q parametric EQ.</string>
  <key>NSMicrophoneUsageDescription</key>
  <string>FlatLine Reference uses audio input access for optional virtual loopback routing (such as BlackHole 2ch).</string>
</dict>
</plist>
EOF

# 4. Ad-hoc sign the app bundle cleanly
echo "==> Signing ${APP_NAME}.app..."
codesign --force --deep --sign - "$APP_BUNDLE"

# 5. Install locally to /Applications
echo "==> Installing to /Applications/${APP_NAME}.app..."
rm -rf "/Applications/${APP_NAME}.app"
cp -a "$APP_BUNDLE" "/Applications/${APP_NAME}.app"

# 6. Build macOS .pkg installer into releases/
PKG_PATH="$RELEASES_DIR/FlatLine-Reference-v${VERSION}.pkg"
ZIP_PATH="$RELEASES_DIR/FlatLine-Reference-v${VERSION}.zip"

echo "==> Packaging macOS installer: $PKG_PATH"
rm -rf "$PKG_ROOT"
mkdir -p "$PKG_ROOT/Applications"
cp -a "$APP_BUNDLE" "$PKG_ROOT/Applications/${APP_NAME}.app"

pkgbuild \
  --root "$PKG_ROOT" \
  --identifier "${BUNDLE_ID}.pkg" \
  --version "$VERSION" \
  --install-location "/" \
  "$PKG_PATH"

# 7. Archive zipped standalone .app snapshot into releases/
echo "==> Archiving standalone app zip: $ZIP_PATH"
rm -f "$ZIP_PATH"
ditto -c -k --sequesterRsrc --keepParent "$APP_BUNDLE" "$ZIP_PATH"

echo ""
echo "============================================"
echo "SUCCESS: FlatLine Reference v${VERSION} built!"
echo "  Installed App : /Applications/${APP_NAME}.app"
echo "  macOS .pkg    : ${PKG_PATH}"
echo "  Archived .zip : ${ZIP_PATH}"
echo "============================================"
