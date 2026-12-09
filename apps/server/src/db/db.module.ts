import { join } from 'node:path';
import {
  Global,
  Inject,
  Logger,
  Module,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import type { Env } from '../config/env';
import { DRIZZLE_DB, PG_POOL } from './db.constants';
import * as schema from './schema';

export type Database = NodePgDatabase<typeof schema>;

// src/db and dist/db both sit two levels under apps/server, so this resolves
// to apps/server/drizzle in dev, in tests and in the compiled image.
const MIGRATIONS_FOLDER = join(__dirname, '..', '..', 'drizzle');

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new Pool({
          connectionString: config.get('DATABASE_URL', { infer: true }),
        }),
    },
    {
      provide: DRIZZLE_DB,
      inject: [PG_POOL],
      useFactory: (pool: Pool): Database => drizzle(pool, { schema }),
    },
  ],
  exports: [PG_POOL, DRIZZLE_DB],
})
export class DbModule implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(DbModule.name);

  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(DRIZZLE_DB) private readonly db: Database,
  ) {}

  // Runs before the HTTP server listens, so no request sees an outdated schema.
  async onModuleInit(): Promise<void> {
    this.logger.log('Running database migrations');
    await migrate(this.db, { migrationsFolder: MIGRATIONS_FOLDER });
    this.logger.log('Database migrations up to date');
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
