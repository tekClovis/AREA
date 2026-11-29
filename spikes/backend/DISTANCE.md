# Backend — distance travelled

## Definition of "distance travelled" and why

create a server that can be run via Docker Compose and responds to a simple request (e.g. `GET /ping` → `status: ok`), honouring the `PORT` env variable.

## Comparison

| Technology | Timebox | Distance | Notes |
| --- | --- | --- | --- |
| C# / .NET 10.0 | 30 min | `/ping` on `PORT` reached (~6 lines, `dotnet new web`) and docker | Env var lookup and docker cost the most time |
| Rust / Axum | 60 min | `GET /ping` → `200 {"status":"ok"}` on `PORT` reached in < 30 min. **Docker Compose not done** in the timebox | Toolchain installed before the spike, so not counted. Most time went to Axum/Tokio docs, compile errors (crate versions, Tokio features) and crate choice. See `rust/SPIKE.md` |
| TypeScript / NestJS | 47 min | Target reached: `GET /ping` → `200 {"status":"ok"}`, `PORT` honoured, runs via `docker compose up --build` | NestJS 12 (Express), built with `tsc`. Most time went to install, Dockerfile, project creation and TS config. See `typescript/SPIKE.md` |
