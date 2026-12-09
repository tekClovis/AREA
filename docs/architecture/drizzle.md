# Drizzle ORM how-to

**Status:** accepted · **Issue:** #35 · **Related:** [database.md §9](database.md#9-migrations), [file-architecture.md](file-architecture.md)

Practical guide for working with Drizzle ORM in `apps/server`. For migration policy (ownership, `schemaFilter`, API vs. worker startup), see [database.md §9](database.md#9-migrations).

## Layout

```
apps/server/
  drizzle.config.ts          Drizzle Kit CLI config (generate / migrate)
  drizzle/                   Generated SQL migrations & meta/ journal (committed)
  src/db/
    db.constants.ts          DI injection tokens (PG_POOL, DRIZZLE_DB)
    db.module.ts             Global Nest module: pool & Drizzle client lifecycle
    db-migration.module.ts   API-only module: runs migrate() on startup
    schema/
      index.ts               Barrel re-exporting all table definitions
      users.ts               users table
```

`DbModule` is `@Global()` and provides `PG_POOL` and `DRIZZLE_DB` (shared by `AppModule` and the worker). `DbMigrationModule` is imported by `AppModule` only. [Dockerfile](../../apps/server/Dockerfile) copies `apps/server/drizzle` into `/repo/apps/server/drizzle` alongside `dist/`.

## Injecting the database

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

## CLI commands

After editing or adding schemas in `apps/server/src/db/schema/` (and re-exporting from `index.ts`):

```bash
# Generate SQL migration & snapshot in apps/server/drizzle/
npm run db:generate --workspace=apps/server

# Apply migrations manually against DATABASE_URL (local debugging)
npm run db:migrate --workspace=apps/server
```
