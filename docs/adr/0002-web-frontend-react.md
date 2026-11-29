# 2. Use React (TSX) + Vite for the web client

**Date:** 2026-11-29

## Context

The web client hosts the workflow builder (nodes plus data mapping) and must meet WCAG AA and i18n. Spike target: call `GET /ping` from a configured URL and serve a production build on `:8081`.

## Options

| Option | Matrix | Spike |
| --- | --- | --- |
| React (TSX) | **69** | Full target, runtime `API_URL`, nginx `:8081` |
| Angular | 59 | Full target |
| Svelte | 49 | Build only, `:5173`, no backend call |

## Decision

**React + Vite.** It scores 5 on all three weight-3 criteria:

- **Builder feasibility:** 5, against Angular 3 and Svelte 4.
- **Spike distance:** 5.
- **WCAG AA:** 5.

## Consequences

- **+** It shares TypeScript and the API client with mobile ([0003](0003-mobile-react-native-expo.md)) and the server ([0001](0001-backend-typescript-nestjs.md)).
- **−** React is a library, not a framework. → Stack fixed on day 1: React Router, TanStack Query, react-hook-form, react-i18next, an OpenAPI-generated client.
- **−** WCAG AA is not automatic. → `jsx-a11y` and axe in CI.
- **−** No security criterion is scored yet. It must be added.
- **−** The React `SPIKE.md` was copied from Angular's; the spike code is the evidence.

## Evidence

[Spikes](../../spikes/frontend/) · [MATRIX](../../spikes/frontend/MATRIX.md) · [DISTANCE](../../spikes/frontend/DISTANCE.md)
