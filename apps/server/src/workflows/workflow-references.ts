import { findReferences } from '../engine/substitution';
import { conditionNode } from '../nodes/condition.node';
import type { NodeRegistry } from '../nodes/node-registry';
import type {
  WorkflowDefinition,
  WorkflowNode,
} from './workflow-structure.schemas';

// Calls `visit` on every string in `value`, at any depth, with its path: the places
// substitution reads (engine/substitution.ts). A reference anywhere else (a number or
// boolean param) already failed the node's Zod schema.
function eachString(
  value: unknown,
  path: PropertyKey[],
  visit: (text: string, path: PropertyKey[]) => void,
): void {
  if (typeof value === 'string') visit(value, path);
  else if (Array.isArray(value))
    value.forEach((item, i) => eachString(item, [...path, i], visit));
  else if (typeof value === 'object' && value !== null)
    for (const [key, item] of Object.entries(value))
      eachString(item, [...path, key], visit);
}

// `{{ <nodeId>.<key> }}` must name an ancestor and a key its type declares (ADR 0007,
// Scope). Run by validateWorkflowStructure (#58) on a graph that passed: each node has
// at most one parent and a known type.
export function unknownReferences(
  definition: WorkflowDefinition,
  registry: NodeRegistry,
  parentOf: ReadonlyMap<string, WorkflowNode>,
): Array<{ path: PropertyKey[]; reference: string }> {
  const publishes = (node: WorkflowNode): readonly string[] =>
    node.kind === 'condition'
      ? conditionNode.publishes
      : registry.get(node.type)!.publishes;

  const unknown: Array<{ path: PropertyKey[]; reference: string }> = [];
  definition.nodes.forEach((node, index) => {
    // Every path is a chain, so a node's ancestors are its parents up to `trigger`.
    const readable = new Map<string, readonly string[]>();
    for (let p = parentOf.get(node.id); p; p = parentOf.get(p.id))
      readable.set(p.id, publishes(p));

    eachString(node.params, ['nodes', index, 'params'], (text, path) => {
      for (const { nodeId, key } of findReferences(text))
        if (!readable.get(nodeId)?.includes(key))
          unknown.push({ path, reference: `${nodeId}.${key}` });
    });
  });
  return unknown;
}
