import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ZodSerializerInterceptor, ZodValidationPipe } from 'nestjs-zod';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { BossModule } from './boss/boss.module';
import { CatalogModule } from './catalog/catalog.module';
import { ConfigModule } from './config/config.module';
import { ConnectionsModule } from './connections/connections.module';
import { loggerModule } from './config/logger';
import { CryptoModule } from './crypto/crypto.module';
import { DbMigrationModule } from './db/db-migration.module';
import { DbModule } from './db/db.module';
import { HealthModule } from './health/health.module';
import { TelegramModule } from './integrations/telegram/telegram.module';
import { ProblemFilter } from './openapi/problem.filter';

@Module({
  imports: [
    ConfigModule,
    CryptoModule,
    DbModule,
    DbMigrationModule,
    loggerModule,
    AuthModule,
    ConnectionsModule,
    TelegramModule,
    CatalogModule,
    HealthModule,
    // The worker supervises and schedules; the api only sends and creates queues.
    BossModule.forRoot({ supervise: false, schedule: false }),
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
