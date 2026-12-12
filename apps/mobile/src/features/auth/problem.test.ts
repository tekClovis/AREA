import { problemType, toFormProblem } from './problem.ts';

const thrown = (type: string) => ({ status: 409, info: { type } });

describe('problemType', () => {
  it('reads the RFC 9457 type', () => {
    expect(problemType(thrown('/errors/email-taken'))).toBe(
      '/errors/email-taken',
    );
  });

  it.each([
    ['a network error', new TypeError('Network request failed')],
    ['a proxy page', { status: 502, info: '<html>' }],
    ['a body without a type', { status: 500, info: {} }],
    ['a type that is not a string', { status: 500, info: { type: 3 } }],
    ['null', null],
  ])('is undefined for %s', (_name, err) => {
    expect(problemType(err)).toBeUndefined();
  });
});

describe('toFormProblem', () => {
  it('puts a taken email on the email field', () => {
    expect(
      toFormProblem(thrown('/errors/email-taken'), ['email', 'password']),
    ).toEqual({
      fields: { email: 'errors.email-taken' },
    });
  });

  it('puts it above the button when the form has no email field', () => {
    expect(toFormProblem(thrown('/errors/email-taken'), [])).toEqual({
      root: 'errors.email-taken',
      fields: {},
    });
  });

  it('puts any other problem above the button', () => {
    expect(
      toFormProblem(thrown('/errors/invalid-credentials'), ['email']),
    ).toEqual({
      root: 'errors.invalid-credentials',
      fields: {},
    });
  });

  it('falls back to the internal message for an unknown type or no type', () => {
    expect(toFormProblem(thrown('/errors/brand-new'), []).root).toBe(
      'errors.internal',
    );
    expect(toFormProblem(new TypeError('offline'), []).root).toBe(
      'errors.internal',
    );
  });
});
