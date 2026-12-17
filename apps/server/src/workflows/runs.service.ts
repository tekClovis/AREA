import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import { DRIZZLE_DB } from '../db/db.constants';
import type { Database } from '../db/db.module';
import { nodeRun, workflow, workflowRun, workflowVersion } from '../db/schema';
import { ProblemException } from '../openapi/problem.schemas';
import type { WorkflowDefinition } from './workflow-structure.schemas';
import {
  encodeRunCursor,
  type ListRunsQueryDto,
  type RunDto,
  type RunNodeDto,
  type RunPageDto,
  type RunSummaryDto,
} from './runs.schemas';

type RunRow = typeof workflowRun.$inferSelect;

const iso = (date: Date | null) => date?.toISOString() ?? null;

function toSummary(row: RunRow): RunSummaryDto {
  return {
    id: row.id,
    workflowVersion: row.workflowVersion,
    status: row.status,
    error: row.error,
    createdAt: row.createdAt.toISOString(),
    startedAt: iso(row.startedAt),
    finishedAt: iso(row.finishedAt),
  };
}

// The exact created_at for the cursor: a Date keeps milliseconds, Postgres microseconds.
const createdAtText = sql<string>`to_char(${workflowRun.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

// Run history (docs/architecture/api.md §2, §6). Ownership is checked through the
// workflow: another user's workflow, or a run of another workflow, is not found.
@Injectable()
export class RunsService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: Database) {}

  async list(
    userId: string,
    workflowId: string,
    query: ListRunsQueryDto,
  ): Promise<RunPageDto> {
    await this.assertOwned(userId, workflowId);
    const { limit, cursor } = query;
    const rows = await this.db
      .select({ run: workflowRun, createdAt: createdAtText })
      .from(workflowRun)
      .where(
        and(
          eq(workflowRun.workflowId, workflowId),
          cursor &&
            sql`(${workflowRun.createdAt}, ${workflowRun.id}) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`,
        ),
      )
      .orderBy(desc(workflowRun.createdAt), desc(workflowRun.id))
      .limit(limit + 1);
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map((r) => toSummary(r.run)),
      nextCursor:
        rows.length > limit && last
          ? encodeRunCursor(last.createdAt, last.run.id)
          : null,
    };
  }

  async get(
    userId: string,
    workflowId: string,
    runId: string,
  ): Promise<RunDto> {
    const [found] = await this.db
      .select({ run: workflowRun, definition: workflowVersion.definition })
      .from(workflowRun)
      .innerJoin(workflow, eq(workflow.id, workflowRun.workflowId))
      .innerJoin(
        workflowVersion,
        and(
          eq(workflowVersion.workflowId, workflowRun.workflowId),
          eq(workflowVersion.version, workflowRun.workflowVersion),
        ),
      )
      .where(
        and(
          eq(workflowRun.id, runId),
          eq(workflowRun.workflowId, workflowId),
          eq(workflow.userId, userId),
        ),
      );
    if (!found) throw new ProblemException('not-found');
    const rows = await this.db
      .select()
      .from(nodeRun)
      .where(eq(nodeRun.runId, runId));
    const byNode = new Map(rows.map((r) => [r.nodeId, r]));
    // Stored only after validation on save.
    const { nodes } = found.definition as WorkflowDefinition;
    return {
      ...toSummary(found.run),
      nodes: nodes.map((node): RunNodeDto => {
        const row = byNode.get(node.id);
        return {
          nodeId: node.id,
          type: node.type,
          status: row?.status ?? 'pending',
          output: row?.output ?? null,
          error: row?.error ?? null,
          startedAt: iso(row?.startedAt ?? null),
          finishedAt: iso(row?.finishedAt ?? null),
        };
      }),
    };
  }

  private async assertOwned(userId: string, workflowId: string): Promise<void> {
    const [found] = await this.db
      .select({ id: workflow.id })
      .from(workflow)
      .where(and(eq(workflow.id, workflowId), eq(workflow.userId, userId)));
    if (!found) throw new ProblemException('not-found');
  }
}
