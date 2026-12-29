#!/bin/sh
# Opens Waydroid, installs the APK, maps the phone's port 8080 to the PC's and starts the app.
#   ./scripts/run-waydroid.sh [path/to/app.apk]   (default: out/area.apk)
set -eu

APK=${1:-$(dirname "$0")/../out/area.apk}
[ -f "$APK" ] || { echo "No APK at $APK: build it first (README)" >&2; exit 1; }

# Starts Waydroid if needed. Without an open window Android freezes and adb hangs.
nohup waydroid show-full-ui > /dev/null 2>&1 &

echo "Waiting for Android (Ctrl+C to stop)..."
phone=
until [ "$(timeout 5 adb -s "$phone" shell getprop sys.boot_completed 2> /dev/null)" = 1 ]; do
  sleep 2
  phone=$(waydroid status | awk '/IP address/ { print $3 }'):5555
  timeout 5 adb connect "$phone" > /dev/null 2>&1 || true
done

adb -s "$phone" install -r "$APK"
adb -s "$phone" reverse tcp:8080 tcp:8080
waydroid app launch eu.epitech.area
