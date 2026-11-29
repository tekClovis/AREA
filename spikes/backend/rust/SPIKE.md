# Spike — Rust / Axum

- **Owner:** Ethan Saintot
- **Timebox:** 60 min
- **Date:** 2026-11-26
- **Code:** [`ping_rust/`](ping_rust/)
- **Prior level:** Rust basics (exercises and tutorials, never an HTTP server)
- **Result:** target reached in under 30 min. Stopped there, with no extension of the timebox.

## Where we were when time ran out

Target fully reached before the timer rang:

- a server listening on port `8080`
- `GET /ping` answering the exact body `{"status":"ok"}`
- the port read from the `PORT` environment variable (loaded from `.env` by `dotenvy`)

Not done: running it through Docker Compose, which the team's definition of distance in [`../DISTANCE.md`](../DISTANCE.md) includes. There is no `Dockerfile` or `compose.yaml` for this spike.

### Reproduce

```bash
cd spikes/backend/rust/ping_rust
cp .env.example .env
cargo run
curl -i http://localhost:8080/ping
```

### Observed evidence

| Check | How | Observed |
| --- | --- | --- |
| Exact body | `curl -i http://localhost:8080/ping` | `200 OK`, `content-type: application/json`, body `{"status":"ok"}` (15 bytes) |
| Port comes from the env | `PORT=9090 cargo run` | `:9090/ping` → `200`, nothing listening on `:8080` |
| No literal port in the source | run with no `PORT` and no `.env` | panics with `PORT must be set (see .env.example)`, exit code `101` |
| Unknown route / wrong method | `GET /nope`, `POST /ping` | `404` / `405`, handled by Axum with no extra code |

### Changes made after the timebox

These changes didn't affect the result. They're listed here so the history stays honest:

- removed the `"8080"` fallback literal: with `.env` and the fallback both set to 8080, a `curl` on 8080 could not prove the variable was really read
- added `ping_rust/.gitignore` (`/target` was 238 MB and untracked, and `.env`) and `ping_rust/.env.example`

### Bias to keep in mind when comparing

The Rust toolchain (rustc / cargo 1.100.0) was already installed before the spike, so install time is **not** counted here. If another spike had to install its SDK inside the timebox, the two timings are not directly comparable.

## What consumed the most minutes

1. **Reading the Axum / Tokio docs**: `Router`, handler signatures, `#[tokio::main]`, `axum::serve` with a `tokio::net::TcpListener`. Many online tutorials still target axum ≤ 0.6 (`axum::Server::bind`), which no longer compiles on 0.8. The docs.rs page for the exact version is the reliable source.
2. **Compilation errors**: crate versions, and Tokio features that must be enabled explicitly (`macros` and `rt-multi-thread` for `#[tokio::main]`, `net` for `TcpListener`), on edition 2024.
3. **Choosing crates**: Axum vs Actix-web vs Rocket, `serde` for JSON, `dotenvy` (the maintained fork of `dotenv`, which is flagged unmaintained by RUSTSEC-2021-0141).

## What we would need to go further

Each next step is mapped to the criteria in [`../MATRIX.md`](../MATRIX.md):

| Need for AREA | Rust option | Effort / risk |
| --- | --- | --- |
| OpenAPI contract (served spec, browsable UI, contract test) | `utoipa` + `utoipa-axum` + `utoipa-swagger-ui` (or `aide`) | Spec comes from per-handler annotations, not inferred. The test comparing spec and implementation is ours to write. **Next spike to run.** |
| Hooks & background jobs | `tokio::spawn` tasks, `tokio-cron-scheduler` for polling, `apalis` for a persistent queue (ENG-ASYNC) | Strong async runtime. Dedup and persistence of events are ours to design. |
| Local auth, OIDC, OAuth2 token storage | `argon2`, `oauth2`, `openidconnect`, `jsonwebtoken` / `tower-sessions` | Mature crates but no batteries-included framework (unlike ASP.NET Identity / Passport): more glue code. |
| Third-party services | `reqwest`. Few official SDKs (`octocrab` for GitHub, `serenity` for Discord, unofficial `google-apis-rs`) | Most services will be raw REST calls. |
| Tests | `cargo test`, Axum `Router` tested in-process with `tower::ServiceExt::oneshot` (no port), `wiremock` for outbound HTTP | Good tooling built in. |
| Docker | multi-stage `Dockerfile`, `cargo-chef` to cache the dependency layer, slim / distroless runtime | **Not measured in this spike.** Cold compile inside Docker is the cost to watch. |
| Team | Ownership, lifetimes, async | Main risk: learning curve for members who never wrote Rust. |

## Measured facts (input for MATRIX.md)

| Metric | Value | How |
| --- | --- | --- |
| Toolchain | rustc / cargo 1.100.0, edition 2024 | `rustc --version` |
| Direct dependencies | 4: `axum` 0.8.9, `tokio` 1.54.1, `serde` 1.0.229, `dotenvy` 0.15.7 | `Cargo.toml` |
| Crates in the dependency tree | 50 (root included) | `cargo tree -e normal --prefix none \| sed 's/ (\*)$//' \| sort -u \| wc -l` |
| Cold release build (crates already downloaded) | 6.2 s on 20 cores | `CARGO_TARGET_DIR=<empty dir> cargo build --release` |
| Release binary size | 1.8 MB | `ls -la target/release/ping_rust` |
| `target/` after a debug build | 238 MB | `du -sh target` |
