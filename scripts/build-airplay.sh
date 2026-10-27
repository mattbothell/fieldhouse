#!/bin/bash
# Compiles the native AirPlay helper (native/airplay/main.swift) for the Mac app.
# Needs the Xcode command line tools (xcode-select --install).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$ROOT/native/bin"
swiftc -O \
  -o "$ROOT/native/bin/FieldhouseAirPlay" \
  "$ROOT/native/airplay/main.swift" \
  -framework AppKit -framework AVFoundation -framework AVKit
echo "Built native/bin/FieldhouseAirPlay"
