import { Module } from '@nestjs/common';
import { ConfirmationMailService } from './auth/confirmation-mail.service';
import { BossModule } from './boss/boss.module';
import { ConfigModule } from './config/config.module';
import { loggerModule } from './config/logger';
import { DbModule } from './db/db.module';
import { HeartbeatService } from './health/heartbeat.service';
import { HooksModule } from './hooks/hooks.module';
import { MailModule } from './mail/mail.module';

// No DbMigrationModule: the API owns migrations, the worker only uses the schema.
@Module({
  imports: [
    ConfigModule,
    DbModule,
    loggerModule,
    BossModule.forRoot({ supervise: true, schedule: true }),
    MailModule,
    HooksModule,
  ],
  providers: [HeartbeatService, ConfirmationMailService],
})
export class WorkerModule {}
