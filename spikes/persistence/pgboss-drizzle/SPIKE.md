# Spike — pg-boss inside a Drizzle transaction

- **Owner:** Clovis Nédélec
- **Date:** 2026-12-02
- **Issue:** #23, ADR [0006](../../../docs/adr/0006-third-party-dependencies.md) "To prove"

## Result: passed

`docker compose run --rm --build prove` (Postgres 17, pg-boss 12.40.1, drizzle-orm 0.45.4, pg 8.23.1) exits 0:

```
ok - workflow.run queue policy = standard
ok - hook.poll queue policy = exclusive
ok - rollback removes both the hook_event row and the workflow.run job
ok - commit keeps both the hook_event row and the workflow.run job
ok - second hook.poll with the same singletonKey refused while queued (created)
ok - second hook.poll with the same singletonKey refused while running (active)
ok - a different singletonKey is accepted meanwhile
ok - same singletonKey accepted again after the first completed
PASS
```

- pg-boss ships a Drizzle adapter: `boss.send(name, data, { db: fromDrizzle(tx, sql) })`. Inside the transaction the job is visible through `tx` and invisible through pg-boss's own pool, so it rides the same connection.
- The `hook.poll` policy is **`exclusive`** (one job per `singletonKey` across `created`, `retry` and `active`, enforced by a unique index). `stately` fails the condition: with the same test it accepts a second job while the first is `active`.

## For the real repo

- Keep pg-boss in the transaction; the fallback (enqueue after commit + sweeper) is not needed.
- `createQueue('hook.poll', { policy: 'exclusive' })`, `singletonKey = subscription id`; `workflow.run` stays `standard`.
- `send()` returns `null` when refused: treat it as "already queued or running", not as an error.
- [hooks-pg-boss.md](../../../docs/architecture/hooks-pg-boss.md) §2 says the key blocks a second job "while one is still waiting"; with `exclusive` it also blocks while one is running.

## Not covered

- `drizzle-kit` migrations (tables are created with raw DDL).
- pg-boss using our `pg` pool through the `db` constructor option (it opens its own pool from the same `DATABASE_URL`).
- Two concurrent senders racing on the same key (the unique index should settle it; not tested).
- NestJS wiring.
