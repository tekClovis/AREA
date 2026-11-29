# Spike — React Native (Expo)

- **Owner:** Clovis Nédélec
- **Timebox:** 60 min (+ 20 min all installations and configuration)
- **Date:** 2026-11-28.

## Where I was when time ran out

APK built via `docker compose run --rm apk` → `out/area-spike.apk`. Expo 58 / RN 0.88 app: server-address field, `GET /ping`, shows `status: ok`. installation and set up of the Android toolchain (SDK, NDK, Gradle) and the Expo CLI took ~20 minutes. The app was run on an emulator and work well.

## What consumed the most minutes

- Installation and configuration of the Android toolchain (SDK, NDK, Gradle) and the Expo CLI took ~20 minutes.

## What I would need to go further

- Real release keystore
- Test an ios build with expo cloud build (must have a mac to launch it locally).
- api mocking (e.g. `GET /ping` → `status: ok`) to test the app and to make it more maintanable without a backend.
