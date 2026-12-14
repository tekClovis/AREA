import { describe, expect, it } from 'vitest';
import {
  type ChannelRequest,
  clearRefreshCookie,
  readRefreshToken,
  resolveChannel,
  setRefreshCookie,
} from './channel';
import type { CookieResponse } from './cookies';

const req = (
  headers: ChannelRequest['headers'] = {},
  protocol = 'http',
): ChannelRequest => ({
  protocol,
  headers: { host: 'localhost:8081', ...headers },
});

const recorder = () => {
  const calls: Parameters<CookieResponse['cookie']>[] = [];
  const res: CookieResponse = { cookie: (...args) => calls.push(args) };
  return { res, calls };
};

describe('resolveChannel', () => {
  it('treats a request without Origin as mobile', () => {
    expect(resolveChannel(req())).toBe('mobile');
  });

  it('treats the own origin as web', () => {
    expect(resolveChannel(req({ origin: 'http://localhost:8081' }))).toBe(
      'web',
    );
  });

  it.each([
    ['the web marker without Origin', { 'x-area-client': 'web' }],
    ['another port', { origin: 'http://localhost:8080' }],
    ['a trailing slash', { origin: 'http://localhost:8081/' }],
    ['a null Origin', { origin: 'null' }],
    ['a foreign Origin', { origin: 'http://evil.example' }],
    ['https claimed over http', { origin: 'https://localhost:8081' }],
  ])('refuses %s with 403 forbidden-origin', (_, headers) => {
    expect(() => resolveChannel(req(headers))).toThrow(
      expect.objectContaining({ problemType: 'forbidden-origin' }),
    );
  });
});

describe('readRefreshToken', () => {
  const body = { refreshToken: 'from-body' };

  it('reads the web token from its cookie among others', () => {
    const r = req({ cookie: 'a=1; refresh_token=abc; b=2' });

    expect(readRefreshToken(r, 'web', body)).toBe('abc');
  });

  it('decodes a percent-encoded cookie value', () => {
    expect(
      readRefreshToken(req({ cookie: 'refresh_token=a%2Bb' }), 'web', body),
    ).toBe('a+b');
  });

  it.each([
    ['an undecodable value', 'refresh_token=%E0%A4%A'],
    ['a name without =', 'refresh_token'],
    ['another cookie only', 'refresh_tokens=abc'],
  ])('treats %s as missing on web', (_, cookie) => {
    expect(readRefreshToken(req({ cookie }), 'web', body)).toBeUndefined();
  });

  it('never reads the body on web', () => {
    expect(readRefreshToken(req(), 'web', body)).toBeUndefined();
  });

  it('reads the mobile token from the body only', () => {
    const r = req({ cookie: 'refresh_token=abc' });

    expect(readRefreshToken(r, 'mobile', body)).toBe('from-body');
    expect(readRefreshToken(r, 'mobile', undefined)).toBeUndefined();
  });
});

describe('refresh cookie', () => {
  const attributes = {
    httpOnly: true,
    sameSite: 'strict',
    path: '/api/auth',
  };

  it('sets it for 30 days, Secure over https', () => {
    const { res, calls } = recorder();

    setRefreshCookie(req({}, 'https'), res, 't');

    expect(calls).toEqual([
      [
        'refresh_token',
        't',
        { ...attributes, secure: true, maxAge: 2_592_000_000 },
      ],
    ]);
  });

  it('leaves Secure off over http', () => {
    const { res, calls } = recorder();

    setRefreshCookie(req(), res, 't');

    expect(calls[0]?.[2]).toMatchObject({ secure: false });
  });

  it('clears it with Max-Age 0', () => {
    const { res, calls } = recorder();

    clearRefreshCookie(req(), res);

    expect(calls).toEqual([
      ['refresh_token', '', { ...attributes, secure: false, maxAge: 0 }],
    ]);
  });
});
