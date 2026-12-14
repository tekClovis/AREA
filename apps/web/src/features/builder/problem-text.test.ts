import type { CatalogDtoOutput } from '@area/shared';
import { describe, expect, it } from 'vitest';
import type { DefNode } from './graph.ts';
import { problemText } from './problem-text.ts';

const text = (en: string) => ({ en, fr: en });
const catalog: CatalogDtoOutput = {
  version: 1,
  services: [
    {
      id: 'github',
      name: text('GitHub'),
      actions: [],
      reactions: [
        {
          type: 'github.comment_issue',
          name: text('Comment'),
          description: text(''),
          params: {
            properties: {
              number: { type: 'string', label: text('Issue number') },
            },
          },
          publishes: [],
        },
      ],
    },
  ],
};
const nodes: DefNode[] = [
  { id: 'trigger', kind: 'trigger', type: '', params: {}, next: 'n1' },
  {
    id: 'n1',
    kind: 'condition',
    type: 'core.condition',
    params: { value: '', operator: 'equals', operand: '' },
    then: 'n2',
    else: null,
  },
  {
    id: 'n2',
    kind: 'reaction',
    type: 'github.comment_issue',
    params: {},
    next: null,
  },
];

// A t() that shows its key and options, and knows every key but "builder.problems.x".
const t = (key: string, options?: Record<string, unknown>) =>
  options ? `${key} ${JSON.stringify(options)}` : key;
const exists = (key: string) => key !== 'builder.problems.x';
const at = (
  where: Parameters<typeof problemText>[0]['where'],
  code = 'too_small',
) => problemText({ where, code, detail: 'D' }, nodes, catalog, 'en', t, exists);

describe('problemText', () => {
  it('names a param by its step and label', () => {
    expect(at({ kind: 'param', id: 'n2', key: 'number' })).toEqual({
      where:
        'builder.stepName {"number":3,"title":"GitHub: Comment"} — Issue number',
      message: 'builder.problems.too_small',
      step: 'n2',
    });
  });

  it('names condition fields and outputs', () => {
    expect(at({ kind: 'param', id: 'n1', key: 'operand' }).where).toBe(
      'builder.stepName {"number":2,"title":"builder.condition"} — builder.operand',
    );
    expect(at({ kind: 'output', id: 'n1', handle: 'then' }).where).toBe(
      'builder.stepName {"number":2,"title":"builder.condition"} — builder.then',
    );
  });

  it('names a step, the name and the workflow', () => {
    expect(at({ kind: 'step', id: 'trigger' }).where).toBe(
      'builder.stepName {"number":1,"title":"builder.chooseTrigger"}',
    );
    expect(at({ kind: 'name' })).toEqual({
      where: 'builder.name',
      message: 'builder.problems.too_small',
    });
    expect(at({ kind: 'workflow' }).where).toBe('builder.workflowLevel');
  });

  it('falls back to the server detail for an unknown code', () => {
    expect(at({ kind: 'workflow' }, 'x').message).toBe(
      'builder.problems.other {"detail":"D"}',
    );
  });

  it('uses the param key when the catalogue has no label', () => {
    expect(at({ kind: 'param', id: 'trigger', key: 'repo' }).where).toBe(
      'builder.stepName {"number":1,"title":"builder.chooseTrigger"} — repo',
    );
  });
});

describe('problemText for a step that is gone', () => {
  it('reports it on the workflow', () => {
    expect(at({ kind: 'param', id: 'n9', key: 'number' })).toEqual({
      where: 'builder.workflowLevel',
      message: 'builder.problems.too_small',
    });
  });
});
