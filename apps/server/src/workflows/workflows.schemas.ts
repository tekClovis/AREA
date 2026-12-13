import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { workfl0owDefinitionSchema } from './workflow-structure.schemas';

const nameSchema = z.string().trim().min(1).max(100);

// POST and PUT: `nodes` at the top, so a validation pointer (`#/nodes/2/params/text`)
// points into the body as the builder sent it (docs/architecture/api.md §4).
export class SaveWorkflowDto extends createZodDto(
  workflowDefinitionSchema.extend({ name: nameSchema }),
) {}

export class SetEnabledDto extends createZodDto(
  z.object({ enabled: z.boolean() }),
) {}

const summarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  enabled: z.boolean(),
  version: z.number().int(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

// The list leaves the definitions out: it never loads a version's jsonb.
export class WorkflowSummaryDto extends createZodDto(summarySchema) {}

// The current version: what GET returns is what PUT takes back.
export class WorkflowDto extends createZodDto(
  summarySchema.extend(workflowDefinitionSchema.shape),
) {}
