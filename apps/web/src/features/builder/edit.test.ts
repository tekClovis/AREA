import { describe, expect, it } from 'vitest';
import {
  addStep,
  canConnect,
  connect,
  disconnect,
  hasCondition,
  moveNode,
  nextId,
  removeNode,
  setCondition,
  setParam,
  setTarget,
  setTriggerType,
} from './edit.ts';
import { emptyDefinition, type DefNode } from './graph.ts';

const trigger = (next: string | null = null): DefNode => ({
  id: 'trigger',
  kind: 'trigger',
  type: 'github.new_issue',
  params: { repo: 'a/b' },
  next,
});
const condition = (
  id: string,
  then: string | null = null,
  otherwise: string | null = null,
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
const at = { x: 0, y: 0 };

describe('canConnect', () => {
  it('accepts a free output to an orphan', () => {
    const nodes = [trigger(), reaction('n1')];
    expect(
      canConnect(nodes, { source: 'trigger', handle: 'next', target: 'n1' }),
    ).toBe(true);
  });

  it('refuses an output that already has a link', () => {
    const nodes = [trigger('n1'), reaction('n1'), reaction('n2')];
    expect(
      canConnect(nodes, { source: 'trigger', handle: 'next', target: 'n2' }),
    ).toBe(false);
  });

  it('refuses a link into the trigger', () => {
    const nodes = [trigger(), reaction('n1')];
    expect(
      canConnect(nodes, { source: 'n1', handle: 'next', target: 'trigger' }),
    ).toBe(false);
  });

  it('refuses a merge', () => {
    const nodes = [trigger('n2'), reaction('n1'), reaction('n2')];
    expect(
      canConnect(nodes, { source: 'n1', handle: 'next', target: 'n2' }),
    ).toBe(false);
  });

  it('refuses a link to itself', () => {
    const nodes = [trigger(), reaction('n1')];
    expect(
      canConnect(nodes, { source: 'n1', handle: 'next', target: 'n1' }),
    ).toBe(false);
  });

  it('refuses a cycle', () => {
    const nodes = [trigger(), reaction('n1', 'n2'), reaction('n2')];
    expect(
      canConnect(nodes, { source: 'n2', handle: 'next', target: 'n1' }),
    ).toBe(false);
  });

  it('refuses an unknown node', () => {
    expect(
      canConnect([trigger()], {
        source: 'trigger',
        handle: 'next',
        target: 'n9',
      }),
    ).toBe(false);
  });
});

describe('connect', () => {
  it('sets a condition branch', () => {
    const nodes = [trigger(), condition('n1'), reaction('n2')];
    const result = connect(nodes, {
      source: 'n1',
      handle: 'then',
      target: 'n2',
    });
    expect(result[1]).toEqual(condition('n1', 'n2'));
  });

  it('returns the same nodes when refused', () => {
    const nodes = [trigger(), reaction('n1')];
    expect(connect(nodes, { source: 'n1', handle: 'next', target: 'n1' })).toBe(
      nodes,
    );
  });
});

describe('disconnect', () => {
  it('clears one output', () => {
    const nodes = [trigger(), condition('n1', 'n2', 'n3')];
    expect(disconnect(nodes, 'n1', 'else')[1]).toEqual(
      condition('n1', 'n2', null),
    );
  });
});

describe('nextId', () => {
  it('starts at n1', () => {
    expect(nextId(emptyDefinition())).toBe('n1');
  });

  it('takes the first free number', () => {
    expect(nextId([trigger(), reaction('n1'), reaction('n3')])).toBe('n2');
  });
});

describe('addStep', () => {
  it('links a step added after the trigger', () => {
    const { nodes, id } = addStep(
      [trigger()],
      { kind: 'reaction', type: 'github.create_issue' },
      { source: 'trigger', handle: 'next' },
      { x: 5, y: 6 },
    );
    expect(id).toBe('n1');
    expect(nodes).toEqual([
      trigger('n1'),
      { ...reaction('n1'), ui: { x: 5, y: 6 } },
    ]);
  });

  it('fills the branch it was added on', () => {
    const { nodes } = addStep(
      [trigger('n1'), condition('n1'), reaction('n2')],
      { kind: 'reaction', type: 'github.create_issue' },
      { source: 'n1', handle: 'else' },
      at,
    );
    expect(nodes[1]).toEqual(condition('n1', null, 'n3'));
  });

  it('adds without a link when the output is taken', () => {
    const start = [trigger('n1'), reaction('n1')];
    const { nodes } = addStep(
      start,
      { kind: 'reaction', type: 'github.create_issue' },
      { source: 'trigger', handle: 'next' },
      at,
    );
    expect(nodes.slice(0, 2)).toEqual(start);
    expect(nodes).toHaveLength(3);
  });

  it('adds without a link when nothing is selected', () => {
    const { nodes } = addStep(
      [trigger()],
      { kind: 'reaction', type: 'x.y' },
      null,
      at,
    );
    expect(nodes[0]).toEqual(trigger());
  });

  it('gives a condition its default params', () => {
    const { nodes } = addStep([trigger()], { kind: 'condition' }, null, at);
    expect(nodes[1]).toEqual({ ...condition('n1'), ui: at });
  });
});

describe('removeNode', () => {
  it('removes the node and the links into it', () => {
    expect(removeNode([trigger('n1'), reaction('n1')], 'n1')).toEqual([
      trigger(),
    ]);
  });

  it('never removes the trigger', () => {
    const nodes = [trigger()];
    expect(removeNode(nodes, 'trigger')).toBe(nodes);
  });
});

describe('setTriggerType', () => {
  it('sets the type and clears its params', () => {
    expect(setTriggerType([trigger()], 'github.new_pr')[0]).toEqual({
      ...trigger(),
      type: 'github.new_pr',
      params: {},
    });
  });
});

describe('hasCondition', () => {
  it('is true with a condition', () => {
    expect(hasCondition([trigger(), condition('n1')])).toBe(true);
  });

  it('is false without one', () => {
    expect(hasCondition([trigger()])).toBe(false);
  });
});

describe('moveNode', () => {
  it('stores the position', () => {
    expect(moveNode([trigger()], 'trigger', { x: 1, y: 2 })[0]).toEqual({
      ...trigger(),
      ui: { x: 1, y: 2 },
    });
  });
});

describe('setTarget', () => {
  it('re-points an output', () => {
    const nodes = [
      trigger(),
      condition('n1', 'n2'),
      reaction('n2'),
      reaction('n3'),
    ];
    expect(setTarget(nodes, 'n1', 'then', 'n3')[1]).toEqual(
      condition('n1', 'n3'),
    );
  });

  it('ends the branch with null', () => {
    const nodes = [trigger('n1'), reaction('n1')];
    expect(setTarget(nodes, 'trigger', 'next', null)[0]).toEqual(trigger());
  });

  it('keeps the old link when the new one is refused', () => {
    const nodes = [trigger('n1'), reaction('n1', 'n2'), reaction('n2')];
    expect(setTarget(nodes, 'n2', 'next', 'n1')).toEqual(nodes);
  });
});

describe('setParam', () => {
  it('sets a param', () => {
    expect(setParam([trigger()], 'trigger', 'repo', 'x/y')[0]?.params).toEqual({
      repo: 'x/y',
    });
  });

  it('removes a cleared param', () => {
    expect(setParam([trigger()], 'trigger', 'repo', '')[0]?.params).toEqual({});
    expect(
      setParam([trigger()], 'trigger', 'repo', undefined)[0]?.params,
    ).toEqual({});
  });
});

describe('setCondition', () => {
  it('patches the condition params', () => {
    const nodes = [trigger(), condition('n1')];
    expect(
      setCondition(nodes, 'n1', { operator: 'contains', operand: 'bug' })[1],
    ).toEqual({
      ...condition('n1'),
      params: { value: '', operator: 'contains', operand: 'bug' },
    });
  });

  it('leaves other steps alone', () => {
    const nodes = [trigger(), condition('n1')];
    expect(setCondition(nodes, 'trigger', { operand: 'x' })).toEqual(nodes);
  });
});

describe('setParam on a condition', () => {
  it('does nothing: its params are typed', () => {
    const nodes = [trigger(), condition('n1')];
    expect(setParam(nodes, 'n1', 'operand', 'x')).toEqual(nodes);
  });
});
