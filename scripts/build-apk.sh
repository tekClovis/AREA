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
# Native libraries and Gradle plugins build inside node_modules, which is part
# of the image: their outputs went with each container, so every build redid
# them. Keep them in the android-project volume instead: build/ through a link,
# as React Native's CMake files expect it at its usual path, and each library's
# CMake folder through keep-cxx.gradle.
export LIB_BUILDS="$PWD/android/.lib-builds"
find /repo/node_modules node_modules -name 'build.gradle*' -not -path '*/build/*' | while read -r file; do
  dir=$(cd "$(dirname "$file")" && pwd)
  [ -e "$dir/build" ] && continue # shipped by the package: leave it
  mkdir -p "$LIB_BUILDS$dir/build"
  ln -s "$LIB_BUILDS$dir/build" "$dir/build"
done
cd android
# arm64-v8a: phones. x86_64: emulator. ARCHS=x86_64 builds for Waydroid only.
# The build cache lives in the gradle-cache volume; max-workers caps RAM use.
./gradlew assembleRelease --no-daemon --build-cache --max-workers=4 \
  --init-script /repo/scripts/keep-cxx.gradle \
  -PreactNativeArchitectures="${ARCHS:-arm64-v8a,x86_64}"
# Expo's template signs the release build with the debug keystore, so the APK installs.
cp app/build/outputs/apk/release/app-release.apk /out/area.apk
ccache --show-stats
echo "APK written to out/area.apk"
