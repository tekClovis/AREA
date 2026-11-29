# Spike — Kotlin (Android)

- **Owner:** Ethan Saintot
- **Timebox:** 60 min
- **Date:** 2026-11-29
- **Code:** [`./`](./) (`app/`, `Dockerfile`, `compose.yaml`, `build-apk.sh`)
- **Measurements:** build timings come from `date` and `/usr/bin/time` on the build machine. Phone results were reported by the tester.
- **Result:** target reached. First APK **12 min 17 s** after the start, then installed and tested on a real phone in under 5 min, so about 17 min in total. Stopped there, with no extension of the timebox.

## Where we were when time ran out

Target fully reached:

- Kotlin + Jetpack Compose (Material 3) app with one screen: a "Server address" field, a "Ping server" button, a call to `GET <address>/ping`, and the result shown as `status: ok` with the response time, or as the error
- the server address is saved (`SharedPreferences`) and restored at the next launch
- English and French strings (`res/values/`, `res/values-fr/`)
- installable APK built from the CLI in Docker: `docker compose run --rm apk` → `out/area-spike.apk`, a release build signed with the debug key
- tested on a Pixel 8 Pro (Android 17, build `CP3A.261005.005`) over Wi-Fi, against the NestJS backend spike (`spikes/backend/typescript`, `docker compose up`)

### Reproduce

```bash
cd spikes/mobile/kotlin
docker compose run --rm --build apk
```

Then install `out/area-spike.apk`, start a backend spike on port 8080 and type `http://<PC LAN IP>:8080` in the app. On an emulator, the default `http://10.0.2.2:8080` points at the host.

### Observed on the phone

| Check | How | Observed |
| --- | --- | --- |
| Install | APK copied to the phone, opened from Files | Installed without warning. Play Protect scanned the app and let it through |
| i18n | Phone set to French | UI shown in French (`values-fr/strings.xml`), with no code involved |
| Ping OK | `http://192.168.1.20:8080` → "Ping server" | `status: ok` – `Réponse en 57 ms` |
| Ping KO | `http://192.168.1.20:9999` (nothing listening) | `Erreur : ConnectException: Failed to connect to /192.168.1.20:9999` |
| Address saved | Address set back, app closed from recents, then reopened | Address kept, new ping OK in 13 ms. Response time varies from one ping to the next |
| TalkBack | TalkBack on, then "Ping server" | The result is read aloud when it changes (Compose `liveRegion`) |

### Checked on the APK

| Check | How | Observed |
| --- | --- | --- |
| Manifest | `aapt2 dump badging` | `dev.area.spike.kotlin` 0.1.0, minSdk 26, targetSdk 36, compileSdk 37, `INTERNET`, `usesCleartextTraffic=true` |
| Signature | `apksigner verify -v` | `Verifies`, v2 scheme, `CN=Android Debug` |
| Labels | `aapt2 dump badging` | `application-label: 'AREA Kotlin spike'`, `application-label-fr: 'Spike Kotlin AREA'` |

## What consumed the most minutes

Timeline, from timestamps taken on the build machine:

| Time | Step | Duration |
| --- | --- | --- |
| 17:59:26 | Start: `git pull`, read the issue and the React Native / Flutter build setup | — |
| → 18:02:36 | Toolchain check (no Android SDK and no `adb` on the PC, so the build runs in Docker) and choice of current versions | 3 min 10 s |
| → 18:03:39 | Gradle files, `MainActivity.kt`, strings, `Dockerfile`, `compose.yaml`, `build-apk.sh`, Gradle wrapper | 1 min 3 s |
| 18:03:46 | Image build #1 | 48.0 s |
| 18:04:40 | APK build #1 **failed**: Android SDK licenses not accepted | 42.7 s |
| 18:06:28 | Image rebuild #2 (SDK packages installed in the image) | 57.2 s |
| 18:07:25 | APK build #2 **failed**: Compose libraries need `compileSdk` 37 | 15.1 s |
| 18:08:07 | Image rebuild #3 (platform 37.0) | 42.0 s |
| 18:08:49 | APK build #3 **failed**: `foundation` 1.13 needs `compileSdk` 37.1 or later | 12.5 s |
| 18:09:55 | Image rebuild #4 (platform 37.2 + `platform-tools`) | 56.5 s |
| 18:10:52 | APK build #4 **OK** (downloads Gradle 9.9.3 and the dependencies, 48 tasks) | 50.8 s |
| 18:11:43 | First APK in `out/` | — |
| then | Install on the phone and tests | < 5 min |

1. **Three failed builds and their fixes** (18:04:40 → 18:10:52, about 6 min):
   - cmdline-tools `16111833` turned `sdkmanager` into a wrapper around the new Android CLI. `sdkmanager --licenses` now does nothing ("The --licenses option is no longer needed"), so Gradle refused to download the SDK. Fix: install `platforms/android-37.2`, `build-tools/36.0.0` and `platform-tools` in the Dockerfile, which writes the license file. The SDK volume was dropped too, because it hid the SDK baked into the image.
   - Compose BOM 2026.11.01 needs `compileSdk` 37, then 37.1 or later (`checkReleaseAarMetadata`). `compileSdk = 37` points at 37.0. A minor version needs the new DSL `compileSdk { version = release(37) { minorApiLevel = 2 } }`, found in the AGP 9.5.3 jars. The `compileSdk = <Int>` form is marked for removal in AGP 10.
2. **Docker image builds** (4 builds, 42 to 57 s each): the final image is 2.09 GB (JDK 21 + cmdline-tools + platform 37.2 + build-tools).
3. **Toolchain check and version choice** (3 min 10 s).

Other friction points (no time measured on them):

- Since Android 9, plain HTTP is blocked by default: `android:usesCleartextTraffic="true"` is set for the spike only.
- No emulator on the PC: the app was only tested on a real phone. The PC firewall (`ufw`) is active but did not block the call, because Docker published the backend port.

## What we would need to go further

Each next step is mapped to the criteria in [`../MATRIX.md`](../MATRIX.md):

| Criterion | Kotlin (Android) reality | Next step |
| --- | --- | --- |
| Android build in Docker | Reproducible: `docker compose run --rm --build apk` gives an installable APK. Warm rebuild in 20.9 s thanks to the Gradle cache volume. The SDK packages are pinned by hand in the Dockerfile and must follow `compileSdk`. | Real release keystore passed as a secret, R8 minification, smaller image. |
| Spike distance / team fluency | Target reached in 12 min 17 s, plus under 5 min of phone tests, out of 60 min. | — |
| Accessibility | TalkBack reads the result (Compose `liveRegion`). Material 3 buttons and fields come with labels and 48 dp touch targets. | Check contrast and large font sizes with Accessibility Scanner. |
| i18n | Standard Android resources: French picked from the phone language without code. | In-app language switch (per-app language, `AppCompatDelegate.setApplicationLocales`). |
| Reuse with web client | None: Kotlin is Android only, so no code, types or API client shared with the web client (unless Kotlin Multiplatform). | Generate the API client from an OpenAPI spec on both sides. |

Other steps for a real client:

- an HTTP client and JSON layer (Retrofit or Ktor + `kotlinx.serialization`) instead of `HttpURLConnection` + `org.json`
- a `ViewModel` to keep state across configuration changes
- iOS is out of scope: a native Kotlin Android app only covers Android

## Measured facts (input for MATRIX.md)

| Metric | Value | How |
| --- | --- | --- |
| AGP / Kotlin / Gradle | 9.5.3 / 2.4.21 / 9.9.3 | `libs.versions.toml`, `gradle-wrapper.properties` |
| Compose BOM / activity-compose | 2026.11.01 / 1.13.0 | `libs.versions.toml` |
| SDK levels | compileSdk 37.2, targetSdk 36, minSdk 26, build-tools 36.0.0 | `app/build.gradle.kts`, `Dockerfile` |
| Docker image `kotlin-apk` | 2.09 GB | `docker images` |
| APK size | 9.1 MB (9,136,642 bytes), 4 ABIs because of one AndroidX native library | `ls -l`, `aapt2 dump badging` |
| First successful APK build (cold Gradle cache) | 50.8 s | `/usr/bin/time docker compose run --rm apk` |
| Warm APK rebuild | 20.9 s | same command, second time |
| Image build | 42 to 57 s (4 builds) | `/usr/bin/time docker compose build` |
| Start → first APK | 12 min 17 s | `date` at start (17:59:26) vs APK written (18:11:43) |
| Install + tests on the phone | < 5 min | reported by the tester |
| Ping response time (phone → PC over Wi-Fi) | 57 ms, then 13 ms, varies between pings | shown by the app |
