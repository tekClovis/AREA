#!/bin/sh
# Installs Waydroid if missing, starts it, installs the APK with adb and opens the app.
# Run on the host:
#   ./scripts/run-waydroid.sh                  rebuilds out/area.apk (x86_64) first
#   ./scripts/run-waydroid.sh path/to/app.apk  installs that APK, no build
# The build runs while Waydroid boots, its output mixed with this script's.
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
PACKAGE=eu.epitech.area # apps/mobile/app.json android.package
TIMEOUT=180
CFG=/var/lib/waydroid/waydroid.cfg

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

command -v adb > /dev/null || { echo "adb is required: install Android platform-tools (README)" >&2; exit 1; }

# The apk image holds a copy of the sources: --build refreshes it (its npm ci
# layer stays cached), so the APK has the current code.
build_pid=
if [ $# -eq 0 ]; then
  APK=$ROOT/out/area.apk
  mkdir -p "$ROOT/out"
  echo "Building the APK in the background..."
  # -T and no stdin: a background job reading the terminal would be stopped,
  # and sudo needs the terminal for its password prompt.
  (cd "$ROOT" && exec docker compose run --rm -T --build -e ARCHS=x86_64 apk) < /dev/null &
  build_pid=$!
  trap '[ -z "$build_pid" ] || kill "$build_pid" 2> /dev/null' EXIT
else
  APK=$1
  [ -f "$APK" ] || { echo "No APK at $APK" >&2; exit 1; }
fi

command -v waydroid > /dev/null || install_waydroid

# Waydroid only draws its window inside a Wayland session.
[ "${XDG_SESSION_TYPE:-}" = wayland ] || [ -n "${WAYLAND_DISPLAY:-}" ] \
  || echo "Warning: no Wayland session detected, the Waydroid window may not open" >&2

# init downloads the Android images on first run.
if [ ! -f "$CFG" ]; then
  sudo systemctl enable --now waydroid-container
  sudo waydroid init
fi

# The container service runs as root; the session runs as the user.
if ! systemctl is-active --quiet waydroid-container; then
  sudo systemctl start waydroid-container
fi

session_running() { waydroid status 2> /dev/null | grep -q 'Session:[[:space:]]*RUNNING'; }

# The session opens the binder nodes waydroid.cfg names. After a reboot the
# container may create others (anbox-binder...): the session then stays RUNNING
# but Android never boots, so check before starting it and switch to the
# anbox-* node when that is the one that exists. Right after boot there is no
# node at all: the container mounts /dev/binderfs and creates the anbox-* nodes
# when the session first starts it, so there is nothing to check yet.
fixed=
[ -d /dev/binderfs ] && for key in binder vndbinder hwbinder; do
  node=$(sed -n "s/^$key = //p" "$CFG")
  [ -e "/dev/$node" ] && continue
  if [ -e "/dev/anbox-$key" ]; then
    echo "waydroid.cfg: $key = $node -> anbox-$key (/dev/$node does not exist)"
    sudo sed -i "s/^$key = .*/$key = anbox-$key/" "$CFG"
    fixed=1
  else
    echo "/dev/$node (waydroid.cfg $key) does not exist; nodes present: $(ls /dev/binderfs | tr '\n' ' ')" >&2
    echo "Set $key in $CFG to an existing node, then: sudo systemctl restart waydroid-container" >&2
    exit 1
  fi
done
# init also wrote the node names into the LXC config Android mounts them from.
for key in binder vndbinder hwbinder; do
  node=$(sed -n "s/^$key = //p" "$CFG")
  grep -qF "/dev/$node dev/$key " /var/lib/waydroid/lxc/waydroid/config_nodes || fixed=1
done
# Multi-window mode: each Android app opens in its own desktop window instead of
# a fullscreen Android UI. [properties] entries become Android props on upgrade.
if ! grep -qx 'persist.waydroid.multi_windows = true' "$CFG"; then
  echo "waydroid.cfg: enabling multi-window mode"
  sudo sed -i '/^persist\.waydroid\.multi_windows = /d' "$CFG"
  sudo sed -i '/^\[properties\]$/a persist.waydroid.multi_windows = true' "$CFG"
  fixed=1
fi
# Android draws on the GPU waydroid_base.prop names. With two GPUs the render
# node numbers can swap between boots; Waydroid skips NVIDIA, which its Mesa
# cannot drive, but only when it writes that file. A stale NVIDIA node makes
# SurfaceFlinger abort ("output buffer not gpu writeable"): every window then
# closes right after its splash screen.
gpu=$(sed -n 's/^gralloc\.gbm\.device=//p' /var/lib/waydroid/waydroid_base.prop)
if [ -n "$gpu" ] && { [ ! -e "$gpu" ] \
  || grep -qx 'DRIVER=nvidia' "/sys/class/drm/${gpu##*/}/device/uevent"; }; then
  echo "waydroid_base.prop: $gpu is not a GPU Waydroid can use, picking another"
  fixed=1
fi
if [ -n "$fixed" ]; then
  # upgrade -o regenerates the LXC config and props from waydroid.cfg without
  # downloading. A session started on the old config keeps it: stop it first.
  if session_running; then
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

# No fullscreen Android UI: the app opens in its own window on launch.
if ! session_running; then
  nohup waydroid session start > /dev/null 2>&1 &
fi

# wait_until <what> <command...>  (the command can read the elapsed seconds in $i)
wait_until() {
  what=$1
  shift
  i=0
  until "$@"; do
    i=$((i + 1))
    [ "$i" -lt "$TIMEOUT" ] || { echo "Timed out waiting for $what" >&2; exit 1; }
    sleep 1
  done
}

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
echo "Waiting for Android to boot..."
wait_until 'Android to boot' booted

# Android gets its address from the host's DHCP a little after it boots: until
# then waydroid status prints UNKNOWN.
has_ip() {
  ANDROID_IP=$(waydroid status | awk '/IP address/ { print $3 }')
  case $ANDROID_IP in '' | UNKNOWN) return 1 ;; esac
}
wait_until 'Android to get an IP address' has_ip

# The app calls http://localhost:8080 by default, like the browser: adb reverse
# forwards Android's localhost:8080 to the host's. Android's adb keys live in
# its /data, owned by the user's uid (Android's system user), so authorizing
# this host's key needs no dialog.
ANDROID_DATA=${XDG_DATA_HOME:-$HOME/.local/share}/waydroid/data # Android's /data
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

if [ -n "$build_pid" ]; then
  echo "Waiting for the APK build..."
  if ! wait "$build_pid"; then
    build_pid=
    echo "APK build failed: see its output above" >&2
    exit 1
  fi
  build_pid=
fi

# -r installs over the previous build (same debug signing key); adb returns
# once Android has finished installing.
adb -s "$ADB_TARGET" install -r "$APK"
waydroid app launch "$PACKAGE"
echo "Launched $PACKAGE. Server address: http://localhost:8080 (the app's default)"
