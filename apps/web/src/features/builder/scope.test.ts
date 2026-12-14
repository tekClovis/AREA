import type { CatalogDtoOutput } from '@area/shared';
import { describe, expect, it } from 'vitest';
import type { DefNode } from './graph.ts';
import {
  ancestors,
  insertAt,
  insertKey,
  targetOptions,
  valueGroups,
} from './scope.ts';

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
  type: 'github.comment_issue',
  params: {},
  next,
});

// trigger → n1 (condition) → then n2 → n3; else n4; n5 orphan
const nodes = [
  trigger('n1'),
  condition('n1', 'n2', 'n4'),
  reaction('n2', 'n3'),
  reaction('n3'),
  reaction('n4'),
  reaction('n5'),
];

const text = (en: string) => ({ en, fr: en });
const node = (type: string, name: string, publishes: string[]) => ({
  type,
  name: text(name),
  description: text(''),
  params: {},
  publishes,
});
const catalog: CatalogDtoOutput = {
  version: 1,
  services: [
    {
      id: 'github',
      name: text('GitHub'),
      actions: [node('github.new_issue', 'New issue', ['title', 'url'])],
      reactions: [
        node('github.comment_issue', 'Comment', ['comment_id', 'url']),
      ],
    },
  ],
};

describe('ancestors', () => {
  it('lists the path from the trigger', () => {
    expect(ancestors(nodes, 'n3')).toEqual(['trigger', 'n1', 'n2']);
  });

  it('is empty for the trigger and for an unreachable step', () => {
    expect(ancestors(nodes, 'trigger')).toEqual([]);
    expect(ancestors(nodes, 'n5')).toEqual([]);
  });
});

describe('valueGroups', () => {
  it('offers what earlier steps publish, skipping the condition', () => {
    expect(valueGroups(nodes, 'n3', catalog, 'en')).toEqual([
      {
        id: 'trigger',
        number: 1,
        title: 'GitHub: New issue',
        keys: ['title', 'url'],
      },
      {
        id: 'n2',
        number: 3,
        title: 'GitHub: Comment',
        keys: ['comment_id', 'url'],
      },
    ]);
  });

  it('skips a step the catalogue does not know', () => {
    const odd: DefNode[] = [
      trigger('n1'),
      { id: 'n1', kind: 'reaction', type: 'x.y', params: {}, next: 'n2' },
      reaction('n2'),
    ];
    expect(valueGroups(odd, 'n2', catalog, 'en').map((g) => g.id)).toEqual([
      'trigger',
    ]);
  });
});

describe('targetOptions', () => {
  it('offers the current target and every allowed step', () => {
    expect(targetOptions(nodes, 'n2', 'next')).toEqual(['n3', 'n5']);
  });

  it('never offers a merge, a cycle or the trigger', () => {
    expect(targetOptions(nodes, 'n3', 'next')).toEqual(['n5']);
  });

  it('drops a current target that does not exist', () => {
    const stale = [trigger('gone'), reaction('n1')];
    expect(targetOptions(stale, 'trigger', 'next')).toEqual(['n1']);
  });
});

describe('insertAt', () => {
  it('inserts at the caret', () => {
    expect(insertAt('New: !', 5, '{{ trigger.title }}')).toEqual({
      text: 'New: {{ trigger.title }}!',
      caret: 24,
    });
  });

  it('appends without a caret', () => {
    expect(insertAt('Hi ', undefined, '{{ n2.url }}')).toEqual({
      text: 'Hi {{ n2.url }}',
      caret: 15,
    });
  });
});

describe('insertKey', () => {
  const keys = ['repo', 'body'];

  it('uses the field focused last on this step', () => {
    expect(insertKey({ id: 'n2', key: 'body' }, 'n2', keys)).toBe('body');
  });

  it('falls back to the first text field', () => {
    expect(insertKey(null, 'n2', keys)).toBe('repo');
  });

  it('ignores a field of another step', () => {
    expect(insertKey({ id: 'n1', key: 'body' }, 'n2', keys)).toBe('repo');
  });

  // A reused id or a new trigger event: the remembered key is not a field any more.
  it('ignores a key the step does not have', () => {
    expect(insertKey({ id: 'n2', key: 'text' }, 'n2', keys)).toBe('repo');
  });

  it('is undefined without a text field', () => {
    expect(insertKey(null, 'n2', [])).toBeUndefined();
  });
});
