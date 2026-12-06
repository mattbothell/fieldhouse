#!/bin/bash
# Builds the Android app (Capacitor) into release/android/Fieldhouse-Android.apk.
# Needs Java 21 and the Android SDK (installed with Homebrew: openjdk@21 and
# android-commandlinetools; SDK in ~/Library/Android/sdk).
# The signing key lives outside the repo, in ~/Library/Application Support/Fieldhouse/android/.
# Keep that folder backed up: Android only installs updates signed with the same key.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
KEYDIR="$HOME/Library/Application Support/Fieldhouse/android"
KEYSTORE="$KEYDIR/fieldhouse-release.jks"
PASSFILE="$KEYDIR/keystore-password.txt"
BUILD_TOOLS="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)"

if [ ! -f "$KEYSTORE" ]; then
  mkdir -p "$KEYDIR"
  chmod 700 "$KEYDIR"
  openssl rand -base64 24 | tr -d '/+=' > "$PASSFILE"
  chmod 600 "$PASSFILE"
  "$JAVA_HOME/bin/keytool" -genkeypair -keystore "$KEYSTORE" -alias fieldhouse -keyalg RSA -keysize 4096 -validity 10000 \
    -storepass "$(cat "$PASSFILE")" -keypass "$(cat "$PASSFILE")" -dname "CN=Fieldhouse" >/dev/null
  echo "Created signing key in $KEYDIR"
fi

echo "sdk.dir=$ANDROID_HOME" > android/local.properties
npm run build >/dev/null
npx cap sync android >/dev/null
(cd android && ./gradlew assembleRelease -q)

mkdir -p release/android
OUT=release/android/Fieldhouse-Android.apk
"$BUILD_TOOLS/zipalign" -f -p 4 android/app/build/outputs/apk/release/app-release-unsigned.apk release/android/aligned.apk
"$BUILD_TOOLS/apksigner" sign --ks "$KEYSTORE" --ks-key-alias fieldhouse --ks-pass "file:$PASSFILE" --out "$OUT" release/android/aligned.apk
rm -f release/android/aligned.apk "$OUT.idsig"
"$BUILD_TOOLS/apksigner" verify "$OUT"
echo "Built $OUT"
