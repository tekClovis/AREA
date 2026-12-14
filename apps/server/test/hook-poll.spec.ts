import { randomUUID } from 'node:crypto';
import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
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
import type { ConnectionTokens } from '../src/connections/connection-tokens.service';
import type { HookPollService } from '../src/hooks/hook-poll.service';
import type { TriggerEvent } from '../src/nodes/node';
import { startPostgres } from './postgres';

type PollResult = { cursor: unknown; events: TriggerEvent<'title'>[] };

// ConfigModule validates when evaluated: stub first, then import fresh. Every src class the
// test touches comes from this graph, so the service's `instanceof` checks see the same ones.
async function importWorker(url: string) {
  vi.stubEnv('DATABASE_URL', url);
  vi.stubEnv('SMTP_URL', 'smtp://mailpit:1025');
  vi.stubEnv('MAIL_FROM', 'AREA <no-reply@area.localhost>');
  vi.stubEnv('WEB_URL', 'http://localhost:8081');
  vi.stubEnv('LOG_LEVEL', 'silent');
  vi.resetModules();
  const { WorkerModule } = await import('../src/worker.module.js');
  const { PG_BOSS } = await import('../src/boss/boss.constants.js');
  const { DRIZZLE_DB } = await import('../src/db/db.constants.js');
  const { HookPollService } = await import('../src/hooks/hook-poll.service.js');
  const { NodeRegistry } = await import('../src/nodes/node-registry.js');
  const { defineTrigger } = await import('../src/nodes/node.js');
  const { ConnectionError } =
    await import('../src/connections/connection-tokens.service.js');
  return {
    WorkerModule,
    PG_BOSS,
    DRIZZLE_DB,
    HookPollService,
    NodeRegistry,
    defineTrigger,
    ConnectionError,
  };
}

describe('hook.poll', () => {
  let stopPostgres: () => Promise<void>;
  let pool: Pool;
  let worker: INestApplicationContext;
  let boss: PgBoss;
  let modules: Awaited<ReturnType<typeof importWorker>>;
  let service: HookPollService;
  const triggerPoll = vi.fn<(...args: unknown[]) => Promise<PollResult>>();
  const accessToken =
    vi.fn<(userId: string, provider: string) => Promise<string>>();

  beforeAll(async () => {
    const postgres = await startPostgres();
    stopPostgres = postgres.stop;
    pool = new Pool({ connectionString: postgres.url });
    modules = await importWorker(postgres.url);
    worker = await NestFactory.createApplicationContext(modules.WorkerModule, {
      logger: false,
    });
    boss = worker.get<PgBoss>(modules.PG_BOSS);
    // The tests call poll() themselves: the worker's cron and its own poll handler (whose
    // registry has no test.trigger) must not touch the seeded subscriptions.
    await boss.offWork('hook.tick');
    await boss.offWork('hook.poll');
    // Queued runs must stay queued: the tests read them.
    await boss.offWork('workflow.run');
    // A provider of our own, so each test decides what the trigger's poll returns.
    const trigger = modules.defineTrigger({
      type: 'test.trigger',
      params: z.object({}),
      publishes: ['title'],
      poll: triggerPoll,
    });
    const registry = new modules.NodeRegistry([
      {
        id: 'test',
        connect: {
          kind: 'oauth2',
          authorizationUrl: 'https://test.invalid/authorize',
          tokenUrl: 'https://test.invalid/token',
          scopes: [],
          clientIdEnv: 'TEST_CLIENT_ID',
          clientSecretEnv: 'TEST_CLIENT_SECRET',
        },
        nodes: [trigger],
      },
    ]);
    service = new modules.HookPollService(
      boss,
      worker.get(modules.DRIZZLE_DB),
      registry,
      { accessToken } as unknown as ConnectionTokens,
    );
  }, 120_000);

  afterAll(async () => {
    await worker?.close();
    await pool?.end();
    await stopPostgres?.();
    vi.unstubAllEnvs();
  }, 120_000);

  it('creates the workflow.run queue with its dead letter', async () => {
    expect(await boss.getQueue('workflow.run')).toMatchObject({
      retryLimit: 3,
      retryDelay: 30,
      retryBackoff: true,
      expireInSeconds: 900,
      deadLetter: 'workflow.run.dead',
    });
    expect(await boss.getQueue('workflow.run.dead')).toBeTruthy();
  });

  beforeEach(async () => {
    triggerPoll.mockReset();
    accessToken.mockReset();
    await pool.query('TRUNCATE users CASCADE');
    await pool.query('DELETE FROM pgboss.job WHERE name = $1', [
      'workflow.run',
    ]);
  });

  async function seed(
    opts: {
      provider?: string | null;
      enabled?: boolean;
      cursor?: unknown;
    } = {},
  ): Promise<{ userId: string; workflowId: string; subId: string }> {
    const userId = randomUUID();
    const workflowId = randomUUID();
    const subId = randomUUID();
    await pool.query(
      'INSERT INTO users (id, email, email_verified_at) VALUES ($1, $2, now())',
      [userId, `${userId}@example.com`],
    );
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'INSERT INTO workflow (id, user_id, name, enabled, current_version) VALUES ($1, $2, $3, $4, 1)',
        [workflowId, userId, 'wf', opts.enabled ?? true],
      );
      await client.query(
        'INSERT INTO workflow_version (workflow_id, version, definition) VALUES ($1, 1, $2)',
        [workflowId, JSON.stringify({ nodes: [] })],
      );
      await client.query(
        `INSERT INTO hook_subscription (id, workflow_id, provider, trigger_type, cursor, next_run_at)
         VALUES ($1, $2, $3, 'test.trigger', $4, now() - interval '1 minute')`,
        [
          subId,
          workflowId,
          opts.provider ?? null,
          opts.cursor === undefined ? null : JSON.stringify(opts.cursor),
        ],
      );
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    return { userId, workflowId, subId };
  }

  const subscription = async (id: string) =>
    (
      await pool.query<{
        cursor: unknown;
        last_error: string | null;
        due_in: number;
      }>(
        `SELECT cursor, last_error, extract(epoch FROM next_run_at - now())::float AS due_in
         FROM hook_subscription WHERE id = $1`,
        [id],
      )
    ).rows[0];

  const runs = async (workflowId: string) =>
    (
      await pool.query<{
        id: string;
        status: string;
        workflow_version: number;
        external_id: string;
      }>(
        `SELECT r.id, r.status, r.workflow_version, e.external_id
         FROM workflow_run r JOIN hook_event e ON e.id = r.hook_event_id
         WHERE r.workflow_id = $1 ORDER BY e.external_id`,
        [workflowId],
      )
    ).rows;

  const runJobs = async () =>
    (
      await pool.query<{ run_id: string }>(
        "SELECT data->>'runId' AS run_id FROM pgboss.job WHERE name = 'workflow.run'",
      )
    ).rows.map((r) => r.run_id);

  const event = (id: string, title: unknown = id.toUpperCase()) =>
    ({ externalId: id, payload: { title } }) as TriggerEvent<'title'>;

  it('baseline: a null cursor stores the returned cursor and fires nothing', async () => {
    const { workflowId, subId } = await seed();
    triggerPoll.mockResolvedValue({ cursor: { at: 1 }, events: [] });

    await service.poll(subId);

    expect(triggerPoll.mock.calls[0]?.[1]).toBeNull();
    const row = await subscription(subId);
    expect(row).toMatchObject({ cursor: { at: 1 }, last_error: null });
    expect(row?.due_in).toBeGreaterThan(55);
    expect(row?.due_in).toBeLessThanOrEqual(60);
    expect(await runs(workflowId)).toHaveLength(0);
    expect(await runJobs()).toHaveLength(0);
  });

  it('two events create two queued runs and two workflow.run jobs', async () => {
    const { workflowId, subId } = await seed({ cursor: { at: 1 } });
    triggerPoll.mockResolvedValue({
      cursor: { at: 2 },
      events: [event('a'), event('b')],
    });

    await service.poll(subId);

    expect(triggerPoll.mock.calls[0]?.[1]).toEqual({ at: 1 });
    const created = await runs(workflowId);
    expect(created).toMatchObject([
      { external_id: 'a', status: 'queued', workflow_version: 1 },
      { external_id: 'b', status: 'queued', workflow_version: 1 },
    ]);
    expect((await runJobs()).sort()).toEqual(created.map((r) => r.id).sort());
    // Each run starts with its trigger's node_run, which the engine reads.
    const { rows } = await pool.query(
      "SELECT node_id, status, output FROM node_run ORDER BY output->>'title'",
    );
    expect(rows).toEqual([
      { node_id: 'trigger', status: 'succeeded', output: { title: 'A' } },
      { node_id: 'trigger', status: 'succeeded', output: { title: 'B' } },
    ]);
    expect((await subscription(subId))?.cursor).toEqual({ at: 2 });
  });

  it('a repeated externalId adds nothing', async () => {
    const { workflowId, subId } = await seed({ cursor: { at: 1 } });
    triggerPoll.mockResolvedValueOnce({
      cursor: { at: 2 },
      events: [event('a'), event('b')],
    });
    triggerPoll.mockResolvedValueOnce({
      cursor: { at: 3 },
      events: [event('b'), event('c')],
    });

    await service.poll(subId);
    await service.poll(subId);

    expect((await runs(workflowId)).map((r) => r.external_id)).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(await runJobs()).toHaveLength(3);
    const events = await pool.query(
      'SELECT 1 FROM hook_event WHERE subscription_id = $1',
      [subId],
    );
    expect(events.rowCount).toBe(3);
  });

  it("runs the workflow's current version", async () => {
    const { workflowId, subId } = await seed({ cursor: { at: 1 } });
    await pool.query(
      'INSERT INTO workflow_version (workflow_id, version, definition) VALUES ($1, 2, $2)',
      [workflowId, JSON.stringify({ nodes: [] })],
    );
    await pool.query('UPDATE workflow SET current_version = 2 WHERE id = $1', [
      workflowId,
    ]);
    triggerPoll.mockResolvedValue({ cursor: { at: 2 }, events: [event('a')] });

    await service.poll(subId);

    expect(await runs(workflowId)).toMatchObject([{ workflow_version: 2 }]);
  });

  it('does nothing for a missing subscription', async () => {
    await expect(service.poll(randomUUID())).resolves.toBeUndefined();
    expect(triggerPoll).not.toHaveBeenCalled();
  });

  it('does nothing for a disabled workflow', async () => {
    const { subId } = await seed({ enabled: false, cursor: { at: 1 } });

    await service.poll(subId);

    expect(triggerPoll).not.toHaveBeenCalled();
    const row = await subscription(subId);
    expect(row).toMatchObject({ cursor: { at: 1 }, last_error: null });
    // Still due: seeded a minute in the past.
    expect(row?.due_in).toBeLessThan(0);
  });

  it("hands a provider's trigger the user's token", async () => {
    const { userId, subId } = await seed({ provider: 'test' });
    accessToken.mockResolvedValue('tok');
    triggerPoll.mockResolvedValue({ cursor: { at: 1 }, events: [] });

    await service.poll(subId);

    expect(accessToken).toHaveBeenCalledWith(userId, 'test');
    const context = triggerPoll.mock.calls[0]?.[2] as {
      connection: { accessToken: string };
      signal: unknown;
    };
    expect(context.connection.accessToken).toBe('tok');
    expect(context.signal).toBeInstanceOf(AbortSignal);
  });

  it('gives a trigger without a provider no connection', async () => {
    const { subId } = await seed();
    triggerPoll.mockResolvedValue({ cursor: { at: 1 }, events: [] });

    await service.poll(subId);

    expect(accessToken).not.toHaveBeenCalled();
    expect(triggerPoll.mock.calls[0]?.[2]).toMatchObject({ connection: null });
  });

  it('a transient error keeps the cursor, records last_error and rethrows', async () => {
    const { subId } = await seed({ cursor: { at: 1 } });
    triggerPoll.mockRejectedValue(new TypeError('fetch failed: tok_secret'));

    await expect(service.poll(subId)).rejects.toThrow(TypeError);

    const row = await subscription(subId);
    expect(row).toMatchObject({ cursor: { at: 1 }, last_error: 'TypeError' });
    expect(row?.due_in).toBeLessThan(0);
  });

  it('a payload breach rolls back the whole poll', async () => {
    const { workflowId, subId } = await seed({ cursor: { at: 1 } });
    triggerPoll.mockResolvedValue({
      cursor: { at: 2 },
      events: [event('a'), event('b', null)],
    });

    await expect(service.poll(subId)).resolves.toBeUndefined();

    expect(await runs(workflowId)).toHaveLength(0);
    expect(await runJobs()).toHaveLength(0);
    expect(await subscription(subId)).toMatchObject({
      cursor: { at: 1 },
      last_error: 'missing_value: test.trigger.title',
    });
  });

  it('a failure inside the transaction leaves no event, run, job or cursor', async () => {
    const { workflowId, subId } = await seed({ cursor: { at: 1 } });
    // Every run insert fails, after the first event was inserted.
    await pool.query(
      'ALTER TABLE workflow_run ADD CONSTRAINT test_no_runs CHECK (false) NOT VALID',
    );
    triggerPoll.mockResolvedValue({ cursor: { at: 2 }, events: [event('a')] });
    try {
      await expect(service.poll(subId)).rejects.toThrow();
    } finally {
      await pool.query('ALTER TABLE workflow_run DROP CONSTRAINT test_no_runs');
    }

    const events = await pool.query(
      'SELECT 1 FROM hook_event WHERE subscription_id = $1',
      [subId],
    );
    expect(events.rowCount).toBe(0);
    expect(await runs(workflowId)).toHaveLength(0);
    expect(await runJobs()).toHaveLength(0);
    expect(await subscription(subId)).toMatchObject({
      cursor: { at: 1 },
      last_error: 'DrizzleQueryError: 23514',
    });
  });

  it('needs_reauth completes without retry', async () => {
    const { subId } = await seed({ provider: 'test', cursor: { at: 1 } });
    accessToken.mockRejectedValue(new modules.ConnectionError('needs_reauth'));

    await expect(service.poll(subId)).resolves.toBeUndefined();

    expect(triggerPoll).not.toHaveBeenCalled();
    expect(await subscription(subId)).toMatchObject({
      cursor: { at: 1 },
      last_error: 'needs_reauth',
    });
  });

  it('an unknown trigger type completes without retry', async () => {
    const { subId } = await seed({ cursor: { at: 1 } });
    await pool.query(
      "UPDATE hook_subscription SET trigger_type = 'test.gone' WHERE id = $1",
      [subId],
    );

    await expect(service.poll(subId)).resolves.toBeUndefined();

    expect((await subscription(subId))?.last_error).toBe(
      'invalid_params: test.gone',
    );
  });

  it('a subscription deleted mid-poll completes', async () => {
    const { workflowId, subId } = await seed({ cursor: { at: 1 } });
    triggerPoll.mockImplementation(async () => {
      await pool.query('DELETE FROM hook_subscription WHERE id = $1', [subId]);
      return { cursor: { at: 2 }, events: [event('a')] };
    });

    await expect(service.poll(subId)).resolves.toBeUndefined();

    expect(await runs(workflowId)).toHaveLength(0);
    expect(await runJobs()).toHaveLength(0);
  });

  it('a successful poll clears last_error', async () => {
    const { subId } = await seed({ cursor: { at: 1 } });
    await pool.query(
      "UPDATE hook_subscription SET last_error = 'x' WHERE id = $1",
      [subId],
    );
    triggerPoll.mockResolvedValue({ cursor: { at: 2 }, events: [] });

    await service.poll(subId);

    expect((await subscription(subId))?.last_error).toBeNull();
  });

  it("a rejected token flags the user's connection for reauth", async () => {
    const { userId, subId } = await seed({
      provider: 'test',
      cursor: { at: 1 },
    });
    await pool.query(
      "INSERT INTO service_connection (user_id, provider) VALUES ($1, 'test')",
      [userId],
    );
    accessToken.mockResolvedValue('tok');
    const { PermanentNodeError } = await import('../src/nodes/node.js');
    triggerPoll.mockRejectedValue(
      new PermanentNodeError('needs_reauth', 'Test: token rejected'),
    );

    await expect(service.poll(subId)).resolves.toBeUndefined();

    const { rows } = await pool.query<{ needs_reauth: boolean }>(
      "SELECT needs_reauth FROM service_connection WHERE user_id = $1 AND provider = 'test'",
      [userId],
    );
    expect(rows).toEqual([{ needs_reauth: true }]);
    expect((await subscription(subId))?.last_error).toBe(
      'needs_reauth: Test: token rejected',
    );
  });
});
