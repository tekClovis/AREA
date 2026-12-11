import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startPostgres } from './postgres';

describe('worker_heartbeat', () => {
  let stop: () => Promise<void>;
  let pool: Pool;

  beforeAll(async () => {
    const postgres = await startPostgres();
    stop = postgres.stop;
    pool = new Pool({ connectionString: postgres.url });
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await stop?.();
  }, 120_000);

  it('applies every migration to an empty Postgres 17', async () => {
    const { rows } = await pool.query<{ table: string | null }>(
      "SELECT to_regclass('public.worker_heartbeat') AS table",
    );
    expect(rows[0]?.table).toBe('worker_heartbeat');
  });

  it('refuses a second heartbeat row', async () => {
    await expect(
      pool.query(
        'INSERT INTO worker_heartbeat (id, beat_at) VALUES (2, now())',
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });
});
