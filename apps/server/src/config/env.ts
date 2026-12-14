import type { LevelWithSilent } from 'pino';
import { z } from 'zod';
import { parseKeyring } from '../crypto/token-cipher';

const LOG_LEVELS = [
  'fatal',
  'error',
  'warn',
  'info',
  'debug',
  'trace',
  'silent',
] as const satisfies readonly LevelWithSilent[];

// Hosts that cannot be a real mail provider. The smtp: scheme is not "special", so URL
// leaves the hostname's case and trailing dot alone: normalise before comparing.
const LOCAL_SMTP_HOSTS = [
  'mailpit',
  'localhost',
  '127.0.0.1',
  '[::1]',
  '0.0.0.0',
  '[::]',
];

// Every variable here is described in the root .env.example; keep both in step.
const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'production', 'test'])
      .default('development'),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
    TRUSTED_PROXY: z.union([z.ipv4(), z.ipv6()]).optional(),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    SMTP_URL: z.url({ protocol: /^smtps?$/ }),
    MAIL_FROM: z.string().min(1),
    // No trailing slash: the worker appends /confirm to it.
    WEB_URL: z
      .url({ protocol: /^https?$/ })
      .transform((u) => u.replace(/\/+$/, '')),
    TOKEN_ENCRYPTION_KEYS: z.string().min(1),
    TOKEN_ENCRYPTION_ACTIVE_KEY_ID: z.string().min(1),
    // Signs the 15-minute access JWTs (HS256); 32+ characters so it cannot be guessed.
    JWT_SECRET: z.string().min(32),
  })
  // Messages name the variable, never its value: the keyring holds key material and
  // the SMTP URL carries a password. parseKeyring's messages name only the key id.
  .superRefine((env, ctx) => {
    try {
      parseKeyring(
        env.TOKEN_ENCRYPTION_KEYS,
        env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID,
      );
    } catch (e) {
      ctx.addIssue({
        code: 'custom',
        path: ['TOKEN_ENCRYPTION_KEYS'],
        message: (e as Error).message,
      });
    }

    if (env.NODE_ENV !== 'production') return;
    const smtp = new URL(env.SMTP_URL);
    const host = smtp.hostname.toLowerCase().replace(/\.$/, '');
    if (LOCAL_SMTP_HOSTS.includes(host)) {
      ctx.addIssue({
        code: 'custom',
        path: ['SMTP_URL'],
        message: 'must be a real SMTP server in production',
      });
    }
    // A query such as ?ignoreTLS=true would override the transport's TLS settings.
    if (smtp.search !== '') {
      ctx.addIssue({
        code: 'custom',
        path: ['SMTP_URL'],
        message: 'must not carry options in production',
      });
    }
    if (!smtp.username || !smtp.password) {
      ctx.addIssue({
        code: 'custom',
        path: ['SMTP_URL'],
        message: 'must carry credentials in production',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

// Used by ConfigModule: throws at startup, naming each bad variable but never its value.
export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
