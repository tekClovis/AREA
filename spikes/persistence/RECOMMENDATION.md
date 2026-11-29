# Persistence — recommendation

## Chosen technology

**PostgreSQL 17**: 41, vs MongoDB 42 and MySQL 26. A 1-point gap is noise. PostgreSQL wins the only weight-3 criterion, and AREA's data (users, per-service tokens, workflows, hook events) is relational.

## The two criteria that drove the decision

- **Driver / ORM / migrations for NestJS (w3): 5 vs 4 vs 4.** It is the first-class target of Prisma, Drizzle and TypeORM, so we get typed queries and migrations from the backend's own toolchain.
- **Launch with Docker (w2): 5, spike target reached.** `docker compose run --rm --build app` starts Postgres 17, runs a dbmate migration, and writes and reads back a row through `DATABASE_URL`.

## Trade-off knowingly accepted and how we survive it

Node configs and payloads are less flexible than documents (4 vs 5), and the spike's fluency score was lower (4 vs 5). Mitigation: keep node parameters and payloads in `JSONB` columns. Replace dbmate with Prisma or TypeORM migrations. Write the real schema with foreign keys, a unique dedup constraint on hook occurrences, and credentials from `.env`.
