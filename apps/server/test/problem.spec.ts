import {
  BadRequestException,
  Body,
  type CanActivate,
  Controller,
  ImATeapotException,
  Get,
  Logger,
  NotFoundException,
  Post,
  UseGuards,
} from '@nestjs/common';
import { DrizzleQueryError } from 'drizzle-orm';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { request } from './contract';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { z } from 'zod';
import { Public } from '../src/auth/public.decorator';
import { buildOpenApiDocument } from '../src/openapi/openapi';
import { ApiProblem, ProblemException } from '../src/openapi/problem.schemas';
import { startApp } from './start-app';

class PasswordDto extends createZodDto(
  z.object({ password: z.string().min(12) }),
) {}
class ChoiceDto extends createZodDto(
  z.object({ choice: z.union([z.string(), z.number()]) }),
) {}
class RefuseGuard implements CanActivate {
  canActivate(): boolean {
    return false;
  }
}
class UserDto extends createZodDto(z.object({ id: z.string() })) {}

// Test-only routes: the real ones arrive with #41 and later.
// Public: these routes probe the error mapping, not the access-token guard.
@Public()
@Controller('probe')
class ProbeController {
  @Post('validate')
  validate(@Body() body: PasswordDto): Record<string, never> {
    void body;
    return {};
  }

  @Post('choice')
  choice(@Body() body: ChoiceDto): Record<string, never> {
    void body;
    return {};
  }

  @Get('guarded')
  @UseGuards(RefuseGuard)
  guarded(): Record<string, never> {
    return {};
  }

  @Get('missing')
  missing(): never {
    throw new NotFoundException('no such thing');
  }

  @Get('bad-request')
  badRequest(): never {
    throw new BadRequestException('nope');
  }

  @Get('teapot')
  teapot(): never {
    throw new ImATeapotException();
  }

  @Get('crash')
  crash(): never {
    throw new Error('secret');
  }

  @Get('db-failure')
  dbFailure(): never {
    throw new DrizzleQueryError(
      'insert into users (email, password_hash) values ($1, $2)',
      ['leak@example.org', '$argon2id$v=19$leak'],
      Object.assign(new Error('duplicate key'), {
        code: '23505',
        constraint: 'users_email_key',
        detail: 'Key (lower(email))=(leak@example.org) already exists.',
      }),
    );
  }

  @Get('db-failure-wrapped')
  dbFailureWrapped(): never {
    try {
      this.dbFailure();
    } catch (cause) {
      throw new Error('handler failed', { cause });
    }
  }

  @Get('cause-cycle')
  causeCycle(): never {
    const err = new Error('secret');
    err.cause = err;
    throw err;
  }

  @Get('string')
  throwString(): never {
    throw 'secret-string';
  }

  @Get('taken')
  @ApiProblem('email-taken')
  taken(): never {
    throw new ProblemException('email-taken', 'x');
  }

  @Get('strip')
  @ZodResponse({ status: 200, type: UserDto })
  strip(): { id: string; password: string } {
    return { id: '1', password: 'p' };
  }

  @Get('bad-output')
  @ZodResponse({ status: 200, type: UserDto })
  badOutput(): { id: string } {
    // Drift the compiler cannot see, e.g. a wrong row shape from the database.
    return { id: 1 } as unknown as { id: string };
  }
}

const PROBLEM = /^application\/problem\+json/;

describe('problem details', () => {
  let app: NestExpressApplication;

  // The probe routes are stateless: one app for the whole file.
  beforeAll(async () => {
    app = await startApp([ProbeController]);
  });

  afterAll(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('answers an invalid body with 400 and one pointer per issue', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/probe/validate')
      .send({ password: 'short' });

    expect(res.status).toBe(400);
    expect(res.headers['content-type']).toMatch(PROBLEM);
    expect(res.body).toMatchObject({
      type: '/errors/validation',
      title: 'Request is not valid',
      status: 400,
      errors: [
        {
          pointer: '#/password',
          code: 'too_small',
          minimum: 12,
          detail: expect.any(String),
        },
      ],
    });
    expect(res.body.errors[0]).not.toHaveProperty('path');
    expect(res.body.errors[0]).not.toHaveProperty('message');
  });

  it('answers malformed JSON with 400, not 500', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/probe/validate')
      .set('Content-Type', 'application/json')
      .send('{"password":');

    expect(res.status).toBe(400);
    expect(res.headers['content-type']).toMatch(PROBLEM);
    expect(res.body).toMatchObject({
      type: '/errors/validation',
      status: 400,
      errors: [{ pointer: '#', code: 'invalid_json' }],
    });
  });

  it('answers a body over the limit with 413', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/probe/validate')
      .send({ password: 'x'.repeat(200_000) });

    expect(res.status).toBe(413);
    expect(res.headers['content-type']).toMatch(PROBLEM);
    expect(res.body).toMatchObject({
      type: '/errors/payload-too-large',
      status: 413,
    });
  });

  it('keeps union issues in the pointer/code/detail shape', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/probe/choice')
      .send({ choice: true });

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([
      {
        pointer: '#/choice',
        code: 'invalid_union',
        detail: expect.any(String),
      },
    ]);
  });

  it('answers an unsupported Content-Encoding with 415, not 500', async () => {
    const log = vi.spyOn(Logger.prototype, 'error');

    const res = await request(app.getHttpServer())
      .post('/api/probe/validate')
      .set('Content-Type', 'application/json')
      .set('Content-Encoding', 'foo')
      .send('{}');

    expect(res.status).toBe(415);
    expect(res.headers['content-type']).toMatch(PROBLEM);
    expect(res.body).toEqual({
      type: '/errors/unsupported-media-type',
      title: 'Unsupported media type',
      status: 415,
    });
    expect(log).not.toHaveBeenCalled();
  });

  it('answers a refusing guard with 403 forbidden, not 500', async () => {
    const log = vi.spyOn(Logger.prototype, 'error');

    const res = await request(app.getHttpServer()).get('/api/probe/guarded');

    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      type: '/errors/forbidden',
      title: 'Forbidden',
      status: 403,
    });
    expect(log).not.toHaveBeenCalled();
  });

  it('answers an unknown route with 404 not-found', async () => {
    const res = await request(app.getHttpServer()).get('/api/unknown');

    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(PROBLEM);
    expect(res.body).toEqual({
      type: '/errors/not-found',
      title: 'Not found',
      status: 404,
    });
  });

  it('maps a thrown HttpException by its status', async () => {
    const res = await request(app.getHttpServer()).get('/api/probe/missing');

    expect(res.status).toBe(404);
    expect(res.body.type).toBe('/errors/not-found');
  });

  it('maps a plain 400 to validation with no issues', async () => {
    const res = await request(app.getHttpServer()).get(
      '/api/probe/bad-request',
    );

    expect(res.body).toEqual({
      type: '/errors/validation',
      title: 'Request is not valid',
      status: 400,
      errors: [],
    });
  });

  it('answers a status with no §4 type as 500, never inventing a type', async () => {
    const res = await request(app.getHttpServer()).get('/api/probe/teapot');

    expect(res.status).toBe(500);
    expect(res.body.type).toBe('/errors/internal');
  });

  it('answers an unexpected error with 500, no detail, logged once', async () => {
    const log = vi.spyOn(Logger.prototype, 'error');

    const res = await request(app.getHttpServer()).get('/api/probe/crash');

    expect(res.status).toBe(500);
    expect(res.headers['content-type']).toMatch(PROBLEM);
    expect(res.body).toEqual({
      type: '/errors/internal',
      title: 'Internal error',
      status: 500,
    });
    expect(res.text).not.toContain('secret');
    expect(log).toHaveBeenCalledTimes(1);
  });

  it('logs a failed query as name and codes only, never its parameters', async () => {
    const log = vi.spyOn(Logger.prototype, 'error');

    const res = await request(app.getHttpServer()).get('/api/probe/db-failure');

    expect(res.status).toBe(500);
    expect(res.text).not.toMatch(/leak|argon2/);
    expect(log).toHaveBeenCalledTimes(1);
    const logged = log.mock.calls[0]!;
    expect(logged[0]).toMatchObject({ code: '23505' });
    for (const arg of logged) {
      expect(JSON.stringify(arg)).not.toMatch(/leak|argon2/);
      expect(String(arg)).not.toMatch(/leak|argon2/);
    }
  });

  it('finds a failed query in the cause chain of another error', async () => {
    const log = vi.spyOn(Logger.prototype, 'error');

    const res = await request(app.getHttpServer()).get(
      '/api/probe/db-failure-wrapped',
    );

    expect(res.status).toBe(500);
    expect(log).toHaveBeenCalledTimes(1);
    const logged = log.mock.calls[0]!;
    expect(logged[0]).toMatchObject({ code: '23505' });
    for (const arg of logged) {
      expect(JSON.stringify(arg)).not.toMatch(/leak|argon2/);
      expect(String(arg)).not.toMatch(/leak|argon2/);
    }
  });

  it('survives an error whose cause is itself', async () => {
    const log = vi.spyOn(Logger.prototype, 'error');

    const res = await request(app.getHttpServer()).get(
      '/api/probe/cause-cycle',
    );

    expect(res.status).toBe(500);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it('answers a thrown non-Error with the same 500', async () => {
    const res = await request(app.getHttpServer()).get('/api/probe/string');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      type: '/errors/internal',
      title: 'Internal error',
      status: 500,
    });
  });

  it('sends a ProblemException with its type and detail', async () => {
    const res = await request(app.getHttpServer()).get('/api/probe/taken');

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      type: '/errors/email-taken',
      title: 'Email already registered',
      status: 409,
      detail: 'x',
    });
  });

  it('strips undeclared response fields', async () => {
    const res = await request(app.getHttpServer()).get('/api/probe/strip');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: '1' });
  });

  it('answers a response that breaks its schema with 500', async () => {
    const res = await request(app.getHttpServer()).get('/api/probe/bad-output');

    expect(res.status).toBe(500);
    expect(res.body.type).toBe('/errors/internal');
  });

  it('declares problems in the document as application/problem+json with a literal status', () => {
    const doc = buildOpenApiDocument(app);

    const response = doc.paths['/api/probe/taken']?.get?.responses['409'];
    expect(response).toBeDefined();
    const content = (response as { content: Record<string, unknown> }).content;
    expect(Object.keys(content)).toEqual(['application/problem+json']);
    const text = JSON.stringify(doc.components);
    expect(text).toMatch(/"status":\{[^}]*(?:"const":409|"enum":\[409\])/);
  });
});
