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
import type { WorkflowRunService } from '../src/engine/workflow-run.service';
import { startPostgres } from './postgres';
import { until } from './until';

// ConfigModule validates when evaluated: stub first, then import fresh.
async function importWorker(url: string) {
  vi.stubEnv('DATABASE_URL', url);
  vi.stubEnv('SMTP_URL', 'smtp://mailpit:1025');
  vi.stubEnv('MAIL_FROM', 'AREA <no-reply@area.localhost>');
  vi.stubEnv('WEB_URL', 'http://localhost:8081');
  vi.stubEnv('LOG_LEVEL', 'silent');
  vi.resetModules();
  return {
    ...(await import('../src/worker.module.js')),
    ...(await import('../src/boss/boss.constants.js')),
    ...(await import('../src/db/db.constants.js')),
    ...(await import('../src/engine/workflow-run.service.js')),
    ...(await import('../src/nodes/node-registry.js')),
    ...(await import('../src/nodes/node.js')),
    ...(await import('../src/connections/connection-tokens.service.js')),
  };
}

const FIRST = { retryCount: 0, retryLimit: 3 };
const LAST = { retryCount: 3, retryLimit: 3 };

const reaction = (id: string, text: string, next: string | null = null) => ({
  id,
  kind: 'reaction',
  type: 'test.send',
  params: { text },
  next,
});
const trigger = (next: string) => ({
  id: 'trigger',
  kind: 'trigger',
  type: 'test.trigger',
  params: {},
  next,
});
const condition = (then: string | null, otherwise: string | null) => ({
  id: 'if',
  kind: 'condition',
  type: 'core.condition',
  params: {
    value: '{{ trigger.labels }}',
    operator: 'includes',
    operand: 'bug',
  },
  then,
  else: otherwise,
});
const chain = [
  trigger('a'),
  reaction('a', 'A {{ trigger.title }}', 'b'),
  reaction('b', 'B {{ a.url }}', 'c'),
  reaction('c', 'C'),
];

describe('workflow.run', () => {
  let stopPostgres: () => Promise<void>;
  let pool: Pool;
  let worker: INestApplicationContext;
  let boss: PgBoss;
  let modules: Awaited<ReturnType<typeof importWorker>>;
  let service: WorkflowRunService;
  const send = vi.fn<(params: { text: string }) => Promise<{ url: unknown }>>();
  const accessToken = vi.fn<() => Promise<string>>();

  beforeAll(async () => {
    const postgres = await startPostgres();
    stopPostgres = postgres.stop;
    pool = new Pool({ connectionString: postgres.url });
    modules = await importWorker(postgres.url);
    worker = await NestFactory.createApplicationContext(modules.WorkerModule, {
      logger: false,
    });
    boss = worker.get<PgBoss>(modules.PG_BOSS);
    // The tests call execute() themselves, with a provider of their own.
    await boss.offWork('workflow.run');
    const node = modules.defineReaction({
      type: 'test.send',
      params: z.object({ text: z.string().max(100) }),
      publishes: ['url'],
      run: send,
    });
    service = new modules.WorkflowRunService(
      boss,
      worker.get(modules.DRIZZLE_DB),
      new modules.NodeRegistry([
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
          nodes: [node],
        },
      ]),
      { accessToken } as unknown as ConnectionTokens,
    );
  }, 120_000);

  afterAll(async () => {
    await worker?.close();
    await pool?.end();
    await stopPostgres?.();
    vi.unstubAllEnvs();
  }, 120_000);

  beforeEach(async () => {
    await pool.query('TRUNCATE users CASCADE');
    send.mockReset();
    send.mockImplementation(async ({ text }) => ({ url: `u:${text}` }));
    accessToken.mockReset();
    accessToken.mockResolvedValue('tok');
  });

  async function seed(nodes: object[], labels = ['bug']) {
    const [userId, workflowId, runId] = [
      randomUUID(),
      randomUUID(),
      randomUUID(),
    ];
    await pool.query('INSERT INTO users (id, email) VALUES ($1, $2)', [
      userId,
      `${userId}@example.com`,
    ]);
    await pool.query(
      `WITH w AS (INSERT INTO workflow (id, user_id, name, current_version) VALUES ($1, $2, 'wf', 1))
       INSERT INTO workflow_version (workflow_id, version, definition) VALUES ($1, 1, $3)`,
      [workflowId, userId, JSON.stringify({ nodes })],
    );
    await pool.query(
      'INSERT INTO workflow_run (id, workflow_id, workflow_version) VALUES ($1, $2, 1)',
      [runId, workflowId],
    );
    await pool.query(
      "INSERT INTO node_run (run_id, node_id, status, output) VALUES ($1, 'trigger', 'succeeded', $2)",
      [runId, JSON.stringify({ title: 'T', labels })],
    );
    return { runId, userId, workflowId };
  }

  const run = async (id: string) =>
    (
      await pool.query('SELECT status, error FROM workflow_run WHERE id = $1', [
        id,
      ])
    ).rows[0];
  const statuses = async (id: string) =>
    Object.fromEntries(
      (
        await pool.query<{ node_id: string; status: string }>(
          'SELECT node_id, status FROM node_run WHERE run_id = $1',
          [id],
        )
      ).rows.map((r) => [r.node_id, r.status]),
    );
  const sent = () => send.mock.calls.map(([params]) => params.text);

  it('runs the reactions in order, each reading earlier outputs', async () => {
    const { runId } = await seed(chain);
    await service.execute(runId, FIRST);
    expect(sent()).toEqual(['A T', 'B u:A T', 'C']);
    expect(await run(runId)).toEqual({ status: 'succeeded', error: null });
    // A second delivery of a finished run does nothing.
    await service.execute(runId, FIRST);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('walks the version of the run, not the current one', async () => {
    const { runId, workflowId } = await seed([
      trigger('a'),
      reaction('a', 'v1'),
    ]);
    await pool.query(
      'INSERT INTO workflow_version (workflow_id, version, definition) VALUES ($1, 2, $2)',
      [
        workflowId,
        JSON.stringify({ nodes: [trigger('a'), reaction('a', 'v2')] }),
      ],
    );
    await pool.query('UPDATE workflow SET current_version = 2 WHERE id = $1', [
      workflowId,
    ]);
    await service.execute(runId, FIRST);
    expect(sent()).toEqual(['v1']);
  });

  it.each([
    [['bug'], 'yes', { yes: 'succeeded', no: 'skipped', no2: 'skipped' }],
    [['ui'], 'no', { yes: 'skipped', no: 'succeeded', no2: 'succeeded' }],
  ])('takes the branch for %s', async (labels, first, expected) => {
    const { runId } = await seed(
      [
        trigger('if'),
        condition('yes', 'no'),
        reaction('yes', 'yes'),
        reaction('no', 'no', 'no2'),
        reaction('no2', 'no2'),
      ],
      labels,
    );
    await service.execute(runId, FIRST);
    expect(sent()[0]).toBe(first);
    expect(await statuses(runId)).toEqual({
      trigger: 'succeeded',
      if: 'succeeded',
      ...expected,
    });
    expect((await run(runId)).status).toBe('succeeded');
  });

  it('succeeds on an empty branch', async () => {
    const { runId } = await seed(
      [trigger('if'), condition('a', null), reaction('a', 'A')],
      [],
    );
    await service.execute(runId, FIRST);
    expect(send).not.toHaveBeenCalled();
    expect((await statuses(runId)).a).toBe('skipped');
    expect((await run(runId)).status).toBe('succeeded');
  });

  it('resumes from the first unfinished node on retry', async () => {
    const { runId } = await seed(chain);
    send
      .mockResolvedValueOnce({ url: 'first' })
      .mockRejectedValueOnce(new Error('HTTP 503 secret'));
    await expect(service.execute(runId, FIRST)).rejects.toThrow(
      'provider_error: test.send: Error',
    );
    expect((await run(runId)).status).toBe('running');
    expect(await statuses(runId)).toEqual({
      trigger: 'succeeded',
      a: 'succeeded',
      b: 'failed',
    });

    await service.execute(runId, { retryCount: 1, retryLimit: 3 });
    expect(sent()).toEqual(['A T', 'B first', 'B first', 'C']);
    expect((await run(runId)).status).toBe('succeeded');
  });

  it('runs a node left running by a dead worker again', async () => {
    const { runId } = await seed([trigger('a'), reaction('a', 'A')]);
    await pool.query(
      "INSERT INTO node_run (run_id, node_id) VALUES ($1, 'a')",
      [runId],
    );
    await service.execute(runId, FIRST);
    expect(sent()).toEqual(['A']);
    expect((await statuses(runId)).a).toBe('succeeded');
  });

  it('fails the run on the last transient attempt', async () => {
    const { runId } = await seed(chain);
    send.mockRejectedValue(new TypeError('fetch failed'));
    await expect(service.execute(runId, LAST)).rejects.toThrow();
    expect(await run(runId)).toEqual({
      status: 'failed',
      error: 'provider_error: test.send: TypeError',
    });
    expect(await statuses(runId)).toEqual({
      trigger: 'succeeded',
      a: 'failed',
    });
  });

  it.each([
    [
      'a timeout',
      () => send.mockRejectedValue(new DOMException('x', 'TimeoutError')),
      /^timeout:/,
    ],
    [
      'an unpublished key',
      () => send.mockResolvedValue({ url: null }),
      /^missing_value: test\.send\.url$/,
    ],
    [
      'no connection',
      () => accessToken.mockRejectedValue(new Error()),
      /^internal:/,
    ],
  ])('records %s', async (name, arrange, error) => {
    const { runId } = await seed(chain);
    arrange();
    const done = service.execute(runId, LAST);
    // Only the unknown error is transient, so only it throws.
    if (name === 'no connection') await expect(done).rejects.toThrow();
    else await done;
    expect((await run(runId)).error).toMatch(error);
  });

  it.each([
    ['a missing value', '{{ trigger.due }}', 'missing_value: trigger.due'],
    [
      'invalid params',
      'x'.repeat(101),
      expect.stringMatching(/^invalid_params/),
    ],
  ])('fails at once on %s, without calling', async (_, text, error) => {
    const { runId } = await seed([trigger('a'), reaction('a', text)]);
    await service.execute(runId, FIRST);
    expect(send).not.toHaveBeenCalled();
    expect(await run(runId)).toEqual({ status: 'failed', error });
  });

  it('flags the connection when the token is rejected', async () => {
    const { runId, userId } = await seed(chain);
    await pool.query(
      "INSERT INTO service_connection (user_id, provider) VALUES ($1, 'test')",
      [userId],
    );
    send.mockRejectedValue(
      new modules.PermanentNodeError('needs_reauth', 'rejected'),
    );
    await service.execute(runId, FIRST);
    const { rows } = await pool.query(
      'SELECT needs_reauth FROM service_connection WHERE user_id = $1',
      [userId],
    );
    expect(rows).toEqual([{ needs_reauth: true }]);
  });

  it.each(['not_connected', 'needs_reauth'] as const)(
    'fails at once as %s when the connection is unusable',
    async (code) => {
      const { runId, userId } = await seed(chain);
      await pool.query(
        "INSERT INTO service_connection (user_id, provider) VALUES ($1, 'test')",
        [userId],
      );
      accessToken.mockRejectedValue(new modules.ConnectionError(code));
      await service.execute(runId, FIRST);
      expect(send).not.toHaveBeenCalled();
      expect(await run(runId)).toEqual({
        status: 'failed',
        error: `${code}: test.send`,
      });
      // Only a rejected token asks the user to reconnect.
      const { rows } = await pool.query(
        'SELECT needs_reauth FROM service_connection WHERE user_id = $1',
        [userId],
      );
      expect(rows).toEqual([{ needs_reauth: code === 'needs_reauth' }]);
    },
  );

  it('stops a cycle in the path', async () => {
    // The save check refuses cycles: written straight to the table.
    const { runId } = await seed([
      trigger('a'),
      reaction('a', 'A', 'b'),
      reaction('b', 'B', 'a'),
    ]);
    await service.execute(runId, FIRST);
    expect(sent()).toEqual(['A', 'B']);
    expect(await run(runId)).toEqual({
      status: 'failed',
      error: 'internal: cycle at a',
    });
  });

  it('skips a cycle in the branch not taken', async () => {
    const { runId } = await seed([
      trigger('if'),
      condition(null, 'x'),
      reaction('x', 'X', 'y'),
      reaction('y', 'Y', 'x'),
    ]);
    await service.execute(runId, FIRST);
    expect(send).not.toHaveBeenCalled();
    expect(await statuses(runId)).toEqual({
      trigger: 'succeeded',
      if: 'succeeded',
      x: 'skipped',
      y: 'skipped',
    });
    expect((await run(runId)).status).toBe('succeeded');
  });

  it('the dead letter fails the run and its running node', async () => {
    const { runId } = await seed(chain);
    await pool.query("UPDATE workflow_run SET status = 'running'");
    await pool.query(
      "INSERT INTO node_run (run_id, node_id) VALUES ($1, 'a')",
      [runId],
    );
    // Through the queue, to prove the worker listens on it.
    await boss.send('workflow.run.dead', { runId });
    await until(async () =>
      (await run(runId)).status === 'failed' ? true : undefined,
    );
    expect((await statuses(runId)).a).toBe('failed');
  }, 15_000);

  it('does nothing for a run that no longer exists', async () => {
    await expect(service.execute(randomUUID(), FIRST)).resolves.toBeUndefined();
  });

  it('a queued job is executed by the worker', async () => {
    // The real registry and handler: with no connection, the run fails as not_connected.
    const { runId } = await seed([
      trigger('a'),
      {
        id: 'a',
        kind: 'reaction',
        type: 'github.comment_issue',
        params: { repo: 'o/r', number: '1', body: 'hi' },
        next: null,
      },
    ]);
    const second = await NestFactory.createApplicationContext(
      modules.WorkerModule,
      { logger: false },
    );
    try {
      await second.get<PgBoss>(modules.PG_BOSS).send('workflow.run', { runId });
      const error = await until(async () => {
        const row = await run(runId);
        return row.status === 'failed' ? (row.error as string) : undefined;
      });
      expect(error).toBe('not_connected: github.comment_issue');
    } finally {
      await second.close();
    }
  }, 30_000);
});
