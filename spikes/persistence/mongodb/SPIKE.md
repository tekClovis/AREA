# Spike — MongoDB

- **Owner:** Ethan Saintot
- **Timebox:** 60 min
- **Date:** 2026-11-29
- **Code:** [`./`](./) (`compose.yaml`, `migrations/`, `src/roundtrip.ts`)
- **Measurements:** every timing below comes from commands actually run (`date`, `/usr/bin/time`), not from estimates.
- **Result:** target reached **2 min 6 s** after the start. Stopped there, with no extension of the timebox.

## Where we were when time ran out

Target fully reached:

- MongoDB 8.3.17 running in Docker Compose (`mongo:8`, root user, volume, healthcheck)
- a `spike_rows` collection with a `$jsonSchema` validator and two indexes, created by a **migration script** ([`migrate-mongo`](migrations/20261129100845-create-spike-rows.js), run by a dedicated `migrate` service)
- one document inserted and then read back by `_id`
- the connection taken from the `DATABASE_URL` env var (database name in the URL path)

Same structure as the PostgreSQL spike (`db` → `migrate` → `app`), so the two runs can be compared.

### Reproduce

```bash
cd spikes/persistence/mongodb
docker compose run --rm --build app
docker compose down -v
```

### Observed evidence

| Check | How | Observed |
| --- | --- | --- |
| Migration applied | `docker compose logs migrate` / `migrate-mongo status` | `MIGRATED UP: 20261129100845-create-spike-rows.js`, recorded in the `changelog` collection |
| Validator in place | `db.getCollectionInfos({name:"spike_rows"})` | `validationLevel: strict`, `validationAction: error`, required `label, dedup_key, payload, created_at` |
| Indexes in place | `db.spike_rows.getIndexes()` | `_id_`, `uniq_dedup_key` (unique), `idx_created_at` |
| Insert + read back | `docker compose run --rm app` | `round-trip ok: {"_id":"…","label":"hello","dedup_key":"…","payload":{"source":"spike"},"created_at":"2026-11-29T10:10:02.907Z"}` |
| Unique index enforced | same run, second insert with the same `dedup_key` | `duplicate dedup_key rejected as expected (code 11000)` |
| Validator enforced | same run, insert of `{ label }` only | `schema validator rejected as expected (code 121)` |
| `DATABASE_URL` really read | `DATABASE_URL='mongodb://area:wrong@db:27017/area?authSource=admin' docker compose run --rm --no-deps app` | `MongoServerError: Authentication failed.`, exit code `1` |
| No URL, no connection | `docker compose run --rm --no-deps -e DATABASE_URL= app` | `DATABASE_URL is not set`, exit code `1` |
| Migration is idempotent | second `docker compose run --rm app` | migration not replayed (`migrate-mongo status` keeps a single applied entry), round-trip ok again |

## What consumed the most minutes

Timeline, from timestamps taken on the machine:

| Time | Step | Duration |
| --- | --- | --- |
| 11:07:56 | Start: read the PostgreSQL spike to copy its structure | — |
| → 11:08:45 | `npm install` (`mongodb`, `migrate-mongo`, `typescript`, `@types/node`), then `migrate-mongo init -m esm` + `create` | installs: 2.2 s + 1.1 s + 0.6 s |
| → 11:09:25 | Wrote the migration, config, `roundtrip.ts`, `Dockerfile`, `compose.yaml`; local `tsc` build OK | `tsc`: 0.7 s |
| 11:09:35 | `docker compose pull db` (`mongo:8`, 1.16 GB) | **11.5 s** |
| 11:09:46 | `docker compose build` (cold, includes the `node:24-alpine` pull and `npm ci`) | 6.7 s |
| 11:09:59 | `docker compose run --rm app`: DB start, healthcheck, migration, round-trip | 3.8 s (first round-trip at 11:10:02) |

1. **Writing code and config** (about 1 min 30 s, 11:07:56 → 11:09:25): the largest share, and the part that depends most on who types it.
2. **Pulling the `mongo:8` image** (11.5 s, 1.16 GB): the largest single command measured.
3. **Building the app image** (6.7 s cold).

Friction points spotted (no time measured on them):

- `authSource=admin` is required in `DATABASE_URL`: `MONGO_INITDB_ROOT_USERNAME` creates the user in the `admin` database, not in `area`.
- `migrate-mongo` defaults to CommonJS: `init -m esm` is needed with `"type": "module"`.
- The validator and the indexes live in a JS migration, not in a declarative schema. Nothing checks that the code and the collection agree, except the migration itself.

## What we would need to go further

Each next step is mapped to the criteria in [`../MATRIX.md`](../MATRIX.md):

| Criterion | MongoDB reality | Next step |
| --- | --- | --- |
| Integrity & transactions | No foreign keys: references between users, identities, workflows and tokens are checked in application code. Multi-document transactions need a **replica set**. The standalone `mongo:8` of this spike has none. | Run `mongod --replSet rs0` + `rs.initiate()` in Compose and prove one atomic save across 2 collections. |
| Hook dedup & job queueing | Unique index proven above (code `11000`). `updateOne(..., { upsert: true })` with `$setOnInsert` covers "insert once". Claiming a job uses atomic `findOneAndUpdate` per document (no `SKIP LOCKED` equivalent). | Prototype two workers claiming the same queue with `findOneAndUpdate`. |
| Driver / ORM / migrations | Official drivers exist for Node (`mongodb` 7.9.1 here), Rust (`mongodb` crate) and C# (`MongoDB.Driver`). Migrations are imperative scripts (`migrate-mongo`), less standard than SQL migration tools. | Decide after the backend is locked. |
| Flexible node config & payloads | Native documents: `payload` stored and read back as an object with no mapping layer. | — |
| Ops: backup & encryption at rest | `mongodump` / `mongorestore` for backups. Storage-engine encryption at rest is **Enterprise only**. Community gets explicit client-side field-level encryption. | Prove a `mongodump` / `mongorestore` cycle, and an encrypted token field with explicit CSFLE. |
| Spike distance / team fluency | Target reached in 2 min 6 s, well inside the 60 min timebox, with the same `db` → `migrate` → `app` structure as the PostgreSQL spike. | — |

## Measured facts (input for MATRIX.md)

| Metric | Value | How |
| --- | --- | --- |
| Server version | MongoDB 8.3.17 | `db.version()` |
| `mongo:8` image size | 1.16 GB | `docker images` |
| App image size (Node 24 Alpine + driver + migrate-mongo) | 255 MB | `docker images` |
| npm dependencies | `mongodb` 7.9.1, `migrate-mongo` 14.0.7 (21 packages installed), dev: `typescript` 5.9.3, `@types/node` 24 | `npm ls --depth=0` |
| Image pull `mongo:8` | 11.5 s | `/usr/bin/time docker compose pull db` |
| Cold image build | 6.7 s | `/usr/bin/time docker compose build` |
| Full run, cold DB, cached images | 3.8 s (4.1 s with `--build`) | `/usr/bin/time docker compose run --rm [--build] app` |
| Full run, warm DB | 1.0 s | same command, second time |
| Time from start to first successful round-trip | 2 min 6 s | `date` at start (11:07:56) vs round-trip timestamp (11:10:02) |
