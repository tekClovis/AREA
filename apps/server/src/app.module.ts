import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ZodSerializerInterceptor, ZodValidationPipe } from 'nestjs-zod';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { BossModule } from './boss/boss.module';
import { ConfigModule } from './config/config.module';
import { loggerModule } from './config/logger';
import { DbMigrationModule } from './db/db-migration.module';
import { DbModule } from './db/db.module';
import { ProblemFilter } from './openapi/problem.filter';
import { ThrottlerModule } from '@nestjs/throttler';

@Module({
  imports: [
    ConfigModule,
    DbModule,
    DbMigrationModule,
    loggerModule,
    AuthModule,
    // The worker supervises and schedules; the api only sends and creates queues.
    BossModule.forRoot({ supervise: false, schedule: false }),
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 10,
      },
    ]),
  ],
  // Zod validates every request and response; every error leaves as problem details;
  // every route needs an access token unless marked @Public() (docs/architecture/api.md §2).
  providers: [
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
    { provide: APP_FILTER, useClass: ProblemFilter },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
})
export class AppModule {}
