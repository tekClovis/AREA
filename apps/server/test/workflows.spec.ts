import { Pool, type PoolClient } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  NODE_RUN_STATUSES,
  WORKFLOW_RUN_STATUSES,
} from '../src/db/schema/workflows';
import { startPostgres } from './postgres';

describe('workflow tables', () => {
  let stop: () => Promise<void>;
  let pool: Pool;
  let userId: string;

  beforeAll(async () => {
    const postgres = await startPostgres();
    stop = postgres.stop;
    pool = new Pool({ connectionString: postgres.url });
    const { rows } = await pool.query<{ id: string }>(
      "INSERT INTO users (email) VALUES ('workflows@example.com') RETURNING id",
    );
    userId = rows[0]!.id;
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await stop?.();
  }, 120_000);

  async function inTransaction(
    body: (client: PoolClient) => Promise<void>,
  ): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await body(client);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async function insertWorkflow(
    client: PoolClient,
    currentVersion: number,
  ): Promise<string> {
    const { rows } = await client.query<{ id: string }>(
      'INSERT INTO workflow (user_id, name, current_version) VALUES ($1, $2, $3) RETURNING id',
      [userId, 'wf', currentVersion],
    );
    return rows[0]!.id;
  }

  async function allowedStatuses(constraint: string): Promise<string[]> {
    const { rows } = await pool.query<{ def: string }>(
      'SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = $1',
      [constraint],
    );
    return [...rows[0]!.def.matchAll(/'([^']+)'/g)].map((m) => m[1]!);
  }

  it('accepts a workflow and its first version in one transaction', async () => {
    await inTransaction(async (client) => {
      const id = await insertWorkflow(client, 1);
      await client.query(
        "INSERT INTO workflow_version (workflow_id, version, definition) VALUES ($1, 1, '{}')",
        [id],
      );
    });
  });

  it('refuses a current_version with no matching workflow_version', async () => {
    await expect(
      inTransaction(async (client) => {
        await insertWorkflow(client, 3);
      }),
    ).rejects.toMatchObject({
      code: '23503',
      constraint: 'workflow_current_version_fk',
    });
  });

  it('allows exactly the statuses the schema exports', async () => {
    expect(await allowedStatuses('workflow_run_status_check')).toEqual([
      ...WORKFLOW_RUN_STATUSES,
    ]);
    expect(await allowedStatuses('node_run_status_check')).toEqual([
      ...NODE_RUN_STATUSES,
    ]);
  });
});
