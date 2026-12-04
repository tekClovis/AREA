# API architecture

**Status:** accepted · **Issue:** #96 · **Related:** [ADR 0006](../adr/0006-third-party-dependencies.md), [database.md](database.md), [file-architecture.md](file-architecture.md)

The HTTP contract every endpoint follows. A new endpoint, error type or rule is added here in the same PR as its code.

## 1. Basics

- The server listens on **8080**. Every route is under **`/api`**, except `GET /about.json`.
- **Web reaches the API through its own origin:** the web container's nginx proxies `/api/` to `api:8080`. There is no CORS: the server sends no `Access-Control-*` header. nginx sets:
  - `Host $http_host`, which keeps the port (`$host` drops it and would break §3);
  - `X-Forwarded-Proto $scheme`;
  - `X-Forwarded-For $remote_addr`, overwritten, never appended.

  It must not serve the web app with `Referrer-Policy: no-referrer`: browsers then send `Origin: null` on same-origin POSTs (§3).
- **Mobile calls `http://<server address>:8080/api` directly.** The address is the user's setting.
- The server trusts `X-Forwarded-*` only from the web container: `trust proxy` = `TRUSTED_PROXY`, the address compose pins for `web`. `req.ip` is then the browser's address, and a direct caller on 8080 cannot fake its own (§7).

**Naming**

| Kind | Rule | Example |
| --- | --- | --- |
| Paths | plural nouns, kebab-case, no verbs except actions on a resource | `/workflows/:id/runs`, `/connections/:provider/start` |
| JSON fields and query params | camelCase | `nextCursor`, `needsReauth` |
| Ids | UUID strings | `"3f2a…"` |
| Times | ISO 8601, UTC | `"2026-12-03T10:00:00Z"` |
| Enums | snake_case strings, as stored | `"needs_reauth"`, `"github.new_issue"` |

**Status codes**

| Code | When |
| --- | --- |
| 200 | Read, or an action that returns a body |
| 201 | Created; the body is the new resource |
| 204 | Success, no body |
| 302 | Browser redirects (OAuth and OIDC only) |
| 400 | Any invalid input: body, query, params, `{{ }}` references |
| 401 | Missing, expired or invalid credentials |
| 403 | Authenticated but refused (unconfirmed email, foreign `Origin`) |
| 404 | Not found, **or owned by another user**: we never confirm it exists |
| 409 | Conflict with current state (email taken) |
| 429 | Rate limited (§7) |
| 500 | Unexpected; never details (§4) |
| 503 | `/api/health` only, a required dependency is down |

## 2. Route map (MVP)

🔓 = public; every other route needs `Authorization: Bearer <access token>`.

| Method | Path | Success | Notes |
| --- | --- | --- | --- |
| **auth** |  |  |  |
| POST | `/api/auth/register` 🔓 | 201 | sends the confirmation mail |
| POST | `/api/auth/confirm` 🔓 | 204 | `{ token }` from the mail |
| POST | `/api/auth/confirm/resend` 🔓 | 204 | `{ email }`; always 204, so it never reveals whether the account exists; replaces any live token |
| POST | `/api/auth/login` 🔓 | 200 | §3 |
| POST | `/api/auth/refresh` 🔓 | 200 | §3, refresh token instead of Bearer |
| POST | `/api/auth/logout` 🔓 | 204 | §3, revokes the refresh token |
| GET | `/api/auth/google?client=web\|mobile` 🔓 | 302 | to Google, with `state` + PKCE; mobile adds `codeChallenge` (§3) |
| GET | `/api/auth/google/callback` 🔓 | 302 | web: sets the cookie, back to the web app; mobile: `area://callback?code=…` |
| POST | `/api/auth/google/exchange` 🔓 | 200 | mobile only: `{ code, codeVerifier }` → tokens |
| **connections** |  |  |  |
| GET | `/api/connections` | 200 | one item per connected provider, `needsReauth` included |
| POST | `/api/connections/:provider/start` | 200 | `{ url }`: the client navigates to it (a redirect cannot carry the Bearer) |
| GET | `/api/connections/:provider/callback` 🔓 | 302 | `state` identifies the user; back to the web app |
| DELETE | `/api/connections/:provider` | 204 | revokes at the provider, best effort |
| POST | `/api/connections/telegram/code` | 201 | `{ code, expiresAt }`, 10 min; the client polls `GET /connections` until `telegram` appears |
| **catalogue** |  |  |  |
| GET | `/about.json` 🔓 | 200 | services, actions, reactions, params as JSON Schema, published keys; own `version` field (#83) |
| **workflows** |  |  |  |
| GET | `/api/workflows` | 200 | plain array (§6) |
| POST | `/api/workflows` | 201 | |
| GET | `/api/workflows/:id` | 200 | the current version |
| PUT | `/api/workflows/:id` | 200 | saves a new version |
| PATCH | `/api/workflows/:id` | 200 | `{ enabled }` only |
| DELETE | `/api/workflows/:id` | 204 | |
| GET | `/api/workflows/:id/runs` | 200 | paginated (§6) |
| GET | `/api/workflows/:id/runs/:runId` | 200 | with per-node status |
| **infra** |  |  |  |
| GET | `/api/health` 🔓 | 200 / 503 | SYS-HEALTH; body is terminus's, not §4 |
| GET | `/api/openapi.json` 🔓 | 200 | the committed contract |
| GET | `/api/docs` 🔓 | 200 | Swagger UI |

OAuth return URLs are never sent by clients: `client` is `web` or `mobile`, and the server maps it to a configured URL (`oauth_state.client`, [database.md §3](database.md#3-accounts)).

**Redirect routes never answer with a problem body**, since a browser tab or `area://` cannot show one. On failure they redirect to the same return URL with `?error=<key>`, where the key is the §4 `type` without `/errors/` (`?error=invalid-state`).

## 3. Authentication

**Access token:** JWT, 15 min, `sub` = user id, sent as `Authorization: Bearer`. Web keeps it in memory only; mobile in memory, restored by a refresh at start.

**Refresh token:** opaque, 30 days sliding, rotated on every use ([database.md §3](database.md#single-use-secrets)). Where it travels depends on the channel:

| | Web | Mobile |
| --- | --- | --- |
| Stored in | httpOnly cookie, unreadable by JavaScript | `expo-secure-store` |
| Sent as | the cookie | `{ "refreshToken": "…" }` in the body |
| Returned by login, refresh, Google | `Set-Cookie` only, never the body | the body |
| After a page reload | the app calls `/auth/refresh` once | — |

```
Set-Cookie: refresh_token=<token>; HttpOnly; SameSite=Strict; Path=/api/auth; Max-Age=2592000[; Secure]
```

`Secure` is added when the request came over https (`X-Forwarded-Proto`). Logout answers with the same cookie and `Max-Age=0`.

### The channel comes from `Origin`, never from the request body

Browsers add `Origin` to every POST, and page scripts cannot set or remove it; the mobile app's `fetch` sends none. On `/auth/login`, `/auth/refresh`, `/auth/logout` and `/auth/google/exchange`:

| `Origin` | Channel | Token read from | New token written to |
| --- | --- | --- | --- |
| absent | mobile | body only; a cookie is ignored | body |
| same as the request's own origin (`X-Forwarded-Proto` + `Host`) | web | cookie only; a body token is ignored | `Set-Cookie` only |
| anything else | — | 403 `/errors/forbidden-origin` | — |

There is no flag and no fallback: a request cannot ask for the other channel. `/auth/google/exchange` is mobile only, so it answers 403 to any `Origin`.

**Why:** a script injected into the web page (a compromised dependency, an unescaped field) can call `/auth/refresh`, but the new token lands in a cookie it cannot read. It cannot steal a 30-day session.

**Required test** (`apps/server/test/`), the evidence for the claim above:

| Request | Expected |
| --- | --- |
| `Origin` = own + cookie | 200, `Set-Cookie` present, body has no `refreshToken` |
| `Origin` = own + body token, no cookie | 401 |
| no `Origin` + cookie, no body token | 401 |
| `Origin: http://evil.example` + cookie | 403 |
| no `Origin` + body token | 200, `refreshToken` in the body, no `Set-Cookie` |

**The guarantee rests on:** refresh, login and logout being POST only; one function choosing the channel for all four routes; browsers sending `Origin` on POST (all current ones do, as long as the page is not `no-referrer`, §1). A missing or `null` `Origin` from a browser fails closed: 401 or 403, never a token in the body.

**Limits.** It does not stop a script on the page from acting as the user while the page is open, nor from reading a password as it is typed. On plain-http access other than `localhost` (a LAN demo) the cookie travels unencrypted, and the cross-tab lock below is unavailable.

**Several tabs.** A refresh rotates the cookie, so two tabs refreshing at once would log the second out. The web client runs refreshes one at a time across tabs with `navigator.locks.request('refresh', …)`. `navigator.locks` exists only on https and `localhost`; elsewhere the client falls back to one refresh in flight per tab.

### Google login (OIDC)

- **Web:** `/auth/google?client=web` → Google → callback sets the refresh cookie and redirects to the web app, which calls `/auth/refresh` to get an access token.
- **Mobile:** the app makes a PKCE pair of its own, then `expo-web-browser` opens `/auth/google?client=mobile&codeChallenge=<S256>` → Google → callback redirects to `area://callback?code=<one-time code>` → the app posts `{ code, codeVerifier }` to `/auth/google/exchange` and receives both tokens in the body.
  - Any Android app can register `area://`, so the one-time code alone is not trusted: without the verifier, which never leaves the app, a hijacking app cannot redeem it (RFC 8252 §8.1).
  - The code is single-use and lives 1 min (`login_code`, [database.md §3](database.md#single-use-secrets)); the challenge travels `oauth_state` → `login_code`.
- **`state` is bound to the browser.** `/auth/google` also sets `oauth_state=<state>; HttpOnly; SameSite=Lax; Path=/api/auth/google; Max-Age=600`, and the callback refuses (`?error=invalid-state`) when the cookie and the query `state` differ. Otherwise an attacker could send a victim the callback URL of a flow the attacker started, and log the victim into the attacker's account. `Lax` is required: the callback is a top-level navigation coming from Google.
- The callback is a browser navigation, so it carries no `Origin`: its channel is `oauth_state.client`, fixed when the flow started.
- **Redirect URIs:** one configured per client and sent to Google with the matching `oauth_state.client`:
  - `GOOGLE_REDIRECT_URI_WEB`, through nginx (`http://localhost:8081/api/auth/google/callback`);
  - `GOOGLE_REDIRECT_URI_MOBILE` (`http://localhost:8080/api/auth/google/callback`).
  - Both are registered at Google, and the same value is sent again at the token exchange.
- **Known limit (#44, #80):** Google refuses plain-http redirect URIs on an IP address. On a real phone the flow needs `adb reverse tcp:8080 tcp:8080` so the server is reached as `localhost`.

## 4. Errors: RFC 9457

Every 4xx and 5xx (except `/api/health`) answers `Content-Type: application/problem+json`:

```json
{
  "type": "/errors/email-taken",
  "title": "Email already registered",
  "status": 409
}
```

| Field | Rule |
| --- | --- |
| `type` | The stable error key; clients translate from it. Relative URI `/errors/<kebab-case>`. |
| `title` | English, for developers; the same for every occurrence of a `type`. |
| `status` | Equal to the HTTP status; declared as a literal per response so the generated client can narrow the error union. |
| `detail` | Optional, English, for developers. Never shown to users, never on a 500. |
| `errors` | 400 validation only, see below. |

**Validation (400):** one item per invalid field, with a JSON Pointer into the request body and a code clients translate:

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

`code` is Zod's issue code, or ours for rules Zod does not express; the item carries that issue's parameters (`minimum`, `format`, `reference`…). The builder uses `pointer` to put the error on the right node and field (#73).

**One global exception filter** turns every error into this shape: `nestjs-zod` validation errors, Nest `HttpException`s and anything unexpected. An unexpected error becomes `/errors/internal` (500) with no `detail`; the full error goes to the log only.

**Error types**

| `type` | Status | When |
| --- | --- | --- |
| `/errors/validation` | 400 | invalid body, query or params |
| `/errors/unauthorized` | 401 | missing, expired or invalid access token |
| `/errors/invalid-credentials` | 401 | wrong email or password |
| `/errors/invalid-token` | 401 | refresh token, confirmation token or one-time code unknown, used or expired; wrong `codeVerifier` |
| `/errors/email-not-confirmed` | 403 | login before confirming |
| `/errors/forbidden-origin` | 403 | §3 |
| `/errors/not-found` | 404 | §1 |
| `/errors/email-taken` | 409 | register |
| `/errors/rate-limited` | 429 | §7 |
| `/errors/internal` | 500 | anything unexpected |

Redirect keys (`?error=`, §2): `invalid-state` (unknown, expired or not this browser's), `access-denied` (the user refused at the provider), `email-not-verified` (Google email not verified, no link), `provider-error` (the provider failed).

An endpoint that needs a new `type` adds its row here, and its en/fr messages to `@area/shared`, in the same PR.

## 5. OpenAPI

- `nestjs-zod` + `@nestjs/swagger`; `cleanupOpenApiDoc`; the file is committed as `openapi.json` and CI regenerates the Orval client and fails on any diff ([ADR 0006](../adr/0006-third-party-dependencies.md)).
- **`operationId`** = the controller method name (`operationIdFactory: (_, method) => method`), unique across the API. Name methods for the client: `register`, `listWorkflows`, `getRun`.
- **Tags:** one per server module (`auth`, `connections`, `catalog`, `workflows`, `health`).
- **Every response is declared**, errors included: each route lists the §4 types it can return with a literal `status`; protected routes declare 401, rate-limited routes 429. Redirect routes declare 302 with a `Location` header. `/about.json` is declared too.
- **Security schemes:** `bearer` (HTTP, JWT) on protected routes; `refreshCookie` (API key in cookie `refresh_token`) on refresh and logout.
- To check when #36 lands: Orval types `application/problem+json` responses. If it does not, the responses are declared as `application/json` with the same schema; the wire format stays RFC 9457.

## 6. Lists

Only run history grows without bound, so only `/workflows/:id/runs` is paginated. Other lists (`/workflows`, `/connections`) return a plain array.

```
GET /api/workflows/:id/runs?limit=20&cursor=<opaque>
→ { "items": [ … ], "nextCursor": "<opaque>" | null }
```

- Newest first, ordered by `(created_at, id)` descending; the cursor encodes the last item's pair, so new runs never shift a page.
- `limit` defaults to 20, maximum 100. A malformed cursor is a 400.
- No filtering in the MVP. A filter, when added, is a query parameter named after the field (`?status=failed`).

## 7. Rate limits

`@nestjs/throttler` on the auth controller's POST routes: **10 requests per minute per client IP** (§1). It is a fixed window that expires on its own, so a user is never locked out for longer than a minute.

Exceeding it answers 429 `/errors/rate-limited` with `Retry-After: <seconds>`. Locally every tester shares one IP, so the limit is kept loose. Not graded evidence: SEC-AUTH is not selected (#43).

## 8. Logs

pino redacts, on every request and response log line:

- headers `authorization`, `cookie`, `set-cookie`;
- body fields `password`, `refreshToken`, `token`, `code`, `codeVerifier`;
- query strings: `redact` only masks object paths, not text inside `req.url`, so a custom `req` serializer logs the path without its query (OAuth and OIDC callbacks carry `code` and `state` there).

The W1 end-to-end test (#66) greps the logs for every token it handled (SEC-CRYPTO, SYS-SECRETS).

## 9. Versioning

- No version in the URL. Web and server ship together from the same compose; the defense always uses a freshly built APK, so **an older APK against a newer server is not supported**.
- A field is never removed or renamed without regenerating the client in the same PR.
- `/about.json` carries its own `version`, so a client can detect a catalogue it does not understand (#83).
