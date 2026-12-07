import { describe, expect, it } from 'vitest';
import { validateEnv } from './env';

describe('validateEnv', () => {
  it('applies defaults to an empty environment', () => {
    expect(validateEnv({})).toEqual({
      NODE_ENV: 'development',
      LOG_LEVEL: 'info',
    });
  });

  it('accepts an IPv4 or IPv6 trusted proxy', () => {
    expect(validateEnv({ TRUSTED_PROXY: '172.20.0.10' }).TRUSTED_PROXY).toBe(
      '172.20.0.10',
    );
    expect(validateEnv({ TRUSTED_PROXY: 'fd00::10' }).TRUSTED_PROXY).toBe(
      'fd00::10',
    );
  });

  it('rejects an invalid value and names the variable', () => {
    expect(() => validateEnv({ LOG_LEVEL: 'loud' })).toThrow(/LOG_LEVEL/);
    expect(() => validateEnv({ TRUSTED_PROXY: 'web' })).toThrow(
      /TRUSTED_PROXY/,
    );
  });

  it('never echoes the rejected value', () => {
    expect(() => validateEnv({ NODE_ENV: 's3cr3t-value' })).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining('s3cr3t-value'),
      }),
    );
  });

  it('drops variables outside the schema', () => {
    expect(validateEnv({ PATH: '/usr/bin' })).not.toHaveProperty('PATH');
  });
});
