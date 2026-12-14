// Edits to a definition. Pure: each returns new nodes, so React Flow only draws them.
// The server re-checks the same shape rules on save (ADR 0007).
import {
  outputs,
  type DefNode,
  type Handle,
  type Link,
  type Point,
} from './graph.ts';

export type NewStep =
  { kind: 'reaction'; type: string } | { kind: 'condition' };

const target = (node: DefNode, handle: Handle): string | null | undefined =>
  outputs(node).find(([h]) => h === handle)?.[1];

function setOutput(
  node: DefNode,
  handle: Handle,
  value: string | null,
): DefNode {
  if (node.kind === 'condition') {
    return handle === 'next' ? node : { ...node, [handle]: value };
  }
  return handle === 'next' ? { ...node, next: value } : node;
}

// True when `from` can reach `to` by following links.
function reaches(nodes: DefNode[], from: string, to: string): boolean {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const seen = new Set<string>();
  const stack = [from];
  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    if (id === to) return true;
    const node = byId.get(id);
    if (node === undefined || seen.has(id)) continue;
    seen.add(id);
    for (const [, next] of outputs(node)) if (next !== null) stack.push(next);
  }
  return false;
}

// A free output, an existing target that is not the trigger, no merge, no cycle.
export function canConnect(nodes: DefNode[], link: Link): boolean {
  const source = nodes.find((n) => n.id === link.source);
  if (source === undefined || target(source, link.handle) !== null)
    return false;
  if (link.target === 'trigger' || !nodes.some((n) => n.id === link.target))
    return false;
  const hasParent = nodes.some((n) =>
    outputs(n).some(([, t]) => t === link.target),
  );
  return !hasParent && !reaches(nodes, link.target, link.source);
}

export function connect(nodes: DefNode[], link: Link): DefNode[] {
  if (!canConnect(nodes, link)) return nodes;
  return nodes.map((n) =>
    n.id === link.source ? setOutput(n, link.handle, link.target) : n,
  );
}

export function disconnect(
  nodes: DefNode[],
  source: string,
  handle: Handle,
): DefNode[] {
  return nodes.map((n) => (n.id === source ? setOutput(n, handle, null) : n));
}

export function nextId(nodes: DefNode[]): string {
  const ids = new Set(nodes.map((n) => n.id));
  let k = 1;
  while (ids.has(`n${k}`)) k++;
  return `n${k}`;
}

// Appends the step at `at` and links `after` (a node's output) to it when that output is free.
export function addStep(
  nodes: DefNode[],
  step: NewStep,
  after: { source: string; handle: Handle } | null,
  at: Point,
): { nodes: DefNode[]; id: string } {
  const id = nextId(nodes);
  const node: DefNode =
    step.kind === 'condition'
      ? {
          id,
          kind: 'condition',
          type: 'core.condition',
          params: { value: '', operator: 'equals', operand: '' },
          then: null,
          else: null,
          ui: at,
        }
      : {
          id,
          kind: 'reaction',
          type: step.type,
          params: {},
          next: null,
          ui: at,
        };
  const added = [...nodes, node];
  return {
    nodes: after ? connect(added, { ...after, target: id }) : added,
    id,
  };
}

// The trigger stays: a workflow always has one.
export function removeNode(nodes: DefNode[], id: string): DefNode[] {
  if (id === 'trigger') return nodes;
  return nodes
    .filter((n) => n.id !== id)
    .map((n) =>
      outputs(n).reduce(
        (node, [handle, t]) =>
          t === id ? setOutput(node, handle, null) : node,
        n,
      ),
    );
}

// A new event has other params: the old ones are dropped.
export function setTriggerType(nodes: DefNode[], type: string): DefNode[] {
  return nodes.map((n) =>
    n.kind === 'trigger' ? { ...n, type, params: {} } : n,
  );
}

// At most one condition per workflow (ADR 0007).
export function hasCondition(nodes: DefNode[]): boolean {
  return nodes.some((n) => n.kind === 'condition');
}

export function moveNode(nodes: DefNode[], id: string, at: Point): DefNode[] {
  return nodes.map((n) => (n.id === id ? { ...n, ui: at } : n));
}

// Re-points one output; `null` ends the branch. A refused link keeps the old one.
export function setTarget(
  nodes: DefNode[],
  id: string,
  handle: Handle,
  to: string | null,
): DefNode[] {
  const cleared = disconnect(nodes, id, handle);
  if (to === null) return cleared;
  const linked = connect(cleared, { source: id, handle, target: to });
  return linked === cleared ? nodes : linked;
}

// A trigger's or reaction's param; a cleared value is removed, not saved as "".
export function setParam(
  nodes: DefNode[],
  id: string,
  key: string,
  value: unknown,
): DefNode[] {
  return nodes.map((n) => {
    if (n.id !== id || n.kind === 'condition') return n;
    const rest = Object.fromEntries(
      Object.entries(n.params).filter(([k]) => k !== key),
    );
    return {
      ...n,
      params:
        value === '' || value === undefined ? rest : { ...rest, [key]: value },
    };
  });
}

type ConditionParams = Extract<DefNode, { kind: 'condition' }>['params'];

export function setCondition(
  nodes: DefNode[],
  id: string,
  patch: Partial<ConditionParams>,
): DefNode[] {
  return nodes.map((n) =>
    n.id === id && n.kind === 'condition'
      ? { ...n, params: { ...n.params, ...patch } }
      : n,
  );
}
