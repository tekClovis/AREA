# API architecture

**Status:** accepted · **Issue:** #96 · **Related:** [ADR 0006](../adr/0006-third-party-dependencies.md), [database.md](database.md), [file-architecture.md](file-architecture.md)

The HTTP contract every endpoint follows. A new endpoint, error type or rule is added here in the same PR as its code.

## 1. Basics

- Port **8080**. Every route is under **`/api`**, except `GET /about.json`.
- **Web** calls its own origin; the web container's nginx proxies `/api/` to `api:8080`. No CORS: the server sends no `Access-Control-*` header.
- **Mobile** calls `http://<server address>:8080/api` directly; the address is a user setting.
- `trust proxy` = `TRUSTED_PROXY`, the address compose pins for `web`: only that container's `X-Forwarded-*` is trusted, so `req.ip` is the browser's and a direct caller on 8080 cannot fake its own (§7).

| nginx rule | Why |
| --- | --- |
| `Host $http_host` | keeps the port; `$host` drops it and breaks the `Origin` check (§3) |
| `X-Forwarded-Proto $scheme` | own origin and `Secure` (§3) |
| `X-Forwarded-For $remote_addr`, overwritten, never appended | client IP (§7) |
| never `Referrer-Policy: no-referrer` on the web app | browsers then send `Origin: null` on same-origin POSTs (§3) |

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
| POST | `/api/auth/refresh` 🔓 | 200 | §3; refresh token instead of Bearer |
| POST | `/api/auth/logout` 🔓 | 204 | §3; revokes the refresh token |
| GET | `/api/auth/google?client=web\|mobile` 🔓 | 302 | to Google with `state` + PKCE; mobile adds `codeChallenge` (§3) |
| GET | `/api/auth/google/callback` 🔓 | 302 | §3 |
| POST | `/api/auth/google/exchange` 🔓 | 200 | mobile only: `{ code, codeVerifier }` → tokens (§3) |
| **connections** |  |  |  |
| GET | `/api/connections` | 200 | one item per connected provider, `needsReauth` included |
| POST | `/api/connections/:provider/start` | 200 | `{ url }`: the client navigates to it (a redirect cannot carry the Bearer) |
| GET | `/api/connections/:provider/callback` 🔓 | 302 | `state` identifies the user; back to the web app (connecting is web only in the MVP) |
| DELETE | `/api/connections/:provider` | 204 | revokes at the provider, best effort |
| POST | `/api/connections/telegram/code` | 201 | `{ code, expiresAt }`, 10 min; the client polls `GET /connections` until `telegram` appears |
| **catalogue** |  |  |  |
| GET | `/about.json` 🔓 | 200 | services, actions, reactions, params as JSON Schema, published keys; own `version` (§9) |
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

**Redirect routes (302):**

- Clients never send a return URL: `client` is `web` or `mobile`, and the server maps it to a configured URL (`oauth_state.client`, [database.md §3](database.md#3-accounts)).
- They never answer with a problem body (a browser tab or `area://` cannot show one). On failure they redirect to the same return URL with `?error=<key>` (`?error=invalid-state`), a key from the redirect-key table in §4.

## 3. Authentication

| Token | Format | Lifetime | Kept |
| --- | --- | --- | --- |
| Access | JWT, `sub` = user id, sent as `Authorization: Bearer` | 15 min | in memory only, web and mobile; mobile restores it by a refresh at start |
| Refresh | opaque, rotated on every use ([database.md §3](database.md#single-use-secrets)) | 30 days, sliding | by channel, below |

### Channel: from `Origin`, never from the body

Browsers add `Origin` to every POST and page scripts cannot set or remove it; the mobile app's `fetch` sends none. `/auth/login`, `/auth/refresh`, `/auth/logout` and `/auth/google/exchange` pick the channel with one shared function:

| `Origin` | Channel | Refresh token stored in | Read from | Returned by login, refresh, Google |
| --- | --- | --- | --- | --- |
| absent | mobile | `expo-secure-store` | body `{ "refreshToken": "…" }` only; a cookie is ignored | the body |
| own origin (`X-Forwarded-Proto` + `Host`) | web | httpOnly cookie, unreadable by JavaScript | the cookie only; a body token is ignored | `Set-Cookie` only, never the body |
| anything else | — | — | 403 `/errors/forbidden-origin` | — |

```
Set-Cookie: refresh_token=<token>; HttpOnly; SameSite=Strict; Path=/api/auth; Max-Age=2592000[; Secure]
```

- `Secure` only when the request came over https (`X-Forwarded-Proto`). Logout answers with the same cookie and `Max-Age=0`.
- After a page reload the web app calls `/auth/refresh` once.
- No flag and no fallback: a request cannot ask for the other channel. `/auth/google/exchange` is mobile only, so any `Origin` gets 403.

**Why:** a script injected into the web page (compromised dependency, unescaped field) can call `/auth/refresh`, but the new token lands in a cookie it cannot read, so it cannot steal a 30-day session.

**Required test** (`apps/server/test/`), the evidence for that claim:

| Request | Expected |
| --- | --- |
| `Origin` = own + cookie | 200, `Set-Cookie` present, body has no `refreshToken` |
| `Origin` = own + body token, no cookie | 401 |
| no `Origin` + cookie, no body token | 401 |
| `Origin: http://evil.example` + cookie | 403 |
| no `Origin` + body token | 200, `refreshToken` in the body, no `Set-Cookie` |

**The guarantee rests on:** refresh, login and logout being POST only; one function choosing the channel for all four routes; browsers sending `Origin` on POST (all current ones do, unless the page is `no-referrer`, §1). A missing or `null` `Origin` from a browser fails closed: 401 or 403, never a token in the body.

**Limits:** it does not stop a script on the page from acting as the user while the page is open, nor from reading a password as it is typed. On plain http other than `localhost` (a LAN demo) the cookie travels unencrypted and there is no cross-tab lock (below).

**Several tabs:** a refresh rotates the cookie, so two tabs refreshing at once would log the second out. The web client serialises refreshes across tabs with `navigator.locks.request('refresh', …)`; where `navigator.locks` is missing (not https, not `localhost`) it falls back to one refresh in flight per tab.

### Google login (OIDC)

| Client | Flow |
| --- | --- |
| Web | `/auth/google?client=web` → Google → callback sets the refresh cookie and redirects to the web app → the app calls `/auth/refresh` for an access token |
| Mobile | the app makes its own PKCE pair → `expo-web-browser` opens `/auth/google?client=mobile&codeChallenge=<S256>` → Google → callback redirects to `area://callback?code=<one-time code>` → the app posts `{ code, codeVerifier }` to `/auth/google/exchange` and gets both tokens in the body |

- **Mobile PKCE:** any Android app can register `area://`, so the one-time code alone is not trusted; without the verifier, which never leaves the app, a hijacking app cannot redeem it (RFC 8252 §8.1). The code is single-use and lives 1 min (`login_code`, [database.md §3](database.md#single-use-secrets)); the challenge travels `oauth_state` → `login_code`.
- **`state` is bound to the browser:** `/auth/google` sets `oauth_state=<state>; HttpOnly; SameSite=Lax; Path=/api/auth/google; Max-Age=600`, and the callback refuses (`?error=invalid-state`) when cookie and query `state` differ. Otherwise an attacker could send a victim the callback URL of a flow the attacker started and log them into the attacker's account. `Lax`, because the callback is a top-level navigation from Google.
- **Callback channel:** a navigation carries no `Origin`, so the channel is `oauth_state.client`, fixed when the flow started.
- **Redirect URIs:** one per client, both registered at Google, chosen by `oauth_state.client` and sent again at the token exchange:
  - `GOOGLE_REDIRECT_URI_WEB`, through nginx (`http://localhost:8081/api/auth/google/callback`);
  - `GOOGLE_REDIRECT_URI_MOBILE` (`http://localhost:8080/api/auth/google/callback`).
- **Known limit (#44, #80):** Google refuses plain-http redirect URIs on an IP address, so a real phone needs `adb reverse tcp:8080 tcp:8080` to reach the server as `localhost`.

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
| `type` | Stable error key, relative URI `/errors/<kebab-case>`; clients translate from it. |
| `title` | English, for developers; the same for every occurrence of a `type`. |
| `status` | Equals the HTTP status; declared as a literal per response so the generated client can narrow the error union. |
| `detail` | Optional, English, for developers. Never shown to users, never on a 500. |
| `errors` | 400 validation only: one item per invalid field. |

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

- `pointer`: JSON Pointer into the request body; the builder uses it to put the error on the right node and field (#73).
- `code`: Zod's issue code, or ours for rules Zod does not express; clients translate it. The item carries that issue's parameters (`minimum`, `format`, `reference`…).

**One global exception filter** turns every error into this shape: `nestjs-zod` validation errors, Nest `HttpException`s and anything unexpected. Unexpected → `/errors/internal` (500), no `detail`; the full error goes to the log only.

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

| Redirect key (`?error=`, §2) | When |
| --- | --- |
| `invalid-state` | `state` unknown, expired or not this browser's |
| `access-denied` | the user refused at the provider |
| `email-not-verified` | Google email not verified, no link |
| `provider-error` | the provider failed |

A new `type` = its row here + its en/fr messages in `@area/shared`, in the same PR.

## 5. OpenAPI

- `nestjs-zod` + `@nestjs/swagger`, `cleanupOpenApiDoc`; committed as `openapi.json`; CI regenerates the Orval client and fails on any diff ([ADR 0006](../adr/0006-third-party-dependencies.md)).
- **`operationId`** = the controller method name (`operationIdFactory: (_, method) => method`), unique across the API. Name methods for the client: `register`, `listWorkflows`, `getRun`.
- **Tags:** one per server module (`auth`, `connections`, `catalog`, `workflows`, `health`).
- **Every response is declared**, errors included: each route lists its §4 types with a literal `status`; protected routes declare 401, rate-limited routes 429; redirect routes declare 302 with a `Location` header; `/about.json` too.
- **Security schemes:** `bearer` (HTTP, JWT) on protected routes; `refreshCookie` (API key in cookie `refresh_token`) on refresh and logout.
- To check when #36 lands: does Orval type `application/problem+json` responses? If not, declare them as `application/json` with the same schema; the wire format stays RFC 9457.

## 6. Lists

Only `/workflows/:id/runs` is paginated, since only run history grows without bound. Other lists (`/workflows`, `/connections`) return a plain array.

```
GET /api/workflows/:id/runs?limit=20&cursor=<opaque>
→ { "items": [ … ], "nextCursor": "<opaque>" | null }
```

- Newest first, `(created_at, id)` descending; the cursor encodes the last item's pair, so new runs never shift a page.
- `limit` defaults to 20, max 100. A malformed cursor is a 400.
- No filters in the MVP. A future filter is a query parameter named after the field (`?status=failed`).

## 7. Rate limits

- `@nestjs/throttler` on the auth controller's POST routes: **10 requests per minute per client IP** (§1). Fixed window, so nobody is locked out for more than a minute.
- Over the limit: 429 `/errors/rate-limited` with `Retry-After: <seconds>`.
- 10/min is deliberately generous: locally every tester shares one IP. Not graded evidence: SEC-AUTH is not selected (#43).

## 8. Logs

pino redacts on every request and response log line:

- headers `authorization`, `cookie`, `set-cookie`;
- body fields `password`, `refreshToken`, `token`, `code`, `codeVerifier`;
- query strings: `redact` only masks object paths, not text in `req.url`, so a custom `req` serializer logs the path without its query (OAuth and OIDC callbacks carry `code` and `state` there).

The W1 end-to-end test (#66) greps the logs for every token it handled (SEC-CRYPTO, SYS-SECRETS).

## 9. Versioning

- No version in the URL. Web and server ship together from the same compose; the defense always uses a freshly built APK, so **an older APK against a newer server is not supported**.
- A field is never removed or renamed without regenerating the client in the same PR.
- `/about.json` carries its own `version`, so a client can detect a catalogue it does not understand (#83).
