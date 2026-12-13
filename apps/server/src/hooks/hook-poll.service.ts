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
  nodeRun,
  serviceConnection,
  workflow,
  workflowRun,
} from '../db/schema';
import {
  checkPublished,
  type NodeContext,
  PermanentNodeError,
} from '../nodes/node';
import { NodeRegistry } from '../nodes/node-registry';
import {
  createHookPollQueue,
  HOOK_POLL_QUEUE,
  type HookPollJob,
} from './hook-poll.queue';
import {
  createWorkflowRunQueue,
  WORKFLOW_RUN_QUEUE,
} from './workflow-run.queue';

const POLL_TIMEOUT_MS = 10_000;

@Injectable()
export class HookPollService implements OnApplicationBootstrap {
  private readonly logger = new Logger(HookPollService.name);

  constructor(
    @Inject(PG_BOSS) private readonly boss: PgBoss,
    @Inject(DRIZZLE_DB) private readonly db: Database,
    private readonly tokens: ConnectionTokens,
    private readonly registry: NodeRegistry,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await createHookPollQueue(this.boss);
    await createWorkflowRunQueue(this.boss);
    await this.boss.work<HookPollJob>(HOOK_POLL_QUEUE, async (jobs) => {
      for (const job of jobs) {
        await this.poll(job.data.subscriptionId);
      }
    });
  }

  async poll(subscriptionId: string): Promise<void> {
    const [row] = await this.db
      .select({
        id: hookSubscription.id,
        workflowId: hookSubscription.workflowId,
        workflowVersion: workflow.currentVersion,
        userId: workflow.userId,
        enabled: workflow.enabled,
        provider: hookSubscription.provider,
        triggerType: hookSubscription.triggerType,
        params: hookSubscription.params,
        cursor: hookSubscription.cursor,
      })
      .from(hookSubscription)
      .innerJoin(workflow, eq(workflow.id, hookSubscription.workflowId))
      .where(eq(hookSubscription.id, subscriptionId))
      .limit(1);

    if (!row || !row.enabled) return;

    const def = this.registry.get(row.triggerType);
    if (!def || def.kind !== 'trigger') {
      await this.setLastError(row.id, `unknown_trigger: ${row.triggerType}`);
      return;
    }

    const parsed = def.params.safeParse(row.params);
    if (!parsed.success) {
      await this.setLastError(row.id, 'invalid_params');
      return;
    }

    let connection: NodeContext['connection'] = null;
    if (row.provider !== null) {
      try {
        const accessToken = await this.tokens.accessToken(
          row.userId,
          row.provider,
        );
        connection = { accessToken, externalAccountId: null };
      } catch (err) {
        if (err instanceof ConnectionError) {
          await this.setLastError(row.id, err.code);
          return;
        }
        const safe = safeError(err);
        await this.setLastError(row.id, safe.code ?? safe.name);
        throw err;
      }
    }

    let result: Awaited<ReturnType<typeof def.poll>> | undefined;
    let transientLabel: string | undefined;
    try {
      result = await def.poll(parsed.data, row.cursor, {
        connection,
        signal: AbortSignal.timeout(POLL_TIMEOUT_MS),
      });
      for (const event of result.events) {
        checkPublished(def, event.payload);
      }
    } catch (err) {
      if (err instanceof PermanentNodeError) {
        if (err.code === 'needs_reauth' && row.provider !== null) {
          await this.db
            .update(serviceConnection)
            .set({ needsReauth: true })
            .where(
              and(
                eq(serviceConnection.userId, row.userId),
                eq(serviceConnection.provider, row.provider),
              ),
            );
        }
        await this.setLastError(row.id, err.message);
        return;
      }
      const safe = safeError(err);
      transientLabel = safe.code ?? safe.name;
      this.logger.warn(
        { subscriptionId: row.id, ...safe },
        'Hook poll failed; will retry',
      );
      await this.setLastError(row.id, transientLabel);
    }
    if (transientLabel !== undefined || !result) {
      throw new Error(`Hook poll failed: ${transientLabel ?? 'unknown'}`);
    }

    await this.db.transaction(async (tx) => {
      for (const event of result.events) {
        const [insertedEvent] = await tx
          .insert(hookEvent)
          .values({
            subscriptionId: row.id,
            externalId: event.externalId,
            payload: event.payload,
          })
          .onConflictDoNothing({
            target: [hookEvent.subscriptionId, hookEvent.externalId],
          })
          .returning({ id: hookEvent.id });

        if (!insertedEvent) continue;

        const [run] = await tx
          .insert(workflowRun)
          .values({
            workflowId: row.workflowId,
            workflowVersion: row.workflowVersion,
            hookEventId: insertedEvent.id,
            status: 'queued',
          })
          .returning({ id: workflowRun.id });

        // The trigger is already done at poll time; #64 reads outputs from node_run.
        await tx.insert(nodeRun).values({
          runId: run!.id,
          nodeId: 'trigger',
          status: 'succeeded',
          output: event.payload,
          finishedAt: sql`now()`,
        });

        await this.boss.send(
          WORKFLOW_RUN_QUEUE,
          { runId: run!.id },
          { db: fromDrizzle(tx, sql) },
        );
      }

      await tx
        .update(hookSubscription)
        .set({
          cursor: (result.cursor ?? null) as Record<string, unknown> | null,
          nextRunAt: sql`now() + interval '60 seconds'`,
          lastError: null,
        })
        .where(eq(hookSubscription.id, row.id));
    });
  }

  private async setLastError(
    subscriptionId: string,
    message: string,
  ): Promise<void> {
    await this.db
      .update(hookSubscription)
      .set({ lastError: message })
      .where(eq(hookSubscription.id, subscriptionId));
  }
}
