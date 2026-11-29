# Spike — Svelte

- **Owner:** Paul Dunas
- **Timebox:** 57 min
- **Date:** 2026-11-28

## Where we were when time ran out

Target reached: Svelte 5 + TypeScript app (Vite 8) with a server-address field and a "Ping server" button. It calls `GET /ping` and shows `status: ok` (or the error / HTTP code). The result area is a live region for screen readers. `npm run build` succeeds and `docker compose up --build` serves the static build through nginx on port 5173 (`WEB_PORT`). The Docker build and the call against the NestJS spike backend are not tested yet.

## What consumed the most minutes

- Project setup by hand (Vite, `@sveltejs/vite-plugin-svelte`, tsconfig) and Dockerfile.
- `svelte-check` crashed with TypeScript 7, so it was dropped; types are only checked by the build.

## What we would need to go further

- Test against the NestJS backend (CORS has to be enabled on the server, or a Vite dev proxy used).
- Fix type checking (`svelte-check` compatible with the TypeScript version).
- Routing and state (SvelteKit or a router), API mocking and component tests (Vitest + Testing Library).
- i18n and accessibility checks.
