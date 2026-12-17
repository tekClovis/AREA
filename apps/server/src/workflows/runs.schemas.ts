import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { NODE_RUN_STATUSES, WORKFLOW_RUN_STATUSES } from '../db/schema';

// Opaque to clients: the `(created_at, id)` of the last item, so new runs never
// shift a page (docs/architecture/api.md §6). `createdAt` keeps Postgres' microseconds:
// a Date would round them off and skip runs within the same millisecond.
export function encodeRunCursor(createdAt: string, id: string): string {
  return Buffer.from(`${createdAt}|${id}`).toString('base64url');
}

// Year 0000 is valid ISO but out of Postgres' range: refuse it here, as a 400.
const cursorPartsSchema = z.tuple([
  z.iso.datetime().refine((value) => !value.startsWith('0000')),
  z.uuid(),
]);

const cursorSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]+$/)
  .transform((value, ctx) => {
    const parts = cursorPartsSchema.safeParse(
      Buffer.from(value, 'base64url').toString().split('|'),
    );
    if (!parts.success) {
      ctx.addIssue({ code: 'custom', message: 'Malformed cursor' });
      return z.NEVER;
    }
    const [createdAt, id] = parts.data;
    return { createdAt, id };
  });

export class ListRunsQueryDto extends createZodDto(
  z.object({
    limit: z.coerce.number().int().min(1).max(100).default(20),
    cursor: cursorSchema.optional(),
  }),
) {}

const timestamp = z.iso.datetime();

const runSummarySchema = z.object({
  id: z.uuid(),
  workflowVersion: z.number().int(),
  status: z.enum(WORKFLOW_RUN_STATUSES),
  error: z.string().nullable(),
  createdAt: timestamp,
  startedAt: timestamp.nullable(),
  finishedAt: timestamp.nullable(),
});

export class RunSummaryDto extends createZodDto(runSummarySchema) {}

export class RunPageDto extends createZodDto(
  z.object({
    items: z.array(runSummarySchema),
    nextCursor: z.string().nullable(),
  }),
) {}

// Every node of the version the run executed; `pending` when the run has not reached it.
const runNodeSchema = z.object({
  nodeId: z.string(),
  type: z.string(),
  status: z.enum([...NODE_RUN_STATUSES, 'pending']),
  output: z.looseObject({}).nullable(),
  error: z.string().nullable(),
  startedAt: timestamp.nullable(),
  finishedAt: timestamp.nullable(),
});

export class RunNodeDto extends createZodDto(runNodeSchema) {}

export class RunDto extends createZodDto(
  runSummarySchema.extend({ nodes: z.array(runNodeSchema) }),
) {}
