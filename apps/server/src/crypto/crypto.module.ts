import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TokenCipher, parseKeyring } from './token-cipher';

@Global()
@Module({
    providers: [
        {
            provide: TokenCipher,
            inject: [ConfigService],
            useFactory: (config: ConfigService) =>
                new TokenCipher(
                    parseKeyring(
                        config.getOrThrow<string>('TOKEN_ENCRYPTION_KEYS'),
                        config.getOrThrow<string>('TOKEN_ENCRYPTION_ACTIVE_KEY_ID'),
                    ),
                ),
        },
    ],
    exports: [TokenCipher],
})
export class CryptoModule {}