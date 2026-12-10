import { join } from 'node:path';
import { Inject, Logger, Module, type OnModuleInit } from '@nestjs/common';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { DRIZZLE_DB } from './db.constants';
import type { Database } from './db.module';

const MIGRATIONS_FOLDER = join(__dirname, '..', '..', 'drizzle');

// Imported by AppModule only: the api migrates at startup, never the worker.
@Module({})
export class DbMigrationModule implements OnModuleInit {
  private readonly logger = new Logger(DbMigrationModule.name);

  constructor(@Inject(DRIZZLE_DB) private readonly db: Database) {}

  async onModuleInit(): Promise<void> {
    this.logger.log('Running database migrations');
    await migrate(this.db, { migrationsFolder: MIGRATIONS_FOLDER });
    this.logger.log('Database migrations up to date');
  }
}
