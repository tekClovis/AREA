import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import { TokenCipher, parseKeyring } from './token-cipher';

@Global()
@Module({
  providers: [
    {
      provide: TokenCipher,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new TokenCipher(
          parseKeyring(
            config.get('TOKEN_ENCRYPTION_KEYS', { infer: true }),
            config.get('TOKEN_ENCRYPTION_ACTIVE_KEY_ID', { infer: true }),
          ),
        ),
    },
  ],
  exports: [TokenCipher],
})
export class CryptoModule {}
