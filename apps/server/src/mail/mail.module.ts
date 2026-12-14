import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';
import type { Env } from '../config/env';
import { MAIL_TRANSPORT } from './mail.constants';

// Production must not send credentials or mail in clear: STARTTLS is mandatory there.
export function createMailTransport(
  env: Pick<Env, 'NODE_ENV' | 'SMTP_URL' | 'MAIL_FROM'>,
): Transporter<SMTPTransport.SentMessageInfo> {
  return createTransport(
    { url: env.SMTP_URL, requireTLS: env.NODE_ENV === 'production' },
    { from: env.MAIL_FROM },
  );
}

@Module({
  providers: [
    {
      provide: MAIL_TRANSPORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        createMailTransport({
          NODE_ENV: config.get('NODE_ENV', { infer: true }),
          SMTP_URL: config.get('SMTP_URL', { infer: true }),
          MAIL_FROM: config.get('MAIL_FROM', { infer: true }),
        }),
    },
  ],
  exports: [MAIL_TRANSPORT],
})
export class MailModule {}
