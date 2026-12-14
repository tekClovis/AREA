import { createServer } from 'node:http';
import { Writable } from 'node:stream';
import { pinoHttp } from 'pino-http';
import { request } from '../../test/contract';
import { describe, expect, it, vi } from 'vitest';
import { httpLoggerOptions } from './logger';

function capture() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  return { lines, stream };
}

describe('httpLoggerOptions', () => {
  it('redacts credentials, cookies, redirects and the query string', async () => {
    const { lines, stream } = capture();
    const log = pinoHttp(httpLoggerOptions('info'), stream);
    const server = createServer((req, res) => {
      // Express parses the query string into req.query, which pino then logs.
      Object.assign(req, { query: { code: 'parsed-secret' } });
      log(req, res);
      res.setHeader('set-cookie', 'refresh_token=cookie-secret');
      res.setHeader('location', 'area://callback?code=location-secret');
      res.statusCode = 302;
      res.end();
    });

    await request(server)
      .get('/api/auth/google/callback?code=query-secret&state=state-secret')
      .set('authorization', 'Bearer bearer-secret')
      .set('cookie', 'refresh_token=request-cookie-secret');
    await vi.waitFor(() => expect(lines).toHaveLength(1));

    const entry = JSON.parse(lines[0]!);
    expect(entry.req.url).toBe('/api/auth/google/callback');
    expect(entry.req).not.toHaveProperty('query');
    expect(lines[0]).not.toMatch(/secret/);
  });

  it('redacts token fields passed to the logger', () => {
    const { lines, stream } = capture();
    const { logger } = pinoHttp(httpLoggerOptions('info'), stream);

    logger.info(
      {
        password: 'p',
        body: { refreshToken: 'r', accessToken: 'a', codeVerifier: 'v' },
        token: 't',
        code: 'c',
      },
      'login',
    );

    const entry = JSON.parse(lines[0]!);
    expect(entry.password).toBe('[Redacted]');
    expect(entry.token).toBe('[Redacted]');
    expect(entry.code).toBe('[Redacted]');
    expect(entry.body).toEqual({
      refreshToken: '[Redacted]',
      accessToken: '[Redacted]',
      codeVerifier: '[Redacted]',
    });
  });
});
