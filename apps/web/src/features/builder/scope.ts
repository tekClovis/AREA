// What a step can see and reach: earlier steps' values for the `{{ }}` picker (ADR 0007
// scope: ancestors only) and the targets a "Next step" select may offer.
import type { CatalogDtoOutput, Language } from '@area/shared';
import { describeStep } from './catalog.ts';
import { canConnect, disconnect } from './edit.ts';
import { outputs, type DefNode, type Handle } from './graph.ts';

// Ids from the trigger down to `id`'s parent; empty when `id` is not reached.
export function ancestors(nodes: DefNode[], id: string): string[] {
  const parent = new Map<string, string>();
  for (const n of nodes)
    for (const [, target] of outputs(n))
      if (target !== null) parent.set(target, n.id);
  const path: string[] = [];
  for (let p = parent.get(id); p !== undefined; p = parent.get(p)) {
    if (path.includes(p)) return [];
    path.unshift(p);
  }
  return path[0] === 'trigger' ? path : [];
}

export type ValueGroup = {
  id: string;
  number: number;
  title: string;
  keys: string[];
};

// One group per earlier step that publishes something (the condition publishes nothing).
export function valueGroups(
  nodes: DefNode[],
  id: string,
  catalog: CatalogDtoOutput | undefined,
  lang: Language,
): ValueGroup[] {
  const all = catalog?.services.flatMap((s) => [...s.actions, ...s.reactions]);
  return ancestors(nodes, id).flatMap((aid) => {
    const index = nodes.findIndex((n) => n.id === aid);
    const node = nodes[index];
    const entry = all?.find((e) => e.type === node?.type);
    if (!node || !entry || entry.publishes.length === 0) return [];
    const found = describeStep(catalog, lang, node.type);
    return [
      {
        id: aid,
        number: index + 1,
        title: found ? `${found.service}: ${found.name}` : node.type,
        keys: entry.publishes,
      },
    ];
  });
}

// The current target (if it exists) then every step this output may link to.
export function targetOptions(
  nodes: DefNode[],
  id: string,
  handle: Handle,
): string[] {
  const source = nodes.find((n) => n.id === id);
  const current = source && outputs(source).find(([h]) => h === handle)?.[1];
  const free = disconnect(nodes, id, handle);
  const allowed = nodes
    .map((n) => n.id)
    .filter((t) => canConnect(free, { source: id, handle, target: t }));
  return current && allowed.includes(current)
    ? [current, ...allowed.filter((t) => t !== current)]
    : allowed;
}

// Puts `token` at the caret, or at the end when no field position is known.
export function insertAt(
  text: string,
  caret: number | undefined,
  token: string,
): { text: string; caret: number } {
  const at = caret ?? text.length;
  return {
    text: text.slice(0, at) + token + text.slice(at),
    caret: at + token.length,
  };
}

// The param the value picker writes into: the text field focused last on this step if
// it still is one of its fields (an id can be reused, a trigger can change event), else
// the step's first text field.
export function insertKey(
  remembered: { id: string; key: string } | null,
  nodeId: string,
  textKeys: string[],
): string | undefined {
  return remembered?.id === nodeId && textKeys.includes(remembered.key)
    ? remembered.key
    : textKeys[0];
}
