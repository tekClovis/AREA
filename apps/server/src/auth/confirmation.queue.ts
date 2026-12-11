import type { PgBoss } from 'pg-boss';
import type { Locale } from './locale';

export const CONFIRMATION_QUEUE = 'mail.send_confirmation';

// userId is null when the address is unknown: the job then mails nothing to a stranger (resend, #41).
export type ConfirmationJob = { userId: string | null; locale: Locale };

// Idempotent in pg-boss 12: api and worker both call it, whichever starts first.
export async function createConfirmationQueue(boss: PgBoss): Promise<void> {
  await boss.createQueue(CONFIRMATION_QUEUE, {
    policy: 'exclusive',
    retryLimit: 5,
    retryBackoff: true,
  });
}
