#!/bin/sh
set -eu

cd apps/mobile
npx tsc --noEmit
npx expo prebuild --platform android --no-install
cd android
./gradlew assembleRelease --no-daemon -PreactNativeArchitectures=arm64-v8a,x86_64
cp app/build/outputs/apk/release/app-release.apk /out/area-workspaces-spike.apk
chown "${HOST_UID:-1000}:${HOST_GID:-1000}" /out/area-workspaces-spike.apk
echo "APK written to out/area-workspaces-spike.apk"
