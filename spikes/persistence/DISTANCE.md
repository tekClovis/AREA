# Persistence — distance travelled

## Definition of "distance travelled" and why

getting up a database setting up with docker, a migration tool and running a simple migration, then inserting and reading back one row via the `DATABASE_URL` env variable.

## Comparison

| Technology | Timebox | Distance | Notes |
| --- | --- | --- | --- |
| PostgreSQL | 60 min | Target reached: Compose DB + dbmate migration + insert/read-back via `DATABASE_URL` | PostgreSQL has a mature ecosystem who's widely used in production. and supported by a lot of migrations tools. |
| MySQL | 50 min | MySQL 8.4 via `docker compose up` with healthcheck; schema (foreign keys, unique dedup, JSON config) and `demo.sql` (transaction, upsert, `SKIP LOCKED`, JSON query) written; not run yet | Docker was not available, so nothing was tested against a real container. See `mysql/SPIKE.md` |
| MongoDB | 60 min | Target reached in 2 min 6 s: Compose DB (MongoDB 8.3.17) + `migrate-mongo` migration (`$jsonSchema` validator + unique index) + insert/read-back via `DATABASE_URL` | Longest command: `mongo:8` pull (11.5 s, 1.16 GB). No foreign keys, and multi-document transactions need a replica set. See `mongodb/SPIKE.md` |
