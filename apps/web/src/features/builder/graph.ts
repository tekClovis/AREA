// The builder's view of a definition (ADR 0007): links are never stored, they are read
// from each node's `next` / `then` / `else`, and positions come from `ui` or a layout.
import type { WorkflowDtoOutputNodesItem } from '@area/shared';

export type DefNode = WorkflowDtoOutputNodesItem;
export type Handle = 'next' | 'then' | 'else';
export type Link = { source: string; handle: Handle; target: string };
export type Point = { x: number; y: number };

// Space between steps, as in the mock: top-down, Else to the right of Then.
export const ROW = 160;
export const COLUMN = 300;

// A node's outputs in order, with their current target.
export function outputs(node: DefNode): [Handle, string | null][] {
  return node.kind === 'condition'
    ? [
        ['then', node.then],
        ['else', node.else],
      ]
    : [['next', node.next]];
}

// Links whose target exists: a stale id in saved data draws nothing.
export function links(nodes: DefNode[]): Link[] {
  const ids = new Set(nodes.map((n) => n.id));
  return nodes.flatMap((node) =>
    outputs(node).flatMap(([handle, target]) =>
      target !== null && ids.has(target)
        ? [{ source: node.id, handle, target }]
        : [],
    ),
  );
}

// `ui` when stored; otherwise depth from the trigger sets the row, and an Else branch
// opens a new column. Unreachable nodes stack in a column after the others.
export function layout(nodes: DefNode[]): Record<string, Point> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const placed: Record<string, Point> = {};
  let columns = 1;
  const walk = (id: string, column: number, row: number) => {
    const node = byId.get(id);
    if (node === undefined || id in placed) return;
    placed[id] = { x: column * COLUMN, y: row * ROW };
    for (const [handle, target] of outputs(node)) {
      if (target === null) continue;
      walk(target, handle === 'else' ? columns++ : column, row + 1);
    }
  };
  walk('trigger', 0, 0);
  let orphanRow = 0;
  const unreached = (): Point => ({
    x: columns * COLUMN,
    y: orphanRow++ * ROW,
  });
  return Object.fromEntries(
    nodes.map((n) => [n.id, n.ui ?? placed[n.id] ?? unreached()]),
  );
}

// A new workflow: the trigger alone, its service and event not chosen yet.
export function emptyDefinition(): DefNode[] {
  return [{ id: 'trigger', kind: 'trigger', type: '', params: {}, next: null }];
}

// The first slot from `p` downwards that no card overlaps, so an add box never hides a step.
export function freeSlot(taken: Point[], p: Point): Point {
  const overlaps = (y: number) =>
    taken.some((t) => Math.abs(t.x - p.x) < COLUMN && Math.abs(t.y - y) < ROW);
  let y = p.y;
  while (overlaps(y)) y += ROW;
  return { x: p.x, y };
}
