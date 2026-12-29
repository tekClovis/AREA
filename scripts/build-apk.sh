#!/bin/sh
# Builds out/area.apk. ARCHS=x86_64 builds for Waydroid only, ARCHS=arm64-v8a for phones only.
set -eu

# On the host: runs itself in the `apk` container, which mounts out/ as /out.
if [ ! -d /out ]; then
  cd "$(dirname "$0")/.."
  mkdir -p out
  exec docker compose run --build --rm -e ARCHS apk
fi

# android/ is a volume (faster rebuilds) and prebuild can't delete a mount point:
# generate the project in a copy of the app, then copy it over.
cd /repo/apps/mobile
tmp=/repo/.prebuild
mkdir "$tmp"
tar -c --exclude=./android . | tar -x -C "$tmp"
(cd "$tmp" && npx expo prebuild --platform android --no-install)
cp -a "$tmp/android/." android/
rm -rf "$tmp"

cd android
./gradlew assembleRelease --no-daemon --build-cache --max-workers=4 \
  -PreactNativeArchitectures="${ARCHS:-arm64-v8a,x86_64}"
cp app/build/outputs/apk/release/app-release.apk /out/area.apk
