#!/bin/bash
# Keeps Fieldhouse installed on the Apple TV with a free Apple ID: apps signed with a
# free Personal Team stop opening after 7 days, so this rebuilds with a fresh 7-day
# signature and reinstalls it. Run every 2 hours by launchd (see install-refresh.sh); it
# only does the work when the last refresh is 3 or more days old and the Apple TV is
# awake, so it catches the TV whenever it's on, well before the 7 days run out.
#
#   bash tvos/scripts/refresh-tv.sh           (refresh if due)
#   bash tvos/scripts/refresh-tv.sh --force   (refresh now)

set -uo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
DEVICE="06E89E1E-26B4-53C7-991A-7AFEAFCC3FF3"   # "Living Room" Apple TV
BUNDLE="com.mattbothell.fieldhouse.tv"
STATE="$HOME/Library/Application Support/Fieldhouse"
LAST="$STATE/tv-last-refresh"
EVERY_DAYS=3
PROFILES="$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
export PATH="/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin"
export DEVELOPER_DIR="/Applications/Xcode.app/Contents/Developer"
mkdir -p "$STATE"
log() { echo "$(date '+%Y-%m-%d %H:%M:%S') $*"; }

if [[ "${1:-}" != "--force" && -f "$LAST" ]]; then
  age_days=$(( ($(date +%s) - $(cat "$LAST")) / 86400 ))
  if (( age_days < EVERY_DAYS )); then
    log "Last refresh was $age_days day(s) ago; nothing to do."
    exit 0
  fi
fi

if ! xcrun devicectl list devices 2>/dev/null | grep "$DEVICE" | grep -qwE "connected|available"; then
  log "The Apple TV isn't reachable right now (off, asleep or away from this network). Will try again in 2 hours."
  exit 1
fi

# A reinstall only extends the 7 days if the signing profile is new, so set aside
# this app's old Xcode-managed profile and let Xcode fetch a fresh one.
for p in "$PROFILES"/*.mobileprovision; do
  [[ -f "$p" ]] || continue
  if security cms -D -i "$p" 2>/dev/null | grep -q "$BUNDLE"; then
    rm -f "$p"
  fi
done

log "Building a freshly signed copy…"
if ! xcodebuild -project "$DIR/FieldhouseTV.xcodeproj" -scheme FieldhouseTV -configuration Release \
    -destination "id=$DEVICE" -derivedDataPath "$DIR/build" \
    -allowProvisioningUpdates -allowProvisioningDeviceRegistration build -quiet; then
  log "Build failed. If Xcode says it needs you to sign in again, open Xcode › Settings › Accounts."
  exit 1
fi

log "Installing on the Apple TV…"
if ! xcrun devicectl device install app --device "$DEVICE" "$DIR/build/Build/Products/Release-appletvos/Fieldhouse.app" >/dev/null; then
  log "Install failed; will try again in 2 hours."
  exit 1
fi

date +%s > "$LAST"
for p in "$PROFILES"/*.mobileprovision; do
  if security cms -D -i "$p" 2>/dev/null | grep -q "$BUNDLE"; then
    log "Done. This copy works until $(security cms -D -i "$p" | plutil -extract ExpirationDate raw -)."
  fi
done
