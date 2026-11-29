# Mobile — recommendation

## Chosen technology

React Native (Expo 58 / RN 0.88): **54**, ahead of Flutter (36) and Kotlin (27).

## The two criteria that drove the decision

- **Android build in Docker (×3), 5 vs 3 vs 2:** RN is the only spike whose build was actually run. `docker compose run --rm apk` produced `out/area-spike.apk`, and the app ran on an emulator showing `status: ok` from `GET /ping`. Flutter's build was never run, and Kotlin has no spike.
- **Spike distance / fluency (×3) and web reuse (×2), 5 and 4:** the owner already knows RN well, and RN shares TypeScript, types and the API client with the React web client. Flutter and Kotlin both score 1 on reuse.

## Trade-off knowingly accepted and how we survive it

We accept Expo/RN version churn and native-module bridge risk. To survive it: pin exact versions (`expo` is `~58.1.0` today), commit `package-lock.json`, and make the Docker APK build the CI gate. We avoid exotic native modules, because the app is lists, forms and OAuth redirects. Open items: a release keystore and API mocking.
