import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { validateEnv } from './env';

const DATABASE_URL = 'postgres://area:pw@localhost:5432/area';
const SMTP_URL = 'smtp://mailpit:1025';
const MAIL_FROM = 'AREA <no-reply@area.localhost>';
const WEB_URL = 'http://localhost:8081';
const key = () => randomBytes(32).toString('base64');

const base = () => ({
  DATABASE_URL,
  SMTP_URL,
  MAIL_FROM,
  WEB_URL,
  TOKEN_ENCRYPTION_KEYS: `v1:${key()}`,
  TOKEN_ENCRYPTION_ACTIVE_KEY_ID: 'v1',
  JWT_SECRET: 'j'.repeat(32),
});
const production = () => ({ ...base(), NODE_ENV: 'production' });

describe('validateEnv', () => {
  it('applies defaults to a minimal environment', () => {
    const env = base();

    expect(validateEnv(env)).toEqual({
      NODE_ENV: 'development',
      LOG_LEVEL: 'info',
      ...env,
    });
  });

  it('requires a postgres DATABASE_URL', () => {
    expect(() => validateEnv({ ...base(), DATABASE_URL: undefined })).toThrow(
      /DATABASE_URL/,
    );
    expect(() =>
      validateEnv({ ...base(), DATABASE_URL: 'mysql://h/db' }),
    ).toThrow(/DATABASE_URL/);
  });

  it('accepts an IPv4 or IPv6 trusted proxy', () => {
    expect(
      validateEnv({ ...base(), TRUSTED_PROXY: '172.20.0.10' }).TRUSTED_PROXY,
    ).toBe('172.20.0.10');

    expect(
      validateEnv({ ...base(), TRUSTED_PROXY: 'fd00::10' }).TRUSTED_PROXY,
    ).toBe('fd00::10');
  });

  it('rejects an invalid value and names the variable', () => {
    expect(() => validateEnv({ ...base(), LOG_LEVEL: 'loud' })).toThrow(
      /LOG_LEVEL/,
    );

    expect(() => validateEnv({ ...base(), TRUSTED_PROXY: 'web' })).toThrow(
      /TRUSTED_PROXY/,
    );
  });

  it('never echoes the rejected value', () => {
    expect(() => validateEnv({ ...base(), NODE_ENV: 's3cr3t-value' })).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining('s3cr3t-value'),
      }),
    );

    expect(() =>
      validateEnv({ ...base(), DATABASE_URL: 'mysql://u:s3cr3t-pw@h/db' }),
    ).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining('s3cr3t-pw'),
      }),
    );
  });

  it('requires SMTP_URL, MAIL_FROM and WEB_URL', () => {
    for (const name of ['SMTP_URL', 'MAIL_FROM', 'WEB_URL']) {
      const rest: Record<string, string> = { ...base() };
      delete rest[name];
      expect(() => validateEnv(rest)).toThrow(new RegExp(name));
    }
  });

  it('requires a JWT_SECRET of at least 32 characters, never echoing it', () => {
    expect(() => validateEnv({ ...base(), JWT_SECRET: undefined })).toThrow(
      /JWT_SECRET/,
    );

    const short = 's3cr3t'.padEnd(31, 'x');
    expect(() => validateEnv({ ...base(), JWT_SECRET: short })).toThrow(
      expect.objectContaining({
        message: expect.stringMatching(/JWT_SECRET/),
      }),
    );
    expect(() => validateEnv({ ...base(), JWT_SECRET: short })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining(short) }),
    );

    expect(validateEnv(base()).JWT_SECRET).toBe('j'.repeat(32));
  });

  it('accepts only smtp:// or smtps:// and http(s) WEB_URL', () => {
    expect(() => validateEnv({ ...base(), SMTP_URL: 'http://h' })).toThrow(
      /SMTP_URL/,
    );
    expect(() => validateEnv({ ...base(), WEB_URL: 'ftp://h' })).toThrow(
      /WEB_URL/,
    );
  });

  it('refuses Mailpit and loopback hosts in production', () => {
    for (const host of [
      'mailpit',
      'MAILPIT',
      'localhost',
      'localhost.',
      '127.0.0.1',
      '[::1]',
      '0.0.0.0',
      '[::]',
    ]) {
      expect(() =>
        validateEnv({ ...production(), SMTP_URL: `smtp://u:p@${host}:1025` }),
      ).toThrow(/SMTP_URL/);
    }
  });

  it('requires SMTP credentials in production', () => {
    expect(() =>
      validateEnv({
        ...production(),
        SMTP_URL: 'smtps://smtp-relay.brevo.com:465',
      }),
    ).toThrow(/SMTP_URL/);
  });

  it('accepts a real provider in production', () => {
    const url = 'smtps://user:pass@smtp-relay.brevo.com:465';
    expect(validateEnv({ ...production(), SMTP_URL: url }).SMTP_URL).toBe(url);
  });

  it('refuses SMTP_URL options in production and never echoes them', () => {
    for (const query of ['?ignoreTLS=true', '?requireTLS=false']) {
      expect(() =>
        validateEnv({
          ...production(),
          SMTP_URL: `smtps://user:pass@smtp-relay.brevo.com:465${query}`,
        }),
      ).toThrow(/must not carry options in production[\s\S]*SMTP_URL/);
    }
  });

  it('allows SMTP_URL options outside production', () => {
    const url = 'smtp://mailpit:1025?ignoreTLS=true';
    expect(validateEnv({ ...base(), SMTP_URL: url }).SMTP_URL).toBe(url);
  });

  it('strips trailing slashes from WEB_URL', () => {
    for (const url of ['https://area.example/', 'https://area.example///']) {
      expect(validateEnv({ ...base(), WEB_URL: url }).WEB_URL).toBe(
        'https://area.example',
      );
    }
  });

  it('allows Mailpit in development and test', () => {
    for (const NODE_ENV of ['development', 'test']) {
      expect(validateEnv({ ...base(), NODE_ENV }).SMTP_URL).toBe(SMTP_URL);
    }
  });

  it('never echoes the SMTP password', () => {
    expect(() =>
      validateEnv({
        ...production(),
        SMTP_URL: 'smtp://u:s3cr3t-pw@mailpit:1025',
      }),
    ).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining('s3cr3t-pw'),
      }),
    );
  });

  it('drops variables outside the schema', () => {
    expect(validateEnv({ ...base(), PATH: '/usr/bin' })).not.toHaveProperty(
      'PATH',
    );
  });

  it('requires both token encryption variables', () => {
    const env = base();

    const without = (name: string) =>
      Object.fromEntries(
        Object.entries(env).filter(([entry]) => entry !== name),
      );

    expect(() => validateEnv(without('TOKEN_ENCRYPTION_KEYS'))).toThrow(
      /TOKEN_ENCRYPTION_KEYS/,
    );

    expect(() =>
      validateEnv(without('TOKEN_ENCRYPTION_ACTIVE_KEY_ID')),
    ).toThrow(/TOKEN_ENCRYPTION_ACTIVE_KEY_ID/);

    expect(() => validateEnv({ ...env, TOKEN_ENCRYPTION_KEYS: '' })).toThrow(
      /TOKEN_ENCRYPTION_KEYS/,
    );
  });

  it('rejects a bad keyring without echoing the key material', () => {
    const secret = randomBytes(16).toString('base64');

    expect(() =>
      validateEnv({ ...base(), TOKEN_ENCRYPTION_KEYS: `v1:${secret}` }),
    ).toThrow(
      expect.objectContaining({
        message: expect.stringMatching(/TOKEN_ENCRYPTION_KEYS/),
      }),
    );

    expect(() =>
      validateEnv({ ...base(), TOKEN_ENCRYPTION_KEYS: `v1:${secret}` }),
    ).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining(secret),
      }),
    );
  });

  it('rejects an active key id that is not in the keyring', () => {
    expect(() =>
      validateEnv({
        ...base(),
        TOKEN_ENCRYPTION_ACTIVE_KEY_ID: 'v2',
      }),
    ).toThrow(/Active key id is not in the keyring/);
  });
});
