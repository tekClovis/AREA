import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { PG_BOSS } from '../boss/boss.constants';
import { safeError } from '../config/safe-error';
import { DRIZZLE_DB } from '../db/db.constants';
import type { Database } from '../db/db.module';
import { hookSubscription, workflow, workflowVersion } from '../db/schema';
import {
  createHookPollQueue,
  HOOK_POLL_QUEUE,
  hookPollJob,
} from '../hooks/hook-poll.queue';
import { NodeRegistry } from '../nodes/node-registry';
import { ProblemException } from '../openapi/problem.schemas';
import { parseWorkflowStructure } from './workflow-structure';
import type {
  WorkflowDefinition,
  WorkflowNode,
} from './workflow-structure.schemas';
import type {
  SaveWorkflowDto,
  WorkflowDto,
  WorkflowSummaryDto,
} from './workflows.schemas';

type WorkflowRow = typeof workflow.$inferSelect;
type TriggerNode = Extract<WorkflowNode, { kind: 'trigger' }>;

function toSummary(row: WorkflowRow): WorkflowSummaryDto {
  return {
    id: row.id,
    name: row.name,
    enabled: row.enabled,
    version: row.currentVersion,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toDto(row: WorkflowRow, definition: WorkflowDefinition): WorkflowDto {
  return { ...toSummary(row), nodes: definition.nodes };
}

// Ownership is part of every lookup: another user's workflow is simply not found.
const owned = (userId: string, id: string) =>
  and(eq(workflow.id, id), eq(workflow.userId, userId));

// Workflow CRUD (docs/architecture/api.md §2). A save writes the workflow, its new
// version and its hook_subscription in one transaction (hooks-pg-boss.md, Saving a workflow).
@Injectable()
export class WorkflowsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(WorkflowsService.name);

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database,
    @Inject(PG_BOSS) private readonly boss: PgBoss,
    private readonly registry: NodeRegistry,
  ) {}

  // Not onModuleInit: BossModule starts pg-boss there, and sibling order is not guaranteed.
  async onApplicationBootstrap(): Promise<void> {
    await createHookPollQueue(this.boss);
  }

  async list(userId: string): Promise<WorkflowSummaryDto[]> {
    const rows = await this.db
      .select()
      .from(workflow)
      .where(eq(workflow.userId, userId))
      .orderBy(desc(workflow.createdAt), desc(workflow.id));
    return rows.map(toSummary);
  }

  async get(userId: string, id: string): Promise<WorkflowDto> {
    const [found] = await this.db
      .select({ row: workflow, definition: workflowVersion.definition })
      .from(workflow)
      .innerJoin(
        workflowVersion,
        and(
          eq(workflowVersion.workflowId, workflow.id),
          eq(workflowVersion.version, workflow.currentVersion),
        ),
      )
      .where(owned(userId, id));
    if (!found) throw new ProblemException('not-found');
    // Stored only after validation on save.
    return toDto(found.row, found.definition as WorkflowDefinition);
  }

  async create(userId: string, body: SaveWorkflowDto): Promise<WorkflowDto> {
    const definition = this.validate(body);
    const subscription = this.subscriptionOf(definition);
    const { row, subscriptionId } = await this.db.transaction(async (tx) => {
      // workflow_current_version_fk is deferred: the version row can follow.
      const row = (
        await tx
          .insert(workflow)
          .values({ userId, name: body.name, currentVersion: 1 })
          .returning()
      )[0]!;
      await tx
        .insert(workflowVersion)
        .values({ workflowId: row.id, version: 1, definition });
      const { id: subscriptionId } = (
        await tx
          .insert(hookSubscription)
          .values({ workflowId: row.id, ...subscription })
          .returning({ id: hookSubscription.id })
      )[0]!;
      return { row, subscriptionId };
    });
    await this.sendBaseline(subscriptionId);
    return toDto(row, definition);
  }

  async update(
    userId: string,
    id: string,
    body: SaveWorkflowDto,
  ): Promise<WorkflowDto> {
    const definition = this.validate(body);
    const subscription = this.subscriptionOf(definition);
    const { row, newSubscriptionId } = await this.db.transaction(async (tx) => {
      // One statement takes the row lock and the number: concurrent saves of one
      // workflow queue on the lock and get consecutive versions.
      const [row] = await tx
        .update(workflow)
        .set({
          name: body.name,
          currentVersion: sql`${workflow.currentVersion} + 1`,
        })
        .where(owned(userId, id))
        .returning();
      if (!row) throw new ProblemException('not-found');
      // Insert-only: runs keep the version they were created with.
      await tx
        .insert(workflowVersion)
        .values({ workflowId: id, version: row.currentVersion, definition });
      // A changed trigger is a new row (new id, cursor NULL), never an update: a poll
      // still running on the old id cannot write its cursor here (database.md §5).
      // The provider follows from the type; jsonb equality ignores key order.
      await tx.delete(hookSubscription).where(
        and(
          eq(hookSubscription.workflowId, id),
          sql`(${hookSubscription.triggerType}, ${hookSubscription.params})
              IS DISTINCT FROM (${subscription.triggerType}::text, ${JSON.stringify(subscription.params)}::jsonb)`,
        ),
      );
      // Inserts only when the delete removed the old row (or none existed).
      const [created] = await tx
        .insert(hookSubscription)
        .values({ workflowId: id, ...subscription })
        .onConflictDoNothing({ target: hookSubscription.workflowId })
        .returning({ id: hookSubscription.id });
      return { row, newSubscriptionId: created?.id };
    });
    if (newSubscriptionId) await this.sendBaseline(newSubscriptionId);
    return toDto(row, definition);
  }

  // Only the toggle: the tick skips a disabled workflow, so no job is cancelled
  // and the cursor stays (hooks-pg-boss.md, Saving a workflow).
  async setEnabled(
    userId: string,
    id: string,
    enabled: boolean,
  ): Promise<WorkflowDto> {
    const updated = await this.db
      .update(workflow)
      .set({ enabled })
      .where(owned(userId, id))
      .returning({ id: workflow.id });
    if (updated.length === 0) throw new ProblemException('not-found');
    return this.get(userId, id);
  }

  // Versions, subscription, events and runs cascade.
  async remove(userId: string, id: string): Promise<void> {
    const deleted = await this.db
      .delete(workflow)
      .where(owned(userId, id))
      .returning({ id: workflow.id });
    if (deleted.length === 0) throw new ProblemException('not-found');
  }

  // Shape, node types and params, graph (#58); the schema drops `name`.
  // `{{ }}` references (#59) join here.
  private validate(body: SaveWorkflowDto): WorkflowDefinition {
    return parseWorkflowStructure(body, this.registry);
  }

  // What the hook watches, from the trigger node (database.md §5).
  private subscriptionOf(definition: WorkflowDefinition) {
    // Validated on save: exactly one trigger, of a registered type.
    const trigger = definition.nodes.find(
      (node): node is TriggerNode => node.kind === 'trigger',
    )!;
    return {
      provider: this.registry.providerOf(trigger.type)!,
      triggerType: trigger.type,
      params: trigger.params,
    };
  }

  // After commit, so the worker never polls a subscription it cannot see yet. Best
  // effort: the save is already committed, and the subscription is due now, so a lost
  // send only delays the baseline to the next tick (hooks-pg-boss.md, Saving a workflow).
  private async sendBaseline(subscriptionId: string): Promise<void> {
    const { data, ...options } = hookPollJob(subscriptionId);
    try {
      await this.boss.send(HOOK_POLL_QUEUE, data, options);
    } catch (err) {
      this.logger.warn(
        safeError(err),
        'Baseline hook.poll not sent; the next tick takes it',
      );
    }
  }
}
