import { join } from 'node:path';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

const MIGRATIONS_FOLDER = join(__dirname, '..', 'drizzle');

// A throwaway Postgres 17 with every migration applied, as in production.
export async function startPostgres(): Promise<{
  url: string;
  stop: () => Promise<void>;
}> {
  const container = await new PostgreSqlContainer('postgres:17-alpine').start();
  const url = container.getConnectionUri();
  const pool = new Pool({ connectionString: url });
  try {
    await migrate(drizzle(pool), { migrationsFolder: MIGRATIONS_FOLDER });
  } catch (error) {
    await container.stop();
    throw error;
  } finally {
    await pool.end();
  }
  return { url, stop: async () => void (await container.stop()) };
}
