# Spike — MySQL

- **Owner:** Paul Dunas
- **Timebox:** 50 min
- **Date:** 2026-11-28

## Where we were when time ran out

MySQL 8.4 runs via `docker compose up` with a healthcheck and loads `init/01-schema.sql` at startup. The schema covers users, linked identities, workflows (JSON config) and hook events with a unique constraint for dedup. `demo.sql` shows an atomic transaction, an upsert dedup, job claiming with `FOR UPDATE SKIP LOCKED` and a JSON query. Not run yet: Docker was not available when writing it, so the schema and demo are untested.

## What consumed the most minutes

- Designing the schema for the matrix criteria (integrity, dedup, queueing, JSON config).
- Writing the compose file and the demo queries.

## What we would need to go further

- Run the schema and `demo.sql` against a real container and check the results.
- Connect from the chosen backend (driver / ORM) and set up migrations.
- Backup/restore and encryption at rest.
- Check that the dedup + `SKIP LOCKED` claiming works under concurrent workers.
