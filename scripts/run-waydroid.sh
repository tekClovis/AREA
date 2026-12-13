#!/bin/sh
# Starts Waydroid, installs the APK and opens the app. Run on the host:
#   ./scripts/run-waydroid.sh [path/to/app.apk]   (default: out/area.apk)
# Build the APK first: docker compose run --rm apk
set -eu

APK=${1:-out/area.apk}
PACKAGE=eu.epitech.area # apps/mobile/app.json android.package
TIMEOUT=180

[ -f "$APK" ] || { echo "No APK at $APK: run docker compose run --rm apk" >&2; exit 1; }
command -v waydroid > /dev/null || { echo "waydroid is not installed" >&2; exit 1; }

# The container service runs as root; the session runs as the user.
if ! systemctl is-active --quiet waydroid-container; then
  sudo systemctl start waydroid-container
fi

# show-full-ui starts the session if needed and opens the Android window.
if ! waydroid status | grep -q 'Session:[[:space:]]*RUNNING'; then
  nohup waydroid show-full-ui > /dev/null 2>&1 &
fi

# `waydroid app list` prints apps only once Android has booted.
booted() { waydroid app list 2> /dev/null | grep -q '^Name:'; }
installed() { waydroid app list 2> /dev/null | grep -qxF "packageName: $PACKAGE"; }
removed() { ! installed; }

# wait_until <what> <command...>
wait_until() {
  what=$1
  shift
  i=0
  until "$@"; do
    i=$((i + 2))
    [ "$i" -lt "$TIMEOUT" ] || { echo "Timed out waiting for $what" >&2; exit 1; }
    sleep 2
  done
}

echo "Waiting for Android to boot..."
wait_until 'Android to boot' booted

# Remove any older build first, so the wait below cannot see it and launch it.
if installed; then
  waydroid app remove "$PACKAGE"
  wait_until "$PACKAGE to uninstall" removed
fi

waydroid app install "$APK"
wait_until "$PACKAGE to install" installed
waydroid app launch "$PACKAGE"

# The app asks for the server address; the host is reachable on the waydroid0 bridge.
HOST_IP=$(ip -4 -o addr show waydroid0 2> /dev/null | awk '{ split($4, a, "/"); print a[1] }')
echo "Launched $PACKAGE. Server address: http://${HOST_IP:-<host ip>}:8080"
