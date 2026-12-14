#!/bin/sh
# Runs inside the `apk` image (apps/mobile/Dockerfile). Output: /out/area.apk,
# which compose.yaml mounts as ./out on the host.
set -eu

# Docker creates a missing ./out as root, and this runs as node.
[ -w /out ] || { echo "out/ is not writable: run mkdir -p out first" >&2; exit 1; }

cd apps/mobile
# android/ is the android-project volume, which keeps Gradle's and CMake's build
# outputs between runs. Prebuild deletes and recreates android/, which fails on
# a mount point (EBUSY): run it in a copy of the app, then copy the generated
# project over the volume. Gradle and ccache hash file contents, so rewritten
# but unchanged files keep their outputs up to date.
gen=/repo/.mobile-prebuild # under /repo, so it resolves /repo/node_modules
rm -rf "$gen" && mkdir "$gen"
tar -cf - --exclude=./android . | tar -xf - -C "$gen"
(cd "$gen" && npx expo prebuild --platform android --no-install)
cp -a "$gen/android/." android/
rm -rf "$gen"
cd android
# arm64-v8a: phones. x86_64: emulator. ARCHS=x86_64 builds for Waydroid only.
# The build cache lives in the gradle-cache volume; max-workers caps RAM use.
./gradlew assembleRelease --no-daemon --build-cache --max-workers=4 \
  -PreactNativeArchitectures="${ARCHS:-arm64-v8a,x86_64}"
# Expo's template signs the release build with the debug keystore, so the APK installs.
cp app/build/outputs/apk/release/app-release.apk /out/area.apk
ccache --show-stats
echo "APK written to out/area.apk"
