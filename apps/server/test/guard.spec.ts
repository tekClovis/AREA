import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { request } from './contract';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { signJwt } from './jwt';
import { startApp } from './start-app';
import { OpenController, ProtectedController } from './test-controllers';

describe('access token guard', () => {
  let app: NestExpressApplication;
  const secret = process.env.JWT_SECRET!;
  const id = randomUUID();
  const now = () => Math.floor(Date.now() / 1000);
  const valid = () =>
    signJwt({ sub: id, iat: now(), exp: now() + 900 }, secret);

  beforeAll(async () => {
    app = await startApp([ProtectedController, OpenController]);
  });

  afterAll(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });

  const get = (path: string, authorization?: string) => {
    const req = request(app.getHttpServer()).get(path);
    if (authorization !== undefined) req.set('Authorization', authorization);
    return req;
  };

  it('lets a valid access token through and exposes its user', async () => {
    const res = await get('/api/test/protected', `Bearer ${valid()}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id });
  });

  it('accepts the scheme in any case', async () => {
    const res = await get('/api/test/protected', `bearer ${valid()}`);

    expect(res.status).toBe(200);
  });

  it.each([
    ['no header', () => undefined],
    ['the scheme alone', () => 'Bearer'],
    ['two spaces', () => `Bearer  ${valid()}`],
    ['another scheme', () => 'Basic abc'],
    ['garbage', () => 'Bearer garbage'],
    [
      'an expired token',
      () =>
        `Bearer ${signJwt({ sub: id, iat: now() - 1000, exp: now() - 10 }, secret)}`,
    ],
    [
      'a token signed with another secret',
      () =>
        `Bearer ${signJwt({ sub: id, iat: now(), exp: now() + 900 }, 'x'.repeat(32))}`,
    ],
    [
      'a token signed HS384 with the right secret',
      () =>
        `Bearer ${signJwt({ sub: id, iat: now(), exp: now() + 900 }, secret, 'HS384')}`,
    ],
    [
      'an unsigned token',
      () =>
        `Bearer ${signJwt({ sub: id, iat: now(), exp: now() + 900 }, secret, 'none')}`,
    ],
    [
      'a token without a string sub',
      () =>
        `Bearer ${signJwt({ sub: 42, iat: now(), exp: now() + 900 }, secret)}`,
    ],
  ])('refuses %s with 401 unauthorized', async (_, authorization) => {
    const res = await get('/api/test/protected', authorization());

    expect(res.status).toBe(401);
    expect(res.body.type).toBe('/errors/unauthorized');
  });

  it('lets a public route through without a token', async () => {
    const res = await get('/api/test/open');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it('keeps the auth routes public', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/confirm/resend')
      .send({ email: 'not-an-email' });

    expect(res.status).toBe(400);
  });
});
