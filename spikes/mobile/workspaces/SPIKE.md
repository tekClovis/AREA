# Spike — Expo APK from npm workspaces

- **Owner:** Clovis Nédélec
- **Date:** 2026-12-02
- **Issue:** #22, ADR [0006](../../../docs/adr/0006-third-party-dependencies.md) "To prove"

## Result: passed

`docker compose run --rm apk` builds `out/area-workspaces-spike.apk` from the workspace root. `apps/mobile` imports `tokens` from `@area/shared`, and the token value `#1C7ED6` is in the APK bundle. No `metro.config.js` needed.

## For the real repo

- Keep npm workspaces; the fallback is not needed.
- Mobile Dockerfile: build context = repo root, copy every workspace `package.json` before `npm ci`.
- `packages/shared` can ship as TypeScript source.

## Not covered

- Running the APK on an emulator.
- `apps/web` in the same workspace (single React version).
