import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { Provider } from '../src/integrations/provider';
import { defineReaction, defineTrigger } from '../src/nodes/node';
import { request } from './contract';
import { signJwt } from './jwt';
import { startPostgres } from './postgres';

const acme: Provider = {
  id: 'acme',
  connect: {
    kind: 'oauth2',
    authorizationUrl: 'https://acme.test/authorize',
    tokenUrl: 'https://acme.test/token',
    scopes: [],
    clientIdEnv: 'ACME_CLIENT_ID',
    clientSecretEnv: 'ACME_CLIENT_SECRET',
  },
  nodes: [
    defineTrigger({
      type: 'acme.new_item',
      params: z.object({ repo: z.string().min(1) }),
      publishes: ['title'],
      poll: async () => ({ cursor: {}, events: [] }),
    }),
    defineReaction({
      type: 'acme.notify',
      params: z.object({ text: z.string() }),
      publishes: [],
      run: async () => ({}),
    }),
  ],
};

const reaction = (id: string, next: string | null) => ({
  id,
  kind: 'reaction',
  type: 'acme.notify',
  params: { text: 'hi' },
  next,
});

const workflowBody = (extra: boolean = false) => ({
  name: 'My workflow',
  nodes: [
    {
      id: 'trigger',
      kind: 'trigger',
      type: 'acme.new_item',
      params: { repo: 'a/b' },
      next: 'n1',
    },
    reaction('n1', extra ? 'n2' : null),
    ...(extra ? [reaction('n2', null)] : []),
  ],
});

describe('runs api', () => {
  let stopPostgres: () => Promise<void>;
  let pool: Pool;
  let app: NestExpressApplication;

  beforeAll(async () => {
    const postgres = await startPostgres();
    stopPostgres = postgres.stop;
    pool = new Pool({ connectionString: postgres.url });
    // ConfigModule validates when evaluated: stub first, then import fresh.
    vi.stubEnv('DATABASE_URL', postgres.url);
    vi.stubEnv('LOG_LEVEL', 'silent');
    vi.stubEnv('SMTP_URL', 'smtp://mailpit:1025');
    vi.stubEnv('MAIL_FROM', 'AREA <no-reply@area.localhost>');
    vi.stubEnv('WEB_URL', 'http://localhost:8081');
    vi.resetModules();
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.js');
    const { PROVIDERS } =
      await import('../src/connections/connections.service.js');
    const { CATALOG } = await import('../src/catalog/catalog.controller.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PROVIDERS)
      .useValue([acme])
      // The fake provider has no translations; the catalogue is not under test here.
      .overrideProvider(CATALOG)
      .useValue({ version: 1, services: [] })
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({
      bufferLogs: true,
    });
    configureApp(app);
    await app.init();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await stopPostgres?.();
    vi.unstubAllEnvs();
  }, 120_000);

  async function newUser(): Promise<string> {
    const id = randomUUID();
    await pool.query(
      'INSERT INTO users (id, email, email_verified_at) VALUES ($1, $2, now())',
      [id, `${id}@example.org`],
    );
    const now = Math.floor(Date.now() / 1000);
    const jwt = signJwt(
      { sub: id, iat: now, exp: now + 900 },
      process.env.JWT_SECRET!,
    );
    return `Bearer ${jwt}`;
  }

  const http = () => request(app.getHttpServer());

  async function newWorkflow(bearer: string): Promise<string> {
    const res = await http()
      .post('/api/workflows')
      .set('Authorization', bearer)
      .send(workflowBody());
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  async function insertRun(
    workflowId: string,
    createdAt: string,
    version = 1,
  ): Promise<string> {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO workflow_run (workflow_id, workflow_version, status, created_at)
       VALUES ($1, $2, 'queued', $3) RETURNING id`,
      [workflowId, version, createdAt],
    );
    return rows[0]!.id;
  }

  const listRuns = (bearer: string, id: string, query = '') =>
    http()
      .get(`/api/workflows/${id}/runs${query}`)
      .set('Authorization', bearer);

  const getRun = (bearer: string, id: string, runId: string) =>
    http()
      .get(`/api/workflows/${id}/runs/${runId}`)
      .set('Authorization', bearer);

  it('lists runs newest first', async () => {
    const bearer = await newUser();
    const id = await newWorkflow(bearer);
    const older = await insertRun(id, '2026-01-01T00:00:00Z');
    const newest = await insertRun(id, '2026-01-03T00:00:00Z');
    const middle = await insertRun(id, '2026-01-02T00:00:00Z');

    const res = await listRuns(bearer, id);

    expect(res.status).toBe(200);
    expect(res.body.nextCursor).toBeNull();
    expect(res.body.items.map((r: { id: string }) => r.id)).toEqual([
      newest,
      middle,
      older,
    ]);
    expect(res.body.items[0]).toEqual({
      id: newest,
      workflowVersion: 1,
      status: 'queued',
      error: null,
      createdAt: '2026-01-03T00:00:00.000Z',
      startedAt: null,
      finishedAt: null,
    });
  });

  it('paginates ties on createdAt by id', async () => {
    const bearer = await newUser();
    const id = await newWorkflow(bearer);
    const all: string[] = [];
    for (let i = 0; i < 5; i++)
      all.push(await insertRun(id, '2026-01-01T00:00:00Z'));

    const seen: string[] = [];
    const sizes: number[] = [];
    let query = '?limit=2';
    for (;;) {
      const res = await listRuns(bearer, id, query);
      expect(res.status).toBe(200);
      const ids = res.body.items.map((r: { id: string }) => r.id);
      seen.push(...ids);
      sizes.push(ids.length);
      if (res.body.nextCursor === null) break;
      query = `?limit=2&cursor=${res.body.nextCursor}`;
    }

    expect(sizes).toEqual([2, 2, 1]);
    expect(seen).toEqual([...all].sort().reverse());
  });

  it('paginates runs apart by microseconds', async () => {
    const bearer = await newUser();
    const id = await newWorkflow(bearer);
    const later = await insertRun(id, '2026-01-01T00:00:00.123456Z');
    const earlier = await insertRun(id, '2026-01-01T00:00:00.123400Z');

    const first = await listRuns(bearer, id, '?limit=1');
    const second = await listRuns(
      bearer,
      id,
      `?limit=1&cursor=${first.body.nextCursor}`,
    );

    expect(first.body.items[0].id).toBe(later);
    expect(second.body.items.map((r: { id: string }) => r.id)).toEqual([
      earlier,
    ]);
  });

  it('answers an empty page for a workflow without runs', async () => {
    const bearer = await newUser();
    const id = await newWorkflow(bearer);

    const res = await listRuns(bearer, id);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [], nextCursor: null });
  });

  it.each(['?cursor=zzz', '?limit=101'])('400 on %s', async (query) => {
    const bearer = await newUser();
    const id = await newWorkflow(bearer);

    const res = await listRuns(bearer, id, query);

    expect(res.status).toBe(400);
    expect(res.body.type).toBe('/errors/validation');
  });

  it("404 on another user's workflow", async () => {
    const owner = await newUser();
    const id = await newWorkflow(owner);
    const runId = await insertRun(id, '2026-01-01T00:00:00Z');
    const other = await newUser();

    expect((await listRuns(other, id)).status).toBe(404);
    expect((await getRun(other, id, runId)).status).toBe(404);
  });

  it('400 on a non-UUID :id or :runId', async () => {
    const bearer = await newUser();
    const id = await newWorkflow(bearer);

    expect((await listRuns(bearer, 'nope')).status).toBe(400);
    expect((await getRun(bearer, id, 'nope')).status).toBe(400);
  });

  it('run detail lists every node with pending', async () => {
    const bearer = await newUser();
    const id = await newWorkflow(bearer);
    const runId = await insertRun(id, '2026-01-01T00:00:00Z');
    await pool.query(
      `INSERT INTO node_run (run_id, node_id, status, output, started_at, finished_at)
       VALUES ($1, 'trigger', 'succeeded', '{"title": "x"}', '2026-01-01T00:00:01Z', '2026-01-01T00:00:02Z')`,
      [runId],
    );

    const res = await getRun(bearer, id, runId);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(runId);
    expect(res.body.nodes).toEqual([
      {
        nodeId: 'trigger',
        type: 'acme.new_item',
        status: 'succeeded',
        output: { title: 'x' },
        error: null,
        startedAt: '2026-01-01T00:00:01.000Z',
        finishedAt: '2026-01-01T00:00:02.000Z',
      },
      {
        nodeId: 'n1',
        type: 'acme.notify',
        status: 'pending',
        output: null,
        error: null,
        startedAt: null,
        finishedAt: null,
      },
    ]);
  });

  it("nodes follow the run's version", async () => {
    const bearer = await newUser();
    const id = await newWorkflow(bearer);
    const runId = await insertRun(id, '2026-01-01T00:00:00Z', 1);
    const put = await http()
      .put(`/api/workflows/${id}`)
      .set('Authorization', bearer)
      .send(workflowBody(true));
    expect(put.status).toBe(200);

    const res = await getRun(bearer, id, runId);

    expect(res.status).toBe(200);
    expect(res.body.nodes.map((n: { nodeId: string }) => n.nodeId)).toEqual([
      'trigger',
      'n1',
    ]);
  });

  it('404 for a run of another workflow', async () => {
    const bearer = await newUser();
    const a = await newWorkflow(bearer);
    const b = await newWorkflow(bearer);
    const runOfB = await insertRun(b, '2026-01-01T00:00:00Z');

    expect((await getRun(bearer, a, runOfB)).status).toBe(404);
  });
});
