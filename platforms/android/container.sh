#!/usr/bin/env bash
# Runs INSIDE the Android SDK container (see container.mjs). Mounts:
#   /app           the built app (dist/android: web app + AndroidManifest.xml + banner.png + icon.png), read-only
#   /java          platforms/android/java, read-only
#   /state         ~/.livetv/android: release.keystore + keystore.pwd (keep them — Android refuses
#                  updates signed by another key) and the built LiveTV.apk
#   /root/.android ~/.livetv/android/adb: adbkey, so the TV's "Allow USB debugging?" sticks
# Env: VERSION_CODE (required to build), TV, PORT (default 5555), PAIR_PORT + CODE (optional pairing;
#      CODE comes from the environment only, never echoed), PACKAGE_ONLY=1, INSTALL_ONLY=1.
set -euo pipefail
B="$ANDROID_HOME/build-tools/35.0.0"
JAR="$ANDROID_HOME/platforms/android-35/android.jar"
APK=/state/LiveTV.apk

if [ -z "${INSTALL_ONLY:-}" ]; then
  [ -n "${VERSION_CODE:-}" ] || { echo "VERSION_CODE is not set" >&2; exit 1; }
  if [ ! -f /state/keystore.pwd ]; then
    [ -f /state/release.keystore ] && { echo "/state/release.keystore exists but keystore.pwd is missing: restore keystore.pwd; a new key makes the TV refuse the update" >&2; exit 1; }
    echo "==> Creating the signing key (first build)" >&2
    (umask 077; openssl rand -hex 16 > /state/keystore.pwd)
    keytool -genkeypair -keystore /state/release.keystore -alias livetv -keyalg RSA -keysize 2048 \
      -validity 10000 -dname "CN=Live TV" -storepass:file /state/keystore.pwd -keypass:file /state/keystore.pwd >/dev/null 2>&1
    chmod 600 /state/release.keystore
  fi
  [ -f /state/release.keystore ] || { echo "/state/release.keystore is missing but keystore.pwd exists: restore release.keystore; a new key makes the TV refuse the update" >&2; exit 1; }

  echo "==> Building the APK" >&2
  W=/tmp/apk && rm -rf "$W" && mkdir -p "$W/res/drawable" "$W/gen" "$W/classes" "$W/dex"
  cp /app/banner.png /app/icon.png "$W/res/drawable/"
  cp -R /app "$W/assets" && rm -f "$W/assets/AndroidManifest.xml" "$W/assets/banner.png" "$W/assets/icon.png"
  cd "$W"
  "$B/aapt2" compile --dir res -o res.zip
  "$B/aapt2" link -I "$JAR" --manifest /app/AndroidManifest.xml --min-sdk-version 24 --target-sdk-version 34 \
    --version-code "$VERSION_CODE" --version-name 1.0 -A assets --java gen -o base.apk res.zip
  javac -nowarn -source 8 -target 8 -cp "$JAR" -d classes $(find gen /java -name '*.java') 2>&1 | grep -v '^warning: \[options\]' >&2 || true
  [ -n "$(find classes -name '*.class')" ] || { echo "javac failed" >&2; exit 1; }
  "$B/d8" --min-api 24 --lib "$JAR" --output dex $(find classes -name '*.class')
  zip -qj base.apk dex/classes.dex
  "$B/zipalign" -p -f 4 base.apk aligned.apk
  "$B/apksigner" sign --ks /state/release.keystore --ks-pass file:/state/keystore.pwd --out signed.apk aligned.apk
  cp signed.apk "$APK"
  [ -n "${PACKAGE_ONLY:-}" ] && { echo "==> Packaged: $APK" >&2; exit 0; }
fi

PORT="${PORT:-5555}"
S="$TV:$PORT"
if [ -n "${PAIR_PORT:-}" ] && [ -n "${CODE:-}" ]; then
  echo "==> Pairing with $TV" >&2
  adb pair "$TV:$PAIR_PORT" "$CODE" >/dev/null 2>&1 || { echo "Pairing failed: check the pairing code and port on the TV" >&2; exit 1; }
fi
echo "==> Installing on $S" >&2
adb connect "$S" >/dev/null
for _ in 1 2 3 4 5; do STATE="$(adb -s "$S" get-state 2>&1 || true)"; [ "$STATE" = device ] && break; sleep 1; done
case "$STATE" in
  *unauthorized*) echo UNAUTHORIZED >&2; exit 3 ;;
  device) ;;
  *) echo "The device at $S did not accept the connection (debugging on? same network?)" >&2; exit 1 ;;
esac
adb -s "$S" install -r "$APK"
adb -s "$S" shell am start -n com.family.livetv/.MainActivity >/dev/null
