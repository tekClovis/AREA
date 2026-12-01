# Hooks with pg-boss — how it works

**Status:** proposal (not yet an ADR) · **Related:** [ADR 0001](../adr/0001-backend-typescript-nestjs.md), [ADR 0004](../adr/0004-persistence-postgresql.md)

A hook detects an Action and starts the workflow **with no client open**, and never fires twice for the same occurrence. This page shows the moving parts, then follows one concrete example row by row.

## 1. The pieces

```mermaid
flowchart LR
    subgraph Clients
        W[Web]
        M[Mobile]
    end
    subgraph "Docker Compose"
        API["api<br/>(NestJS main.ts)"]
        WK["worker<br/>(NestJS worker.ts)"]
        DB[("PostgreSQL<br/>schema public: our tables<br/>schema pgboss: job queue")]
    end
    G[(Gmail API)]
    D[(Discord API)]

    W -- HTTP --> API
    M -- HTTP --> API
    API -- "save workflow +<br/>hook_subscription" --> DB
    WK -- "fetch jobs<br/>(SKIP LOCKED)" --> DB
    WK -- "poll(cursor)" --> G
    WK -- "reaction" --> D
```

- **api** only writes configuration (workflows, subscriptions). It never polls.
- **worker** is the same codebase and image with a different entry point. It runs every job. We can start 1..N of them.
- **pg-boss** creates its own schema `pgboss` in the same database. Its jobs are rows there. There is no Redis.

## 2. Three job types

| Queue | Who sends it | When | What the handler does |
| --- | --- | --- | --- |
| `hook.tick` | `boss.schedule('hook.tick', '* * * * *')` | every minute (cron) | Finds due subscriptions and sends one `hook.poll` per subscription |
| `hook.poll` | `hook.tick`, and the api right after a workflow is saved (baseline) | per due subscription, `singletonKey = subscription id` | Calls the service, dedups, creates runs |
| `workflow.run` | `hook.poll` | per new event | Walks the workflow's nodes |

`singletonKey` stops a second `hook.poll` for the same subscription from being queued while one is still waiting. This covers the case where polling takes longer than a minute.

## 3. Our tables

Exact DDL, as Drizzle generates it. `users` and `service_connection` are left out.

```mermaid
erDiagram
    workflow ||--|{ workflow_version : "saved as"
    workflow ||--|| hook_subscription : "watched by"
    service_connection |o--o{ hook_subscription : "authorises"
    hook_subscription ||--o{ hook_event : "detects"
    hook_event |o--o| workflow_run : "starts"
    workflow_version ||--o{ workflow_run : "executed as"
```

### `workflow` + `workflow_version`: what to run

A saved version is never modified. Each save inserts a new version, and a run executes the exact version it was created with, so the history always matches what ran.

```sql
CREATE TABLE workflow (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name             text        NOT NULL,
  enabled          boolean     NOT NULL DEFAULT true,
  current_version  integer     NOT NULL,                 -- the live version
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE workflow_version (
  workflow_id  uuid        NOT NULL REFERENCES workflow(id) ON DELETE CASCADE,
  version      integer     NOT NULL,
  definition   jsonb       NOT NULL,                     -- node graph, validated by Zod on save
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workflow_id, version)                     -- insert only, never updated
);
```

### `hook_subscription`: what to watch

There is one per workflow, derived from its trigger node.

```sql
CREATE TABLE hook_subscription (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id           uuid        NOT NULL UNIQUE      -- 1 trigger per workflow
                                    REFERENCES workflow(id) ON DELETE CASCADE,
  connection_id         uuid        REFERENCES service_connection(id) ON DELETE SET NULL,
                                    -- NULL for actions needing no account (e.g. a timer)
  trigger_type          text        NOT NULL,            -- trigger node type, e.g. 'gmail.new_mail'
  params                jsonb       NOT NULL DEFAULT '{}', -- copy of the trigger node's params
  cursor                jsonb,                           -- NULL = baseline not taken yet
  interval_s            integer     NOT NULL DEFAULT 60 CHECK (interval_s >= 60),
  next_run_at           timestamptz NOT NULL DEFAULT now(),
  enabled               boolean     NOT NULL DEFAULT true,
  last_polled_at        timestamptz,
  last_error            text,                            -- message only, never a token
  consecutive_failures  integer     NOT NULL DEFAULT 0,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX hook_subscription_due_idx ON hook_subscription (next_run_at) WHERE enabled;
```

`trigger_type` is checked on save, because the node registry is code and not a table: exactly one node of kind `trigger` must exist, and its `type` must be registered.

### `hook_event`: what we saw

```sql
CREATE TABLE hook_event (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id  uuid        NOT NULL REFERENCES hook_subscription(id) ON DELETE CASCADE,
  external_id      text        NOT NULL,                 -- provider id: 'msg_8f2', issue number...
  payload          jsonb       NOT NULL,                 -- values published as {{ trigger.* }}
  occurred_at      timestamptz,
  received_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hook_event_dedup UNIQUE (subscription_id, external_id)
);
```

### `workflow_run`: what we did

```sql
CREATE TABLE workflow_run (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id       uuid        NOT NULL,
  workflow_version  integer     NOT NULL,
  hook_event_id     uuid        UNIQUE REFERENCES hook_event(id) ON DELETE SET NULL,
                                -- NULL for a manual "Test" run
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
```

Two constraints carry the "never twice" guarantee:

- `hook_event_dedup UNIQUE (subscription_id, external_id)`: the same mail cannot be stored twice.
- `UNIQUE (hook_event_id)` on `workflow_run`: one event cannot start two runs.

**Still open:**

- **`node_run`**, a table of per-node results (`run_id, node_id, status, output, error, started_at, finished_at`). It would let a retried run resume from the first unfinished node.
- **A retention policy** for `hook_event.payload`, which may contain personal data.
- **A rule for `consecutive_failures`**, e.g. disable the subscription after N failed polls.

### Saving a workflow

One transaction for `POST` / `PUT /workflows`:

1. Validate the definition: Zod, structure, references.
2. `INSERT workflow_version (id, n, definition)` and set `workflow.current_version = n`.
3. Upsert `hook_subscription` from the trigger node. If `trigger_type` or `params` changed, set `cursor = NULL` so a new baseline is taken.
4. **Baseline right away:** after commit, the api calls `boss.send('hook.poll', { subscriptionId }, { singletonKey })`. A worker takes the baseline within about a second, instead of waiting up to a minute for the next tick. Any mail that arrives after Save then counts.

Enabling, disabling or deleting a workflow only changes `hook_subscription.enabled` or deletes the row. The next tick does not find it, so there is no job to cancel.

## 4. One cycle, end to end

```mermaid
sequenceDiagram
    autonumber
    participant Cron as pg-boss cron
    participant WK as worker
    participant DB as PostgreSQL
    participant G as Gmail API
    participant D as Discord API

    Cron->>DB: insert job hook.tick (every minute)
    WK->>DB: fetch hook.tick (FOR UPDATE SKIP LOCKED)
    WK->>DB: SELECT hook_subscription WHERE enabled AND next_run_at <= now()
    WK->>DB: send hook.poll {subscriptionId} (singletonKey)
    WK->>DB: complete hook.tick

    WK->>DB: fetch hook.poll (SKIP LOCKED)
    WK->>DB: load + decrypt service_connection token
    WK->>G: list messages after cursor
    G-->>WK: [msg_8f2, msg_8f3]
    rect rgba(127,127,127,0.12)
    note over WK,DB: one transaction
    WK->>DB: INSERT hook_event ... ON CONFLICT DO NOTHING RETURNING id
    WK->>DB: INSERT workflow_run (status = queued) for each new event
    WK->>DB: send workflow.run {runId} (same transaction)
    WK->>DB: UPDATE hook_subscription SET cursor, next_run_at
    end
    WK->>DB: complete hook.poll

    WK->>DB: fetch workflow.run (SKIP LOCKED)
    WK->>WK: trigger → condition → reactions
    WK->>D: send message
    WK->>DB: UPDATE workflow_run SET status = succeeded
    WK->>DB: complete workflow.run
```

The grey block is a single transaction. If anything inside it fails, the events, the runs, the jobs and the cursor all roll back together. The next poll then sees the same mails again and retries cleanly. This is the main reason the queue lives in the database: with Redis, step 12 would sit outside the transaction.

> To check in a spike: pg-boss `send()` can join our transaction through its `db` option, backed by our Drizzle connection.

## 5. Worked example

**Alice's workflow "Invoices":** *new Gmail mail* → *if subject contains "invoice"* → *post to Discord #compta* + *save attachment to Drive*.

### t0 = 10:00:00: Alice saves the workflow (api)

`workflow` = `wf_inv`, `current_version = 1`. `workflow_version` = (`wf_inv`, 1, definition).

`hook_subscription`

| id | workflow_id | trigger_type | cursor | interval_s | next_run_at | enabled |
| --- | --- | --- | --- | --- | --- | --- |
| `sub_A` | `wf_inv` | `gmail.new_mail` | `null` | 60 | 10:00:00 | true |

After commit, the api sends `hook.poll { subscriptionId: "sub_A" }`.

### t1 = 10:00:01: first poll = baseline (worker)

`cursor` is `null`, so this is the first poll. The worker reads Gmail's current `historyId`, stores it, and **fires nothing**. Otherwise Alice's 3,000 old mails would each start a run.

| id | cursor | next_run_at |
| --- | --- | --- |
| `sub_A` | `{"historyId": "1200"}` | 10:01:01 |

`hook_event`: *(empty)* · `workflow_run`: *(empty)*

### t2 = 10:02: two new mails arrive (tick at 10:02)

Gmail returns `msg_8f2` ("Invoice #42") and `msg_8f3` ("Lunch?").

`hook_event`

| id | subscription_id | external_id | payload (excerpt) |
| --- | --- | --- | --- |
| `ev_1` | `sub_A` | `msg_8f2` | `{"subject": "Invoice #42", ...}` |
| `ev_2` | `sub_A` | `msg_8f3` | `{"subject": "Lunch?", ...}` |

`workflow_run`

| id | workflow_id | workflow_version | hook_event_id | status |
| --- | --- | --- | --- | --- |
| `run_1` | `wf_inv` | 1 | `ev_1` | queued |
| `run_2` | `wf_inv` | 1 | `ev_2` | queued |

`pgboss.job` (pg-boss's table, columns simplified)

| id | name | data | state | retry_count |
| --- | --- | --- | --- | --- |
| `j_10` | `hook.poll` | `{"subscriptionId": "sub_A"}` | completed | 0 |
| `j_11` | `workflow.run` | `{"runId": "run_1"}` | created | 0 |
| `j_12` | `workflow.run` | `{"runId": "run_2"}` | created | 0 |

`hook_subscription.cursor` → `{"historyId": "1207"}`, `next_run_at` → 10:03:00.

### t3: runs execute

The `workflow.run` handler loads `workflow_version (wf_inv, 1)`, never "the current one". An edit saved while a run is queued does not change that run.

- `run_1`: the condition is true, so Discord is posted and the file is saved to Drive. `status = succeeded`.
- `run_2`: the condition is false, so the branch ends. `status = succeeded` (skipped reactions are recorded on the run).

### t4 = 10:03: Gmail returns `msg_8f3` again (it overlaps)

```sql
INSERT INTO hook_event (subscription_id, external_id, payload)
VALUES ('sub_A', 'msg_8f3', '...')
ON CONFLICT (subscription_id, external_id) DO NOTHING
RETURNING id;   -- returns 0 rows → no workflow_run, no job
```

Nothing fires. That is the subject's rule ("not treated as a new event indefinitely") enforced by a constraint, not by code.

## 6. Two workers, no double processing

```mermaid
sequenceDiagram
    participant A as worker A
    participant DB as pgboss.job
    participant B as worker B
    Note over DB: j_11, j_12 state = created
    A->>DB: fetch workflow.run LIMIT 1 FOR UPDATE SKIP LOCKED
    DB-->>A: j_11 (now active)
    B->>DB: fetch workflow.run LIMIT 1 FOR UPDATE SKIP LOCKED
    Note over DB: j_11 locked → skipped
    DB-->>B: j_12 (now active)
    A->>DB: complete j_11
    B->>DB: complete j_12
```

## 7. Job lifecycle and failures

```mermaid
stateDiagram-v2
    [*] --> created: send()
    created --> active: worker fetch (SKIP LOCKED)
    active --> completed: handler resolves
    active --> retry: handler throws, retries left
    retry --> active: after backoff
    active --> failed: handler throws, no retries left
    active --> retry: worker crashes, job expires
    completed --> [*]
    failed --> [*]
```

| Failure | What happens |
| --- | --- |
| Gmail is down during `hook.poll` | The handler throws and the job retries with backoff. The cursor was not moved, so no mail is lost. |
| Token expired | Refresh with `refresh_token`, re-encrypt, save. If the refresh fails, disable the subscription and mark the connection "needs re-auth" for the clients. |
| Worker killed mid-job | The job stays `active` until its expiry, then goes back to `retry` and another worker takes it. |
| Discord down during `workflow.run` | Retrying re-runs the nodes, so a reaction already done could happen twice. **Rule:** record each node's result and resume from the first unfinished node (to decide and document). |
| Database down | Everything stops. The health check reports `database: down`, and `hook runner: down` because the worker heartbeat is stale (SYS-HEALTH). |

## 8. Why pg-boss and not the alternatives

| Option | Verdict |
| --- | --- |
| **pg-boss** | `SKIP LOCKED`, retries, backoff, cron and expiry built in, with no new container. Enqueues in the same transaction as our data. |
| BullMQ + Redis | Mature and the NestJS default, but adds a container to back up and health-check, and enqueueing falls outside our database transaction. |
| Hand-rolled SQL loop | Same mechanism, but we would rewrite retries, backoff, expiry and cron ourselves. |

**Limit we accept:** a database queue handles hundreds to a few thousand jobs per second, and we expect a few per minute. Latency is polling-based (about 1 s), which is fine for a 60 s hook interval.
