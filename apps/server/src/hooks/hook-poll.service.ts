import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { fromDrizzle, type PgBoss } from 'pg-boss';
import { PG_BOSS } from '../boss/boss.constants';
import { safeError } from '../config/safe-error';
import {
  ConnectionError,
  ConnectionTokens,
} from '../connections/connection-tokens.service';
import { DRIZZLE_DB } from '../db/db.constants';
import type { Database } from '../db/db.module';
import {
  hookEvent,
  hookSubscription,
  type JsonObject,
  nodeRun,
  serviceConnection,
  workflow,
  workflowRun,
} from '../db/schema';
import {
  createWorkflowRunQueue,
  WORKFLOW_RUN_QUEUE,
  type WorkflowRunJob,
} from '../engine/workflow-run.queue';
import {
  checkPublished,
  PermanentNodeError,
  type NodeContext,
} from '../nodes/node';
import { NodeRegistry } from '../nodes/node-registry';
import {
  createHookPollQueue,
  HOOK_POLL_QUEUE,
  type HookPollJob,
} from './hook-poll.queue';
import { POLL_INTERVAL_SECONDS } from './hook.constants';

// A provider call is aborted after this long (ADR 0007, Queue).
const PROVIDER_TIMEOUT_MS = 10_000;

// Postgres foreign_key_violation: the subscription was deleted while it was polled.
const FOREIGN_KEY_VIOLATION = '23503';

type Subscription = {
  provider: string | null;
  triggerType: string;
  params: JsonObject;
  cursor: JsonObject | null;
  workflowId: string;
  userId: string;
  enabled: boolean;
  version: number;
};

// last_error's text, and whether a retry could help. Never the raw message of an unknown
// error: a provider error may echo a token.
function describeFailure(err: unknown): {
  lastError: string;
  permanent: boolean;
} {
  if (err instanceof PermanentNodeError)
    return { lastError: err.message, permanent: true };
  if (err instanceof ConnectionError)
    return { lastError: err.code, permanent: true };
  const { name, code } = safeError(err);
  return { lastError: code ? `${name}: ${code}` : name, permanent: false };
}

// Polls one subscription and turns its new items into queued runs (hooks-pg-boss.md §4).
@Injectable()
export class HookPollService implements OnApplicationBootstrap {
  private readonly logger = new Logger(HookPollService.name);

  constructor(
    @Inject(PG_BOSS) private readonly boss: PgBoss,
    @Inject(DRIZZLE_DB) private readonly db: Database,
    private readonly registry: NodeRegistry,
    private readonly tokens: ConnectionTokens,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await createHookPollQueue(this.boss);
    await createWorkflowRunQueue(this.boss);
    await this.boss.work<HookPollJob>(HOOK_POLL_QUEUE, async (jobs) => {
      for (const job of jobs) await this.poll(job.data.subscriptionId);
    });
  }

  // A null cursor is the baseline: the trigger returns the current position and no events.
  async poll(subscriptionId: string): Promise<void> {
    const [sub] = await this.db
      .select({
        provider: hookSubscription.provider,
        triggerType: hookSubscription.triggerType,
        params: hookSubscription.params,
        cursor: hookSubscription.cursor,
        workflowId: workflow.id,
        userId: workflow.userId,
        enabled: workflow.enabled,
        version: workflow.currentVersion,
      })
      .from(hookSubscription)
      .innerJoin(workflow, eq(workflow.id, hookSubscription.workflowId))
      .where(eq(hookSubscription.id, subscriptionId));
    // Gone (deleted, or its trigger changed on save) or disabled since the tick chose it.
    if (!sub?.enabled) return;

    try {
      await this.pollSubscription(subscriptionId, sub);
    } catch (err) {
      await this.recordFailure(subscriptionId, sub, err);
    }
  }

  // Records a failure in last_error and leaves the cursor. Rethrows only what a retry may fix:
  // a reconnect or a fixed node is not coming within pg-boss's retries, and the tick polls
  // again next minute anyway (hooks-pg-boss.md §3, No auto-disable).
  private async recordFailure(
    subscriptionId: string,
    sub: Subscription,
    err: unknown,
  ): Promise<void> {
    const safe = safeError(err);
    // Deleted mid-poll (its trigger changed on save): nothing left to record.
    if (safe.code === FOREIGN_KEY_VIOLATION) return;
    const { lastError, permanent } = describeFailure(err);
    await this.db
      .update(hookSubscription)
      .set({ lastError })
      .where(eq(hookSubscription.id, subscriptionId));
    // The provider rejected the token: the tick skips the user's hooks on this provider until
    // they reconnect, and clients show "reconnect" (ADR 0007, Failures).
    if (
      err instanceof PermanentNodeError &&
      err.code === 'needs_reauth' &&
      sub.provider
    )
      await this.db
        .update(serviceConnection)
        .set({ needsReauth: true })
        .where(
          and(
            eq(serviceConnection.userId, sub.userId),
            eq(serviceConnection.provider, sub.provider),
          ),
        );
    this.logger.warn({ subscriptionId, error: safe }, 'Hook poll failed');
    if (!permanent) throw err;
  }

  private async pollSubscription(
    subscriptionId: string,
    sub: Subscription,
  ): Promise<void> {
    const trigger = this.registry.get(sub.triggerType);
    if (trigger?.kind !== 'trigger')
      throw new PermanentNodeError('invalid_params', sub.triggerType);
    const connection = sub.provider
      ? {
          accessToken: await this.tokens.accessToken(sub.userId, sub.provider),
          externalAccountId: null,
        }
      : null;
    const context: NodeContext = {
      connection,
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    };
    const { cursor, events } = await trigger.poll(
      trigger.params.parse(sub.params),
      sub.cursor,
      context,
    );
    for (const event of events) checkPublished(trigger, event.payload);

    // Events, runs, their jobs and the cursor commit together: a failure leaves the cursor
    // where it was, and the next poll sees the same items again (hooks-pg-boss.md §4).
    await this.db.transaction(async (tx) => {
      for (const event of events) {
        const [stored] = await tx
          .insert(hookEvent)
          .values({
            subscriptionId,
            externalId: event.externalId,
            payload: event.payload,
          })
          .onConflictDoNothing({
            target: [hookEvent.subscriptionId, hookEvent.externalId],
          })
          .returning({ id: hookEvent.id });
        // Already seen: no run (hook_event_dedup).
        if (!stored) continue;
        const [run] = await tx
          .insert(workflowRun)
          .values({
            workflowId: sub.workflowId,
            workflowVersion: sub.version,
            hookEventId: stored.id,
          })
          .returning({ id: workflowRun.id });
        // The engine reads the payload here, never from hook_event (ADR 0007, Failures).
        await tx.insert(nodeRun).values({
          runId: run!.id,
          nodeId: 'trigger',
          status: 'succeeded',
          output: event.payload,
          finishedAt: sql`now()`,
        });
        await this.boss.send(
          WORKFLOW_RUN_QUEUE,
          { runId: run!.id } satisfies WorkflowRunJob,
          { db: fromDrizzle(tx, sql) },
        );
      }
      await tx
        .update(hookSubscription)
        .set({
          cursor: cursor as JsonObject,
          nextRunAt: sql`now() + ${POLL_INTERVAL_SECONDS} * interval '1 second'`,
          lastError: null,
        })
        .where(eq(hookSubscription.id, subscriptionId));
    });
  }
}
