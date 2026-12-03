#!/bin/bash
# Schedules refresh-tv.sh to run every 2 hours (and once right away). It only does
# the work when a refresh is due and the Apple TV is awake, so checking often means
# it catches the TV whenever it's on, even if it sleeps overnight. Log: ~/Library/Logs/fieldhouse-tv-refresh.log
#
# macOS doesn't let background jobs read the Desktop, so the job works from a copy of
# the Apple TV project in ~/Library/Application Support/Fieldhouse/tvos. Run this
# again after changing the Apple TV app so the copy (and the installed app) update.
#   bash tvos/scripts/install-refresh.sh            (turn the auto-refresh on / update it)
#   bash tvos/scripts/install-refresh.sh --remove   (turn it off)
set -euo pipefail
LABEL="com.mattbothell.fieldhouse.tvrefresh"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
SOURCE="$(cd "$(dirname "$0")/.." && pwd)"
COPY="$HOME/Library/Application Support/Fieldhouse/tvos"
SCRIPT="$COPY/scripts/refresh-tv.sh"

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
if [[ "${1:-}" == "--remove" ]]; then
  rm -f "$PLIST"
  echo "Auto-refresh turned off."
  exit 0
fi

mkdir -p "$HOME/Library/LaunchAgents" "$COPY"
# The project and its icons (build output is left behind; the job rebuilds it).
rsync -a --delete --exclude build "$SOURCE/" "$COPY/"
# The icon script reads the shared icon from the main project; the copy has the generated icons already.
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$SCRIPT</string></array>
  <key>StartInterval</key><integer>7200</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/fieldhouse-tv-refresh.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/fieldhouse-tv-refresh.log</string>
</dict>
</plist>
EOF
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Auto-refresh on: checks every 2 hours, refreshing every 3 days when the Apple TV is awake."
