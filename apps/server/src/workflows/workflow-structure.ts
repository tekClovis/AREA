import { ZodValidationException } from 'nestjs-zod';
import { z } from 'zod';
import { PermanentNodeError } from '../nodes/node';
import type { NodeRegistry } from '../nodes/node-registry';
import { unknownReferences } from './workflow-references';
import {
  type WorkflowDefinition,
  type WorkflowNode,
  workflowDefinitionSchema,
} from './workflow-structure.schemas';

export type StructureIssue = {
  path: PropertyKey[];
  code: string;
  message: string;
};

function customIssue(
  path: PropertyKey[],
  code: string,
  message: string,
  // More issue params for the client, e.g. `reference`.
  extra: Record<string, unknown> = {},
): z.core.$ZodIssue {
  return {
    code: 'custom',
    path,
    message,
    params: { code, ...extra },
  };
}

function outgoingEdges(
  node: WorkflowNode,
): Array<{ field: 'next' | 'then' | 'else'; target: string }> {
  if (node.kind === 'condition') {
    const edges: Array<{ field: 'then' | 'else'; target: string }> = [];
    if (node.then !== null) edges.push({ field: 'then', target: node.then });
    if (node.else !== null) edges.push({ field: 'else', target: node.else });
    return edges;
  }
  return node.next !== null ? [{ field: 'next', target: node.next }] : [];
}

// Validates the workflow definition's Zod shape, node types/params, and graph
// structure (ADR 0007, #58), then its `{{ }}` references (#59). Returns Zod issues so ProblemFilter formats 400s.
export function validateWorkflowStructure(
  input: unknown,
  registry: NodeRegistry,
):
  | { success: true; data: WorkflowDefinition }
  | { success: false; error: z.ZodError } {
  const parsed = workflowDefinitionSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error };
  }

  const definition = parsed.data;
  const issues: z.core.$ZodIssue[] = [];
  const indexById = new Map<string, number>();

  let triggerCount = 0;
  let conditionCount = 0;
  let reactionCount = 0;

  // 1. Cardinality, unique ids, and node type/params lookup.
  definition.nodes.forEach((node, index) => {
    if (node.kind === 'trigger') triggerCount++;
    else if (node.kind === 'condition') conditionCount++;
    else reactionCount++;

    if (node.kind !== 'trigger' && node.id === 'trigger') {
      issues.push(
        customIssue(
          ['nodes', index, 'id'],
          'reserved_trigger_id',
          'Only the trigger node may use id "trigger"',
        ),
      );
    } else if (indexById.has(node.id)) {
      issues.push(
        customIssue(
          ['nodes', index, 'id'],
          'duplicate_node_id',
          `Duplicate node id: ${node.id}`,
        ),
      );
    } else {
      indexById.set(node.id, index);
    }

    if (node.kind === 'condition') {
      if (node.then === null && node.else === null) {
        issues.push(
          customIssue(
            ['nodes', index],
            'empty_condition',
            'Condition must have at least one non-empty branch',
          ),
        );
      }
      return;
    }

    const def = registry.get(node.type);
    if (!def) {
      issues.push(
        customIssue(
          ['nodes', index, 'type'],
          'unknown_node_type',
          `Unknown node type: ${node.type}`,
        ),
      );
      return;
    }
    if (def.kind !== node.kind) {
      issues.push(
        customIssue(
          ['nodes', index, 'kind'],
          'invalid_node_kind',
          `Node ${node.type} has kind ${def.kind}, expected ${node.kind}`,
        ),
      );
      return;
    }
    const paramsResult = def.params.safeParse(node.params);
    if (!paramsResult.success) {
      for (const issue of paramsResult.error.issues) {
        issues.push({
          ...issue,
          path: ['nodes', index, 'params', ...issue.path],
        });
      }
      return;
    }
    // Keep the parsed params: unknown keys are dropped, not stored.
    node.params = paramsResult.data;
    try {
      def.validate?.(paramsResult.data);
    } catch (err) {
      if (!(err instanceof PermanentNodeError)) throw err;
      issues.push(
        customIssue(['nodes', index, 'params'], err.code, err.detail),
      );
    }
  });

  if (triggerCount !== 1) {
    issues.push(
      customIssue(
        ['nodes'],
        'invalid_trigger_count',
        'Workflow must contain exactly one trigger',
      ),
    );
  }
  if (conditionCount > 1) {
    issues.push(
      customIssue(
        ['nodes'],
        'too_many_conditions',
        'Workflow may contain at most one condition',
      ),
    );
  }
  if (reactionCount < 1) {
    issues.push(
      customIssue(
        ['nodes'],
        'missing_reaction',
        'Workflow must contain at least one reaction',
      ),
    );
  }

  // 2. Link targets and merge detection (in-degree <= 1).
  const inDegree = new Map<string, number>();
  const parentOf = new Map<string, WorkflowNode>();
  definition.nodes.forEach((node, index) => {
    for (const edge of outgoingEdges(node)) {
      if (!indexById.has(edge.target)) {
        issues.push(
          customIssue(
            ['nodes', index, edge.field],
            'unknown_node_target',
            `Target node "${edge.target}" does not exist`,
          ),
        );
        continue;
      }
      parentOf.set(edge.target, node);
      const nextCount = (inDegree.get(edge.target) ?? 0) + 1;
      inDegree.set(edge.target, nextCount);
      if (nextCount > 1) {
        issues.push(
          customIssue(
            ['nodes', index, edge.field],
            'merge_not_allowed',
            `Node "${edge.target}" has multiple incoming edges`,
          ),
        );
      }
    }
  });

  // 3. Reachability from `trigger` and cycle detection.
  if (indexById.has('trigger')) {
    const visited = new Set<string>();
    const active = new Set<string>();

    const dfs = (nodeId: string): void => {
      const idx = indexById.get(nodeId);
      if (idx === undefined) return;
      visited.add(nodeId);
      active.add(nodeId);

      const node = definition.nodes[idx]!;
      for (const edge of outgoingEdges(node)) {
        if (!indexById.has(edge.target)) continue;
        if (active.has(edge.target)) {
          issues.push(
            customIssue(
              ['nodes', idx, edge.field],
              'cycle_detected',
              `Cycle detected at edge to "${edge.target}"`,
            ),
          );
          continue;
        }
        if (!visited.has(edge.target)) {
          dfs(edge.target);
        }
      }
      active.delete(nodeId);
    };

    dfs('trigger');

    definition.nodes.forEach((node, index) => {
      if (!visited.has(node.id)) {
        issues.push(
          customIssue(
            ['nodes', index, 'id'],
            'unreachable_node',
            `Node "${node.id}" is not reachable from trigger`,
          ),
        );
      }
    });
  }

  // 4. `{{ }}` references, only on a graph that passed: every node then has one parent.
  if (issues.length === 0)
    for (const { path, reference } of unknownReferences(
      definition,
      registry,
      parentOf,
    ))
      issues.push(
        customIssue(
          path,
          'unknown_reference',
          `Unknown reference: ${reference}`,
          { reference },
        ),
      );

  if (issues.length > 0) {
    return { success: false, error: new z.ZodError(issues) };
  }
  return { success: true, data: definition };
}

export function parseWorkflowStructure(
  input: unknown,
  registry: NodeRegistry,
): WorkflowDefinition {
  const result = validateWorkflowStructure(input, registry);
  if (!result.success) {
    throw new ZodValidationException(result.error);
  }
  return result.data;
}
