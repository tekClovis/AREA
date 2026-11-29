# 3. Use React Native (Expo) for the Android client

**Date:** 2026-11-29

## Context

The Android client needs a configurable server address. It lists, toggles and monitors workflows, but does not build them. Its APK must be built with Docker Compose.

## Options

| Option | Matrix | Spike |
| --- | --- | --- |
| React Native (Expo) | **54** | APK built in Docker, `status: ok` on emulator |
| Flutter | 36 | Written, **never run** |
| Kotlin | 27 | **No spike** |

## Decision

**React Native + Expo:**

- **Android build in Docker (w3): 5.** The only build actually run.
- **Reuse with the web client (w2): 4**, against 1 for the others. It shares TypeScript and the API client with [0002](0002-web-frontend-react.md).

## Consequences

- **+** One language and one API client across the stack, and a working APK pipeline.
- **−** Expo / RN version churn and native-bridge risk. → Pin exact versions, commit the lockfile, make the Docker APK build the CI gate, and avoid exotic native modules.
- **−** Weak comparison: only one option was built, and Kotlin's scores have no evidence behind them.
- **−** No security criterion is scored yet.
- Open items: a release keystore and API mocking.

## Evidence

[Spikes](../../spikes/mobile/) · [MATRIX](../../spikes/mobile/MATRIX.md) · [DISTANCE](../../spikes/mobile/DISTANCE.md)
