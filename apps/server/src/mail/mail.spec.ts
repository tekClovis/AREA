import SMTPTransport from 'nodemailer/lib/smtp-transport';
import { describe, expect, it } from 'vitest';
import { createMailTransport } from './mail.module';

const env = {
  SMTP_URL: 'smtp://localhost:1025',
  MAIL_FROM: 'AREA <no-reply@area.localhost>',
};

function smtpOptions(nodeEnv: 'production' | 'development') {
  const { transporter } = createMailTransport({ ...env, NODE_ENV: nodeEnv });
  expect(transporter).toBeInstanceOf(SMTPTransport);
  return (transporter as SMTPTransport).options;
}

describe('createMailTransport', () => {
  it('requires TLS in production', () => {
    expect(smtpOptions('production').requireTLS).toBe(true);
  });

  it('does not in development', () => {
    expect(smtpOptions('development').requireTLS).toBeFalsy();
  });
});
