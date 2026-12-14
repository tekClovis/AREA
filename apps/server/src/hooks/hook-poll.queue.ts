import type { PgBoss } from 'pg-boss';

export const HOOK_POLL_QUEUE = 'hook.poll';

export type HookPollJob = { subscriptionId: string };

// Idempotent in pg-boss 12: the api (baseline on save) and the worker both call it.
// `exclusive`: a second poll of a hook is refused while one is queued or running
// (hooks-pg-boss.md §2).
export async function createHookPollQueue(boss: PgBoss): Promise<void> {
  await boss.createQueue(HOOK_POLL_QUEUE, { policy: 'exclusive' });
}

// One poll of one subscription; whoever sends it keys it the same way.
export const hookPollJob = (subscriptionId: string) => ({
  data: { subscriptionId } satisfies HookPollJob,
  singletonKey: subscriptionId,
});
