import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { ConfigModule } from './config/config.module';
import type { Env } from './config/env';
import { httpLoggerOptions } from './config/logger';
import { DbMigrationModule } from './db/db-migration.module';
import { DbModule } from './db/db.module';

@Module({
  imports: [
    ConfigModule,
    DbModule,
    DbMigrationModule,
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        pinoHttp: httpLoggerOptions(config.get('LOG_LEVEL', { infer: true })),
      }),
    }),
  ],
})
export class AppModule {}
