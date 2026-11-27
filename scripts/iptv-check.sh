#!/bin/bash
# Asks an IPTV playlist link for its channel list the way several common players would,
# and prints only what the server answered. The link itself (and the login in it) is
# never printed.
#
#   bash scripts/iptv-check.sh        (then paste the link when asked; it isn't shown)

read -rsp "Paste the playlist link and press Return: " LINK
echo
LINK="${LINK%%|*}"
if [[ -z "$LINK" ]]; then echo "No link entered."; exit 1; fi

HOST=$(printf '%s' "$LINK" | sed -E 's#^[a-z]+://([^/@]*@)?([^/?]+).*#\2#')
echo "Server: $HOST"
echo

try() {
  local label="$1"; shift
  local out
  out=$(curl -s -L --max-time 20 -o /tmp/iptv-check-body.$$ -D /tmp/iptv-check-head.$$ \
    -w '%{http_code} %{size_download}' "$@" "$LINK" 2>&1)
  printf '%-22s HTTP %s bytes\n' "$label" "$out"
}

try "No player name" -A ""
try "VLC" -A "VLC/3.0.21 LibVLC/3.0.21"
try "TiviMate" -A "TiviMate/4.7.0 (Android 11)"
try "IPTV Smarters" -A "IPTVSmartersPlayer"
try "Kodi" -A "Kodi/21.0 (Macintosh; Intel Mac OS X 14) App_Bitness/64 Version/21.0"
try "Safari" -A "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"

echo
echo "Headers from the last answer:"
grep -iv -E '^(set-cookie|location):' /tmp/iptv-check-head.$$ | sed 's/^/  /'
echo "First lines of the last answer:"
head -c 400 /tmp/iptv-check-body.$$ | sed -E 's#(username|password|token)=[^&" ]*#\1=***#g; s/^/  /'
echo
rm -f /tmp/iptv-check-body.$$ /tmp/iptv-check-head.$$
