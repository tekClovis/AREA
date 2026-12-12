import type { NestExpressApplication } from '@nestjs/platform-express';
import { request } from './contract';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { startApp } from './start-app';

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

  it('declares a 2xx response on every operation', async () => {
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
        op.responses.some((code) => /^2/.test(code)),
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
});
