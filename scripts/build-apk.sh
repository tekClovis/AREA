#!/bin/sh
# Runs inside the `apk` image (apps/mobile/Dockerfile). Output: /out/area.apk,
# which compose.yaml mounts as ./out on the host.
set -eu

# Docker creates a missing ./out as root, and this runs as node.
[ -w /out ] || { echo "out/ is not writable: run mkdir -p out first" >&2; exit 1; }

cd apps/mobile
npx expo prebuild --platform android --no-install
cd android
# arm64-v8a: phones. x86_64: emulator.
./gradlew assembleRelease --no-daemon -PreactNativeArchitectures=arm64-v8a,x86_64
# Expo's template signs the release build with the debug keystore, so the APK installs.
cp app/build/outputs/apk/release/app-release.apk /out/area.apk
echo "APK written to out/area.apk"
