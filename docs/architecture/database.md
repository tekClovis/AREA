# Database architecture

**Status:** accepted · **Issue:** #91 · **Related:** [ADR 0004](../adr/0004-persistence-postgresql.md), [hooks-pg-boss.md](hooks-pg-boss.md)

Every table we own, with keys, constraints, indexes and delete rules. A new table or column is added here in the same PR as its migration.

## 1. Model

```mermaid
erDiagram
    users ||--o{ email_confirmation : "confirms with"
    users ||--o{ refresh_token : "holds"
    users ||--o{ user_identity : "logs in with"
    users |o--o{ oauth_state : "starts"
    users ||--o| telegram_link_code : "links with"
    users ||--o{ login_code : "exchanges"
    users ||--o{ service_connection : "connects"
    users ||--o{ workflow : "owns"
    workflow ||--|{ workflow_version : "saved as"
    workflow ||--|| hook_subscription : "watched by"
    hook_subscription ||--o{ hook_event : "detects"
    hook_event |o--o| workflow_run : "starts"
    workflow_version ||--o{ workflow_run : "executed as"
    workflow_run ||--o{ node_run : "made of"
```

Not in the diagram: `service_poller` and `worker_heartbeat` (no foreign key, §5), and the link from a hook to its `service_connection`, which is a lookup by `(user_id, provider)`, not a foreign key. pg-boss owns the `pgboss` schema; we never write to it with SQL.

## 2. Conventions

- snake_case, singular names (`users` because `user` is reserved).
- Primary keys are `uuid DEFAULT gen_random_uuid()`, unless a natural key exists.
- Times are `timestamptz`; mutable rows have `created_at` and `updated_at` (Drizzle `$onUpdate`).
- Closed value sets use `text` + `CHECK`. Values that grow with the code (providers, node types) have no `CHECK`: the code registry validates them, so a new service needs no migration.
- Every foreign-key column leads an index.
- **Deleting a user deletes everything they own** (`ON DELETE CASCADE` from `users`); provider tokens are revoked first.
- **No language is stored.** Clients translate their screens and the API returns error `code`s. The confirmation mail uses the request's `Accept-Language`; bot replies use Telegram's `language_code`.

## 3. Accounts

The email is the login identifier (no username column).

```sql
CREATE TABLE users (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  email              text        NOT NULL,
  password_hash      text,                       -- Argon2id; NULL = Google-only account
  email_verified_at  timestamptz,                -- NULL = login refused
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_key ON users (lower(email));
```

### Single-use secrets

`email_confirmation`, `refresh_token`, `oauth_state`, `telegram_link_code` and `login_code`:

- only the SHA-256 of the secret is stored;
- using it deletes the row in the same statement, so it works once:
  `DELETE FROM email_confirmation WHERE token_hash = $1 AND expires_at > now() RETURNING user_id;`
  (confirm also checks the password hash in the same statement: `DELETE … USING users u … AND u.password_hash = $seen …`)
- unused rows are removed by `db.purge` (§7).

**Refresh tokens:** a refresh deletes the presented token and inserts its successor, valid 30 more days (sliding). Logout deletes the token. Clients run one refresh at a time: on web the token is an httpOnly cookie shared by all tabs, which take turns with `navigator.locks` ([api.md](api.md) §3).

**OAuth return URL:** the client sends `web` or `mobile`, never a URL; the server maps it to one of two configured URLs, so an open redirect is impossible.

```sql
CREATE TABLE email_confirmation (
  token_hash  bytea       PRIMARY KEY,
  user_id     uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL               -- 24 h
);
CREATE INDEX email_confirmation_user_idx ON email_confirmation (user_id);

CREATE TABLE refresh_token (
  token_hash  bytea       PRIMARY KEY,
  user_id     uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL,              -- 30 days
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refresh_token_user_idx ON refresh_token (user_id);

CREATE TABLE oauth_state (                       -- one row per redirect: Google login or link, service connect
  state_hash     bytea       PRIMARY KEY,
  user_id        uuid        REFERENCES users(id) ON DELETE CASCADE,
  purpose        text        NOT NULL CHECK (purpose IN ('login', 'connect', 'link')),
  provider       text        NOT NULL,
  client         text        NOT NULL CHECK (client IN ('web', 'mobile')),
  code_verifier  text        NOT NULL,           -- PKCE, server ↔ provider
  app_code_challenge text,                       -- PKCE S256, mobile app ↔ server; mobile login only
  expires_at     timestamptz NOT NULL,           -- 10 min
  CHECK ((purpose = 'login') = (user_id IS NULL)),
  CHECK ((purpose = 'login' AND client = 'mobile') = (app_code_challenge IS NOT NULL))
);
CREATE INDEX oauth_state_user_idx ON oauth_state (user_id);

CREATE TABLE telegram_link_code (
  code_hash   bytea       PRIMARY KEY,
  user_id     uuid        NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,  -- one live code per user
  expires_at  timestamptz NOT NULL               -- 10 min
);

CREATE TABLE login_code (                        -- mobile Google login: area://callback carries this, never tokens
  code_hash   bytea       PRIMARY KEY,
  user_id     uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_challenge text      NOT NULL,              -- from oauth_state.app_code_challenge; /exchange needs the verifier
  expires_at  timestamptz NOT NULL               -- 1 min
);
CREATE INDEX login_code_user_idx ON login_code (user_id);
```

### `user_identity`: Google login

```sql
CREATE TABLE user_identity (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider    text        NOT NULL,              -- 'google'
  subject     text        NOT NULL,              -- OIDC `sub`, never the email
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, subject),
  UNIQUE (user_id, provider)
);
```

**Linking rule** (#44), on a Google callback:

1. `(provider, sub)` known → log in as that user.
2. Else, `email_verified = false` → refuse with `?error=email-not-verified` (api.md §4): no user created, none linked.
3. Else, the email matches a user → link and log in. If that account was **unconfirmed**, the same transaction confirms it, sets `password_hash = NULL` and deletes its `email_confirmation` rows, so someone who pre-registered the address keeps no working password. The account is then Google-only.
4. Else → create a Google-only, confirmed user and its identity.

Matching is on `sub`, so an email change at Google keeps the link.

**Link rule**, on a callback whose `oauth_state.purpose = 'link'` (started from settings by a signed-in user, web only): no email match, no `email_verified` check, `users` untouched.

1. `(provider, sub)` linked to this user → success (idempotent).
2. `(provider, sub)` linked to another user, or this user already has another Google identity → `?error=google-already-linked`.
3. Else → insert the identity.

Unlink is refused while the user has no password: Google is then the only way in.

## 4. Service connections

One per provider per user; reconnecting updates the row in place.

```sql
CREATE TABLE service_connection (
  id                   uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider             text        NOT NULL,     -- 'github', 'gmail', 'todoist', 'telegram'
  external_account_id  text,                     -- Telegram chat_id only
  access_token_enc     bytea,                    -- AES-256-GCM; NULL for Telegram
  refresh_token_enc    bytea,                    -- NULL if the provider has none
  access_expires_at    timestamptz,
  needs_reauth         boolean     NOT NULL DEFAULT false,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, provider)
);
CREATE INDEX service_connection_telegram_idx ON service_connection (external_account_id)
  WHERE provider = 'telegram';                   -- the bot poller routes by chat_id
```

**Lifecycle**

| Event | Effect |
| --- | --- |
| Connect / reconnect | Upsert on `(user_id, provider)`; `needs_reauth = false` |
| Access token expires in < 60 s | Refresh first, store the new tokens |
| Refresh refused (`invalid_grant`) | `needs_reauth = true`; clients show "reconnect" |
| Disconnect / account deletion | Revoke at the provider (best effort), delete the row |

None of these touches `workflow.enabled`, the user's toggle: the tick just skips hooks whose connection is missing or `needs_reauth` (§5).

**Encryption and key rotation** (SEC-CRYPTO, #45). Each `_enc` value holds key id, IV, ciphertext and GCM tag, so a changed byte is refused and rotation needs no migration:

1. Add the new key to the env and make it current. New writes use it; old values decrypt with the key their id names.
2. Run `crypto:reencrypt` to rewrite values still on the old key (GitHub and Todoist tokens are never refreshed, so they would never move).
3. Delete the old key 7 days later, once no kept backup (§8) uses it.

## 5. Workflows, hooks and runs

Usage and a worked example: [hooks-pg-boss.md](hooks-pg-boss.md).

### `workflow` + `workflow_version`

A version is insert-only; a run executes the version it was created with, so history matches what ran.

```sql
CREATE TABLE workflow (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name             text        NOT NULL,
  enabled          boolean     NOT NULL DEFAULT true,   -- the user's toggle; the only one
  current_version  integer     NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX workflow_user_idx ON workflow (user_id);

CREATE TABLE workflow_version (
  workflow_id  uuid        NOT NULL REFERENCES workflow(id) ON DELETE CASCADE,
  version      integer     NOT NULL,
  definition   jsonb       NOT NULL,             -- node graph, validated by Zod on save
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workflow_id, version)
);
```

### `hook_subscription`: what to watch

One per workflow, from its trigger node (exactly one, of a registered type, checked on save).

```sql
CREATE TABLE hook_subscription (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id   uuid        NOT NULL UNIQUE REFERENCES workflow(id) ON DELETE CASCADE,
  provider      text,                            -- account needed; NULL = none (timer)
  trigger_type  text        NOT NULL,            -- e.g. 'gmail.new_mail'
  params        jsonb       NOT NULL DEFAULT '{}',
  cursor        jsonb,                           -- NULL = baseline not taken yet
  next_run_at   timestamptz NOT NULL DEFAULT now(),  -- + 60 s after each poll
  last_error    text,                            -- never a token; cleared on success
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hook_subscription_due_idx ON hook_subscription (next_run_at);
```

Which hooks the tick polls is derived, never stored, so it cannot disagree with the workflow or the connection:

```sql
SELECT s.id FROM hook_subscription s
JOIN workflow w ON w.id = s.workflow_id
LEFT JOIN service_connection c ON c.user_id = w.user_id AND c.provider = s.provider
WHERE s.next_run_at <= now() AND w.enabled
  AND s.provider IS DISTINCT FROM 'telegram'     -- handled by telegram.poll
  AND (s.provider IS NULL OR (c.id IS NOT NULL AND NOT c.needs_reauth));
```

Cursor rules:

- **A changed trigger is a new row.** If a save changes `trigger_type` or `params`, the subscription is deleted and re-inserted (new id, `cursor = NULL`). A poll still running on the old id fails on the foreign key and its retry finds nothing; the new id has its own `singletonKey`. Old events cascade; their runs keep `hook_event_id = NULL`.
- **"New X" = created after the baseline.** `*.new_*` triggers emit only items created after the baseline time in their cursor (GitHub's `since` filters on *update* time, so an old issue with a new comment would fire otherwise).

### `service_poller`

Telegram has one update stream for the whole bot, so its offset lives here, read and written only by the `telegram.poll` job ([hooks-pg-boss.md](hooks-pg-boss.md) §2).

```sql
CREATE TABLE service_poller (
  provider    text        PRIMARY KEY,           -- 'telegram'
  cursor      jsonb       NOT NULL,              -- {"offset": 123456}
  updated_at  timestamptz NOT NULL DEFAULT now()
);
```

### `worker_heartbeat`

One row, written every minute by the worker's `worker.heartbeat` job and read by the health check ([hooks-pg-boss.md §7.1](hooks-pg-boss.md#71-worker-heartbeat-sys-health)).

```sql
CREATE TABLE worker_heartbeat (
  id       smallint    PRIMARY KEY DEFAULT 1 CHECK (id = 1),  -- a single row
  beat_at  timestamptz NOT NULL
);
```

### `hook_event`, `workflow_run`, `node_run`: what we saw and did

```sql
CREATE TABLE hook_event (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id  uuid        NOT NULL REFERENCES hook_subscription(id) ON DELETE CASCADE,
  external_id      text        NOT NULL,         -- provider id of the item
  payload          jsonb       NOT NULL,         -- published as {{ trigger.* }}
  received_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hook_event_dedup UNIQUE (subscription_id, external_id)
);

CREATE TABLE workflow_run (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id       uuid        NOT NULL,
  workflow_version  integer     NOT NULL,
  hook_event_id     uuid        UNIQUE REFERENCES hook_event(id) ON DELETE SET NULL,  -- NULL = manual test run or trigger node change
  status            text        NOT NULL DEFAULT 'queued'
                                CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
  error             text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  started_at        timestamptz,
  finished_at       timestamptz,
  FOREIGN KEY (workflow_id, workflow_version)
    REFERENCES workflow_version (workflow_id, version) ON DELETE CASCADE
);
CREATE INDEX workflow_run_history_idx ON workflow_run (workflow_id, created_at DESC);

CREATE TABLE node_run (
  run_id       uuid        NOT NULL REFERENCES workflow_run(id) ON DELETE CASCADE,
  node_id      text        NOT NULL,             -- id inside the version's definition
  status       text        NOT NULL DEFAULT 'running'
                           CHECK (status IN ('running', 'succeeded', 'failed', 'skipped')),
  output       jsonb,                            -- the node's published keys
  error        text,
  started_at   timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz,
  PRIMARY KEY (run_id, node_id)
);
```

**"Never twice"** rests on three constraints:

- `hook_event_dedup`: an item is stored once.
- `UNIQUE (hook_event_id)`: an event starts one run.
- `PRIMARY KEY (run_id, node_id)` (**resume rule**): a retried run skips nodes already `succeeded` or `skipped` and reloads their `output`. A node left `running` by a crash, or `failed` with a transient error, runs again; the retry upserts its row back to `running` (at-least-once, [ADR 0007](../adr/0007-workflow-engine.md#failures)). Branches not taken are stored as `skipped`.

## 6. Secret and personal columns

| Columns | Protection |
| --- | --- |
| `users.password_hash` | Argon2id |
| `*.token_hash`, `state_hash`, `code_hash` | SHA-256 only; deleted on use or expiry |
| `oauth_state.code_verifier` | lives 10 min |
| `service_connection.*_token_enc` | AES-256-GCM, key from env |
| `users.email`, `user_identity.subject`, `external_account_id` | personal; deleted with the user |
| `hook_event.payload`, `node_run.output` | provider data (mails, issues, chats); deleted with the workflow or user |
| `*.error`, `last_error` | may quote provider data; never a token or stack trace |
| `workflow_version.definition`, `hook_subscription.params` | user content; deleted with the workflow |

None is ever logged (pino `redact`, #34). Events and runs live as long as their workflow: time-based retention is SEC-GDPR, not selected.

## 7. Cleanup: `db.purge`

Daily pg-boss cron (03:00): `DELETE … WHERE expires_at < now()` on the five single-use tables. Housekeeping only; every lookup already filters on `expires_at`.

## 8. Backup and restore (SYS-BACKUP)

A `postgres:17` container runs `pg_dump -Fc` **hourly** into `./backups/` (outside the database container), keeping **7 days** of dumps. **Worst-case loss: 1 hour.**

- The dump covers `public`, `pgboss` and `drizzle`, so data, queued jobs and migration history match.
- It holds only ciphertext; the key is in the env, never in the dump.

**`restore.sh`:** stop `worker` → `pg_restore --clean` → optionally `UPDATE workflow SET enabled = false` → start `worker`.

**Accepted consequences:**

- Events received after the dump are detected again and their workflows **run again**, unless workflows were disabled at step 3. Jobs queued in the dump also run.
- Connections changed since the dump may need a reconnect (`needs_reauth`).
- Refresh tokens deleted since the dump come back; after a security incident, delete all `refresh_token` rows.

## 9. Migrations

- Source: Drizzle schema in `apps/server/src/db/schema/`; `drizzle-kit generate` writes SQL to `apps/server/drizzle/`, committed in the same PR.
- An applied migration is never edited; a fix is a new migration.
- The api runs `migrate()` at startup; the worker never migrates and waits for the api (`depends_on`).
- A `NOT NULL` column added to a filled table has a `DEFAULT` or a backfill.
- `schemaFilter: ['public']`; pg-boss manages `pgboss` itself.
- CI runs every migration against an empty Postgres 17 (testcontainers).
