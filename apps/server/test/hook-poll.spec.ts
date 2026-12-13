import { randomUUID } from 'node:crypto';
import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import type { PgBoss } from 'pg-boss';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { z } from 'zod';
import { TokenCipher, parseKeyring } from '../src/crypto/token-cipher';
import { HOOK_POLL_QUEUE, hookPollJob } from '../src/hooks/hook-poll.queue';
import { WORKFLOW_RUN_QUEUE } from '../src/hooks/workflow-run.queue';
import type { Provider } from '../src/integrations/provider';
import { defineTrigger } from '../src/nodes/node';
import { startPostgres } from './postgres';
import { until } from './until';

describe('hook.poll', () => {
  let stopPostgres: () => Promise<void>;
  let pool: Pool;
  let worker: INestApplicationContext;
  let boss: PgBoss;
  let pollFn: (subscriptionId: string) => Promise<void>;
  let PermanentNodeErrorCtor: typeof import('../src/nodes/node').PermanentNodeError;
  let nextPollResult:
    | ((cursor: unknown) => Promise<{
        cursor: unknown;
        events: Array<{ externalId: string; payload: { title: string } }>;
      }>)
    | undefined;

  const cipher = new TokenCipher(
    parseKeyring(
      process.env.TOKEN_ENCRYPTION_KEYS!,
      process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID!,
    ),
  );

  const fakeProvider: Provider = {
    id: 'fake',
    connect: {
      kind: 'oauth2',
      authorizationUrl: 'https://example.com/auth',
      tokenUrl: 'https://example.com/token',
      scopes: [],
      clientIdEnv: 'FAKE_ID',
      clientSecretEnv: 'FAKE_SECRET',
    },
    nodes: [
      defineTrigger({
        type: 'fake.new_item',
        params: z.object({ repo: z.string().min(1) }),
        publishes: ['title'] as const,
        poll: async (_params, cursor) => {
          if (!nextPollResult) return { cursor, events: [] };
          return nextPollResult(cursor);
        },
      }),
    ],
  };

  beforeAll(async () => {
    const postgres = await startPostgres();
    stopPostgres = postgres.stop;
    pool = new Pool({ connectionString: postgres.url });

    vi.stubEnv('DATABASE_URL', postgres.url);
    vi.stubEnv('SMTP_URL', 'smtp://mailpit:1025');
    vi.stubEnv('MAIL_FROM', 'AREA <no-reply@area.localhost>');
    vi.stubEnv('WEB_URL', 'http://localhost:8081');
    vi.stubEnv('LOG_LEVEL', 'silent');
    vi.resetModules();

    const { WorkerModule } = await import('../src/worker.module.js');
    const { PG_BOSS } = await import('../src/boss/boss.constants.js');
    const { PROVIDERS } =
      await import('../src/connections/connections.service.js');
    const { HookPollService } =
      await import('../src/hooks/hook-poll.service.js');
    const { NodeRegistry } = await import('../src/nodes/node-registry.js');
    const { PermanentNodeError } = await import('../src/nodes/node.js');
    PermanentNodeErrorCtor = PermanentNodeError;

    const moduleRef = await Test.createTestingModule({
      imports: [WorkerModule],
    })
      .overrideProvider(NodeRegistry)
      .useValue(new NodeRegistry([fakeProvider]))
      .overrideProvider(PROVIDERS)
      .useValue([fakeProvider])
      .compile();

    worker = moduleRef;
    await worker.init();
    boss = worker.get<PgBoss>(PG_BOSS);
    const service = worker.get(HookPollService);
    pollFn = (id) => service.poll(id);
  }, 120_000);

  afterAll(async () => {
    await worker?.close();
    await pool?.end();
    await stopPostgres?.();
    vi.unstubAllEnvs();
  }, 120_000);

  beforeEach(async () => {
    await pool.query('TRUNCATE users CASCADE');
    await pool.query('DELETE FROM pgboss.job WHERE name IN ($1, $2)', [
      HOOK_POLL_QUEUE,
      WORKFLOW_RUN_QUEUE,
    ]);
    nextPollResult = undefined;
  });

  async function seed(opts?: { cursor?: unknown; enabled?: boolean }) {
    const userId = randomUUID();
    const wfId = randomUUID();
    const subId = randomUUID();
    await pool.query(
      'INSERT INTO users (id, email, email_verified_at) VALUES ($1, $2, now())',
      [userId, `${userId}@example.com`],
    );
    await pool.query(
      "INSERT INTO service_connection (user_id, provider, access_token_enc, needs_reauth) VALUES ($1, 'fake', $2, false)",
      [userId, cipher.encrypt('tok-1')],
    );
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'INSERT INTO workflow (id, user_id, name, enabled, current_version) VALUES ($1, $2, $3, $4, 1)',
        [wfId, userId, 'wf', opts?.enabled ?? true],
      );
      await client.query(
        'INSERT INTO workflow_version (workflow_id, version, definition) VALUES ($1, 1, $2)',
        [wfId, JSON.stringify({ nodes: [] })],
      );
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    await pool.query(
      `INSERT INTO hook_subscription (id, workflow_id, provider, trigger_type, params, cursor, last_error)
       VALUES ($1, $2, 'fake', 'fake.new_item', $3, $4, 'previous error')`,
      [
        subId,
        wfId,
        JSON.stringify({ repo: 'tekClovis/AREA' }),
        opts?.cursor ? JSON.stringify(opts.cursor) : null,
      ],
    );
    return { userId, wfId, subId };
  }

  it('creates workflow.run queue with ADR 0007 retry and expiry settings', async () => {
    const queue = await boss.getQueue(WORKFLOW_RUN_QUEUE);
    expect(queue).toMatchObject({
      retryLimit: 3,
      retryDelay: 30,
      retryBackoff: true,
      expireInSeconds: 900,
    });
  });

  it('takes baseline on null cursor without creating events or runs', async () => {
    const { subId } = await seed({ cursor: null });
    nextPollResult = async () => ({
      cursor: { since: '2026-12-13T12:00:00Z' },
      events: [],
    });

    await pollFn(subId);

    const sub = await pool.query<{
      cursor: unknown;
      last_error: string | null;
    }>('SELECT cursor, last_error FROM hook_subscription WHERE id = $1', [
      subId,
    ]);
    expect(sub.rows[0]?.cursor).toEqual({ since: '2026-12-13T12:00:00Z' });
    expect(sub.rows[0]?.last_error).toBeNull();
    expect((await pool.query('SELECT 1 FROM hook_event')).rows).toHaveLength(0);
    expect((await pool.query('SELECT 1 FROM workflow_run')).rows).toHaveLength(
      0,
    );
  });

  it('inserts new events, workflow_runs, trigger node_runs, workflow.run jobs, and cursor in one transaction with dedup', async () => {
    const { subId } = await seed({ cursor: { seq: 1 } });

    nextPollResult = async () => ({
      cursor: { seq: 2 },
      events: [
        { externalId: 'ev-1', payload: { title: 'First' } },
        { externalId: 'ev-2', payload: { title: 'Second' } },
      ],
    });
    await pollFn(subId);

    // Repeat with overlapping ev-2 and new ev-3 -> only ev-3 creates a new run.
    nextPollResult = async () => ({
      cursor: { seq: 3 },
      events: [
        { externalId: 'ev-2', payload: { title: 'Second' } },
        { externalId: 'ev-3', payload: { title: 'Third' } },
      ],
    });
    await pollFn(subId);

    const events = await pool.query<{ external_id: string }>(
      'SELECT external_id FROM hook_event ORDER BY external_id',
    );
    expect(events.rows.map((r) => r.external_id)).toEqual([
      'ev-1',
      'ev-2',
      'ev-3',
    ]);

    const runs = await pool.query<{ id: string; status: string }>(
      'SELECT id, status FROM workflow_run',
    );
    expect(runs.rows).toHaveLength(3);
    expect(runs.rows.every((r) => r.status === 'queued')).toBe(true);

    const nodeRuns = await pool.query<{ node_id: string; status: string }>(
      'SELECT node_id, status FROM node_run',
    );
    expect(nodeRuns.rows).toHaveLength(3);
    expect(
      nodeRuns.rows.every(
        (r) => r.node_id === 'trigger' && r.status === 'succeeded',
      ),
    ).toBe(true);

    const jobs = await boss.fetch<{ runId: string }>(WORKFLOW_RUN_QUEUE, {
      batchSize: 10,
    });
    expect(jobs).toHaveLength(3);
  });

  it('marks service_connection needs_reauth on PermanentNodeError(needs_reauth)', async () => {
    const { userId, subId } = await seed({ cursor: { seq: 1 } });
    nextPollResult = async () => {
      throw new PermanentNodeErrorCtor('needs_reauth', '401');
    };

    await pollFn(subId);

    const conn = await pool.query<{ needs_reauth: boolean }>(
      "SELECT needs_reauth FROM service_connection WHERE user_id = $1 AND provider = 'fake'",
      [userId],
    );
    expect(conn.rows[0]?.needs_reauth).toBe(true);

    const sub = await pool.query<{ last_error: string | null }>(
      'SELECT last_error FROM hook_subscription WHERE id = $1',
      [subId],
    );
    expect(sub.rows[0]?.last_error).toBe('needs_reauth: 401');
  });

  it('records last_error and propagates transient errors so pg-boss retries', async () => {
    const { subId } = await seed({ cursor: { seq: 1 } });
    nextPollResult = async () => {
      throw new Error('GitHub API transient HTTP 503');
    };

    await expect(pollFn(subId)).rejects.toThrow('Hook poll failed');

    const sub = await pool.query<{ last_error: string | null }>(
      'SELECT last_error FROM hook_subscription WHERE id = $1',
      [subId],
    );
    expect(sub.rows[0]?.last_error).toBe('Error');
  });

  it('processes hook.poll jobs dispatched through pg-boss', async () => {
    const { subId } = await seed({ cursor: { seq: 1 } });
    nextPollResult = async () => ({
      cursor: { seq: 2 },
      events: [{ externalId: 'ev-99', payload: { title: 'From queue' } }],
    });

    const job = hookPollJob(subId);
    await boss.send(HOOK_POLL_QUEUE, job.data, {
      singletonKey: job.singletonKey,
    });

    const count = await until(async () => {
      const { rows } = await pool.query<{ count: string }>(
        'SELECT count(*)::text AS count FROM workflow_run',
      );
      return Number(rows[0]?.count) === 1 ? 1 : undefined;
    });
    expect(count).toBe(1);
  }, 15_000);
});
