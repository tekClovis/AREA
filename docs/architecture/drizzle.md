# Drizzle ORM & Migrations

**Status:** accepted · **Issue:** #35 · **Related:** [database.md](database.md), [file-architecture.md](file-architecture.md), [ADR 0004](../adr/0004-persistence-postgresql.md)

How `apps/server` connects to PostgreSQL with Drizzle ORM, defines schemas, and applies SQL migrations at startup.

## 1. Layout

```
apps/server/
  drizzle.config.ts          Drizzle Kit CLI config (generate / migrate)
  drizzle/                   Generated SQL migrations & meta/ journal (committed)
  src/db/
    db.constants.ts          DI injection tokens (PG_POOL, DRIZZLE_DB)
    db.module.ts             Global Nest module: pool lifecycle & startup migrate()
    schema/
      index.ts               Barrel re-exporting all table definitions
      users.ts               users table
```

`apps/server/drizzle/` sits at the package root rather than under `src/` so both the API (`dist/main.js`) and worker (`dist/worker.js`) entry points share it. [Dockerfile](../../apps/server/Dockerfile) copies `apps/server/drizzle` into `/repo/apps/server/drizzle` alongside `dist/`.

## 2. `DbModule` Lifecycle

`DbModule` is `@Global()` and imported by `AppModule` (and `WorkerModule`).

- **`PG_POOL`**: `pg.Pool` initialized from `ConfigService.get('DATABASE_URL')`.
- **`DRIZZLE_DB`**: `NodePgDatabase<typeof schema>` created with `drizzle(pool, { schema })`.
- **`OnModuleInit`**: runs `migrate(this.db, { migrationsFolder })` before NestJS starts listening for HTTP traffic or worker jobs. Restarting against an already-migrated database is a fast no-op.
- **`OnApplicationShutdown`**: calls `pool.end()` to drain connections cleanly.

`MIGRATIONS_FOLDER` resolves via `join(__dirname, '..', '..', 'drizzle')`, which points to `apps/server/drizzle` from both `src/db/` (dev / Vitest) and `dist/db/` (compiled Docker image).

### Injecting the Database

```ts
import { Inject, Injectable } from '@nestjs/common';
import { DRIZZLE_DB } from '../db/db.constants';
import type { Database } from '../db/db.module';
import { users } from '../db/schema';

@Injectable()
export class UsersService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: Database) {}

  findAll() {
    return this.db.select().from(users);
  }
}
```

## 3. Schema & Migration Workflow

1. Edit or add table files under `apps/server/src/db/schema/` and re-export them from `apps/server/src/db/schema/index.ts`.
2. Generate the SQL migration and snapshot:

   ```bash
   npm run db:generate --workspace=apps/server
   ```

3. Inspect the generated `apps/server/drizzle/*.sql` and `apps/server/drizzle/meta/*` files, then commit them with the schema change.

> Never edit an already-applied SQL migration; add a new migration instead.

For local debugging against a running database, you can also run Drizzle Kit directly:

```bash
npm run db:migrate --workspace=apps/server
```

## 4. Environment & Secret Safety

- `DATABASE_URL` is required at startup and validated in [env.ts](../../apps/server/src/config/env.ts) (`postgres://` or `postgresql://` URL). Invalid values fail startup without echoing the value.
- In Docker Compose ([compose.yaml](../../compose.yaml)), `DATABASE_URL` is constructed from `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `POSTGRES_DB` in `.env`.
- On the host (for `npm start` or `db:migrate`), set `DATABASE_URL` in `.env` (see [.env.example](../../.env.example)).
- `DbModule` never logs `DATABASE_URL` or connection credentials.
