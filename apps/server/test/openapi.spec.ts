import type { NestExpressApplication } from '@nestjs/platform-express';
import { request } from './contract';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { startApp } from './start-app';
import { ProtectedController } from './test-controllers';

describe('openapi', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startApp();
  });

  afterAll(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });

  it('serves the OpenAPI document', async () => {
    const res = await request(app.getHttpServer()).get('/api/openapi.json');

    expect(res.status).toBe(200);
    expect(res.body.openapi).toMatch(/^3\./);
    expect(res.body.info).toMatchObject({ title: 'AREA', version: '0.0.0' });
    expect(res.body.components.securitySchemes).toEqual({
      bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      refreshCookie: { type: 'apiKey', in: 'cookie', name: 'refresh_token' },
    });
  });

  // 302 is the OK status of the OAuth redirect routes (docs/architecture/api.md §2).
  it('declares a 2xx or 302 response on every operation', async () => {
    const res = await request(app.getHttpServer()).get('/api/openapi.json');

    const methods = ['get', 'put', 'post', 'delete', 'patch'];
    const operations = Object.entries(
      res.body.paths as Record<string, Record<string, unknown>>,
    ).flatMap(([path, item]) =>
      Object.entries(item)
        .filter(([method]) => methods.includes(method))
        .map(([method, op]) => ({
          name: `${method.toUpperCase()} ${path}`,
          responses: Object.keys(
            (op as { responses?: Record<string, unknown> }).responses ?? {},
          ),
        })),
    );
    expect(operations.length).toBeGreaterThan(0);
    for (const op of operations) {
      expect(
        op.responses.some((code) => /^2/.test(code) || code === '302'),
        op.name,
      ).toBe(true);
    }
  });

  it('serves Swagger UI whose assets load under helmet', async () => {
    const server = app.getHttpServer();

    const res = await request(server).get('/api/docs');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.headers['content-security-policy']).toBeDefined();
    // helmet's CSP forbids inline scripts: every script must be a same-origin file.
    expect(res.text).not.toMatch(/<script>(?!\s*<\/script>)/);
    const assets = [...res.text.matchAll(/(?:src|href)="\.\/([^"]+)"/g)].map(
      (m) => m[1],
    );
    expect(assets.length).toBeGreaterThan(0);
    for (const asset of assets) {
      const r = await request(server).get(`/api/docs/${asset}`);
      expect(r.status, asset).toBe(200);
    }
  });

  it('serves no other raw document than /api/openapi.json', async () => {
    const server = app.getHttpServer();

    for (const url of ['/api/docs-json', '/api/docs-yaml']) {
      expect((await request(server).get(url)).status, url).toBe(404);
    }
  });

  type Operation = {
    operationId?: string;
    security?: Record<string, string[]>[];
    requestBody?: { required?: boolean };
    responses: Record<
      string,
      { content?: Record<string, { schema: unknown }> }
    >;
  };
  const document = async (server = app) =>
    (await request(server.getHttpServer()).get('/api/openapi.json')).body as {
      paths: Record<string, Record<string, Operation>>;
      components: { schemas: Record<string, unknown> };
    };

  it('declares login, refresh and logout', async () => {
    const { paths } = await document();

    expect(paths['/api/auth/login']?.post?.operationId).toBe('login');
    expect(paths['/api/auth/refresh']?.post?.operationId).toBe('refresh');
    expect(paths['/api/auth/logout']?.post?.operationId).toBe('logout');
  });

  it('takes the refresh cookie, and an optional body, on refresh and logout', async () => {
    const { paths } = await document();

    for (const path of ['/api/auth/refresh', '/api/auth/logout']) {
      const op = paths[path]!.post!;
      expect(op.security, path).toEqual([{ refreshCookie: [] }]);
      // The web app sends no body: the cookie carries the token.
      expect(op.requestBody?.required, path).toBe(false);
    }
  });

  it('asks no access token on the public auth routes', async () => {
    const { paths } = await document();

    const auth = Object.entries(paths).filter(([path]) =>
      path.startsWith('/api/auth/'),
    );
    expect(auth.length).toBeGreaterThan(0);
    for (const [path, item] of auth) {
      for (const op of Object.values(item)) {
        expect(JSON.stringify(op.security ?? []), path).not.toContain('bearer');
      }
    }
  });

  it('never leaks the public marker into the document', async () => {
    const text = (await request(app.getHttpServer()).get('/api/openapi.json'))
      .text;

    expect(text).not.toContain('x-public');
  });

  describe('a protected route', () => {
    let guarded: NestExpressApplication;

    beforeAll(async () => {
      guarded = await startApp([ProtectedController]);
    });

    afterAll(async () => {
      await guarded.close();
    });

    it('declares the bearer scheme and its 401 without being told', async () => {
      const { paths, components } = await document(guarded);

      const op = paths['/api/test/protected']!.get!;
      expect(op.security).toEqual([{ bearer: [] }]);
      expect(op.responses['401']?.content).toEqual({
        'application/problem+json': {
          schema: { $ref: '#/components/schemas/UnauthorizedProblem' },
        },
      });
      expect(components.schemas.UnauthorizedProblem).toBeDefined();
    });

    it('declares it on every HTTP method, not only the common ones', async () => {
      const { paths } = await document(guarded);

      expect(paths['/api/test/protected']!.head!.security).toEqual([
        { bearer: [] },
      ]);
    });
  });
});
