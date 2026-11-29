# Spike — Flutter

- **Owner:** Paul Dunas
- **Timebox:** 65 min
- **Date:** 2026-11-29

## Where we were when time ran out

Flutter app written: server-address field (default `http://10.0.2.2:8080`), "Ping server" button, `GET /ping` call with the `http` package, result shown as `status: ok` or the error. The APK build is set up via `docker compose run --rm apk` (Dockerfile on `ghcr.io/cirruslabs/flutter`, `build-apk.sh` generates `android/`, enables cleartext HTTP and INTERNET, runs `flutter analyze`, then `flutter build apk --release` → `out/area-spike.apk`). Not tested yet: the Docker build, the APK and the call to the backend have not been run.

## What consumed the most minutes

- Writing the app and the Docker-based Android build setup (Flutter image, generated `android/` folder, manifest changes for HTTP and INTERNET).

## What we would need to go further

- Run the build and test the APK on an emulator against the NestJS backend.
- Real release keystore (the APK is signed with the debug key for now).
- iOS build (needs a Mac).
- API mocking and widget tests to work without a backend.
