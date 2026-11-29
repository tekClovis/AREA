#!/bin/sh
set -eu

./gradlew --no-daemon assembleRelease
cp app/build/outputs/apk/release/app-release.apk /out/area-spike.apk
chown "${HOST_UID:-1000}:${HOST_GID:-1000}" /out/area-spike.apk
echo "APK written to out/area-spike.apk"
