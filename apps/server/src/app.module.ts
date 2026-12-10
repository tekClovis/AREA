import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ZodSerializerInterceptor, ZodValidationPipe } from 'nestjs-zod';
import { LoggerModule } from 'nestjs-pino';
import { ConfigModule } from './config/config.module';
import type { Env } from './config/env';
import { httpLoggerOptions } from './config/logger';
import { DbMigrationModule } from './db/db-migration.module';
import { DbModule } from './db/db.module';
import { ProblemFilter } from './openapi/problem.filter';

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
  // Zod validates every request and response; every error leaves as problem details.
  providers: [
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
    { provide: APP_FILTER, useClass: ProblemFilter },
  ],
})
export class AppModule {}
