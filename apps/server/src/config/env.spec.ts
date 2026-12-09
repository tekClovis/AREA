import { describe, expect, it } from 'vitest';
import { validateEnv } from './env';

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
    expect(() => validateEnv({ ...base, LOG_LEVEL: 'loud' })).toThrow(
      /LOG_LEVEL/,
    );
    expect(() => validateEnv({ ...base, TRUSTED_PROXY: 'web' })).toThrow(
      /TRUSTED_PROXY/,
    );
  });

  it('never echoes the rejected value', () => {
    expect(() => validateEnv({ ...base, NODE_ENV: 's3cr3t-value' })).toThrow(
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
    expect(validateEnv({ ...base, PATH: '/usr/bin' })).not.toHaveProperty(
      'PATH',
    );
  });
});
