import type { LevelWithSilent } from 'pino';
import type { Options } from 'pino-http';

// Fields that carry credentials (docs/architecture/api.md §8).
const SECRET_FIELDS = [
  'password',
  'accessToken',
  'refreshToken',
  'token',
  'code',
  'codeVerifier',
];

const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  'res.headers.location',
  ...SECRET_FIELDS.flatMap((field) => [field, `*.${field}`]),
];

export function httpLoggerOptions(level: LevelWithSilent): Options {
  return {
    level,
    redact: REDACT_PATHS,
    serializers: {
      // redact cannot reach inside a string: OAuth callbacks carry code and state in the
      // query, which Express also parses into req.query. Drop both.
      req(req: { url: string; query?: unknown }) {
        req.url = req.url.split('?')[0]!;
        delete req.query;
        return req;
      },
    },
  };
}
