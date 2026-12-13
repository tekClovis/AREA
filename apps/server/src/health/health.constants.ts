export const HEALTH_CHECK_TIMEOUT_MS = 500;
// Two missed one-minute beats (docs/architecture/hooks-pg-boss.md §7.1).
export const HEARTBEAT_MAX_AGE_MS = 180_000;

export class HealthTimeoutError extends Error {
  constructor() {
    super('Health check timed out');
  }
}

/** Race a promise against a bounded timeout, always clearing the timer. */
export async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new HealthTimeoutError()), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
