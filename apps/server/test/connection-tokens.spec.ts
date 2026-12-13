import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { TokenCipher, parseKeyring } from '../src/crypto/token-cipher';
import type { Provider } from '../src/integrations/provider';
import type {
  ConnectionError as ConnectionErrorType,
  ConnectionTokens as ConnectionTokensType,
} from '../src/connections/connection-tokens.service';
import { startPostgres } from './postgres';

type Form = Record<string, string>;
type Answer = { status: number; body: unknown };

// A token endpoint that answers refresh grants as told by the test.
function fakeProvider() {
  const requests: Form[] = [];
  let answer: () => Answer = () => ({ status: 200, body: {} });
  let delayMs = 0;
  // The most requests the endpoint held at once.
  const load = { inFlight: 0, max: 0 };
  const server: Server = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => (raw += chunk.toString()));
    req.on('end', () => {
      requests.push(Object.fromEntries(new URLSearchParams(raw)));
      load.max = Math.max(load.max, ++load.inFlight);
      const { status, body } = answer();
      setTimeout(() => {
        load.inFlight--;
        res.statusCode = status;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(body));
      }, delayMs);
    });
  });
  return {
    server,
    requests,
    load,
    answer: (next: () => Answer) => (answer = next),
    delay: (ms: number) => (delayMs = ms),
  };
}

describe('connection tokens', () => {
  let stopPostgres: () => Promise<void>;
  let pool: Pool;
  let close: () => Promise<void>;
  let tokens: ConnectionTokensType;
  let ConnectionError: typeof ConnectionErrorType;
  let maxConcurrentRefreshes: number;
  const provider = fakeProvider();
  const cipher = new TokenCipher(
    parseKeyring(
      process.env.TOKEN_ENCRYPTION_KEYS!,
      process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID!,
    ),
  );

  beforeAll(async () => {
    await new Promise<void>((resolve) =>
      provider.server.listen(0, '127.0.0.1', resolve),
    );
    const base = `http://127.0.0.1:${(provider.server.address() as AddressInfo).port}`;
    const acme: Provider = {
      id: 'acme',
      connect: {
        kind: 'oauth2',
        authorizationUrl: `${base}/authorize`,
        tokenUrl: `${base}/token`,
        scopes: [],
        clientIdEnv: 'ACME_CLIENT_ID',
        clientSecretEnv: 'ACME_CLIENT_SECRET',
      },
      nodes: [],
    };

    const postgres = await startPostgres();
    stopPostgres = postgres.stop;
    pool = new Pool({ connectionString: postgres.url });
    vi.stubEnv('DATABASE_URL', postgres.url);
    vi.stubEnv('LOG_LEVEL', 'silent');
    vi.stubEnv('SMTP_URL', 'smtp://mailpit:1025');
    vi.stubEnv('MAIL_FROM', 'AREA <no-reply@area.localhost>');
    vi.stubEnv('WEB_URL', 'http://localhost:8081');
    vi.stubEnv('ACME_CLIENT_ID', 'acme-id');
    vi.stubEnv('ACME_CLIENT_SECRET', 'acme-secret');
    vi.resetModules();
    const { AppModule } = await import('../src/app.module.js');
    const { PROVIDERS } =
      await import('../src/connections/connections.service.js');
    const { CATALOG } = await import('../src/catalog/catalog.controller.js');
    const service =
      await import('../src/connections/connection-tokens.service.js');
    ConnectionError = service.ConnectionError;
    maxConcurrentRefreshes = service.MAX_CONCURRENT_REFRESHES;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PROVIDERS)
      .useValue([acme])
      .overrideProvider(CATALOG)
      .useValue({ version: 1, services: [] })
      .compile();
    const app = moduleRef.createNestApplication({ bufferLogs: true });
    await app.init();
    tokens = app.get(service.ConnectionTokens);
    close = () => app.close();
  }, 120_000);

  afterAll(async () => {
    await close?.();
    await pool?.end();
    await stopPostgres?.();
    await new Promise((resolve) => provider.server.close(resolve));
    vi.unstubAllEnvs();
  }, 120_000);

  beforeEach(() => {
    provider.requests.length = 0;
    provider.load.max = 0;
    provider.delay(0);
    provider.answer(() => ({
      status: 200,
      body: {
        access_token: 'access-2',
        refresh_token: 'refresh-2',
        expires_in: 3600,
      },
    }));
  });

  async function newUser(): Promise<string> {
    const id = randomUUID();
    await pool.query(
      'INSERT INTO users (id, email, email_verified_at) VALUES ($1, $2, now())',
      [id, `${id}@example.org`],
    );
    return id;
  }

  // `expiresInSeconds` null: a token that never expires (GitHub, Todoist).
  async function connect(
    userId: string,
    options: {
      expiresInSeconds?: number | null;
      refreshToken?: string | null;
      needsReauth?: boolean;
    } = {},
  ): Promise<void> {
    const {
      expiresInSeconds = 3600,
      refreshToken = 'refresh-1',
      needsReauth = false,
    } = options;
    await pool.query(
      `INSERT INTO service_connection
         (user_id, provider, access_token_enc, refresh_token_enc, access_expires_at, needs_reauth)
       VALUES ($1, 'acme', $2, $3, CASE WHEN $4::int IS NULL THEN NULL ELSE now() + $4::int * interval '1 second' END, $5)`,
      [
        userId,
        cipher.encrypt('access-1'),
        refreshToken === null ? null : cipher.encrypt(refreshToken),
        expiresInSeconds,
        needsReauth,
      ],
    );
  }

  const row = async (userId: string) =>
    (
      await pool.query('SELECT * FROM service_connection WHERE user_id = $1', [
        userId,
      ])
    ).rows[0];

  const code = (promise: Promise<unknown>) =>
    promise.then(
      () => undefined,
      (e: unknown) => (e as ConnectionErrorType).code,
    );

  it('returns the stored token while it is not about to expire', async () => {
    const userId = await newUser();
    await connect(userId, { expiresInSeconds: 3600 });

    await expect(tokens.accessToken(userId, 'acme')).resolves.toBe('access-1');
    expect(provider.requests).toHaveLength(0);
  });

  it('returns a token that never expires without calling the provider', async () => {
    const userId = await newUser();
    await connect(userId, { expiresInSeconds: null, refreshToken: null });

    await expect(tokens.accessToken(userId, 'acme')).resolves.toBe('access-1');
    expect(provider.requests).toHaveLength(0);
  });

  it('refreshes a token that expires in under 60 seconds and stores the new ones encrypted', async () => {
    const userId = await newUser();
    await connect(userId, { expiresInSeconds: 30 });

    await expect(tokens.accessToken(userId, 'acme')).resolves.toBe('access-2');

    expect(provider.requests).toEqual([
      {
        grant_type: 'refresh_token',
        refresh_token: 'refresh-1',
        client_id: 'acme-id',
        client_secret: 'acme-secret',
      },
    ]);
    const stored = await row(userId);
    expect(cipher.decrypt(stored.access_token_enc)).toBe('access-2');
    expect(cipher.decrypt(stored.refresh_token_enc)).toBe('refresh-2');
    expect(stored.needs_reauth).toBe(false);
    // The new lifetime moved the expiry well past the 60 s margin.
    const { rows } = await pool.query(
      "SELECT access_expires_at > now() + interval '30 minutes' AS moved FROM service_connection WHERE user_id = $1",
      [userId],
    );
    expect(rows[0].moved).toBe(true);
    // The next call uses the stored token.
    await expect(tokens.accessToken(userId, 'acme')).resolves.toBe('access-2');
    expect(provider.requests).toHaveLength(1);
  });

  it('refreshes a token that has already expired', async () => {
    const userId = await newUser();
    await connect(userId, { expiresInSeconds: -600 });

    await expect(tokens.accessToken(userId, 'acme')).resolves.toBe('access-2');
  });

  it('keeps the refresh token when the provider sends no new one', async () => {
    const userId = await newUser();
    await connect(userId, { expiresInSeconds: 10 });
    provider.answer(() => ({
      status: 200,
      body: { access_token: 'access-2' },
    }));

    await tokens.accessToken(userId, 'acme');

    const stored = await row(userId);
    expect(cipher.decrypt(stored.refresh_token_enc)).toBe('refresh-1');
    // No `expires_in`: the token is given a short lifetime, not stored as one that never expires.
    const { rows } = await pool.query(
      "SELECT access_expires_at BETWEEN now() + interval '4 minutes' AND now() + interval '6 minutes' AS short FROM service_connection WHERE user_id = $1",
      [userId],
    );
    expect(rows[0].short).toBe(true);
  });

  it('keeps the new tokens when storing them inside the transaction fails', async () => {
    const userId = await newUser();
    await connect(userId, { expiresInSeconds: 10 });
    // Fails the first update of this user's row only: a sequence is not rolled back.
    const fail = `fail_${userId.replaceAll('-', '')}`;
    await pool.query(`CREATE SEQUENCE ${fail}`);
    await pool.query(
      `CREATE FUNCTION ${fail}() RETURNS trigger LANGUAGE plpgsql AS $$
       BEGIN
         IF nextval('${fail}') = 1 THEN RAISE EXCEPTION 'connection lost'; END IF;
         RETURN NEW;
       END $$`,
    );
    await pool.query(
      `CREATE TRIGGER ${fail} BEFORE UPDATE ON service_connection
       FOR EACH ROW WHEN (NEW.user_id = '${userId}') EXECUTE FUNCTION ${fail}()`,
    );
    try {
      await expect(tokens.accessToken(userId, 'acme')).resolves.toBe(
        'access-2',
      );
    } finally {
      await pool.query(`DROP TRIGGER ${fail} ON service_connection`);
      await pool.query(`DROP FUNCTION ${fail}`);
      await pool.query(`DROP SEQUENCE ${fail}`);
    }

    const stored = await row(userId);
    expect(cipher.decrypt(stored.access_token_enc)).toBe('access-2');
    expect(cipher.decrypt(stored.refresh_token_enc)).toBe('refresh-2');
    expect(provider.requests).toHaveLength(1);
  });

  it('caps how many refreshes wait on the provider at once', async () => {
    const users = await Promise.all(
      Array.from({ length: maxConcurrentRefreshes * 2 }, newUser),
    );
    for (const userId of users) await connect(userId, { expiresInSeconds: 10 });
    provider.delay(100);

    const results = await Promise.all(
      users.map((userId) => tokens.accessToken(userId, 'acme')),
    );

    expect(results.every((token) => token === 'access-2')).toBe(true);
    expect(provider.requests).toHaveLength(users.length);
    expect(provider.load.max).toBe(maxConcurrentRefreshes);
  });

  it('refreshes once when two callers ask at the same time', async () => {
    const userId = await newUser();
    await connect(userId, { expiresInSeconds: 10 });
    provider.delay(200);
    // A provider that rotates: the old refresh token works once.
    let used = false;
    provider.answer(() =>
      used
        ? { status: 400, body: { error: 'invalid_grant' } }
        : ((used = true),
          {
            status: 200,
            body: {
              access_token: 'access-2',
              refresh_token: 'refresh-2',
              expires_in: 3600,
            },
          }),
    );

    const results = await Promise.all([
      tokens.accessToken(userId, 'acme'),
      tokens.accessToken(userId, 'acme'),
    ]);

    expect(results).toEqual(['access-2', 'access-2']);
    expect(provider.requests).toHaveLength(1);
    expect((await row(userId)).needs_reauth).toBe(false);
  });

  it("flags the connection when GitHub answers 200 with 'bad_refresh_token'", async () => {
    const userId = await newUser();
    await connect(userId, { expiresInSeconds: 10 });
    provider.answer(() => ({
      status: 200,
      body: { error: 'bad_refresh_token' },
    }));

    expect(await code(tokens.accessToken(userId, 'acme'))).toBe('needs_reauth');
    expect((await row(userId)).needs_reauth).toBe(true);
  });

  describe('when the provider refuses the refresh token (invalid_grant)', () => {
    beforeEach(() => {
      provider.answer(() => ({
        status: 400,
        body: { error: 'invalid_grant' },
      }));
    });

    it('flags the connection and tells the caller to reconnect', async () => {
      const userId = await newUser();
      await connect(userId, { expiresInSeconds: 10 });

      expect(await code(tokens.accessToken(userId, 'acme'))).toBe(
        'needs_reauth',
      );

      // Committed, not rolled back with the failed call.
      expect((await row(userId)).needs_reauth).toBe(true);
    });

    it('does not call the provider again until the user reconnects', async () => {
      const userId = await newUser();
      await connect(userId, { expiresInSeconds: 10 });
      await code(tokens.accessToken(userId, 'acme'));
      provider.requests.length = 0;

      expect(await code(tokens.accessToken(userId, 'acme'))).toBe(
        'needs_reauth',
      );
      expect(provider.requests).toHaveLength(0);
    });

    it("makes the tick skip the connection's subscriptions, and leaves the workflow enabled", async () => {
      const userId = await newUser();
      await connect(userId, { expiresInSeconds: 10 });
      const client = await pool.connect();
      let workflowId: string;
      try {
        await client.query('BEGIN');
        const { rows } = await client.query<{ id: string }>(
          'INSERT INTO workflow (user_id, name, current_version) VALUES ($1, $2, 1) RETURNING id',
          [userId, 'wf'],
        );
        workflowId = rows[0]!.id;
        await client.query(
          "INSERT INTO workflow_version (workflow_id, version, definition) VALUES ($1, 1, '{}')",
          [workflowId],
        );
        await client.query(
          "INSERT INTO hook_subscription (workflow_id, provider, trigger_type) VALUES ($1, 'acme', 'acme.thing')",
          [workflowId],
        );
        await client.query('COMMIT');
      } finally {
        client.release();
      }
      // The selection query of database.md §5.
      const due = async () =>
        (
          await pool.query(
            `SELECT s.id FROM hook_subscription s
             JOIN workflow w ON w.id = s.workflow_id
             LEFT JOIN service_connection c ON c.user_id = w.user_id AND c.provider = s.provider
             WHERE s.next_run_at <= now() AND w.enabled
               AND s.provider IS DISTINCT FROM 'telegram'
               AND (s.provider IS NULL OR (c.id IS NOT NULL AND NOT c.needs_reauth))
               AND w.id = $1`,
            [workflowId],
          )
        ).rows;
      expect(await due()).toHaveLength(1);

      await code(tokens.accessToken(userId, 'acme'));

      expect(await due()).toHaveLength(0);
      // Only the user's toggle disables a workflow (database.md §4).
      const { rows } = await pool.query(
        'SELECT enabled FROM workflow WHERE id = $1',
        [workflowId],
      );
      expect(rows[0].enabled).toBe(true);
    });
  });

  it.each([
    ['an outage', 503, { error: 'temporarily_unavailable' }],
    ['another refusal', 400, { error: 'invalid_client' }],
  ])('leaves the connection alone on %s', async (_, status, body) => {
    const userId = await newUser();
    await connect(userId, { expiresInSeconds: 10 });
    provider.answer(() => ({ status, body }));

    await expect(tokens.accessToken(userId, 'acme')).rejects.toMatchObject({
      name: 'OAuth2Error',
    });

    const stored = await row(userId);
    expect(stored.needs_reauth).toBe(false);
    expect(cipher.decrypt(stored.access_token_enc)).toBe('access-1');
    expect(cipher.decrypt(stored.refresh_token_enc)).toBe('refresh-1');
  });

  it('returns a token about to expire when there is no refresh token to renew it', async () => {
    const userId = await newUser();
    await connect(userId, { expiresInSeconds: 10, refreshToken: null });

    await expect(tokens.accessToken(userId, 'acme')).resolves.toBe('access-1');
    expect(provider.requests).toHaveLength(0);
  });

  it('flags a token already expired when there is no refresh token to renew it', async () => {
    const userId = await newUser();
    await connect(userId, { expiresInSeconds: -600, refreshToken: null });

    expect(await code(tokens.accessToken(userId, 'acme'))).toBe('needs_reauth');
    expect((await row(userId)).needs_reauth).toBe(true);
    expect(provider.requests).toHaveLength(0);
  });

  it('refuses a connection already flagged, without calling the provider', async () => {
    const userId = await newUser();
    await connect(userId, { expiresInSeconds: 10, needsReauth: true });

    expect(await code(tokens.accessToken(userId, 'acme'))).toBe('needs_reauth');
    expect(provider.requests).toHaveLength(0);
  });

  it('refuses a user who never connected, and a provider that does not exist', async () => {
    const userId = await newUser();

    expect(await code(tokens.accessToken(userId, 'acme'))).toBe(
      'not_connected',
    );
    expect(await code(tokens.accessToken(userId, 'nope'))).toBe(
      'not_connected',
    );
    await expect(tokens.accessToken(userId, 'nope')).rejects.toBeInstanceOf(
      ConnectionError,
    );
  });

  it('refuses a connection that has no access token, as Telegram has none', async () => {
    const userId = await newUser();
    await pool.query(
      "INSERT INTO service_connection (user_id, provider, external_account_id) VALUES ($1, 'acme', '42')",
      [userId],
    );

    expect(await code(tokens.accessToken(userId, 'acme'))).toBe(
      'not_connected',
    );
  });
});
