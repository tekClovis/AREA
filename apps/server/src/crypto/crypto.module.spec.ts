import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { CryptoModule } from './crypto.module';
import { TokenCipher } from './token-cipher';

const k = () => randomBytes(32).toString('base64');
const raw = () => `v1:${k()},v2:${k()}`;

describe('CryptoModule', () => {
  type Provider = {
    provide: unknown;
    inject: unknown[];
    useFactory: (config: { get: (key: string) => string }) => TokenCipher;
  };

  const provider = (): Provider =>
    (Reflect.getMetadata('providers', CryptoModule) as Provider[])[0]!;

  const fakeConfig = (env: Record<string, string>) => ({
    get: (key: string): string => env[key]!,
  });

  it('declares TokenCipher as an exported provider injected with ConfigService', () => {
    expect(provider().provide).toBe(TokenCipher);
    expect(provider().inject).toEqual([ConfigService]);
    expect(Reflect.getMetadata('exports', CryptoModule)).toEqual([TokenCipher]);
  });

  it('builds a working TokenCipher from the env', () => {
    const cipher = provider().useFactory(
      fakeConfig({
        TOKEN_ENCRYPTION_KEYS: raw(),
        TOKEN_ENCRYPTION_ACTIVE_KEY_ID: 'v2',
      }),
    );
    expect(cipher).toBeInstanceOf(TokenCipher);
    expect(cipher.decrypt(cipher.encrypt('tok'))).toBe('tok');
    expect(cipher.isCurrent(cipher.encrypt('tok'))).toBe(true);
  });

  it('throws when the active key id is not in the keyring', () => {
    expect(() =>
      provider().useFactory(
        fakeConfig({
          TOKEN_ENCRYPTION_KEYS: `v1:${k()}`,
          TOKEN_ENCRYPTION_ACTIVE_KEY_ID: 'v9',
        }),
      ),
    ).toThrow('Active key id is not in the keyring');
  });
});
