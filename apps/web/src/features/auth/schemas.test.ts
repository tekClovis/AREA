import { describe, expect, it } from 'vitest';
import { confirmSchema, loginSchema, registerSchema } from './schemas.ts';

const message = (r: {
  success: boolean;
  error?: { issues: { message: string }[] };
}) => r.error?.issues.map((i) => i.message);

describe('loginSchema', () => {
  it('accepts an email and any non-empty password', () => {
    expect(
      loginSchema.safeParse({ email: 'jo@example.com', password: 'x' }).success,
    ).toBe(true);
  });

  it('trims the email', () => {
    const r = loginSchema.parse({ email: '  jo@example.com ', password: 'x' });
    expect(r.email).toBe('jo@example.com');
  });

  it('asks for the email, then rejects a malformed one', () => {
    expect(
      message(loginSchema.safeParse({ email: '', password: 'x' })),
    ).toEqual(['auth.validation.emailRequired']);
    expect(
      message(loginSchema.safeParse({ email: 'jo@', password: 'x' })),
    ).toEqual(['auth.validation.emailInvalid']);
  });

  it('asks for the password and caps it at 128', () => {
    const base = { email: 'jo@example.com' };
    expect(message(loginSchema.safeParse({ ...base, password: '' }))).toEqual([
      'auth.validation.passwordRequired',
    ]);
    expect(
      loginSchema.safeParse({ ...base, password: 'a'.repeat(128) }).success,
    ).toBe(true);
    expect(
      message(loginSchema.safeParse({ ...base, password: 'a'.repeat(129) })),
    ).toEqual(['auth.validation.passwordTooLong']);
  });
});

describe('registerSchema', () => {
  const base = { email: 'jo@example.com' };

  it('needs 12 characters', () => {
    expect(
      registerSchema.safeParse({ ...base, password: 'a'.repeat(12) }).success,
    ).toBe(true);
    expect(
      message(registerSchema.safeParse({ ...base, password: 'a'.repeat(11) })),
    ).toEqual(['auth.validation.passwordTooShort']);
  });

  it('reports an empty password as missing, not as too short', () => {
    const r = registerSchema.safeParse({ ...base, password: '' });
    expect(message(r)).toEqual(['auth.validation.passwordRequired']);
  });

  it('caps the password at 128', () => {
    expect(
      message(registerSchema.safeParse({ ...base, password: 'a'.repeat(129) })),
    ).toEqual(['auth.validation.passwordTooLong']);
  });
});

describe('confirmSchema', () => {
  it('only checks the password, the token is not a field', () => {
    expect(confirmSchema.safeParse({ password: 'x' }).success).toBe(true);
    expect(message(confirmSchema.safeParse({ password: '' }))).toEqual([
      'auth.validation.passwordRequired',
    ]);
    expect(
      message(confirmSchema.safeParse({ password: 'a'.repeat(129) })),
    ).toEqual(['auth.validation.passwordTooLong']);
  });
});
