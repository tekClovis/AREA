# 4. Use PostgreSQL 17 for persistence

**Date:** 2026-11-29

## Context

AREA stores users, linked identities, per-service tokens, workflows with varied node configs, and hook events that must be deduplicated. The backend is NestJS ([0001](0001-backend-typescript-nestjs.md)). Spike target: Docker DB, one migration, and a row inserted and read back via `DATABASE_URL`.

## Options

| Option | Matrix | Spike |
| --- | --- | --- |
| MongoDB | **42** | Target in 2 min; validator and unique index proven; no FKs |
| PostgreSQL | 41 | Target reached (dbmate) |
| MySQL | 26 | Written, **never run** |

## Decision

**PostgreSQL.** The 1-point gap to MongoDB is noise:

- It wins the **only weight-3 criterion**, driver / ORM / migrations for NestJS: 5 vs 4.
- The data is **relational**: users → tokens → workflows → events.

## Consequences

- **+** Typed queries and migrations come from the backend toolchain. `SKIP LOCKED` enables job claiming for [0001](0001-backend-typescript-nestjs.md).
- **−** Less flexible than documents for node configs (4 vs 5). → `JSONB` columns.
- **−** Planned, not proven: FKs, the dedup constraint, Prisma / TypeORM migrations, and credentials from `.env`.
- **−** No security criterion is scored yet, for example encryption at rest.

## Evidence

[Spikes](../../spikes/persistence/) · [MATRIX](../../spikes/persistence/MATRIX.md) · [DISTANCE](../../spikes/persistence/DISTANCE.md)
