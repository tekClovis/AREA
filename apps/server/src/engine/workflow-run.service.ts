import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { PG_BOSS } from '../boss/boss.constants';
import { safeError } from '../config/safe-error';
import {
  ConnectionError,
  ConnectionTokens,
} from '../connections/connection-tokens.service';
import { DRIZZLE_DB } from '../db/db.constants';
import type { Database } from '../db/db.module';
import {
  type JsonObject,
  nodeRun,
  serviceConnection,
  workflow,
  workflowRun,
  workflowVersion,
} from '../db/schema';
import { CONDITION_NODE_TYPE, conditionNode } from '../nodes/condition.node';
import {
  checkPublished,
  type NodeContext,
  type NodeErrorCode,
  PermanentNodeError,
} from '../nodes/node';
import { NodeRegistry } from '../nodes/node-registry';
import {
  type WorkflowNode,
  workflowDefinitionSchema,
} from '../workflows/workflow-structure.schemas';
import { type NodeOutputs, substituteParams } from './substitution';
import {
  createWorkflowRunQueue,
  WORKFLOW_RUN_DEAD_QUEUE,
  WORKFLOW_RUN_QUEUE,
  type WorkflowRunJob,
} from './workflow-run.queue';

// A provider call is aborted after this long (ADR 0007, Queue).
const PROVIDER_TIMEOUT_MS = 10_000;

export type Attempt = { retryCount: number; retryLimit: number };

type ReactionWorkflowNode = Extract<WorkflowNode, { kind: 'reaction' }>;
type ConditionWorkflowNode = Extract<WorkflowNode, { kind: 'condition' }>;
type Nodes = ReadonlyMap<string, WorkflowNode>;

type Run = { id: string; userId: string };

// A node's transient failure; its message is already safe to store.
class RetryRun extends Error {}

type Failure = {
  code: NodeErrorCode;
  detail: string;
  permanent: boolean;
};

const successors = (node: WorkflowNode): (string | null)[] =>
  node.kind === 'condition' ? [node.then, node.else] : [node.next];

// Every node from `start` down: what a branch not taken would have run. `seen` stops a
// cycle, which the save check (#58) already refuses.
function branch(
  nodes: Nodes,
  start: string | null,
  seen = new Set<string>(),
): string[] {
  if (start === null || seen.has(start)) return [];
  const node = nodes.get(start);
  if (!node) return [];
  seen.add(start);
  return [start, ...successors(node).flatMap((id) => branch(nodes, id, seen))];
}

// ADR 0007, Failures. `calling`: the error came out of the node's run(). The detail of an
// unknown error is its name and code only: its message may echo a token.
function classify(err: unknown, type: string, calling: boolean): Failure {
  if (err instanceof PermanentNodeError)
    return { code: err.code, detail: err.detail, permanent: true };
  if (err instanceof ConnectionError)
    return { code: err.code, detail: type, permanent: true };
  const { name, code } = safeError(err);
  const detail = `${type}: ${code ? `${name}: ${code}` : name}`;
  // The reaction may have taken effect: never sent twice.
  if (calling && (name === 'TimeoutError' || name === 'AbortError'))
    return { code: 'timeout', detail, permanent: true };
  return {
    code: calling ? 'provider_error' : 'internal',
    detail,
    permanent: false,
  };
}

// Runs a queued workflow_run: walks its version node by node (ADR 0007). node_run is the
// only state, so a retry resumes at the first unfinished node.
@Injectable()
export class WorkflowRunService implements OnApplicationBootstrap {
  private readonly logger = new Logger(WorkflowRunService.name);

  constructor(
    @Inject(PG_BOSS) private readonly boss: PgBoss,
    @Inject(DRIZZLE_DB) private readonly db: Database,
    private readonly registry: NodeRegistry,
    private readonly tokens: ConnectionTokens,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await createWorkflowRunQueue(this.boss);
    // `includeMetadata`: the job then carries retryCount and retryLimit.
    await this.boss.work<WorkflowRunJob, void, { includeMetadata: true }>(
      WORKFLOW_RUN_QUEUE,
      { includeMetadata: true },
      async (jobs) => {
        for (const job of jobs) await this.execute(job.data.runId, job);
      },
    );
    await this.boss.work<WorkflowRunJob>(
      WORKFLOW_RUN_DEAD_QUEUE,
      async (jobs) => {
        for (const job of jobs) await this.abandon(job.data.runId);
      },
    );
  }

  // Throws only when pg-boss should retry, and never with a raw message: pg-boss stores it.
  async execute(runId: string, attempt: Attempt): Promise<void> {
    try {
      await this.walk(runId, attempt);
    } catch (err) {
      if (err instanceof RetryRun) throw err;
      const { name, code } = safeError(err);
      // No `cause` on purpose: pg-boss stores the thrown error, and the original may quote a token or provider data.
      // eslint-disable-next-line preserve-caught-error
      throw new Error(code ? `${name}: ${code}` : name);
    }
  }

  // The dead letter: the last attempt ended without the handler recording why (the worker
  // died or the job expired).
  async abandon(runId: string): Promise<void> {
    const error = 'internal: the worker stopped during the run';
    await this.db.transaction(async (tx) => {
      const [abandoned] = await tx
        .update(workflowRun)
        .set({ status: 'failed', error, finishedAt: sql`now()` })
        .where(
          and(
            eq(workflowRun.id, runId),
            inArray(workflowRun.status, ['queued', 'running']),
          ),
        )
        .returning({ id: workflowRun.id });
      if (!abandoned) return;
      await tx
        .update(nodeRun)
        .set({ status: 'failed', error, finishedAt: sql`now()` })
        .where(and(eq(nodeRun.runId, runId), eq(nodeRun.status, 'running')));
    });
  }

  private async walk(runId: string, attempt: Attempt): Promise<void> {
    // The version the run was created with, never the workflow's current one.
    const [found] = await this.db
      .select({
        status: workflowRun.status,
        definition: workflowVersion.definition,
        userId: workflow.userId,
      })
      .from(workflowRun)
      .innerJoin(
        workflowVersion,
        and(
          eq(workflowVersion.workflowId, workflowRun.workflowId),
          eq(workflowVersion.version, workflowRun.workflowVersion),
        ),
      )
      .innerJoin(workflow, eq(workflow.id, workflowRun.workflowId))
      .where(eq(workflowRun.id, runId));
    // Deleted with its workflow, or already finished (a job delivered again).
    if (!found || found.status === 'succeeded' || found.status === 'failed')
      return;
    const run: Run = { id: runId, userId: found.userId };

    await this.db
      .update(workflowRun)
      .set({
        status: 'running',
        startedAt: sql`coalesce(${workflowRun.startedAt}, now())`,
      })
      .where(eq(workflowRun.id, runId));

    const rows = new Map(
      (
        await this.db
          .select({
            nodeId: nodeRun.nodeId,
            status: nodeRun.status,
            output: nodeRun.output,
          })
          .from(nodeRun)
          .where(eq(nodeRun.runId, runId))
      ).map((row) => [row.nodeId, row]),
    );
    const parsed = workflowDefinitionSchema.safeParse(found.definition);
    const nodes: Nodes = new Map(
      (parsed.data?.nodes ?? []).map((node) => [node.id, node]),
    );
    const trigger = nodes.get('trigger');
    // Written by the poll in the transaction that created the run.
    const payload = rows.get('trigger')?.output;
    if (trigger?.kind !== 'trigger' || !payload) {
      await this.finish(
        runId,
        'internal: unreadable definition or trigger output',
      );
      return;
    }

    const outputs: Record<string, NodeOutputs[string]> = { trigger: payload };
    let nextId = trigger.next;
    // A cycle would rerun its reactions forever; the save check (#58) already refuses it.
    const visited = new Set<string>();
    while (nextId !== null) {
      const node = nodes.get(nextId);
      if (!node || node.kind === 'trigger') {
        await this.finish(runId, `internal: broken link to ${nextId}`);
        return;
      }
      if (visited.has(nextId)) {
        await this.finish(runId, `internal: cycle at ${nextId}`);
        return;
      }
      visited.add(nextId);
      if (node.kind === 'condition') {
        // Evaluated again on a retry: the same stored outputs give the same branch.
        let matched: boolean;
        try {
          matched = await this.evaluate(run, node, outputs, nodes);
        } catch (err) {
          await this.fail(run, node, err, attempt, false);
          return;
        }
        nextId = matched ? node.then : node.else;
        continue;
      }

      const row = rows.get(node.id);
      if (row?.status === 'succeeded' || row?.status === 'skipped') {
        outputs[node.id] = row.output;
      } else {
        await this.start(runId, node.id);
        let calling = false;
        let output: JsonObject;
        try {
          output = await this.react(run, node, outputs, () => (calling = true));
        } catch (err) {
          await this.fail(run, node, err, attempt, calling);
          return;
        }
        // Outside the try: a database error here is not the node's failure.
        await this.db
          .update(nodeRun)
          .set({ status: 'succeeded', output, finishedAt: sql`now()` })
          .where(and(eq(nodeRun.runId, runId), eq(nodeRun.nodeId, node.id)));
        outputs[node.id] = output;
      }
      nextId = node.next;
    }
    await this.finish(runId);
  }

  // Records the condition and the branch not taken together.
  private async evaluate(
    run: Run,
    node: ConditionWorkflowNode,
    outputs: NodeOutputs,
    nodes: Nodes,
  ): Promise<boolean> {
    await this.start(run.id, node.id);
    const matched = conditionNode.evaluate(
      substituteParams(node.params, outputs, {
        typedParams: conditionNode.typedParams,
      }),
    );
    const skipped = branch(nodes, matched ? node.else : node.then);
    await this.db.transaction(async (tx) => {
      await tx
        .update(nodeRun)
        .set({ status: 'succeeded', finishedAt: sql`now()` })
        .where(and(eq(nodeRun.runId, run.id), eq(nodeRun.nodeId, node.id)));
      if (skipped.length > 0)
        await tx
          .insert(nodeRun)
          .values(
            skipped.map((nodeId) => ({
              runId: run.id,
              nodeId,
              status: 'skipped' as const,
              finishedAt: sql`now()`,
            })),
          )
          .onConflictDoNothing();
    });
    return matched;
  }

  private async react(
    run: Run,
    node: ReactionWorkflowNode,
    outputs: NodeOutputs,
    onCall: () => void,
  ): Promise<JsonObject> {
    const reaction = this.registry.get(node.type);
    if (reaction?.kind !== 'reaction' || node.type === CONDITION_NODE_TYPE)
      throw new PermanentNodeError('invalid_params', node.type);
    const parsed = reaction.params.safeParse(
      substituteParams(node.params, outputs, {
        typedParams: reaction.typedParams,
      }),
    );
    if (!parsed.success)
      throw new PermanentNodeError(
        'invalid_params',
        parsed.error.issues
          .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
          .join('; '),
      );
    reaction.validate?.(parsed.data);
    const provider = this.registry.providerOf(node.type)!;
    const connection = {
      accessToken: await this.tokens.accessToken(run.userId, provider),
      externalAccountId: null,
    };
    const context: NodeContext = {
      connection,
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    };
    onCall();
    const output: Record<string, unknown> = await reaction.run(
      parsed.data,
      context,
    );
    checkPublished(reaction, output);
    return Object.fromEntries(
      reaction.publishes.map((key) => [key, output[key]]),
    );
  }

  // Inserts the node's row, or turns a failed or interrupted one back to `running`.
  private async start(runId: string, nodeId: string): Promise<void> {
    await this.db
      .insert(nodeRun)
      .values({ runId, nodeId, status: 'running' })
      .onConflictDoUpdate({
        target: [nodeRun.runId, nodeRun.nodeId],
        set: {
          status: 'running',
          error: null,
          startedAt: sql`now()`,
          finishedAt: null,
        },
      });
  }

  // Stops the path: later nodes get no row ("not reached"). Returns when the run is failed
  // for good; throws when pg-boss should retry it.
  private async fail(
    run: Run,
    node: ReactionWorkflowNode | ConditionWorkflowNode,
    err: unknown,
    { retryCount, retryLimit }: Attempt,
    calling: boolean,
  ): Promise<void> {
    const { code, detail, permanent } = classify(err, node.type, calling);
    const error = `${code}: ${detail}`;
    const final = permanent || retryCount >= retryLimit;
    const provider = this.registry.providerOf(node.type);
    await this.db.transaction(async (tx) => {
      await tx
        .update(nodeRun)
        .set({ status: 'failed', error, finishedAt: sql`now()` })
        .where(and(eq(nodeRun.runId, run.id), eq(nodeRun.nodeId, node.id)));
      // The tick skips the user's hooks on this provider until they reconnect.
      if (code === 'needs_reauth' && provider)
        await tx
          .update(serviceConnection)
          .set({ needsReauth: true })
          .where(
            and(
              eq(serviceConnection.userId, run.userId),
              eq(serviceConnection.provider, provider),
            ),
          );
      if (final)
        await tx
          .update(workflowRun)
          .set({ status: 'failed', error, finishedAt: sql`now()` })
          .where(eq(workflowRun.id, run.id));
    });
    // The detail stays out of the log: it may quote provider data.
    this.logger.warn(
      { runId: run.id, nodeId: node.id, code, retryCount, final },
      'Node failed',
    );
    if (!permanent) throw new RetryRun(error);
  }

  private async finish(runId: string, error?: string): Promise<void> {
    await this.db
      .update(workflowRun)
      .set({
        status: error ? 'failed' : 'succeeded',
        error: error ?? null,
        finishedAt: sql`now()`,
      })
      .where(eq(workflowRun.id, runId));
  }
}
