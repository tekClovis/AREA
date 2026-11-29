# Spike — PostgreSQL

- **Owner:** Clovis Nédélec
- **Timebox:** 60 min
- **Date:** 2026-11-28

## Where we were when time ran out

Target reached: `docker compose run --rm --build app` → Postgres 17, dbmate migration, insert + read back one row via `DATABASE_URL`.

## What consumed the most minutes

- Docker Compose setup and configuration
- dbmate migration setup and execution

## What we would need to go further

- Migration tool matching the backend (Prisma / Drizzle / TypeORM)
- Real schema with FKs and dedup constraints
- Credentials from `.env`
