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
import { HOOK_POLL_QUEUE } from '../src/hooks/hook-poll.queue';
import { HOOK_TICK_CRON, HOOK_TICK_QUEUE } from '../src/hooks/hook.constants';
import { startPostgres } from './postgres';
import { until } from './until';

async function importWorker(url: string) {
  vi.stubEnv('DATABASE_URL', url);
  vi.stubEnv('SMTP_URL', 'smtp://mailpit:1025');
  vi.stubEnv('MAIL_FROM', 'AREA <no-reply@area.localhost>');
  vi.stubEnv('WEB_URL', 'http://localhost:8081');
  vi.stubEnv('LOG_LEVEL', 'silent');
  vi.resetModules();
  const { WorkerModule } = await import('../src/worker.module.js');
  const { PG_BOSS } = await import('../src/boss/boss.constants.js');
  const { HookTickService } = await import('../src/hooks/hook-tick.service.js');
  return { WorkerModule, PG_BOSS, HookTickService };
}

describe('hook.tick', () => {
  let stopPostgres: () => Promise<void>;
  let pool: Pool;
  let worker: INestApplicationContext;
  let boss: PgBoss;
  let tick: () => Promise<number>;

  beforeAll(async () => {
    const postgres = await startPostgres();
    stopPostgres = postgres.stop;
    pool = new Pool({ connectionString: postgres.url });
    const modules = await importWorker(postgres.url);
    worker = await NestFactory.createApplicationContext(modules.WorkerModule, {
      logger: false,
    });
    boss = worker.get<PgBoss>(modules.PG_BOSS);
    // These tests inspect queued hook.poll jobs: the worker's own poll handler must not take them.
    await boss.offWork(HOOK_POLL_QUEUE);
    const service = worker.get(modules.HookTickService);
    tick = () => service.tick();
  }, 120_000);

  afterAll(async () => {
    await worker?.close();
    await pool?.end();
    await stopPostgres?.();
    vi.unstubAllEnvs();
  }, 120_000);

  beforeEach(async () => {
    await pool.query('TRUNCATE users CASCADE');
    await pool.query('DELETE FROM pgboss.job WHERE name = $1', [
      HOOK_POLL_QUEUE,
    ]);
  });

  async function seedWorkflow(opts: {
    userId: string;
    enabled?: boolean;
    provider?: string | null;
    due?: boolean;
  }): Promise<string> {
    const wfId = randomUUID();
    const subId = randomUUID();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'INSERT INTO workflow (id, user_id, name, enabled, current_version) VALUES ($1, $2, $3, $4, 1)',
        [wfId, opts.userId, 'wf', opts.enabled ?? true],
      );
      await client.query(
        'INSERT INTO workflow_version (workflow_id, version, definition) VALUES ($1, 1, $2)',
        [wfId, JSON.stringify({ nodes: [] })],
      );
      await client.query(
        `INSERT INTO hook_subscription (id, workflow_id, provider, trigger_type, next_run_at)
         VALUES ($1, $2, $3, $4, now() + ($5 * interval '1 minute'))`,
        [
          subId,
          wfId,
          opts.provider === undefined ? 'github' : opts.provider,
          'test.trigger',
          opts.due === false ? 5 : -1,
        ],
      );
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    return subId;
  }

  it('creates exclusive queues and schedules hook.tick every minute', async () => {
    const tickQueue = await boss.getQueue(HOOK_TICK_QUEUE);
    expect(tickQueue).toMatchObject({ policy: 'exclusive', retryLimit: 0 });

    const pollQueue = await boss.getQueue(HOOK_POLL_QUEUE);
    expect(pollQueue).toMatchObject({ policy: 'exclusive' });

    const schedules = await boss.getSchedules();
    expect(
      schedules.filter(
        (s) => s.name === HOOK_TICK_QUEUE && s.cron === HOOK_TICK_CRON,
      ),
    ).toHaveLength(1);
  });

  it('enqueues hook.poll only for due, enabled, non-telegram subscriptions with valid connections', async () => {
    const userId = randomUUID();
    await pool.query(
      'INSERT INTO users (id, email, email_verified_at) VALUES ($1, $2, now())',
      [userId, `${userId}@example.com`],
    );
    await pool.query(
      "INSERT INTO service_connection (user_id, provider, needs_reauth) VALUES ($1, 'github', false), ($1, 'todoist', true), ($1, 'telegram', false)",
      [userId],
    );

    const dueGithub = await seedWorkflow({ userId, provider: 'github' });
    const dueTimer = await seedWorkflow({ userId, provider: null });
    // Excluded cases:
    await seedWorkflow({ userId, provider: 'github', due: false });
    await seedWorkflow({ userId, provider: 'github', enabled: false });
    await seedWorkflow({ userId, provider: 'todoist' }); // needs_reauth = true
    await seedWorkflow({ userId, provider: 'gmail' }); // no service_connection
    await seedWorkflow({ userId, provider: 'telegram' }); // handled by telegram.poll

    const count = await tick();
    expect(count).toBe(2);

    const jobs = await boss.fetch<{ subscriptionId: string }>(HOOK_POLL_QUEUE, {
      batchSize: 10,
    });
    expect(jobs.map((j) => j.data.subscriptionId).sort()).toEqual(
      [dueGithub, dueTimer].sort(),
    );
  });

  it('queues one poll per subscription however many ticks run before it', async () => {
    const userId = randomUUID();
    await pool.query(
      'INSERT INTO users (id, email, email_verified_at) VALUES ($1, $2, now())',
      [userId, `${userId}@example.com`],
    );
    const subs = [
      await seedWorkflow({ userId, provider: null }),
      await seedWorkflow({ userId, provider: null }),
    ];

    await tick();
    await tick();

    const { rows } = await pool.query<{ singleton_key: string }>(
      'SELECT singleton_key FROM pgboss.job WHERE name = $1',
      [HOOK_POLL_QUEUE],
    );
    expect(rows.map((r) => r.singleton_key).sort()).toEqual(subs.sort());
  });

  it('refuses duplicate hook.poll jobs while one is queued and runs via hook.tick queue', async () => {
    const userId = randomUUID();
    await pool.query(
      'INSERT INTO users (id, email, email_verified_at) VALUES ($1, $2, now())',
      [userId, `${userId}@example.com`],
    );
    const dueTimer = await seedWorkflow({ userId, provider: null });

    await boss.send(HOOK_TICK_QUEUE, {});
    await until(async () => {
      const { rows } = await pool.query<{ count: string }>(
        'SELECT count(*)::text AS count FROM pgboss.job WHERE name = $1',
        [HOOK_POLL_QUEUE],
      );
      return Number(rows[0]?.count) === 1 ? true : undefined;
    });

    // Second tick while the first hook.poll is still queued must not enqueue a duplicate.
    await tick();
    const jobs = await boss.fetch<{ subscriptionId: string }>(HOOK_POLL_QUEUE, {
      batchSize: 10,
    });
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.data.subscriptionId).toBe(dueTimer);
  }, 15_000);
});
