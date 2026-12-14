import { loginSchema, registerSchema } from './schemas.ts';

const messages = (result: {
  success: boolean;
  error?: { issues: { message: string }[] };
}) => result.error?.issues.map((i) => i.message);

describe('loginSchema', () => {
  it('accepts an email and any non-empty password, and trims the email', () => {
    const result = loginSchema.safeParse({
      email: ' jo@example.com ',
      password: 'x',
    });
    expect(result.data).toEqual({ email: 'jo@example.com', password: 'x' });
  });

  it('asks for both fields, with the required message only', () => {
    const result = loginSchema.safeParse({ email: '', password: '' });
    expect(messages(result)).toEqual([
      'auth.validation.emailRequired',
      'auth.validation.passwordRequired',
    ]);
  });

  it('refuses an invalid email and a password over 128 characters', () => {
    const result = loginSchema.safeParse({
      email: 'jo@',
      password: 'x'.repeat(129),
    });
    expect(messages(result)).toEqual([
      'auth.validation.emailInvalid',
      'auth.validation.passwordTooLong',
    ]);
  });
});

describe('registerSchema', () => {
  it('accepts 12 to 128 characters', () => {
    expect(
      registerSchema.safeParse({
        email: 'jo@example.com',
        password: 'x'.repeat(12),
      }).success,
    ).toBe(true);
    expect(
      registerSchema.safeParse({
        email: 'jo@example.com',
        password: 'x'.repeat(128),
      }).success,
    ).toBe(true);
  });

  it('says required for an empty password, not too short', () => {
    const result = registerSchema.safeParse({
      email: 'jo@example.com',
      password: '',
    });
    expect(messages(result)).toEqual(['auth.validation.passwordRequired']);
  });

  it('refuses a short and a too long password', () => {
    expect(
      messages(
        registerSchema.safeParse({
          email: 'jo@example.com',
          password: 'x'.repeat(11),
        }),
      ),
    ).toEqual(['auth.validation.passwordTooShort']);
    expect(
      messages(
        registerSchema.safeParse({
          email: 'jo@example.com',
          password: 'x'.repeat(129),
        }),
      ),
    ).toEqual(['auth.validation.passwordTooLong']);
  });
});
