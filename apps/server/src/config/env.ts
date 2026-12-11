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

// Every variable here is described in the root .env.example; keep both in step.
const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'production', 'test'])
      .default('development'),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
    TRUSTED_PROXY: z.union([z.ipv4(), z.ipv6()]).optional(),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    TOKEN_ENCRYPTION_KEYS: z.string().min(1),
    TOKEN_ENCRYPTION_ACTIVE_KEY_ID: z.string().min(1),
  })
  // parseKeyring's messages name the key id, never the key material.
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
