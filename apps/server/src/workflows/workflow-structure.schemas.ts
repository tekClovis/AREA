import { z } from 'zod';

// Node id: `trigger` for the trigger, lowercase snake/alphanumeric for others (ADR 0007).
export const NODE_ID_PATTERN = /^[a-z0-9_]+$/;

// Optional canvas position ignored by the engine (ADR 0007).
export const nodeUiSchema = z.object({
  x: z.number(),
  y: z.number(),
});

const baseNodeFields = {
  type: z.string().min(1),
  ui: nodeUiSchema.optional(),
};

export const triggerNodeSchema = z.object({
  ...baseNodeFields,
  id: z.literal('trigger'),
  kind: z.literal('trigger'),
  params: z.record(z.string(), z.unknown()),
  next: z.string().nullable(),
});

export const conditionNodeSchema = z.object({
  ...baseNodeFields,
  id: z.string().regex(NODE_ID_PATTERN),
  kind: z.literal('condition'),
  type: z.literal('core.condition'),
  params: z.object({
    value: z.string().min(1),
    operator: z.enum(['equals', 'contains', 'includes']),
    operand: z.string(),
  }),
  then: z.string().nullable(),
  else: z.string().nullable(),
});

export const reactionNodeSchema = z.object({
  ...baseNodeFields,
  id: z.string().regex(NODE_ID_PATTERN),
  kind: z.literal('reaction'),
  params: z.record(z.string(), z.unknown()),
  next: z.string().nullable(),
});

export const workflowNodeSchema = z.discriminatedUnion('kind', [
  triggerNodeSchema,
  conditionNodeSchema,
  reactionNodeSchema,
]);

export const workflowDefinitionSchema = z.object({
  nodes: z.array(workflowNodeSchema).min(1),
});

export type WorkflowNode = z.infer<typeof workflowNodeSchema>;
export type WorkflowDefinition = z.infer<typeof workflowDefinitionSchema>;
