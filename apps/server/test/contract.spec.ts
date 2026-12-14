import { randomUUID } from 'node:crypto';
import { Controller, Get } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Public } from '../src/auth/public.decorator';
import {
  type Contract,
  contractChecker,
  matchesContract,
  request,
} from './contract';
import { startApp } from './start-app';

const user = { $ref: '#/components/schemas/User' };
const notFound = {
  type: 'object',
  required: ['type', 'status'],
  properties: {
    type: { type: 'string', enum: ['/errors/not-found'] },
    status: { type: 'number', enum: [404] },
  },
};

// A small contract: the checks below do not depend on what the API declares today.
const doc: Contract = {
  paths: {
    '/api/users/{id}': {
      get: {
        responses: {
          '200': { content: { 'application/json': { schema: user } } },
          '404': {
            content: { 'application/problem+json': { schema: notFound } },
          },
        },
      },
      delete: { responses: { '204': {} } },
    },
    '/api/contract-probe/good': {
      get: {
        responses: {
          '200': { content: { 'application/json': { schema: user } } },
        },
      },
    },
    '/api/contract-probe/bad': {
      get: {
        responses: {
          '200': { content: { 'application/json': { schema: user } } },
        },
      },
    },
  },
  components: {
    schemas: {
      User: {
        type: 'object',
        required: ['id', 'email'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          email: { type: 'string', format: 'email' },
        },
      },
    },
  },
};

const check = contractChecker(doc);
type Response = Parameters<typeof check>[0];
const id = randomUUID();

// What check() reads from a supertest response.
function response(
  method: string,
  path: string,
  status: number,
  type?: string,
  body?: unknown,
): Response {
  const text = body === undefined ? '' : JSON.stringify(body);
  return {
    req: { method, path },
    status,
    headers: type ? { 'content-type': `${type}; charset=utf-8` } : {},
    body: body ?? {},
    text,
  } as unknown as Response;
}

describe('contractChecker', () => {
  it('accepts a declared status, content type and body', () => {
    expect(() =>
      check(
        response('GET', `/api/users/${id}`, 200, 'application/json', {
          id,
          email: 'ada@example.org',
        }),
      ),
    ).not.toThrow();
    expect(() =>
      check(
        response('GET', `/api/users/${id}`, 404, 'application/problem+json', {
          type: '/errors/not-found',
          status: 404,
        }),
      ),
    ).not.toThrow();
  });

  it('rejects a status the operation does not declare', () => {
    expect(() =>
      check(response('GET', `/api/users/${id}`, 418, 'application/json', {})),
    ).toThrow('GET /api/users/{id} → 418: status not declared in openapi.json');
  });

  it('rejects a body that breaks the schema', () => {
    const get = (body: unknown) => () =>
      check(response('GET', `/api/users/${id}`, 200, 'application/json', body));

    expect(get({ id })).toThrow("body must have required property 'email'");
    expect(get({ id, email: 42 })).toThrow('body/email must be string');
    expect(get({ id: 'nope', email: 'ada@example.org' })).toThrow(
      'body/id must match format "uuid"',
    );
  });

  it('rejects a content type the status does not declare', () => {
    expect(() =>
      check(
        response('GET', `/api/users/${id}`, 404, 'application/json', {
          type: '/errors/not-found',
          status: 404,
        }),
      ),
    ).toThrow('content type "application/json" not declared');
    expect(() => check(response('GET', `/api/users/${id}`, 404))).toThrow(
      'content type "" not declared',
    );
  });

  it('rejects a body on a status that declares none', () => {
    expect(() =>
      check(response('DELETE', `/api/users/${id}`, 204)),
    ).not.toThrow();
    expect(() =>
      check(response('DELETE', `/api/users/${id}`, 204, 'text/plain', 'x')),
    ).toThrow('DELETE /api/users/{id} → 204: body where none is declared');
  });

  it('matches path parameters and ignores the query string', () => {
    const bad = response('GET', `/api/users/${id}?expand=1`, 418);

    expect(() => check(bad)).toThrow('GET /api/users/{id} → 418');
    // A parameter is one segment: a longer path is another route.
    expect(() =>
      check(response('GET', `/api/users/${id}/extra`, 418)),
    ).not.toThrow();
  });

  it('skips routes and methods the contract does not describe', () => {
    expect(() =>
      check(response('GET', '/api/unknown', 500, 'text/html', '<p>')),
    ).not.toThrow();
    expect(() =>
      check(response('POST', `/api/users/${id}`, 405)),
    ).not.toThrow();
  });
});

describe('matchesContract', () => {
  it('reads the committed openapi.json', () => {
    const register = (body: unknown) => () =>
      matchesContract(
        response('POST', '/api/auth/register', 201, 'application/json', body),
      );

    expect(register({ id, email: 'ada@example.org' })).not.toThrow();
    expect(register({ id })).toThrow(
      "POST /api/auth/register → 201: body must have required property 'email'",
    );
  });
});

// Public: the probes test the contract check, not the global access-token guard.
@Public()
@Controller('contract-probe')
class ContractProbeController {
  @Get('good')
  good() {
    return { id: randomUUID(), email: 'ada@example.org' };
  }

  @Get('bad')
  bad() {
    return { id: 'not-a-uuid' };
  }
}

describe('request', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startApp([ContractProbeController]);
  });

  afterAll(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });

  it('fails the request when the response breaks the contract', async () => {
    await expect(async () => {
      await request(app.getHttpServer(), check).get('/api/contract-probe/bad');
    }).rejects.toThrow('GET /api/contract-probe/bad → 200: body');
  });

  it('keeps the response and the test expectations when it matches', async () => {
    const res = await request(app.getHttpServer(), check)
      .get('/api/contract-probe/good')
      .expect(200);

    expect(res.body.email).toBe('ada@example.org');
  });
});
