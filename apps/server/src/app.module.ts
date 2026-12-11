import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ZodSerializerInterceptor, ZodValidationPipe } from 'nestjs-zod';
import { ConfigModule } from './config/config.module';
import { loggerModule } from './config/logger';
import { DbMigrationModule } from './db/db-migration.module';
import { DbModule } from './db/db.module';
import { ProblemFilter } from './openapi/problem.filter';

@Module({
  imports: [ConfigModule, DbModule, DbMigrationModule, loggerModule],
  // Zod validates every request and response; every error leaves as problem details.
  providers: [
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
    { provide: APP_FILTER, useClass: ProblemFilter },
  ],
})
export class AppModule {}
