#!/bin/sh
# Installs Waydroid if missing, starts it, installs the APK and opens the app.
# Run on the host:
#   ./scripts/run-waydroid.sh [path/to/app.apk]   (default: out/area.apk)
# With no argument and no out/area.apk, builds an x86_64-only one with
# docker compose run --rm -e ARCHS=x86_64 apk.
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
APK=${1:-$ROOT/out/area.apk}
PACKAGE=eu.epitech.area # apps/mobile/app.json android.package
TIMEOUT=180

install_waydroid() {
  echo "Installing Waydroid..."
  if command -v apt-get > /dev/null; then
    sudo apt-get update
    sudo apt-get install -y curl ca-certificates
    curl -fsSL https://repo.waydro.id | sudo bash
    sudo apt-get install -y waydroid
  elif command -v pacman > /dev/null; then
    sudo pacman -S --needed --noconfirm waydroid
  elif command -v dnf > /dev/null; then
    sudo dnf install -y waydroid
  else
    echo "Unsupported distro: install Waydroid by hand (https://docs.waydro.id)" >&2
    exit 1
  fi
}

if [ ! -f "$APK" ]; then
  [ $# -eq 0 ] || { echo "No APK at $APK" >&2; exit 1; }
  echo "No APK at $APK: building it..."
  mkdir -p "$ROOT/out"
  (cd "$ROOT" && docker compose run --rm -e ARCHS=x86_64 apk)
fi

command -v waydroid > /dev/null || install_waydroid
command -v adb > /dev/null || { echo "adb is required: install Android platform-tools (README)" >&2; exit 1; }

# Waydroid only draws its window inside a Wayland session.
[ "${XDG_SESSION_TYPE:-}" = wayland ] || [ -n "${WAYLAND_DISPLAY:-}" ] \
  || echo "Warning: no Wayland session detected, the Waydroid window may not open" >&2

# init downloads the Android images on first run.
if [ ! -f /var/lib/waydroid/waydroid.cfg ]; then
  sudo systemctl enable --now waydroid-container
  sudo waydroid init
fi

# The container service runs as root; the session runs as the user.
if ! systemctl is-active --quiet waydroid-container; then
  sudo systemctl start waydroid-container
fi

# The session opens the binder nodes waydroid.cfg names. After a reboot the
# container may create others (anbox-binder...): the session then stays RUNNING
# but Android never boots, so check before starting it and switch to the
# anbox-* node when that is the one that exists.
fixed=
for key in binder vndbinder hwbinder; do
  node=$(sed -n "s/^$key = //p" /var/lib/waydroid/waydroid.cfg)
  [ -e "/dev/$node" ] && continue
  if [ -e "/dev/anbox-$key" ]; then
    echo "waydroid.cfg: $key = $node -> anbox-$key (/dev/$node does not exist)"
    sudo sed -i "s/^$key = .*/$key = anbox-$key/" /var/lib/waydroid/waydroid.cfg
    fixed=1
  else
    echo "/dev/$node (waydroid.cfg $key) does not exist; nodes present: $(ls /dev/binderfs | tr '\n' ' ')" >&2
    echo "Set $key in /var/lib/waydroid/waydroid.cfg to an existing node, then: sudo systemctl restart waydroid-container" >&2
    exit 1
  fi
done
# init also wrote the node names into the LXC config Android mounts them from.
for key in binder vndbinder hwbinder; do
  node=$(sed -n "s/^$key = //p" /var/lib/waydroid/waydroid.cfg)
  grep -qF "/dev/$node dev/$key " /var/lib/waydroid/lxc/waydroid/config_nodes || fixed=1
done
# Multi-window mode: each Android app opens in its own desktop window instead of
# a fullscreen Android UI. [properties] entries become Android props on upgrade.
if ! grep -qx 'persist.waydroid.multi_windows = true' /var/lib/waydroid/waydroid.cfg; then
  echo "waydroid.cfg: enabling multi-window mode"
  sudo sed -i '/^persist\.waydroid\.multi_windows = /d' /var/lib/waydroid/waydroid.cfg
  sudo sed -i '/^\[properties\]$/a persist.waydroid.multi_windows = true' /var/lib/waydroid/waydroid.cfg
  fixed=1
fi
if [ -n "$fixed" ]; then
  # upgrade -o regenerates the LXC config and props from waydroid.cfg without
  # downloading. A session started on the old config keeps it: stop it first.
  if waydroid status | grep -q 'Session:[[:space:]]*RUNNING'; then
    waydroid session stop
  fi
  sudo waydroid upgrade -o
  sudo systemctl restart waydroid-container
fi

# Android's system_server runs as the user's uid and shares its inotify watch
# limit; editors watching big trees (node_modules) can use it all, and
# system_server then aborts in a loop ("Could not register INotify for
# /dev/input") so Android never boots. Raised until the next reboot.
WATCHES=524288
if [ "$(cat /proc/sys/fs/inotify/max_user_watches)" -lt "$WATCHES" ]; then
  echo "Raising fs.inotify.max_user_watches to $WATCHES"
  sudo sysctl -q -w fs.inotify.max_user_watches=$WATCHES
fi

session_running() { waydroid status 2> /dev/null | grep -q 'Session:[[:space:]]*RUNNING'; }

# No fullscreen Android UI: the app opens in its own window on launch.
if ! session_running; then
  nohup waydroid session start > /dev/null 2>&1 &
fi

# `waydroid app list` prints apps only once Android has booted.
# session start takes a few seconds to start the session; a session still stopped
# after that has died, so fail instead of waiting.
SESSION_GRACE=20
booted() {
  waydroid app list 2> /dev/null | grep -q '^Name:' && return 0
  if [ "$i" -ge "$SESSION_GRACE" ] && ! session_running; then
    echo "Waydroid session stopped before Android booted: see /var/lib/waydroid/waydroid.log" >&2
    exit 1
  fi
  return 1
}
# Android keeps each install in data/app/<random>/<package>-<random>/, a new
# directory every time: a different one than before the install means it is done.
ANDROID_DATA=${XDG_DATA_HOME:-$HOME/.local/share}/waydroid/data # Android's /data
app_dir() { ls -d "$ANDROID_DATA"/app/*/"$PACKAGE"-* 2> /dev/null || true; }
reinstalled() { now=$(app_dir); [ -n "$now" ] && [ "$now" != "$old_dir" ]; }

# wait_until <what> <command...>  (the command can read the elapsed seconds in $i)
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

# The app calls http://localhost:8080 by default, like the browser: adb reverse
# forwards Android's localhost:8080 to the host's. Android's adb keys live in
# its /data, owned by the user's uid (Android's system user), so authorizing
# this host's key needs no dialog.
ANDROID_IP=$(waydroid status | awk '/IP address/ { print $3 }')
ADB_TARGET=$ANDROID_IP:5555
adb start-server > /dev/null # creates ~/.android/adbkey.pub on first run
if ! grep -qxF "$(cat "$HOME/.android/adbkey.pub")" "$ANDROID_DATA/misc/adb/adb_keys" 2> /dev/null; then
  cat "$HOME/.android/adbkey.pub" >> "$ANDROID_DATA/misc/adb/adb_keys"
  chmod 640 "$ANDROID_DATA/misc/adb/adb_keys"
  adb disconnect "$ADB_TARGET" > /dev/null 2>&1 || true # drop an unauthorized connection
fi
adb_ready() { adb connect "$ADB_TARGET" > /dev/null 2>&1; [ "$(adb -s "$ADB_TARGET" get-state 2> /dev/null)" = device ]; }
wait_until 'adb to connect' adb_ready
adb -s "$ADB_TARGET" reverse tcp:8080 tcp:8080 > /dev/null

# Installs over any older build (same debug signing key): `waydroid app remove`
# fails on this image, and install returns before Android has finished.
old_dir=$(app_dir)
waydroid app install "$APK"
wait_until "$PACKAGE to install" reinstalled
waydroid app launch "$PACKAGE"
echo "Launched $PACKAGE. Server address: http://localhost:8080 (the app's default)"
