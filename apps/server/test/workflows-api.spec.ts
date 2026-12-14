import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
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
import { HOOK_POLL_QUEUE } from '../src/hooks/hook-poll.queue';
import type { Provider } from '../src/integrations/provider';
import { defineReaction, defineTrigger } from '../src/nodes/node';
import { request } from './contract';
import { signJwt } from './jwt';
import { startPostgres } from './postgres';

const connect = {
  kind: 'oauth2',
  authorizationUrl: 'https://acme.test/authorize',
  tokenUrl: 'https://acme.test/token',
  scopes: [],
  clientIdEnv: 'ACME_CLIENT_ID',
  clientSecretEnv: 'ACME_CLIENT_SECRET',
} as const;

const acme: Provider = {
  id: 'acme',
  connect,
  nodes: [
    defineTrigger({
      type: 'acme.new_item',
      params: z.object({ repo: z.string().min(1) }),
      publishes: ['title'],
      poll: async () => ({ cursor: {}, events: [] }),
    }),
    defineTrigger({
      type: 'acme.new_comment',
      params: z.object({ repo: z.string().min(1) }),
      publishes: ['body'],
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

type Body = { name: string; nodes: unknown[] };

const workflowBody = (
  params: Record<string, unknown> = { repo: 'a/b' },
  type = 'acme.new_item',
): Body => ({
  name: 'My workflow',
  nodes: [
    { id: 'trigger', kind: 'trigger', type, params, next: 'n1' },
    {
      id: 'n1',
      kind: 'reaction',
      type: 'acme.notify',
      params: { text: 'hi' },
      next: null,
      ui: { x: 10, y: 20 },
    },
  ],
});

describe('workflows api', () => {
  let stopPostgres: () => Promise<void>;
  let pool: Pool;
  let app: NestExpressApplication;
  let boss: PgBoss;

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
    const { PG_BOSS } = await import('../src/boss/boss.constants.js');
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
    boss = app.get<PgBoss>(PG_BOSS);
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await stopPostgres?.();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  }, 120_000);

  beforeEach(async () => {
    vi.restoreAllMocks();
    await clearPollJobs();
  });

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

  const create = (bearer: string, body: object = workflowBody()) =>
    http().post('/api/workflows').set('Authorization', bearer).send(body);

  const list = (bearer: string) =>
    http().get('/api/workflows').set('Authorization', bearer);

  const get = (bearer: string, id: string) =>
    http().get(`/api/workflows/${id}`).set('Authorization', bearer);

  const patch = (bearer: string, id: string, body: object) =>
    http()
      .patch(`/api/workflows/${id}`)
      .set('Authorization', bearer)
      .send(body);

  const del = (bearer: string, id: string) =>
    http().delete(`/api/workflows/${id}`).set('Authorization', bearer);

  const put = (bearer: string, id: string, body: object) =>
    http().put(`/api/workflows/${id}`).set('Authorization', bearer).send(body);

  async function created(bearer: string, body?: Body): Promise<string> {
    const res = await create(bearer, body);
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  const subscription = async (workflowId: string) =>
    (
      await pool.query(
        'SELECT id, provider, trigger_type, params, cursor FROM hook_subscription WHERE workflow_id = $1',
        [workflowId],
      )
    ).rows[0];

  const pollJobs = async () =>
    (
      await pool.query<{ data: unknown; singleton_key: string }>(
        'SELECT data, singleton_key FROM pgboss.job WHERE name = $1',
        [HOOK_POLL_QUEUE],
      )
    ).rows;

  const clearPollJobs = () =>
    pool.query('DELETE FROM pgboss.job WHERE name = $1', [HOOK_POLL_QUEUE]);

  const seedCursor = (subscriptionId: string) =>
    pool.query(
      `UPDATE hook_subscription SET cursor = '{"since": "x"}' WHERE id = $1`,
      [subscriptionId],
    );

  const versions = async (workflowId: string) =>
    (
      await pool.query<{ version: number }>(
        'SELECT version FROM workflow_version WHERE workflow_id = $1 ORDER BY version',
        [workflowId],
      )
    ).rows.map((r) => r.version);

  it('refuses every route without an access token', async () => {
    const id = randomUUID();
    expect((await http().get('/api/workflows')).status).toBe(401);
    expect((await http().post('/api/workflows')).status).toBe(401);
    expect((await http().get(`/api/workflows/${id}`)).status).toBe(401);
    expect((await http().put(`/api/workflows/${id}`)).status).toBe(401);
    expect((await http().patch(`/api/workflows/${id}`)).status).toBe(401);
    expect((await http().delete(`/api/workflows/${id}`)).status).toBe(401);
  });

  it('creates a workflow, its first version and its subscription, then sends the baseline poll', async () => {
    const bearer = await newUser();

    const res = await create(bearer);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      name: 'My workflow',
      enabled: true,
      version: 1,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
      nodes: workflowBody().nodes,
    });
    expect(await versions(res.body.id)).toEqual([1]);
    const sub = await subscription(res.body.id);
    expect(sub).toMatchObject({
      provider: 'acme',
      trigger_type: 'acme.new_item',
      params: { repo: 'a/b' },
      cursor: null,
    });
    expect(await pollJobs()).toEqual([
      { data: { subscriptionId: sub.id }, singleton_key: sub.id },
    ]);
  });

  it('stores parsed params: unknown keys are dropped', async () => {
    const bearer = await newUser();

    const res = await create(bearer, workflowBody({ repo: 'a/b', extra: 1 }));

    expect(res.status).toBe(201);
    expect(res.body.nodes[0].params).toEqual({ repo: 'a/b' });
    expect((await subscription(res.body.id)).params).toEqual({ repo: 'a/b' });
  });

  it('points a structure error at the node and field, and stores nothing', async () => {
    const bearer = await newUser();
    const body = workflowBody();
    (body.nodes[1] as { type: string }).type = 'acme.unknown';
    const before = (await pool.query('SELECT count(*) FROM workflow')).rows[0];

    const res = await create(bearer, body);

    expect(res.status).toBe(400);
    expect(res.body.type).toBe('/errors/validation');
    expect(res.body.errors).toContainEqual(
      expect.objectContaining({
        pointer: '#/nodes/1/type',
        code: 'unknown_node_type',
      }),
    );
    expect((await pool.query('SELECT count(*) FROM workflow')).rows[0]).toEqual(
      before,
    );
    expect(await pollJobs()).toEqual([]);
  });

  it('refuses a {{ }} reference to a key no earlier node declares', async () => {
    const bearer = await newUser();
    const body = workflowBody();
    (body.nodes[1] as { params: unknown }).params = {
      text: 'New: {{ trigger.title }} {{ trigger.subjct }}',
    };

    const res = await create(bearer, body);

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([
      expect.objectContaining({
        pointer: '#/nodes/1/params/text',
        code: 'unknown_reference',
        reference: 'trigger.subjct',
      }),
    ]);
    expect(await pollJobs()).toEqual([]);
  });

  it('points a params error into the body', async () => {
    const bearer = await newUser();

    const res = await create(bearer, workflowBody({ repo: '' }));

    expect(res.status).toBe(400);
    expect(res.body.errors).toContainEqual(
      expect.objectContaining({ pointer: '#/nodes/0/params/repo' }),
    );
  });

  it('refuses a blank name', async () => {
    const bearer = await newUser();

    const res = await create(bearer, { ...workflowBody(), name: '   ' });

    expect(res.status).toBe(400);
    expect(res.body.errors).toContainEqual(
      expect.objectContaining({ pointer: '#/name' }),
    );
  });

  it('lists only the caller’s workflows, newest first, without definitions', async () => {
    const alice = await newUser();
    const bob = await newUser();
    const first = await created(alice);
    const second = await created(alice);
    await created(bob);

    const res = await list(alice);

    expect(res.status).toBe(200);
    expect(res.body.map((w: { id: string }) => w.id)).toEqual([second, first]);
    expect(res.body[0]).not.toHaveProperty('nodes');
  });

  it('returns the current version and hides another user’s workflow', async () => {
    const alice = await newUser();
    const bob = await newUser();
    const id = await created(alice);

    const own = await get(alice, id);
    const foreign = await get(bob, id);
    const missing = await get(alice, randomUUID());

    expect(own.status).toBe(200);
    expect(own.body).toMatchObject({ id, version: 1 });
    expect(own.body.nodes).toEqual(workflowBody().nodes);
    expect(foreign.status).toBe(404);
    expect(foreign.body.type).toBe('/errors/not-found');
    expect(missing.status).toBe(404);
  });

  it('answers 400 to an id that is not a uuid', async () => {
    const bearer = await newUser();

    const res = await get(bearer, 'not-a-uuid');

    expect(res.status).toBe(400);
    expect(res.body.type).toBe('/errors/validation');
  });

  it('saves a new version and keeps the subscription and its cursor when the trigger is unchanged', async () => {
    const bearer = await newUser();
    const id = await created(bearer);
    const before = await subscription(id);
    await seedCursor(before.id);
    await clearPollJobs();
    const body = workflowBody();
    body.name = 'Renamed';
    (body.nodes[1] as { params: unknown }).params = { text: 'changed' };

    const res = await put(bearer, id, body);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id, name: 'Renamed', version: 2 });
    expect(await versions(id)).toEqual([1, 2]);
    expect(await subscription(id)).toMatchObject({
      id: before.id,
      cursor: { since: 'x' },
    });
    expect(await pollJobs()).toEqual([]);
  });

  it('replaces the subscription, resetting the cursor, when the trigger params change', async () => {
    const bearer = await newUser();
    const id = await created(bearer);
    const before = await subscription(id);
    await seedCursor(before.id);
    await pool.query(
      `INSERT INTO hook_event (subscription_id, external_id, payload) VALUES ($1, 'e1', '{}')`,
      [before.id],
    );

    const res = await put(bearer, id, workflowBody({ repo: 'c/d' }));

    expect(res.status).toBe(200);
    const after = await subscription(id);
    expect(after.id).not.toBe(before.id);
    expect(after).toMatchObject({ params: { repo: 'c/d' }, cursor: null });
    expect(
      (
        await pool.query(
          'SELECT count(*)::int AS n FROM hook_event WHERE subscription_id = $1',
          [before.id],
        )
      ).rows[0].n,
    ).toBe(0);
    expect(await pollJobs()).toContainEqual({
      data: { subscriptionId: after.id },
      singleton_key: after.id,
    });
  });

  it('replaces the subscription when the trigger type changes', async () => {
    const bearer = await newUser();
    const id = await created(bearer);
    const before = await subscription(id);

    const res = await put(
      bearer,
      id,
      workflowBody({ repo: 'a/b' }, 'acme.new_comment'),
    );

    expect(res.status).toBe(200);
    const after = await subscription(id);
    expect(after).toMatchObject({
      trigger_type: 'acme.new_comment',
      cursor: null,
    });
    expect(after.id).not.toBe(before.id);
  });

  it('numbers concurrent saves of one workflow in turn', async () => {
    const bearer = await newUser();
    const id = await created(bearer);

    const results = await Promise.all(
      [1, 2, 3, 4].map(() => put(bearer, id, workflowBody())),
    );

    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(await versions(id)).toEqual([1, 2, 3, 4, 5]);
  });

  it('leaves exactly one subscription after concurrent saves that each change the trigger', async () => {
    const bearer = await newUser();
    const id = await created(bearer);
    const repos = ['c/1', 'c/2', 'c/3', 'c/4'];

    const results = await Promise.all(
      repos.map((repo) => put(bearer, id, workflowBody({ repo }))),
    );

    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    const { rows } = await pool.query(
      'SELECT params, cursor FROM hook_subscription WHERE workflow_id = $1',
      [id],
    );
    expect(rows).toHaveLength(1);
    // The last save to take the lock wins, and its trigger is the current version's.
    const current = await get(bearer, id);
    expect(rows[0]).toEqual({
      params: current.body.nodes[0].params,
      cursor: null,
    });
  });

  it('does not save over another user’s workflow', async () => {
    const alice = await newUser();
    const bob = await newUser();
    const id = await created(alice);

    const res = await put(bob, id, workflowBody({ repo: 'evil/x' }));

    expect(res.status).toBe(404);
    expect(await versions(id)).toEqual([1]);
    expect((await subscription(id)).params).toEqual({ repo: 'a/b' });
  });

  it('validates the definition on update too', async () => {
    const bearer = await newUser();
    const id = await created(bearer);
    const body = workflowBody();
    (body.nodes[0] as { next: string }).next = 'nowhere';

    const res = await put(bearer, id, body);

    expect(res.status).toBe(400);
    expect(res.body.errors).toContainEqual(
      expect.objectContaining({
        pointer: '#/nodes/0/next',
        code: 'unknown_node_target',
      }),
    );
    expect(await versions(id)).toEqual([1]);
  });

  it('toggles enabled without touching the version or the subscription', async () => {
    const bearer = await newUser();
    const id = await created(bearer);
    const before = await subscription(id);
    await clearPollJobs();

    const off = await patch(bearer, id, { enabled: false });
    const on = await patch(bearer, id, { enabled: true });

    expect(off.status).toBe(200);
    expect(off.body).toMatchObject({ id, enabled: false, version: 1 });
    expect(on.body.enabled).toBe(true);
    expect(await subscription(id)).toEqual(before);
    expect(await pollJobs()).toEqual([]);
  });

  it('refuses a PATCH body other than { enabled }', async () => {
    const bearer = await newUser();
    const id = await created(bearer);

    const res = await patch(bearer, id, { enabled: 'yes' });

    expect(res.status).toBe(400);
  });

  it('does not toggle another user’s workflow', async () => {
    const alice = await newUser();
    const bob = await newUser();
    const id = await created(alice);

    const res = await patch(bob, id, { enabled: false });

    expect(res.status).toBe(404);
    expect(
      (await pool.query('SELECT enabled FROM workflow WHERE id = $1', [id]))
        .rows[0].enabled,
    ).toBe(true);
  });

  it('deletes a workflow with its versions and subscription', async () => {
    const alice = await newUser();
    const bob = await newUser();
    const id = await created(alice);

    const foreign = await del(bob, id);
    const res = await del(alice, id);
    const again = await del(alice, id);

    expect(foreign.status).toBe(404);
    expect(res.status).toBe(204);
    expect(again.status).toBe(404);
    expect(await versions(id)).toEqual([]);
    expect(await subscription(id)).toBeUndefined();
  });

  it('still saves when the baseline poll cannot be sent', async () => {
    const bearer = await newUser();
    vi.spyOn(boss, 'send').mockRejectedValueOnce(new Error('queue down'));

    const res = await create(bearer);

    expect(res.status).toBe(201);
    expect(await subscription(res.body.id)).toMatchObject({ cursor: null });
  });
});
