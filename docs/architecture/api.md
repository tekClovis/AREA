# API architecture

**Status:** accepted · **Issue:** #96 · **Related:** [ADR 0006](../adr/0006-third-party-dependencies.md), [database.md](database.md), [file-architecture.md](file-architecture.md)

The HTTP contract every endpoint follows. A new endpoint, error type or rule lands here in the same PR as its code.

## 1. Basics

- Port **8080**; every route under **`/api`**, except `GET /about.json`.
- **Web** calls its own origin; its nginx (and Vite's dev proxy) passes `/api/` and `/about.json` to `api:8080`. No CORS headers.
- **Mobile** calls `http://<server address>:8080/api`; the address is a user setting.
- `trust proxy` = `TRUSTED_PROXY` (the `web` container's pinned address): only its `X-Forwarded-*` is trusted, so a direct caller cannot fake `req.ip` (§7).

| nginx rule | Why |
| --- | --- |
| `Host $http_host` | keeps the port (`$host` drops it and breaks the `Origin` check, §3) |
| `X-Forwarded-Proto $scheme` | own origin and `Secure` (§3) |
| `X-Forwarded-For $remote_addr`, overwritten | client IP (§7) |
| no `Referrer-Policy: no-referrer` | else browsers send `Origin: null` (§3) |

| Naming | Rule | Example |
| --- | --- | --- |
| Paths | plural kebab-case nouns; verbs only as actions on a resource | `/workflows/:id/runs`, `/connections/:provider/start` |
| JSON fields, query params | camelCase | `nextCursor` |
| Ids | UUID strings | `"3f2a…"` |
| Times | ISO 8601 UTC | `"2026-12-03T10:00:00Z"` |
| Enums | snake_case, as stored | `"needs_reauth"`, `"github.new_issue"` |

| Status | When |
| --- | --- |
| 200 / 201 / 204 | body / created resource / no body |
| 302 | OAuth and OIDC redirects only |
| 400 | invalid body, query, params or `{{ }}` reference |
| 401 | missing, expired or invalid credentials |
| 403 | authenticated but refused (unconfirmed email, foreign `Origin`) |
| 404 | not found **or another user's**: existence is never confirmed |
| 409 | conflict with current state |
| 429 | rate limited (§7) |
| 500 | unexpected, no details (§4) |
| 503 | `/api/health` only |

## 2. Route map (MVP)

🔓 = public; all others need `Authorization: Bearer <access token>`.

| Method | Path | OK | Notes |
| --- | --- | --- | --- |
| **auth** | | | |
| POST | `/api/auth/register` 🔓 | 201 | sends the confirmation mail; 409 `email-taken` only for a confirmed account (reveals it exists, accepted: clearer for users, rate-limited, §7); an unconfirmed one is replaced (new password, same links, mail throttled to one per minute); re-registering a pending address resets it (griefing accepted), but confirm needs the current password, so no takeover |
| POST | `/api/auth/confirm` 🔓 | 204 | `{ token, password }`; the password too, so confirming needs the inbox and the password (an unconfirmed account can be re-registered); wrong password → 401 `invalid-credentials`, link kept |
| POST | `/api/auth/confirm/resend` 🔓 | 204 | `{ email }`; always 204, never reveals whether the account exists; one mail per account per minute; the new link replaces the previous one when it is sent |
| POST | `/api/auth/login` 🔓 | 200 | §3 |
| POST | `/api/auth/refresh` 🔓 | 200 | §3 |
| POST | `/api/auth/logout` 🔓 | 204 | §3; revokes the refresh token |
| GET | `/api/auth/google?client=web\|mobile` 🔓 | 302 | `state` + PKCE; mobile adds `codeChallenge` |
| GET | `/api/auth/google/callback` 🔓 | 302 | §3 |
| POST | `/api/auth/google/exchange` 🔓 | 200 | mobile: `{ code, codeVerifier }` → tokens |
| **account** | | | |
| GET | `/api/me` | 200 | `{ email, emailConfirmed, googleLinked, hasPassword }` for the settings pages; a token whose user is gone → 401 `unauthorized` |
| POST | `/api/me/identities/google/start` | 200 | web: `{ url }` to Google for the signed-in user; sets `login_state`; §3 |
| DELETE | `/api/me/identities/google` | 204 | unlink Google; none linked → 204; no password → 409 `last-sign-in-method` |
| **connections** | | | |
| GET | `/api/connections` | 200 | one per provider, with `needsReauth` |
|  |  |  | unknown `:provider` on any route below → 404 `not-found`; `telegram` has no `/start` or `/callback` (404) |
| POST | `/api/connections/:provider/start` | 200 | `{ url }` to navigate to (a redirect cannot carry the Bearer) |
| GET | `/api/connections/:provider/callback` 🔓 | 302 | `state` identifies the user, checked against the `connect_state` cookie (§3); back to `WEB_URL/services` (web only in MVP) |
| DELETE | `/api/connections/:provider` | 204 | revokes at the provider, best effort; not connected → 404 |
| POST | `/api/connections/telegram/code` | 201 | `{ code, expiresAt }`, 10 min; client polls `GET /connections`; already linked → 409 `already-connected` |
| **catalogue** | | | |
| GET | `/about.json` 🔓 | 200 | services, actions, reactions, params as JSON Schema, published keys, `version` (§9); names, descriptions and field labels as `{ en, fr }` (§10) |
| **workflows** | | | |
| GET | `/api/workflows` | 200 | plain array (§6), newest first, without `nodes` |
|  |  |  | unknown or another user's `:id` on any route below → 404 `not-found`; an `:id` that is not a UUID → 400 |
| POST | `/api/workflows` | 201 | `{ name, nodes }` ([ADR 0007](../adr/0007-workflow-engine.md#definition-model) definition, `nodes` at the top so error pointers match the body); answers like GET `/:id` |
| GET | `/api/workflows/:id` | 200 | current version: `{ id, name, enabled, version, createdAt, updatedAt, nodes }`, sent back as is to PUT |
| PUT | `/api/workflows/:id` | 200 | saves a new version; same body as POST; a changed trigger gets a new subscription ([hooks-pg-boss.md](hooks-pg-boss.md#saving-a-workflow)) |
| PATCH | `/api/workflows/:id` | 200 | `{ enabled }` only; answers like GET `/:id` |
| DELETE | `/api/workflows/:id` | 204 | |
| GET | `/api/workflows/:id/runs` | 200 | paginated (§6) |
| GET | `/api/workflows/:id/runs/:runId` | 200 | with per-node status |
| **infra** | | | |
| GET | `/api/health` 🔓 | 200 / 503 | terminus body, not §4 |
| GET | `/api/openapi.json` 🔓 | 200 | committed contract |
| GET | `/api/docs` 🔓 | 200 | Swagger UI |

**302 routes:** the client sends `client=web|mobile`, never a URL; the server maps it to a configured return URL (`oauth_state.client`, [database.md §3](database.md#3-accounts)). Failures redirect there with `?error=<key>` (§4), never a problem body.

## 3. Authentication

| Token | Format | Lifetime | Kept |
| --- | --- | --- | --- |
| Access | JWT, `sub` = user id, `Authorization: Bearer` | 15 min | memory only; mobile refreshes at start |
| Refresh | opaque, rotated on use ([database.md](database.md#single-use-secrets)) | 30 days, sliding | per channel |

### Channel from `Origin`, never from the body

Browsers send `Origin` on every POST and scripts cannot change it; the mobile app sends none. The web client also sends `X-Area-Client: web` on every request. Login, refresh, logout and `google/exchange` share one function:

| `Origin` | Channel | Refresh token read from | Returned in |
| --- | --- | --- | --- |
| absent, no `X-Area-Client: web` | mobile (`expo-secure-store`) | body `refreshToken` only | body |
| absent, with `X-Area-Client: web` | 403 `/errors/forbidden-origin` | — | — |
| own (`X-Forwarded-Proto` + `Host`) | web | httpOnly cookie only | `Set-Cookie` only |
| other | 403 `/errors/forbidden-origin` | — | — |

```
Set-Cookie: refresh_token=<token>; HttpOnly; SameSite=Strict; Path=/api/auth; Max-Age=2592000[; Secure]
```

- `Secure` only over https; logout sends `Max-Age=0`. The web app calls `/auth/refresh` once after a reload.
- No override flag. `google/exchange` is mobile only: any `Origin` → 403.
- **Why:** an injected script can call `/auth/refresh`, but the token lands in a cookie it cannot read.
- **Rests on:** these routes being POST only, one shared function, browsers sending `Origin` on POST (all current ones do; §1 forbids `no-referrer`). A `null` `Origin` gets 403. A browser that omits `Origin` (Firefox < 70) still sends the marker, so it gets 403, never a token in the body.
- **Supported browsers:** current Chrome, Firefox, Safari and Edge. Older ones fail closed.
- **Limits:** does not stop a script acting as the user while the page is open, nor keylogging. No reuse detection: a stolen refresh token keeps working until it expires or is used, and then the legitimate holder is the one logged out (accepted for the MVP). On plain http off `localhost` the cookie is unencrypted and there is no cross-tab lock.
- **Tabs:** rotation means concurrent refreshes log a tab out; the web client serialises them with `navigator.locks.request('refresh', …)`, else one in flight per tab.

**Required test** (`apps/server/test/`):

| Request | Expected |
| --- | --- |
| own `Origin` + cookie | 200, `Set-Cookie`, no `refreshToken` in body |
| own `Origin` + body token | 401 |
| no `Origin` + cookie | 401 |
| `Origin: http://evil.example` + cookie | 403 |
| no `Origin` + body token | 200, `refreshToken` in body, no `Set-Cookie` |
| no `Origin` + `X-Area-Client: web` + body token | 403 |

### Google login (OIDC)

- **Web:** `/auth/google?client=web` → Google → callback sets the refresh cookie, redirects to the app → app calls `/auth/refresh`.
- **Link (web, signed in):** settings posts `/me/identities/google/start` → Google → the same callback links the Google account to that user whatever its email (database.md §3), issues no session, redirects to `/settings?linked=google` or `/settings?error=<key>`.
- **Mobile:** app makes a PKCE pair → `expo-web-browser` opens `/auth/google?client=mobile&codeChallenge=<S256>` → callback redirects to `area://callback?code=<one-time code>` → app posts `{ code, codeVerifier }` to `/auth/google/exchange`.
- **Why mobile PKCE:** any Android app can claim `area://`; without the verifier the code is useless (RFC 8252 §8.1). Code is single-use, 1 min (`login_code`); the challenge goes `oauth_state` → `login_code`.
- **`state` bound to the browser:** `/auth/google` sets `login_state=<state>; HttpOnly; SameSite=Lax; Path=/api/auth/google; Max-Age=600`; a mismatch with the query → `?error=invalid-state`. Prevents logging a victim into the attacker's account. `Lax` because the callback is a top-level navigation.
- **Callback channel** = `oauth_state.client` (navigations carry no `Origin`).
- **`prompt=select_account`:** PKCE cannot stop someone who starts a mobile flow with their own challenge and sends the victim the `/auth/google` link: a rogue app claiming `area://` would get the victim's code. Google always shows the account picker, so the login is never silent. Known limit until mobile returns through a verified App Link.

### Service connections

`POST /connections/:provider/start` also sets `connect_state=<state>; HttpOnly; SameSite=Lax; Path=/api/connections; Max-Age=600`; the callback refuses (`?error=invalid-state`) when cookie and query `state` differ. Otherwise an attacker could send a victim the provider URL of a flow the attacker started: if the victim already authorised the app, the provider skips consent and the victim's tokens land on the attacker's account.
- **Flow:** authorization code + PKCE S256 for every `oauth2` provider; the code is exchanged with `client_secret_post`. Redirect URI, registered at each provider and sent again at the exchange: `WEB_URL/api/connections/<provider>/callback` (via nginx). Credentials come from the env names the provider declares (`GITHUB_CLIENT_ID`, …).
- **Redirect URIs**, one per client, both registered at Google, chosen by `oauth_state.client` and sent again at the token exchange: `GOOGLE_REDIRECT_URI_WEB` (`http://localhost:8081/api/auth/google/callback`, via nginx), `GOOGLE_REDIRECT_URI_MOBILE` (`http://localhost:8080/api/auth/google/callback`).
- **Unverified Google email:** `?error=email-not-verified`; no user is created or linked.
- **Known limit (#44, #80):** Google refuses http redirect URIs on an IP, and the `login_state` cookie only comes back to the host that set it. So for Google login the app's server address must be `http://localhost:8080`; a real phone or emulator gets there with `adb reverse tcp:8080 tcp:8080`. Any other address ends in `?error=invalid-state`.

## 4. Errors: RFC 9457

Every 4xx/5xx the API sends (except `/api/health`) is `application/problem+json`. nginx's own 502/504, when `api` is down or slow, are not.

```json
{
  "type": "/errors/validation",
  "title": "Request is not valid",
  "status": 400,
  "errors": [
    { "pointer": "#/password", "code": "too_small", "minimum": 12, "detail": "Too small: expected string to have >=12 characters" },
    { "pointer": "#/nodes/2/params/text", "code": "unknown_reference", "reference": "trigger.subjct" }
  ]
}
```

| Field | Rule |
| --- | --- |
| `type` | stable key `/errors/<kebab-case>`; clients translate from it |
| `title` | English, fixed per `type` |
| `status` | the HTTP status, a literal per response so the client can narrow the union |
| `detail` | optional, English, for developers; never shown to users, never on a 500 |
| `errors` | 400 only: `pointer` (JSON Pointer into the body, used by the builder, #73), `code` (Zod's or ours), that issue's params, optional `detail` |

One global exception filter maps `nestjs-zod` errors, `HttpException`s and anything else; unexpected → `/errors/internal`, full error in the log only.

| `type` (`/errors/…`) | Status | When |
| --- | --- | --- |
| `validation` | 400 | invalid body, query or params |
| `unauthorized` | 401 | missing, expired or invalid access token |
| `invalid-credentials` | 401 | wrong email or password (login, confirm) |
| `invalid-token` | 401 | refresh/confirmation token or one-time code unknown, used, expired; wrong `codeVerifier` |
| `forbidden` | 403 | refused by a guard, no more specific type |
| `email-not-confirmed` | 403 | login before confirming |
| `forbidden-origin` | 403 | §3 |
| `not-found` | 404 | §1 |
| `email-taken` | 409 | register |
| `already-connected` | 409 | Telegram already linked |
| `last-sign-in-method` | 409 | unlink Google from an account without a password |
| `payload-too-large` | 413 | body over the 100 kB parser limit |
| `unsupported-media-type` | 415 | body encoding or charset the parser does not support |
| `rate-limited` | 429 | §7 |
| `internal` | 500 | unexpected |

| `?error=` key (§2) | When |
| --- | --- |
| `invalid-state` | `state` unknown, expired or not this browser's |
| `access-denied` | user refused at the provider |
| `email-not-verified` | Google email not verified: no user created, none linked |
| `provider-error` | provider failed |
| `google-already-linked` | link: that Google account belongs to another user, or this user already has another one |

A new `type` = its row here + en/fr messages in `@area/shared`, same PR.

## 5. OpenAPI

- `nestjs-zod` + `@nestjs/swagger` + `cleanupOpenApiDoc`, committed as `openapi.json`; CI regenerates the Orval client and fails on diff ([ADR 0006](../adr/0006-third-party-dependencies.md)).
- `operationId` = controller method name (`operationIdFactory: (_, method) => method`), unique: `register`, `listWorkflows`, `getRun`.
- One tag per module: `auth`, `connections`, `catalog`, `workflows`, `health`.
- **Every response declared:** §4 types with literal `status`; 401 on protected routes, 429 on throttled ones, 302 + `Location` on redirects; `/about.json` included.
- **Contract test:** server tests send requests through `request` from `apps/server/test/contract.ts` (ESLint forbids importing `supertest` directly). Each response to a route of the committed `openapi.json` must have a declared status and content type and a body that matches its schema, or the test fails. Routes absent from the document, such as test-only probes, are not checked.
- Security schemes: `bearer` (JWT) on protected routes; `refreshCookie` (cookie `refresh_token`) on refresh and logout.
- Errors are declared as `application/problem+json` with `@ApiProblem(...types)` (`src/openapi/problem.schemas.ts`). Checked at #37: Orval 8.52.0 types them like `application/json` (hooks throw `ErrorType<ValidationProblem | EmailTakenProblem>`), so the wire stays RFC 9457.
- `npm run generate` writes `openapi.json` then the Orval client (`packages/shared/src/api/generated.ts`); CI reruns it and fails on diff of both.

## 6. Lists

Only `/workflows/:id/runs` is paginated (unbounded growth); other lists are plain arrays.

```
GET /api/workflows/:id/runs?limit=20&cursor=<opaque>
→ { "items": [ … ], "nextCursor": "<opaque>" | null }
```

- Newest first by `(created_at, id)` desc; the cursor encodes the last pair, so new runs never shift a page.
- `limit` default 20, max 100; malformed cursor → 400. No filters in MVP; a future one is a query param named after the field (`?status=failed`).

## 7. Rate limits

- `@nestjs/throttler` on auth POST routes: **10/min per client IP** (§1), fixed window.
- Over: 429 `/errors/rate-limited` + `Retry-After`.
- Generous on purpose (testers share one IP locally). Not graded: SEC-AUTH not selected (#43).

## 8. Logs

pino redacts:

- headers `authorization`, `cookie`, `set-cookie`;
- body fields `password`, `accessToken`, `refreshToken`, `token`, `code`, `codeVerifier`;
- response header `location` (302s carry `code` and `state`);
- query strings: a custom `req` serializer drops the query from `req.url` (`redact` cannot; OAuth callbacks carry `code` and `state` there).
- errors: a failed query (`DrizzleQueryError`) or a mail error is logged as name + codes only (`safeError`), never its message, parameters or recipient; the worker rethrows a bare error so `pgboss.job.output` holds no personal data either.

The W1 end-to-end test (#66) greps the logs for every token it handled (SEC-CRYPTO, SYS-SECRETS).

## 9. Versioning

- No URL version. Web and server ship together; the defense uses a fresh APK, so **an older APK against a newer server is unsupported**.
- Never remove or rename a field without regenerating the client in the same PR.
- `/about.json` has its own `version` so clients detect an unknown catalogue (#83).

## 10. Catalogue languages

- The server sends every catalogue text in each client language, `{ "en": …, "fr": … }`, so a new node needs no client release (subject: clients discover the catalogue without hard-coding it).
- Texts live in `apps/server/src/catalog/i18n/<lang>.json`, keyed by provider, then node and param: `github.name`, `github.nodes.new_issue.{name,description}`, `github.nodes.new_issue.params.repo`. Nodes carry no text.
- **English is required:** a missing or empty `en` text stops the server at startup, naming the key (`Missing translation: en:github.nodes.new_issue.name`).
- **Other languages fall back to English:** a missing or empty `fr` text is served as the `en` one. The response always holds every language, so clients never fall back themselves.
- A field's label is set on the field in `params` (`properties.repo.label`), whatever its Zod shape (optional, nullable, defaulted).
