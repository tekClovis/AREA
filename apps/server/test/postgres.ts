import { join } from 'node:path';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

const MIGRATIONS_FOLDER = join(__dirname, '..', 'drizzle');

// A throwaway Postgres 17; migrations are applied as in production unless `migrate: false`.
export async function startPostgres(
  options: { migrate?: boolean } = {},
): Promise<{
  url: string;
  stop: () => Promise<void>;
}> {
  const container = await new PostgreSqlContainer('postgres:17-alpine').start();
  let url: string;
  try {
    url = container.getConnectionUri();
    if (options.migrate ?? true) {
      const pool = new Pool({ connectionString: url });
      try {
        await migrate(drizzle(pool), { migrationsFolder: MIGRATIONS_FOLDER });
      } finally {
        await pool.end();
      }
    }
  } catch (error) {
    await container.stop();
    throw error;
  }
  return { url, stop: async () => void (await container.stop()) };
}
