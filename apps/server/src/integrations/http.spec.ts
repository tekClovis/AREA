import { describe, expect, it } from 'vitest';
import { PermanentNodeError } from '../nodes/node';
import { requireToken, toNodeError } from './http';

const res = (status: number, headers: Record<string, string> = {}) =>
  new Response(null, { status, headers });

describe('toNodeError', () => {
  it.each([
    [401, {}, 'needs_reauth'],
    [404, {}, 'provider_error'],
    [403, {}, 'provider_error'],
    [301, {}, 'provider_error'],
    [422, {}, 'provider_error'],
  ])('fails for good on %i', (status, headers, code) => {
    const err = toNodeError(res(status, headers), 'Acme');
    expect(err).toBeInstanceOf(PermanentNodeError);
    expect(err).toMatchObject({
      code,
      detail: expect.stringMatching(/^Acme HTTP /),
    });
  });

  it.each([
    [403, { 'x-ratelimit-remaining': '0' }],
    [403, { 'retry-after': '60' }],
    [408, {}],
    [429, {}],
    [500, {}],
    [503, {}],
  ])('lets pg-boss retry %i %j', (status, headers) => {
    const err = toNodeError(res(status, headers), 'Acme');
    expect(err).not.toBeInstanceOf(PermanentNodeError);
    expect(err.message).toBe(`Acme HTTP ${status}`);
  });
});

describe('requireToken', () => {
  const signal = AbortSignal.timeout(1000);

  it('gives the connection token, or asks for a reconnect', () => {
    expect(
      requireToken(
        { connection: { accessToken: 't', externalAccountId: null }, signal },
        'Acme',
      ),
    ).toBe('t');
    for (const connection of [
      null,
      { accessToken: null, externalAccountId: null },
    ])
      expect(() => requireToken({ connection, signal }, 'Acme')).toThrow(
        'needs_reauth: Acme: no connection',
      );
  });
});
