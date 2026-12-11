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

## 2. Six job types

| Queue | Who sends it | When | What the handler does |
| --- | --- | --- | --- |
| `hook.tick` | `boss.schedule('hook.tick', '* * * * *')` | every minute (cron) | Finds due subscriptions and sends one `hook.poll` per subscription |
| `hook.poll` | `hook.tick`, and the api right after a workflow is saved (baseline) | per due subscription, `singletonKey = subscription id` | Calls the service, dedups, creates runs |
| `telegram.poll` | `boss.schedule('telegram.poll', '* * * * *')` | every minute (cron), `singletonKey = 'telegram'` | Long-polls `getUpdates` from `service_poller.cursor`; handles `/start <code>` links and routes messages by `chat_id`. Events, runs, link-code deletes and the new offset are written in one transaction. |
| `workflow.run` | `hook.poll`, `telegram.poll` | per new event | Walks the workflow's nodes |
| `worker.heartbeat` | `boss.schedule('worker.heartbeat', '* * * * *')`, by the worker on start | every minute (cron), `exclusive`, no retry | Upserts `worker_heartbeat.beat_at = now()` ([§7.1](#71-worker-heartbeat-sys-health)) |
| `mail.send_confirmation` | api: register (in its transaction) and resend | per request, `singletonKey` = user id (random when no user), `exclusive`, 5 retries with backoff; register and resend share one mail per user per 60 s slot | Replaces the user's `email_confirmation` row, mails the link ([ADR 0008](../adr/0008-transactional-email.md)) |

`hook.poll` and `telegram.poll` use the **`exclusive`** queue policy: a second job with the same `singletonKey` is refused while one is queued **or running** (proven in [spike #23](../../spikes/persistence/pgboss-drizzle/SPIKE.md)). This covers a poll that takes longer than a minute, and for Telegram it matters more: concurrent `getUpdates` calls get a `409`.

## 3. Our tables

`workflow` + `workflow_version` (what to run), `hook_subscription` (what to watch), `hook_event` (what we saw), `workflow_run` + `node_run` (what we did). The diagram, DDL, the tick's selection query and the "never twice" constraints are in [database.md](database.md) §1 and §5.

**No auto-disable (#26):** a failing poll is retried by pg-boss and its message kept in `last_error` for the clients; an auth failure goes through `needs_reauth`. Nothing disables a workflow but its user.

### Saving a workflow

One transaction for `POST` / `PUT /workflows`:

1. Validate the definition: Zod, structure, references.
2. `INSERT workflow_version (id, n, definition)` and set `workflow.current_version = n`.
3. If the trigger changed (`trigger_type` or `params`), delete the `hook_subscription` and insert a new one with `cursor = NULL`; otherwise leave it ([database.md](database.md) §5 explains why a new row and not an update).
4. **Baseline right away:** after commit, the api calls `boss.send('hook.poll', { subscriptionId }, { singletonKey })`. A worker takes the baseline within about a second, instead of waiting up to a minute for the next tick. Any mail that arrives after Save then counts.

Enabling or disabling a workflow only changes `workflow.enabled`; deleting it deletes the row. The next tick does not select it, so there is no job to cancel.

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
    WK->>DB: SELECT due hooks (database.md §5)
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

`send()` joins our transaction through pg-boss's Drizzle adapter: `boss.send(name, data, { db: fromDrizzle(tx, sql) })`, verified in [spike #23](../../spikes/persistence/pgboss-drizzle/SPIKE.md).

## 5. Worked example

**Alice's workflow "Invoices":** *new Gmail mail* → *if subject contains "invoice"* → *post to Discord #compta* + *save attachment to Drive*.

### t0 = 10:00:00: Alice saves the workflow (api)

`workflow` = `wf_inv`, `current_version = 1`. `workflow_version` = (`wf_inv`, 1, definition).

`hook_subscription`

| id | workflow_id | provider | trigger_type | cursor | next_run_at |
| --- | --- | --- | --- | --- | --- |
| `sub_A` | `wf_inv` | `gmail` | `gmail.new_mail` | `null` | 10:00:00 |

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
| Token expired | Refresh with `refresh_token`, re-encrypt, save. If the refresh fails, set `needs_reauth`; the tick skips its hooks until the user reconnects ([database.md](database.md) §4). |
| Worker killed mid-job | The job stays `active` until its expiry, then goes back to `retry` and another worker takes it. |
| Discord down during `workflow.run` | The job retries. Nodes already `succeeded` in `node_run` are not run again; only the node that was mid-flight can happen twice ([database.md](database.md) §5, [ADR 0007](../adr/0007-workflow-engine.md#failures)). |
| Database down | Everything stops. The health check reports `database: down`, and `hook runner: down` because the worker heartbeat is stale ([§7.1](#71-worker-heartbeat-sys-health)). |

### 7.1 Worker heartbeat (SYS-HEALTH)

The api cannot see the worker, so a dead worker would be silent. The heartbeat is itself a pg-boss job: it proves a worker **processes jobs**, not just that its process is alive.

- **Write:** the `worker.heartbeat` handler upserts the single `worker_heartbeat` row with `beat_at = now()` (database clock, never the container's).
- **Read (#39):** no row, or `now() - beat_at` > **3 min** (two missed beats) → `hook runner: down`.
- **1..N workers:** one shared row; "up" = at least one worker runs jobs. `exclusive` + no retry, so a down period leaves no backlog.
- A provider failing is not a worker outage: it shows in `last_error` / `needs_reauth`.

## 8. Why pg-boss and not the alternatives

The comparison (pg-boss vs BullMQ + Redis) and the accepted limits are in [ADR 0006](../adr/0006-third-party-dependencies.md) §"Job queue". Also rejected here: a hand-rolled SQL loop, the same mechanism but with retries, backoff, expiry and cron to rewrite ourselves.
