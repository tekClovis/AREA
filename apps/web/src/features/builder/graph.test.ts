import { describe, expect, it } from 'vitest';
import {
  emptyDefinition,
  freeSlot,
  layout,
  links,
  type DefNode,
} from './graph.ts';

const trigger = (next: string | null): DefNode => ({
  id: 'trigger',
  kind: 'trigger',
  type: 'github.new_issue',
  params: {},
  next,
});
const condition = (
  id: string,
  then: string | null,
  otherwise: string | null,
): DefNode => ({
  id,
  kind: 'condition',
  type: 'core.condition',
  params: { value: '', operator: 'equals', operand: '' },
  then,
  else: otherwise,
});
const reaction = (id: string, next: string | null = null): DefNode => ({
  id,
  kind: 'reaction',
  type: 'github.create_issue',
  params: {},
  next,
});

// trigger → n1 (condition) → then n2, else n3
const branched = [
  trigger('n1'),
  condition('n1', 'n2', 'n3'),
  reaction('n2'),
  reaction('n3'),
];

describe('links', () => {
  it('lists every set output', () => {
    expect(links(branched)).toEqual([
      { source: 'trigger', handle: 'next', target: 'n1' },
      { source: 'n1', handle: 'then', target: 'n2' },
      { source: 'n1', handle: 'else', target: 'n3' },
    ]);
  });

  it('drops a link to a missing node', () => {
    expect(links([trigger('gone')])).toEqual([]);
  });
});

describe('layout', () => {
  it('keeps stored positions', () => {
    const nodes = [{ ...trigger(null), ui: { x: 12, y: 34 } }];
    expect(layout(nodes)).toEqual({ trigger: { x: 12, y: 34 } });
  });

  it('flows top-down with Else in the next column', () => {
    expect(layout(branched)).toEqual({
      trigger: { x: 0, y: 0 },
      n1: { x: 0, y: 160 },
      n2: { x: 0, y: 320 },
      n3: { x: 300, y: 320 },
    });
  });

  it('puts unreachable nodes in a column of their own', () => {
    expect(layout([trigger(null), reaction('n4'), reaction('n5')])).toEqual({
      trigger: { x: 0, y: 0 },
      n4: { x: 300, y: 0 },
      n5: { x: 300, y: 160 },
    });
  });
});

describe('emptyDefinition', () => {
  it('is a trigger with no type yet', () => {
    expect(emptyDefinition()).toEqual([
      { id: 'trigger', kind: 'trigger', type: '', params: {}, next: null },
    ]);
  });
});

describe('freeSlot', () => {
  it('keeps a free slot', () => {
    expect(freeSlot([{ x: 0, y: 0 }], { x: 0, y: 160 })).toEqual({
      x: 0,
      y: 160,
    });
  });

  it('moves down past cards that overlap the slot', () => {
    expect(
      freeSlot(
        [
          { x: 0, y: 160 },
          { x: 20, y: 320 },
        ],
        { x: 0, y: 160 },
      ),
    ).toEqual({ x: 0, y: 480 });
  });
});
