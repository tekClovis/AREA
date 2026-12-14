// The server's save problems (400 `errors[]`, RFC 9457 + JSON pointers) placed where the
// user can fix them: the name, a step, one of its params or outputs, or the workflow.
import { outputs, type DefNode, type Handle } from './graph.ts';

export type Where =
  | { kind: 'name' }
  | { kind: 'workflow' }
  | { kind: 'step'; id: string }
  | { kind: 'param'; id: string; key: string }
  | { kind: 'output'; id: string; handle: Handle };

export type Problem = { where: Where; code: string; detail?: string };

export type Draft = { name: string; nodes: DefNode[] };

const HANDLES: readonly Handle[] = ['next', 'then', 'else'];
const STEP_FIELDS = new Set(['type', 'kind', 'id']);

// "#/nodes/2/params/a~1b" → ["nodes", "2", "params", "a/b"] (RFC 6901).
function segments(pointer: string): string[] {
  return pointer
    .replace(/^#?\//, '')
    .split('/')
    .map((s) => s.replaceAll('~1', '/').replaceAll('~0', '~'));
}

function place(pointer: string, nodes: DefNode[]): Where {
  const [root, index, field, key] = segments(pointer);
  if (root === 'name' && index === undefined) return { kind: 'name' };
  const node =
    root === 'nodes' && index !== undefined ? nodes[Number(index)] : undefined;
  if (!node || !/^\d+$/.test(index ?? '')) return { kind: 'workflow' };
  const id = node.id;
  if (field === undefined || STEP_FIELDS.has(field))
    return { kind: 'step', id };
  if (field === 'params' && key !== undefined)
    return { kind: 'param', id, key };
  const handle = HANDLES.find((h) => h === field);
  return handle ? { kind: 'output', id, handle } : { kind: 'step', id };
}

// One entry of a 400 validation problem's `errors` (api.md §4).
export type ProblemInput = { pointer: string; code: string; detail?: string };

export function placeProblems(
  errors: ProblemInput[],
  nodes: DefNode[],
): Problem[] {
  return errors.map(({ pointer, code, detail }) => ({
    where: place(pointer, nodes),
    code,
    ...(detail === undefined ? {} : { detail }),
  }));
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

const param = (n: DefNode | undefined, key: string) =>
  n ? Object.entries(n.params).find(([k]) => k === key)?.[1] : undefined;
const target = (n: DefNode | undefined, handle: Handle) =>
  n ? outputs(n).find(([h]) => h === handle)?.[1] : undefined;

// Drops the problems an edit may have fixed: the server re-checks on the next save.
export function resolved(
  problems: Problem[],
  before: Draft,
  after: Draft,
): Problem[] {
  const find = (nodes: DefNode[], id: string) => nodes.find((n) => n.id === id);
  return problems.filter(({ where }) => {
    switch (where.kind) {
      case 'workflow':
        return true;
      case 'name':
        return before.name === after.name;
      case 'step': {
        const a = find(after.nodes, where.id);
        return a !== undefined && a.type === find(before.nodes, where.id)?.type;
      }
      case 'param': {
        const a = find(after.nodes, where.id);
        return (
          a !== undefined &&
          same(
            param(a, where.key),
            param(find(before.nodes, where.id), where.key),
          )
        );
      }
      case 'output': {
        const a = find(after.nodes, where.id);
        return (
          a !== undefined &&
          target(a, where.handle) ===
            target(find(before.nodes, where.id), where.handle)
        );
      }
    }
  });
}

export function problemsOf(problems: Problem[], id: string): Problem[] {
  return problems.filter((p) => 'id' in p.where && p.where.id === id);
}

export function isDirty(saved: Draft, current: Draft): boolean {
  return !same(saved, current);
}

// The `errors` of a 400 body, checked: the body comes from the network.
export function problemInputs(value: unknown): ProblemInput[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((e: unknown) => {
    if (typeof e !== 'object' || e === null) return [];
    const { pointer, code, detail } = e as Record<string, unknown>;
    if (typeof pointer !== 'string' || typeof code !== 'string') return [];
    return [
      typeof detail === 'string'
        ? { pointer, code, detail }
        : { pointer, code },
    ];
  });
}

// After a save: the server's copy is the new baseline; it replaces the draft only if the
// user did not edit while the request was in flight (their edits stay, unsaved).
export function afterSave(
  current: Draft,
  sent: Draft,
  server: Draft,
): { saved: Draft; draft: Draft } {
  return { saved: server, draft: isDirty(sent, current) ? current : server };
}
