# Milestone 2 (MVP): issues

**Date:** 2026-12-02 · **Milestone:** MVP · **Source:** `resources/area-project.pdf` (Milestone 2), [features.md](features.md), [services.md](services.md), [ADR 0006](../docs/adr/0006-third-party-dependencies.md)

## Rules

- **Branch:** one per issue, `<area>/<issue#>-<slug>`, cut from `dev`, merged into `dev` by PR, then deleted.
- **Size:** ½ day or less ([ADR 0005](../docs/adr/0005-project-management-kanban-github.md)).
- **Scope** = the commit scope token: `[X.XX][<scope>] type: ...`.
- **Blocked by** lists issue numbers; the same links are set on GitHub.

## MVP scope

What the subject requires at M2, and the issues that cover it:

| Requirement | Issues |
| --- | --- |
| A product you can deploy reproducibly (server + web + APK) | R1–R5, P1 |
| Workflow W1′ (GitHub only) end to end: trigger + condition + 2 reactions | S17–S19, S22–S32, S35, S36 |
| Usable end to end: register → confirm → login → connect → build → run → see runs | S8–S14, W1–W8, M1–M4 |
| Local login + OIDC login (common base) | S8–S10, S33, W2, W9, M2, M5 |
| OpenAPI served for the MVP endpoints | S3, S4, S5 |
| Some tests + CI (lint, test, build) on every PR | R3, S5, S32 |
| First technical documentation of the core architecture | D1, D2, D3 |
| Updated plan + analysis of meaningful changes | P2, P3 |
| ≥ ⅓ of catalogue points: SYS-SECRETS, SYS-HEALTH, SEC-DEPS, ENG-ADR, SEC-CRYPTO (6/10) | R4, R5, S1, S6, S15, D2, D4, D5, P1 |

**Out of the MVP (M3):** Gmail, Todoist and Telegram (#48, #49, #54, #55), token refresh (#50: GitHub OAuth App tokens never expire), W1 with Todoist + Telegram, the other 14 nodes, W2–W5, connecting services from mobile, the ENG-EXT write-up (`HOWTOCONTRIBUTE.md`; #152 is its first proof), SYS-BACKUP, WCAG audit.

## 0. Plan leftovers and proofs

Most of the work depends on these, so they come first.

| # | ID | Scope | Title | Branch | Blocked by | Description |
| --- | --- | --- | --- | --- | --- | --- |
| [#22](https://github.com/tekClovis/AREA/issues/22) | A2 | `spikes` | Prove the APK builds from npm workspaces | `spike/22-apk-workspaces` | — | ADR 0006 "To prove": Docker builds the Expo APK from `apps/mobile` importing a token from `@area/shared`. If it fails, switch to the fallback and update ADR 0006. |
| [#23](https://github.com/tekClovis/AREA/issues/23) | A3 | `spikes` | Prove pg-boss inside a Drizzle transaction | `spike/23-pgboss-drizzle` | — | A rollback removes both the `hook_event` row and the `workflow.run` job; a second `hook.poll` with the same `singletonKey` is refused. |
| [#24](https://github.com/tekClovis/AREA/issues/24) | A4 | `spikes` | Prove nestjs-zod → OpenAPI → Orval | `spike/24-zod-openapi-orval` | — | The generated client type-checks against one real endpoint, error response included. |
| [#26](https://github.com/tekClovis/AREA/issues/26) | A6 | `docs/architecture` | Close the open points of the hook design | `docs/26-hooks-open-points` | #23 | Decide `node_run` (resume from the first unfinished node), when repeated poll failures disable a subscription, and how long `hook_event.payload` is kept. |
| [#27](https://github.com/tekClovis/AREA/issues/27) | A7 | `docs/adr` | ADR 0007: workflow engine | `docs/27-adr-workflow-engine` | #26 | ENG-ADR needs one ADR on the engine: definition model, `{{ }}` substitution, missing values, failure semantics, empty branch rule, alternatives considered. |
| [#90](https://github.com/tekClovis/AREA/issues/90) | A8 | `docs/architecture` | Document the file architecture | `docs/90-file-architecture` | — | Repo tree and the folder layout inside each app: server modules, `nodes/` registry, `api` vs `worker` entry points, web/mobile routes and features, where tests, migrations, Dockerfiles and generated code live, naming rules. |
| [#91](https://github.com/tekClovis/AREA/issues/91) | A9 | `docs/architecture` | Document the database architecture | `docs/91-db-architecture` | — | Full persistence model as an ER diagram: users, confirmation, refresh tokens, `user_identity`, `service_connection`, workflow and run tables; keys, constraints, indexes, `ON DELETE`, secret/personal columns, migration rules. |
| [#96](https://github.com/tekClovis/AREA/issues/96) | A10 | `docs/architecture` | Document the API architecture | `docs/96-api-architecture` | — | HTTP contract every endpoint follows: route map, auth (Bearer JWT, refresh, public routes), one error body for every 4xx/5xx, pagination, naming and versioning, OpenAPI conventions (`operationId`, tags, declared errors), rate-limit responses, CORS. |

## 1. Repository and CI

| # | ID | Scope | Title | Branch | Blocked by | Description |
| --- | --- | --- | --- | --- | --- | --- |
| [#28](https://github.com/tekClovis/AREA/issues/28) | R1 | `repo` | Set up npm workspaces | `repo/28-workspaces` | #90, #22 | Root `package.json` with `apps/server`, `apps/web`, `apps/mobile`, `packages/shared`; shared `tsconfig`, ESLint + Prettier. |
| [#29](https://github.com/tekClovis/AREA/issues/29) | R2 | `repo` | Write docker-compose for the stack | `repo/29-compose` | #90, #28, #34 | Services `db`, `api`, `worker`, `web`, `mailpit`; Dockerfiles build from the repo root; secrets come from the environment only; the `web` nginx proxies `/api/` to `api` (same origin, no CORS, see `api.md`). |
| [#30](https://github.com/tekClovis/AREA/issues/30) | R3 | `ci` | Run lint, test and build on every PR | `ci/30-pr-checks` | #90, #28 | GitHub Actions on PRs: `prettier --check`, ESLint, tests and build per workspace; a failure shows on the PR. |
| [#31](https://github.com/tekClovis/AREA/issues/31) | R4 | `ci` | Block PRs on HIGH/CRITICAL dependency findings | `ci/31-trivy` | #90, #28 | SEC-DEPS: Trivy on lockfiles (and images once R2 lands), threshold `HIGH,CRITICAL`, SARIF uploaded to the Security tab. |
| [#32](https://github.com/tekClovis/AREA/issues/32) | R5 | `ci` | Scan git history for secrets | `ci/32-gitleaks` | #90 | SYS-SECRETS: gitleaks on the full history in CI; document any historical finding as revoked. |
| [#33](https://github.com/tekClovis/AREA/issues/33) | R6 | `mobile` | Build the APK with Docker | `mobile/33-apk-build` | #90, #76, #29 | A compose target produces an installable APK in a known path; README states it. |

## 2. Server foundation

| # | ID | Scope | Title | Branch | Blocked by | Description |
| --- | --- | --- | --- | --- | --- | --- |
| [#34](https://github.com/tekClovis/AREA/issues/34) | S1 | `server/config` | Scaffold NestJS with validated config | `server/34-scaffold` | #90, #28 | NestJS app, `@nestjs/config` + Zod env schema, `.env.example` with every variable described, pino with `redact`, helmet. |
| [#35](https://github.com/tekClovis/AREA/issues/35) | S2 | `server/db` | Set up Drizzle and migrations | `server/35-drizzle` | #90, #34 | Drizzle on `pg`, `drizzle-kit generate` committed SQL, `migrate()` at startup, `users` table. |
| [#36](https://github.com/tekClovis/AREA/issues/36) | S3 | `server/openapi` | Serve the OpenAPI description | `server/36-openapi` | #90, #96, #34, #24 | `nestjs-zod` + `@nestjs/swagger`; `GET /api/openapi.json` and Swagger UI at `/api/docs`; `openapi.json` committed. Also the contract plumbing (`api.md` §4–5): global Zod pipe and serializer, one exception filter sending RFC 9457 problem details, problem schemas with a literal `status`, the Orval `application/problem+json` check. |
| [#37](https://github.com/tekClovis/AREA/issues/37) | S4 | `shared` | Generate the API client with Orval | `shared/37-orval-client` | #90, #36 | Orval output in `packages/shared`; CI regenerates it and fails on any diff. |
| [#118](https://github.com/tekClovis/AREA/issues/118) | S34 | `shared` | Prepare the shared package for the clients | `shared/118-client-setup` | #90, #37 | Fetcher gets fixed headers (`X-Area-Client: web`) and an access-token getter (`api.md` §3); `src/i18n/{en,fr}.json` with first keys; `src/tokens/` from the Wire style. Refresh and the cross-tab lock stay in web. |
| [#38](https://github.com/tekClovis/AREA/issues/38) | S5 | `server/openapi` | Add the contract test | `server/38-contract-test` | #90, #36 | Every response in the test suite is validated against `openapi.json`; a mismatch fails CI. |
| [#39](https://github.com/tekClovis/AREA/issues/39) | S6 | `server/health` | Add the health endpoint | `server/39-health` | #90, #35, #40 | SYS-HEALTH: `@nestjs/terminus` reports database, worker heartbeat and OAuth providers separately, each bounded so the answer comes in < 1 s; no secrets or stack traces. |
| [#40](https://github.com/tekClovis/AREA/issues/40) | S7 | `server/worker` | Add the worker entry point | `server/40-worker` | #90, #35, #23 | `worker.ts` with the same image, pg-boss started on the same database, a heartbeat the health check reads. |

## 3. Accounts

| # | ID | Scope | Title | Branch | Blocked by | Description |
| --- | --- | --- | --- | --- | --- | --- |
| [#41](https://github.com/tekClovis/AREA/issues/41) | S8 | `server/auth` | Register with email confirmation | `server/41-register` | #90, #96, #35, #36 | `POST /auth/register` (Argon2id), confirmation mail sent through Mailpit, `POST /auth/confirm`, `POST /auth/confirm/resend`. |
| [#42](https://github.com/tekClovis/AREA/issues/42) | S9 | `server/auth` | Log in with JWT and rotating refresh token | `server/42-login` | #90, #41 | 15-min access JWT, 30-day refresh token stored hashed and rotated on use, logout revokes it. |
| [#43](https://github.com/tekClovis/AREA/issues/43) | S10 | `server/auth` | Rate-limit the auth routes | `server/43-throttle` | #90, #42 | `@nestjs/throttler` on the auth POST routes, 10/min per IP; 429 body and `TRUSTED_PROXY` per `api.md` §1, §7. |
| [#44](https://github.com/tekClovis/AREA/issues/44) | S33 | `server/auth` | Log in with Google OIDC | `server/44-oidc-login` | #90, #42 | `openid-client` authorization code + PKCE; `user_identity (provider, subject)` linked to a local user; returns the same JWT + refresh pair; redirects to the web or to `area://callback` with a one-time code; `state` bound by cookie, app PKCE on `/exchange`, errors as `?error=` (`api.md` §3). Document the linking rule (e.g. verified email matches an existing account). |

## 4. Service connections

| # | ID | Scope | Title | Branch | Blocked by | Description |
| --- | --- | --- | --- | --- | --- | --- |
| [#45](https://github.com/tekClovis/AREA/issues/45) | S15 | `server/crypto` | Encrypt tokens with AES-256-GCM | `server/45-token-cipher` | #90, #34 | SEC-CRYPTO: cipher module, key from env, versioned key id for rotation; tests prove a one-byte change is refused. |
| [#46](https://github.com/tekClovis/AREA/issues/46) | S11 | `server/services` | Add the generic OAuth2 connection flow | `server/46-oauth-connect` | #90, #42, #45 | `service_connection` table, connect/callback endpoints (`openid-client`), tokens stored encrypted, list/disconnect endpoints. |
| [#47](https://github.com/tekClovis/AREA/issues/47) | S12 | `server/services` | Connect GitHub | `server/47-github-oauth` | #90, #46 | GitHub OAuth app config and scopes for issues. |
| [#48](https://github.com/tekClovis/AREA/issues/48) | S13 | `server/services` | Connect Todoist | `server/48-todoist-oauth` | #90, #46 | **Moved to M3.** Todoist OAuth config and scopes for tasks. |
| [#49](https://github.com/tekClovis/AREA/issues/49) | S14 | `server/services` | Link Telegram with a code | `server/49-telegram-link` | #90, #46, #40 | **Moved to M3.** Endpoint returns a one-time code; the bot poller handles `/start <code>` and stores `chat_id`. |
| [#50](https://github.com/tekClovis/AREA/issues/50) | S16 | `server/services` | Refresh tokens and flag re-auth | `server/50-token-refresh` | #90, #46 | **Moved to M3.** Refresh before expiry; on `invalid_grant` mark the connection `needs_reauth` and disable its subscriptions. |

## 5. Nodes and catalogue

| # | ID | Scope | Title | Branch | Blocked by | Description |
| --- | --- | --- | --- | --- | --- | --- |
| [#51](https://github.com/tekClovis/AREA/issues/51) | S17 | `server/nodes` | Define the node interface and registry | `server/51-node-registry` | #90, #34, #27 | Kind, `params` Zod schema, declared published keys, `poll()` for triggers, `run()` for reactions; a registry lookup by type. |
| [#52](https://github.com/tekClovis/AREA/issues/52) | S18 | `server/catalog` | Serve the catalogue | `server/52-catalog` | #90, #51, #36 | `GET /about.json` (root, outside `/api`): services, actions, reactions, params as JSON Schema, published keys; documented and versioned. |
| [#53](https://github.com/tekClovis/AREA/issues/53) | S19 | `server/nodes` | Add trigger `github.new_issue` | `server/53-github-new-issue` | #90, #51, #47 | Poll with `since`/`ETag`, `external_id` = issue id, publishes `repo`, `number`, `title`, `labels`, `url`, `author` (`repo` and `number` let the GitHub reactions target the issue). |
| [#54](https://github.com/tekClovis/AREA/issues/54) | S20 | `server/nodes` | Add reaction `todoist.create_task` | `server/54-todoist-create-task` | #90, #51, #48 | **Moved to M3.** Create a task from `content`, `due`; publishes `task_id`, `url`. |
| [#55](https://github.com/tekClovis/AREA/issues/55) | S21 | `server/nodes` | Add reaction `telegram.send_message` | `server/55-telegram-send` | #90, #51, #49 | **Moved to M3.** Send `text` to the linked chat; publishes `message_id`. |
| [#56](https://github.com/tekClovis/AREA/issues/56) | S22 | `server/nodes` | Add the condition node | `server/56-condition` | #90, #51 | Operators `equals`, `contains`, `includes` on a `{{ }}` value; two successors `then` / `else`. |
| [#151](https://github.com/tekClovis/AREA/issues/151) | S35 | `server/nodes` | Add reaction `github.comment_issue` | `server/151-comment-issue` | #90, #51, #47 | Comment on an issue from `repo`, `number`, `body`; publishes `comment_id`, `url`. The `repo` scope already covers it. |
| [#152](https://github.com/tekClovis/AREA/issues/152) | S36 | `server/nodes` | Add reaction `github.add_label` | `server/152-add-label` | #90, #51, #47 | Add `label` to the issue `repo`, `number`; publishes `labels`. ENG-EXT: its commit touches only the node file and the registry. |

## 6. Workflows and hooks

| # | ID | Scope | Title | Branch | Blocked by | Description |
| --- | --- | --- | --- | --- | --- | --- |
| [#57](https://github.com/tekClovis/AREA/issues/57) | S23 | `server/workflows` | Store workflows as immutable versions | `server/57-workflow-tables` | #90, #35 | `workflow`, `workflow_version`, `hook_subscription`, `hook_event`, `workflow_run`, `node_run` tables from `hooks-pg-boss.md`. |
| [#58](https://github.com/tekClovis/AREA/issues/58) | S24 | `server/workflows` | Validate the workflow structure on save | `server/58-validate-structure` | #90, #57, #51 | Zod definition; exactly one trigger, at most one condition, no merge, no cycle, no structural cap on reactions. |
| [#59](https://github.com/tekClovis/AREA/issues/59) | S25 | `server/workflows` | Validate `{{ }}` references on save | `server/59-validate-refs` | #90, #58 | Reject references outside the keys an earlier node declares; errors point to the node and field. |
| [#60](https://github.com/tekClovis/AREA/issues/60) | S26 | `server/workflows` | Add workflow CRUD and enable/disable | `server/60-workflow-crud` | #90, #59 | Save in one transaction with the subscription upsert, reset the cursor when the trigger changes, send the baseline `hook.poll` after commit. |
| [#61](https://github.com/tekClovis/AREA/issues/61) | S27 | `server/engine` | Substitute `{{ }}` values | `server/61-substitution` | #90, #51, #27 | Data-only replacement, never evaluates code; missing values handled as ADR 0007 says. |
| [#62](https://github.com/tekClovis/AREA/issues/62) | S28 | `server/hooks` | Schedule polls with `hook.tick` | `server/62-hook-tick` | #90, #40, #57 | Cron every minute; one `hook.poll` per due subscription with `singletonKey`. |
| [#63](https://github.com/tekClovis/AREA/issues/63) | S29 | `server/hooks` | Poll, dedup and enqueue runs | `server/63-hook-poll` | #90, #62, #53 | Baseline on null cursor; `INSERT ... ON CONFLICT DO NOTHING`, runs and `workflow.run` jobs and cursor in one transaction. |
| [#64](https://github.com/tekClovis/AREA/issues/64) | S30 | `server/engine` | Execute runs | `server/64-run-executor` | #90, #63, #61, #56, #151, #152 | Walk the version the run was created with; condition branching; `node_run` per node; resume from the first unfinished node on retry. |
| [#65](https://github.com/tekClovis/AREA/issues/65) | S31 | `server/workflows` | Expose run history | `server/65-runs-api` | #90, #64 | `GET /workflows/:id/runs` and run detail with per-node status. |
| [#66](https://github.com/tekClovis/AREA/issues/66) | S32 | `server/engine` | Test W1 end to end | `server/66-w1-test` | #90, #64 | Testcontainers Postgres; a recorded GitHub response triggers W1′ (GitHub only) and the recorded calls of both reactions; asserts both branches, dedup on a repeated poll, and no token in logs. |

## 7. Web

| # | ID | Scope | Title | Branch | Blocked by | Description |
| --- | --- | --- | --- | --- | --- | --- |
| [#67](https://github.com/tekClovis/AREA/issues/67) | W1 | `web` | Scaffold the web app | `web/67-scaffold` | #90, #28, #37, #118 | Vite + React, Mantine, React Router, TanStack Query, i18next (en/fr), the shared client with an empty base URL (same origin; generated paths already start with `/api`), plus `allowImportingTsExtensions` and `moduleDetection: "force"` in the web tsconfig to type-check `@area/shared`; refresh cookie and cross-tab lock per `api.md` §3. |
| [#68](https://github.com/tekClovis/AREA/issues/68) | W2 | `web/auth` | Add register, confirm, login and logout | `web/68-auth-pages` | #90, #67, #42 | Forms with react-hook-form + Zod; token refresh on 401. |
| [#69](https://github.com/tekClovis/AREA/issues/69) | W3 | `web/services` | Add the services page | `web/69-services-page` | #90, #68, #47 | Connect and disconnect GitHub. Todoist, the Telegram link code and `needs_reauth` move to M3 with #48, #49, #50. |
| [#70](https://github.com/tekClovis/AREA/issues/70) | W4 | `web/workflows` | List workflows | `web/70-workflow-list` | #90, #68, #60 | List, enable/disable, delete. |
| [#71](https://github.com/tekClovis/AREA/issues/71) | W5 | `web/builder` | Add the builder canvas | `web/71-builder-canvas` | #90, #70, #52 | React Flow; nodes from `/about.json`; drawing a link sets `next`/`then`/`else`; `isValidConnection` blocks merges and cycles. |
| [#72](https://github.com/tekClovis/AREA/issues/72) | W6 | `web/builder` | Add the node settings panel | `web/72-node-panel` | #90, #71 | Our JSON Schema → Mantine form renderer, a `{{ }}` variable picker, "Next step" dropdowns as the keyboard path. |
| [#73](https://github.com/tekClovis/AREA/issues/73) | W7 | `web/builder` | Save workflows and show errors | `web/73-builder-save` | #90, #72, #60 | Save/update; server validation errors shown on the right node and field. |
| [#74](https://github.com/tekClovis/AREA/issues/74) | W8 | `web/workflows` | Show run history | `web/74-run-history` | #90, #70, #65 | Runs per workflow with per-node status. |
| [#75](https://github.com/tekClovis/AREA/issues/75) | W9 | `web/auth` | Add "Sign in with Google" | `web/75-oidc-button` | #90, #68, #44 | Button on login and register; handles the callback and stores the session. |

## 8. Mobile

| # | ID | Scope | Title | Branch | Blocked by | Description |
| --- | --- | --- | --- | --- | --- | --- |
| [#76](https://github.com/tekClovis/AREA/issues/76) | M1 | `mobile` | Scaffold the mobile app | `mobile/76-scaffold` | #90, #28, #37, #118 | expo-router, i18next + expo-localization (en/fr), shared client, server address setting in AsyncStorage. |
| [#77](https://github.com/tekClovis/AREA/issues/77) | M2 | `mobile/auth` | Add register and login | `mobile/77-auth-screens` | #90, #76, #42 | Tokens in `expo-secure-store`; refresh on 401. |
| [#78](https://github.com/tekClovis/AREA/issues/78) | M3 | `mobile/workflows` | List workflows with an enable switch | `mobile/78-workflow-list` | #90, #77, #60 | List and enable/disable; no building. |
| [#79](https://github.com/tekClovis/AREA/issues/79) | M4 | `mobile/workflows` | Show run history | `mobile/79-run-history` | #90, #78, #65 | Runs per workflow with per-node status. |
| [#80](https://github.com/tekClovis/AREA/issues/80) | M5 | `mobile/auth` | Add "Sign in with Google" | `mobile/80-oidc-login` | #90, #77, #44 | `expo-web-browser` `openAuthSessionAsync`; the server runs the flow and returns through `area://callback`; the app sends a PKCE challenge and redeems the code with its verifier; no secrets on the phone. |

## 9. Documentation and milestone delivery

| # | ID | Scope | Title | Branch | Blocked by | Description |
| --- | --- | --- | --- | --- | --- | --- |
| [#81](https://github.com/tekClovis/AREA/issues/81) | D1 | `docs` | Write the README | `docs/81-readme` | #29, #33 | Setup from `.env.example`, compose commands, endpoints, where the APK lands, public API pointer. |
| [#82](https://github.com/tekClovis/AREA/issues/82) | D2 | `docs/architecture` | Document the core architecture | `docs/82-core-architecture` | #64 | Components, persistence model, workflow model and failure semantics; promotes `hooks-pg-boss.md` from proposal. |
| [#83](https://github.com/tekClovis/AREA/issues/83) | D3 | `docs/architecture` | Document the catalogue schema | `docs/83-catalog-schema` | #52 | The `/about.json` schema, its versioning, and how it matches what the clients offer. |
| [#84](https://github.com/tekClovis/AREA/issues/84) | D4 | `docs/security` | Write the SEC-CRYPTO evidence | `docs/84-sec-crypto-evidence` | #45, #66 | Following `area-security_evidence.pdf`: dump before/after, tamper test, key provisioning and rotation. |
| [#85](https://github.com/tekClovis/AREA/issues/85) | D5 | `docs/security` | Write the SEC-DEPS evidence | `docs/85-sec-deps-evidence` | #31 | Threshold, report location, most severe open finding, accepted findings with rationale, how new CVEs reach us. |
| [#86](https://github.com/tekClovis/AREA/issues/86) | P1 | `planning` | Run the MVP from a fresh clone | `planning/86-fresh-clone-run` | #81, #73, #75, #79, #80 | Follow the README on a clean clone, run W1, grep all logs for secrets; record the result and a fallback demo recording. |
| [#87](https://github.com/tekClovis/AREA/issues/87) | P2 | `planning` | Update the plan | `planning/87-plan-update` | #86 | Update `mvp-issues.md` and the board to what actually happened and what remains for M3. |
| [#88](https://github.com/tekClovis/AREA/issues/88) | P3 | `planning` | Analyse the plan changes | `planning/88-plan-changes` | #87 | Each meaningful change: the evidence, the cost, the decision; whether the catalogue selection changes (last chance). |
