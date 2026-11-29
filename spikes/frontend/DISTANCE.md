# Frontend — distance travelled

## Definition of "distance travelled" and why
one page calling `GET /ping` on the backend (URL from an env/config variable, not hardcoded) and displaying `status: ok`, production build served on port `8081`

## Comparison

| Technology | Timebox | Distance | Notes |
| --- | --- | --- | --- |
| Svelte | 57 min | App + server-address field + `/ping` call showing `status: ok` or the error; `npm run build` passes and `docker compose up --build` serves it with nginx (Docker build and call to the NestJS backend not tested yet) | Svelte 5 + TypeScript + Vite, project set up by hand. `svelte-check` dropped (crashes with TypeScript 7). See `svelte/SPIKE.md` |
| Angular | /ping on backend displayed | Production build on :8081 (nginx, Docker) | API URL from env/config | |
| React (TSX) | /ping on backend displayed | Production build on :8081 (nginx, Docker) | API URL from env/config | |
