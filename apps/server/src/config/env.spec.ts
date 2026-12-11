import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { validateEnv } from './env';

<<<<<<< HEAD
const key = () => randomBytes(32).toString('base64');
const base = () => ({
  TOKEN_ENCRYPTION_KEYS: `v1:${key()}`,
  TOKEN_ENCRYPTION_ACTIVE_KEY_ID: 'v1',
});

describe('validateEnv', () => {
  it('applies defaults to a minimal environment', () => {
    const env = base();
    expect(validateEnv(env)).toEqual({
      NODE_ENV: 'development',
      LOG_LEVEL: 'info',
      ...env,
    });
  });

  it('accepts an IPv4 or IPv6 trusted proxy', () => {
    expect(
      validateEnv({ ...base(), TRUSTED_PROXY: '172.20.0.10' }).TRUSTED_PROXY,
    ).toBe('172.20.0.10');
    expect(
      validateEnv({ ...base(), TRUSTED_PROXY: 'fd00::10' }).TRUSTED_PROXY,
    ).toBe('fd00::10');
=======
const DATABASE_URL = 'postgres://area:pw@localhost:5432/area';
const base = { DATABASE_URL };

describe('validateEnv', () => {
  it('applies defaults to a minimal environment', () => {
    expect(validateEnv(base)).toEqual({
      NODE_ENV: 'development',
      LOG_LEVEL: 'info',
      DATABASE_URL,
    });
  });

  it('requires a postgres DATABASE_URL', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
    expect(() => validateEnv({ DATABASE_URL: 'mysql://h/db' })).toThrow(
      /DATABASE_URL/,
    );
>>>>>>> origin/dev
  });

  it('accepts an IPv4 or IPv6 trusted proxy', () => {
    expect(
      validateEnv({ ...base, TRUSTED_PROXY: '172.20.0.10' }).TRUSTED_PROXY,
    ).toBe('172.20.0.10');
    expect(
      validateEnv({ ...base, TRUSTED_PROXY: 'fd00::10' }).TRUSTED_PROXY,
    ).toBe('fd00::10');
  });

  it('rejects an invalid value and names the variable', () => {
<<<<<<< HEAD
    expect(() => validateEnv({ ...base(), LOG_LEVEL: 'loud' })).toThrow(
      /LOG_LEVEL/,
    );
    expect(() => validateEnv({ ...base(), TRUSTED_PROXY: 'web' })).toThrow(
=======
    expect(() => validateEnv({ ...base, LOG_LEVEL: 'loud' })).toThrow(
      /LOG_LEVEL/,
    );
    expect(() => validateEnv({ ...base, TRUSTED_PROXY: 'web' })).toThrow(
>>>>>>> origin/dev
      /TRUSTED_PROXY/,
    );
  });

  it('never echoes the rejected value', () => {
<<<<<<< HEAD
    expect(() => validateEnv({ ...base(), NODE_ENV: 's3cr3t-value' })).toThrow(
=======
    expect(() => validateEnv({ ...base, NODE_ENV: 's3cr3t-value' })).toThrow(
>>>>>>> origin/dev
      expect.objectContaining({
        message: expect.not.stringContaining('s3cr3t-value'),
      }),
    );
    expect(() =>
      validateEnv({ DATABASE_URL: 'mysql://u:s3cr3t-pw@h/db' }),
    ).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining('s3cr3t-pw'),
      }),
    );
  });

  it('drops variables outside the schema', () => {
<<<<<<< HEAD
    expect(validateEnv({ ...base(), PATH: '/usr/bin' })).not.toHaveProperty(
      'PATH',
    );
  });

  it('requires both token encryption variables', () => {
    const without = (name: string) =>
      Object.fromEntries(
        Object.entries(base()).filter(([entry]) => entry !== name),
      );
    const noKeys = without('TOKEN_ENCRYPTION_KEYS');
    const noId = without('TOKEN_ENCRYPTION_ACTIVE_KEY_ID');
    expect(() => validateEnv(noKeys)).toThrow(/TOKEN_ENCRYPTION_KEYS/);
    expect(() => validateEnv(noId)).toThrow(/TOKEN_ENCRYPTION_ACTIVE_KEY_ID/);
    expect(() => validateEnv({ ...base(), TOKEN_ENCRYPTION_KEYS: '' })).toThrow(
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
      expect.objectContaining({ message: expect.not.stringContaining(secret) }),
    );
  });

  it('rejects an active key id that is not in the keyring', () => {
    expect(() =>
      validateEnv({ ...base(), TOKEN_ENCRYPTION_ACTIVE_KEY_ID: 'v2' }),
    ).toThrow(/Active key id is not in the keyring/);
=======
    expect(validateEnv({ ...base, PATH: '/usr/bin' })).not.toHaveProperty(
      'PATH',
    );
>>>>>>> origin/dev
  });
});
