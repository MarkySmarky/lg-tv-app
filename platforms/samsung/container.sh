#!/usr/bin/env bash
# Runs INSIDE the Tizen container (see container.mjs). Mounts:
#   /app    the built app (dist/samsung), read-only
#   /state  ~/.livetv/samsung: author.p12 + author.pwd (the signing certificate; keep it — Samsung
#           only accepts updates signed by the same certificate)
# Env: TV=<ip> (omit with PACKAGE_ONLY=1 to only make /state/LiveTV.wgt), APP_ID.
set -euo pipefail
PASS="$(cat /state/author.pwd)"

if [ ! -f /state/author.p12 ]; then
  echo "==> Creating the signing certificate (first install)" >&2
  tizen certificate -a LiveTV -p "$PASS" -f livetv >/dev/null
  cp "$HOME/tizen-studio-data/keystore/author/livetv.p12" /state/author.p12
  chmod 600 /state/author.p12
fi
tizen security-profiles add -n LiveTV -a /state/author.p12 -p "$PASS" -f >/dev/null

echo "==> Signing and packaging" >&2
rm -rf /tmp/build && cp -R /app /tmp/build
tizen package -t wgt -s LiveTV -- /tmp/build >/dev/null
# The package is named after the app title ("Live TV.wgt"); the TV's installer fails on the space.
mv /tmp/build/*.wgt /tmp/build/LiveTV.wgt
cp /tmp/build/LiveTV.wgt /state/LiveTV.wgt
[ -n "${PACKAGE_ONLY:-}" ] && { echo "==> Packaged: /state/LiveTV.wgt" >&2; exit 0; }

echo "==> Installing on $TV" >&2
sdb connect "$TV" >/dev/null
SERIAL="$(sdb devices | awk -v tv="$TV" 'index($1, tv) == 1 {print $1}')"
[ -n "$SERIAL" ] || { echo "The TV at $TV did not accept the connection (Developer Mode, Host PC IP?)" >&2; exit 1; }
tizen install -s "$SERIAL" -n LiveTV.wgt -- /tmp/build
tizen run -s "$SERIAL" -p "$APP_ID"
