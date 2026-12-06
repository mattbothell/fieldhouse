#!/bin/bash
# Compiles the native AirPlay helper (native/airplay/main.swift) for the Mac app.
# Needs the Xcode command line tools (xcode-select --install).
#
#   bash scripts/build-airplay.sh                      (this Mac only, into native/bin)
#   bash scripts/build-airplay.sh universal 13.0 DIR   (Apple silicon + Intel, macOS 13+, into DIR)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FRAMEWORKS=(-framework AppKit -framework AVFoundation -framework AVKit)

if [ "${1:-}" = "universal" ]; then
  MIN="${2:?minimum macOS version}"
  OUT="${3:?output folder}"
  mkdir -p "$OUT"
  TMP="$(mktemp -d)"
  for arch in arm64 x86_64; do
    swiftc -O -target "$arch-apple-macos$MIN" -o "$TMP/$arch" "$ROOT/native/airplay/main.swift" "${FRAMEWORKS[@]}"
  done
  lipo -create "$TMP/arm64" "$TMP/x86_64" -output "$OUT/FieldhouseAirPlay"
  rm -r "$TMP"
  codesign --force --sign - "$OUT/FieldhouseAirPlay"
  echo "Built $OUT/FieldhouseAirPlay (universal, macOS $MIN+)"
  exit 0
fi

mkdir -p "$ROOT/native/bin"
swiftc -O \
  -o "$ROOT/native/bin/FieldhouseAirPlay" \
  "$ROOT/native/airplay/main.swift" \
  "${FRAMEWORKS[@]}"
echo "Built native/bin/FieldhouseAirPlay"
