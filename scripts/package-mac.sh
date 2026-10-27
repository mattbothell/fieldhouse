#!/bin/bash
# Builds release/Fieldhouse.app, a double-clickable Mac app, and copies it to /Applications.
# Usage: npm run package:mac   (add --no-install to skip the /Applications copy)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ELECTRON_APP="$ROOT/node_modules/electron/dist/Electron.app"
OUT="$ROOT/release/Fieldhouse.app"
ICONSET="$ROOT/build/Fieldhouse.iconset"
PLIST="$OUT/Contents/Info.plist"
VERSION="$(node -p "require('$ROOT/package.json').version")"

[ -d "$ELECTRON_APP" ] || { echo "Electron isn't installed. Run npm install first."; exit 1; }

echo "Building the web app…"
(cd "$ROOT" && npm run build >/dev/null)

echo "Building the AirPlay helper…"
bash "$ROOT/scripts/build-airplay.sh" >/dev/null

echo "Making the icon…"
[ -f "$ROOT/build/icon.png" ] || (cd "$ROOT" && npx electron scripts/render-icon.cjs)
rm -rf "$ICONSET" && mkdir -p "$ICONSET"
for size in 16 32 128 256 512; do
  sips -z $size $size "$ROOT/build/icon.png" --out "$ICONSET/icon_${size}x${size}.png" >/dev/null
  sips -z $((size * 2)) $((size * 2)) "$ROOT/build/icon.png" --out "$ICONSET/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$ROOT/build/Fieldhouse.icns"
rm -rf "$ICONSET"

echo "Assembling Fieldhouse.app…"
rm -rf "$OUT" && mkdir -p "$ROOT/release"
ditto "$ELECTRON_APP" "$OUT"
APP_DIR="$OUT/Contents/Resources/app"
mkdir -p "$APP_DIR"
cp "$ROOT/package.json" "$APP_DIR/"
ditto "$ROOT/electron" "$APP_DIR/electron"
ditto "$ROOT/server" "$APP_DIR/server"
ditto "$ROOT/dist" "$APP_DIR/dist"
ditto "$ROOT/native/bin" "$APP_DIR/native/bin"
codesign --force --sign - "$APP_DIR/native/bin/FieldhouseAirPlay"
cp "$ROOT/build/Fieldhouse.icns" "$OUT/Contents/Resources/Fieldhouse.icns"
rm -f "$OUT/Contents/Resources/electron.icns" "$OUT/Contents/Resources/default_app.asar"

set_plist() { /usr/libexec/PlistBuddy -c "Set :$1 $2" "$PLIST" 2>/dev/null || /usr/libexec/PlistBuddy -c "Add :$1 string $2" "$PLIST"; }
set_plist CFBundleName Fieldhouse
set_plist CFBundleDisplayName Fieldhouse
set_plist CFBundleIdentifier com.mattbothell.fieldhouse
set_plist CFBundleIconFile Fieldhouse.icns
set_plist CFBundleShortVersionString "$VERSION"
set_plist CFBundleVersion "$VERSION"
/usr/libexec/PlistBuddy -c "Delete :CFBundleIconName" "$PLIST" 2>/dev/null || true

# Changing the bundle breaks Electron's signature; re-sign locally so macOS will run it.
codesign --force --deep --sign - "$OUT" 2>/dev/null

if [ "${1:-}" != "--no-install" ]; then
  echo "Copying to /Applications…"
  rm -rf "/Applications/Fieldhouse.app"
  ditto "$OUT" "/Applications/Fieldhouse.app"
  touch "/Applications/Fieldhouse.app"
  echo "Done: /Applications/Fieldhouse.app"
else
  echo "Done: $OUT"
fi
