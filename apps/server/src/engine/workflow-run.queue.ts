import type { PgBoss } from 'pg-boss';

export const WORKFLOW_RUN_QUEUE = 'workflow.run';
// Its handler marks the run and its `running` node `failed` (ADR 0007, Failures; #64).
export const WORKFLOW_RUN_DEAD_QUEUE = 'workflow.run.dead';

export type WorkflowRunJob = { runId: string };

// Created by whoever sends to it (`hook.poll`) and the executor (#64): pg-boss refuses a send to
// a queue that does not exist. Expiry stays well above a run's worst case (ADR 0007, Queue).
export async function createWorkflowRunQueue(boss: PgBoss): Promise<void> {
  await boss.createQueue(WORKFLOW_RUN_DEAD_QUEUE);
  await boss.createQueue(WORKFLOW_RUN_QUEUE, {
    retryLimit: 3,
    retryDelay: 30,
    retryBackoff: true,
    expireInSeconds: 900,
    deadLetter: WORKFLOW_RUN_DEAD_QUEUE,
  });
}
