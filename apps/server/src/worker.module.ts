import { Module } from '@nestjs/common';
import { ConfirmationMailService } from './auth/confirmation-mail.service';
import { BossModule } from './boss/boss.module';
import { ConfigModule } from './config/config.module';
import { loggerModule } from './config/logger';
import { CryptoModule } from './crypto/crypto.module';
import { DbModule } from './db/db.module';
import { EngineModule } from './engine/engine.module';
import { HeartbeatService } from './health/heartbeat.service';
import { HooksModule } from './hooks/hooks.module';
import { MailModule } from './mail/mail.module';

// No DbMigrationModule: the API owns migrations, the worker only uses the schema.
@Module({
  imports: [
    ConfigModule,
    CryptoModule,
    DbModule,
    loggerModule,
    BossModule.forRoot({ supervise: true, schedule: true }),
    MailModule,
    HooksModule,
    EngineModule,
  ],
  providers: [HeartbeatService, ConfirmationMailService],
})
export class WorkerModule {}
