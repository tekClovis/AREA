import { describe, expect, it } from 'vitest';
import { type CookieRequest, readCookie } from './cookies';

const req = (cookie?: string): CookieRequest => ({
  protocol: 'http',
  headers: cookie === undefined ? {} : { cookie },
});

describe('readCookie', () => {
  it.each([
    ['no cookie header', undefined, undefined],
    ['other cookies only', 'a=1; refresh_token=x', undefined],
    ['a pair without =', 'junk; connect_state=abc', 'abc'],
    ['an encoded value', 'connect_state=a%2Bb', 'a+b'],
    ['a malformed encoding', 'connect_state=%E0%A4%A', undefined],
  ])('reads %s', (_, cookie, expected) => {
    expect(readCookie(req(cookie), 'connect_state')).toBe(expected);
  });
});
