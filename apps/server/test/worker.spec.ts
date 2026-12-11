import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Pool } from 'pg';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { startPostgres } from './postgres';

const QUEUE = 'worker.heartbeat';

// ConfigModule validates when evaluated: stub first, then import fresh.
async function importWorker(url: string) {
  vi.stubEnv('DATABASE_URL', url);
  vi.stubEnv('SMTP_URL', 'smtp://mailpit:1025');
  vi.stubEnv('MAIL_FROM', 'AREA <no-reply@area.localhost>');
  vi.stubEnv('WEB_URL', 'http://localhost:8081');
  vi.stubEnv('LOG_LEVEL', 'silent');
  vi.resetModules();
  const { WorkerModule } = await import('../src/worker.module.js');
  const { PG_BOSS } = await import('../src/boss/boss.constants.js');
  const { HeartbeatService } =
    await import('../src/health/heartbeat.service.js');
  return { WorkerModule, PG_BOSS, HeartbeatService };
}

async function until<T>(
  read: () => Promise<T | undefined>,
  timeoutMs = 10_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error('timed out waiting');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

describe('worker with migrations applied', () => {
  let stopPostgres: () => Promise<void>;
  let pool: Pool;
  let worker: INestApplicationContext;
  let boss: PgBoss;
  let beat: () => Promise<void>;
  let url: string;
  let modules: Awaited<ReturnType<typeof importWorker>>;

  beforeAll(async () => {
    const postgres = await startPostgres();
    stopPostgres = postgres.stop;
    url = postgres.url;
    pool = new Pool({ connectionString: url });
    modules = await importWorker(url);
    worker = await NestFactory.createApplicationContext(modules.WorkerModule, {
      logger: false,
    });
    boss = worker.get<PgBoss>(modules.PG_BOSS);
    const heartbeat = worker.get(modules.HeartbeatService);
    beat = () => heartbeat.beat();
  }, 120_000);

  afterAll(async () => {
    await worker?.close();
    await pool?.end();
    await stopPostgres?.();
    vi.unstubAllEnvs();
  }, 120_000);

  it('creates worker.heartbeat as an exclusive queue with no retry', async () => {
    const queue = await boss.getQueue(QUEUE);
    expect(queue).toMatchObject({ policy: 'exclusive', retryLimit: 0 });
  });

  it('schedules worker.heartbeat every minute', async () => {
    const schedules = await boss.getSchedules();
    expect(
      schedules.filter((s) => s.name === QUEUE && s.cron === '* * * * *'),
    ).toHaveLength(1);
    expect(schedules.filter((s) => s.name === QUEUE)).toHaveLength(1);
  });

  it('a heartbeat job writes beat_at from the database clock', async () => {
    await boss.send(QUEUE, {});
    const age = await until(async () => {
      const { rows } = await pool.query<{ age: number }>(
        'SELECT abs(extract(epoch from now() - beat_at))::float8 AS age FROM worker_heartbeat',
      );
      return rows[0]?.age;
    });
    expect(age).toBeLessThan(5);
    const { rows } = await pool.query('SELECT 1 FROM worker_heartbeat');
    expect(rows).toHaveLength(1);
  }, 15_000);

  it('a second beat updates the same row', async () => {
    await beat();
    const first = await pool.query<{ beat_at: Date }>(
      'SELECT beat_at FROM worker_heartbeat',
    );
    await beat();
    const second = await pool.query<{ beat_at: Date }>(
      'SELECT beat_at FROM worker_heartbeat',
    );
    expect(first.rows).toHaveLength(1);
    expect(second.rows).toHaveLength(1);
    expect(second.rows[0]!.beat_at.getTime()).toBeGreaterThanOrEqual(
      first.rows[0]!.beat_at.getTime(),
    );
  });
});

describe('two workers starting together', () => {
  let stopPostgres: () => Promise<void>;
  let url: string;

  beforeAll(async () => {
    const postgres = await startPostgres();
    stopPostgres = postgres.stop;
    url = postgres.url;
  }, 120_000);

  afterAll(async () => {
    await stopPostgres?.();
    vi.unstubAllEnvs();
  }, 120_000);

  it('starts two workers on the same database', async () => {
    const { WorkerModule, PG_BOSS } = await importWorker(url);
    const results = await Promise.allSettled([
      NestFactory.createApplicationContext(WorkerModule, { logger: false }),
      NestFactory.createApplicationContext(WorkerModule, { logger: false }),
    ]);
    const workers = results.flatMap((r) =>
      r.status === 'fulfilled' ? [r.value] : [],
    );
    try {
      const failed = results.find((r) => r.status === 'rejected');
      if (failed) throw failed.reason;
      const boss = workers[0]!.get<PgBoss>(PG_BOSS);
      const queues = await boss.getQueues();
      expect(queues.filter((q) => q.name === QUEUE)).toHaveLength(1);
      const schedules = await boss.getSchedules();
      expect(schedules.filter((s) => s.name === QUEUE)).toHaveLength(1);
    } finally {
      await Promise.all(workers.map((w) => w.close()));
    }
  }, 60_000);
});

describe('worker on a database without migrations', () => {
  let stopPostgres: () => Promise<void>;
  let pool: Pool;
  let worker: INestApplicationContext;
  let boss: PgBoss;

  beforeAll(async () => {
    const postgres = await startPostgres({ migrate: false });
    stopPostgres = postgres.stop;
    pool = new Pool({ connectionString: postgres.url });
    const modules = await importWorker(postgres.url);
    worker = await NestFactory.createApplicationContext(modules.WorkerModule, {
      logger: false,
    });
    boss = worker.get<PgBoss>(modules.PG_BOSS);
  }, 120_000);

  afterAll(async () => {
    await worker?.close();
    await pool?.end();
    await stopPostgres?.();
    vi.unstubAllEnvs();
  }, 120_000);

  it('does not run migrations', async () => {
    const { rows } = await pool.query<{ table: string | null }>(
      "SELECT to_regclass('public.worker_heartbeat') AS table",
    );
    expect(rows[0]?.table).toBeNull();
  });

  it('stays up when the table does not exist yet', async () => {
    const id = await boss.send(QUEUE, {});
    expect(id).toEqual(expect.any(String));
    const state = await until(async () => {
      const job = await boss.getJobById(QUEUE, id!);
      return job?.state === 'failed' ? job.state : undefined;
    });
    expect(state).toBe('failed');
    await expect(boss.getQueue(QUEUE)).resolves.toMatchObject({
      name: QUEUE,
    });
  }, 15_000);
});
