import type { PgBoss } from 'pg-boss';

export const WORKFLOW_RUN_QUEUE = 'workflow.run';

export type WorkflowRunJob = { runId: string };

// ADR 0007: retryLimit 3, 30 s exponential backoff, 900 s expiry.
export async function createWorkflowRunQueue(boss: PgBoss): Promise<void> {
  await boss.createQueue(WORKFLOW_RUN_QUEUE, {
    retryLimit: 3,
    retryDelay: 30,
    retryBackoff: true,
    expireInSeconds: 900,
  });
}
