#!/bin/bash
# Builds the downloadable desktop apps into release/<target>/.
#   bash scripts/build-release.sh mac          macOS 13+ (.dmg)
#   bash scripts/build-release.sh mac-legacy   macOS 10.15–12 (.dmg)
#   bash scripts/build-release.sh win          Windows (.exe installer)
#   bash scripts/build-release.sh tvbox        Windows TV box (.exe installer)
#   bash scripts/build-release.sh all
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

build_one() {
  local target="$1"
  echo "▸ $target"
  case "$target" in
    mac) bash scripts/build-airplay.sh universal 13.0 build/helper-mac >/dev/null ;;
    mac-legacy) bash scripts/build-airplay.sh universal 10.15 build/helper-mac-legacy >/dev/null ;;
  esac
  if [ "$target" = "tvbox" ]; then
    npm run build:tv >/dev/null
  else
    npm run build >/dev/null
  fi
  local platform=--mac
  case "$target" in win|tvbox) platform=--win ;; esac
  FH_TARGET="$target" npx electron-builder "$platform" --config electron-builder.config.cjs --publish never
}

if [ "${1:-}" = "all" ]; then
  for t in mac mac-legacy win tvbox; do build_one "$t"; done
else
  build_one "${1:?target: mac, mac-legacy, win, tvbox or all}"
fi
