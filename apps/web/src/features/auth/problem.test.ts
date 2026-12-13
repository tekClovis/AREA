import { describe, expect, it } from 'vitest';
import { problemType, toFormProblem } from './problem.ts';

const api = (info: unknown) =>
  Object.assign(new Error('HTTP 4xx'), { status: 400, info });

describe('problemType', () => {
  it('reads the type of a problem body', () => {
    expect(problemType(api({ type: '/errors/email-taken' }))).toBe(
      '/errors/email-taken',
    );
  });

  it.each([
    ['a network error', new TypeError('Failed to fetch')],
    ['a proxy page', api('<html>bad gateway</html>')],
    ['a null body', api(null)],
    ['a body without type', api({})],
    ['a non-string type', api({ type: 3 })],
    ['null', null],
  ])('is undefined for %s', (_name, err) => {
    expect(problemType(err)).toBeUndefined();
  });
});

describe('toFormProblem', () => {
  const fields = ['email', 'password'];

  it('shows an unreadable failure as an internal error', () => {
    expect(toFormProblem(new TypeError('x'), fields)).toEqual({
      root: 'errors.internal',
      fields: {},
    });
  });

  it('puts email-taken under the email field', () => {
    expect(toFormProblem(api({ type: '/errors/email-taken' }), fields)).toEqual(
      {
        fields: { email: 'errors.email-taken' },
      },
    );
  });

  it('keeps email-taken above the form when there is no email field', () => {
    expect(
      toFormProblem(api({ type: '/errors/email-taken' }), ['password']),
    ).toEqual({
      root: 'errors.email-taken',
      fields: {},
    });
  });

  it.each([
    ['/errors/invalid-credentials', 'errors.invalid-credentials'],
    ['/errors/email-not-confirmed', 'errors.email-not-confirmed'],
    ['/errors/rate-limited', 'errors.rate-limited'],
    ['/errors/something-new', 'errors.internal'],
  ])('shows %s above the form', (type, key) => {
    expect(toFormProblem(api({ type }), fields)).toEqual({
      root: key,
      fields: {},
    });
  });
});
