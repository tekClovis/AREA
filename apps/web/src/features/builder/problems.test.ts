import { describe, expect, it } from 'vitest';
import type { DefNode } from './graph.ts';
import {
  afterSave,
  isDirty,
  problemInputs,
  placeProblems,
  problemsOf,
  resolved,
  type Problem,
} from './problems.ts';

const trigger = (next: string | null = 'n1'): DefNode => ({
  id: 'trigger',
  kind: 'trigger',
  type: 'github.new_issue',
  params: { repo: 'a/b' },
  next,
});
const condition = (then: string | null = 'n2'): DefNode => ({
  id: 'n1',
  kind: 'condition',
  type: 'core.condition',
  params: { value: 'x', operator: 'equals', operand: 'y' },
  then,
  else: null,
});
const reaction = (
  id: string,
  params: Record<string, unknown> = {},
): DefNode => ({
  id,
  kind: 'reaction',
  type: 'github.comment_issue',
  params,
  next: null,
});

const nodes = [trigger(), condition(), reaction('n2', { number: '1' })];
const one = (pointer: string, code = 'too_small') =>
  placeProblems([{ pointer, code }], nodes)[0];

describe('placeProblems', () => {
  it('places a name problem', () => {
    expect(one('#/name')).toEqual({
      where: { kind: 'name' },
      code: 'too_small',
    });
  });

  it('places a param problem on its step and key', () => {
    expect(one('#/nodes/2/params/number')?.where).toEqual({
      kind: 'param',
      id: 'n2',
      key: 'number',
    });
  });

  it('places a nested param problem on the top key', () => {
    expect(one('#/nodes/2/params/body/0')?.where).toEqual({
      kind: 'param',
      id: 'n2',
      key: 'body',
    });
  });

  it('unescapes pointer segments', () => {
    expect(one('#/nodes/0/params/a~1b~0c')?.where).toEqual({
      kind: 'param',
      id: 'trigger',
      key: 'a/b~c',
    });
  });

  it('places an output problem', () => {
    expect(one('#/nodes/1/then', 'merge_not_allowed')?.where).toEqual({
      kind: 'output',
      id: 'n1',
      handle: 'then',
    });
  });

  it('places type, kind, id and whole-node problems on the step', () => {
    for (const p of [
      '#/nodes/1/type',
      '#/nodes/1/kind',
      '#/nodes/1/id',
      '#/nodes/1',
    ])
      expect(one(p)?.where).toEqual({ kind: 'step', id: 'n1' });
  });

  it('puts list-level and unknown pointers on the workflow', () => {
    expect(one('#/nodes', 'missing_reaction')?.where).toEqual({
      kind: 'workflow',
    });
    expect(one('#/other')?.where).toEqual({ kind: 'workflow' });
  });

  it('puts a step the editor no longer has on the workflow', () => {
    expect(one('#/nodes/9/params/x')?.where).toEqual({ kind: 'workflow' });
  });

  it('keeps the detail and every problem', () => {
    expect(
      placeProblems(
        [
          {
            pointer: '#/nodes/2/params/number',
            code: 'too_small',
            detail: 'a',
          },
          { pointer: '#/nodes/2/params/number', code: 'invalid_format' },
        ],
        nodes,
      ),
    ).toEqual([
      {
        where: { kind: 'param', id: 'n2', key: 'number' },
        code: 'too_small',
        detail: 'a',
      },
      {
        where: { kind: 'param', id: 'n2', key: 'number' },
        code: 'invalid_format',
      },
    ]);
  });
});

const problem = (where: Problem['where']): Problem => ({ where, code: 'c' });
const before = { name: 'W', nodes };

describe('resolved', () => {
  it('drops a name problem once the name changes', () => {
    const ps = [problem({ kind: 'name' })];
    expect(resolved(ps, before, { ...before, name: 'W2' })).toEqual([]);
    expect(resolved(ps, before, before)).toEqual(ps);
  });

  it('drops a param problem once that param changes', () => {
    const ps = [problem({ kind: 'param', id: 'n2', key: 'number' })];
    const after = [trigger(), condition(), reaction('n2', { number: '2' })];
    expect(resolved(ps, before, { ...before, nodes: after })).toEqual([]);
  });

  it("keeps a step's problem when another step changes the same key", () => {
    const ps = [problem({ kind: 'param', id: 'n2', key: 'number' })];
    const other: DefNode = {
      id: 'trigger',
      kind: 'trigger',
      type: 'github.new_issue',
      params: { number: '9' },
      next: 'n1',
    };
    const after = [other, condition(), reaction('n2', { number: '1' })];
    expect(resolved(ps, before, { ...before, nodes: after })).toEqual(ps);
  });

  it('drops an output problem once the target changes', () => {
    const ps = [problem({ kind: 'output', id: 'n1', handle: 'then' })];
    const after = [trigger(), condition(null), reaction('n2', { number: '1' })];
    expect(resolved(ps, before, { ...before, nodes: after })).toEqual([]);
  });

  it('drops a step problem once its type changes', () => {
    const ps = [problem({ kind: 'step', id: 'n2' })];
    const retyped: DefNode = {
      id: 'n2',
      kind: 'reaction',
      type: 'x.y',
      params: {},
      next: null,
    };
    const after = [trigger(), condition(), retyped];
    expect(resolved(ps, before, { ...before, nodes: after })).toEqual([]);
  });

  it('drops the problems of a deleted step', () => {
    const ps = [
      problem({ kind: 'step', id: 'n2' }),
      problem({ kind: 'param', id: 'n2', key: 'number' }),
      problem({ kind: 'output', id: 'n2', handle: 'next' }),
    ];
    const after = [trigger(), condition(null)];
    expect(resolved(ps, before, { ...before, nodes: after })).toEqual([]);
  });

  it('keeps workflow problems', () => {
    const ps = [problem({ kind: 'workflow' })];
    expect(resolved(ps, before, { name: 'X', nodes: [] })).toEqual(ps);
  });
});

describe('problemsOf', () => {
  it("lists one step's problems", () => {
    const a = problem({ kind: 'step', id: 'n2' });
    const b = problem({ kind: 'param', id: 'n1', key: 'value' });
    expect(problemsOf([a, b, problem({ kind: 'workflow' })], 'n2')).toEqual([
      a,
    ]);
  });
});

describe('isDirty', () => {
  it('is false for the saved copy', () => {
    expect(isDirty(before, { name: 'W', nodes: [...nodes] })).toBe(false);
  });

  it('is true after a change', () => {
    expect(isDirty(before, { ...before, name: 'X' })).toBe(true);
  });
});

describe('problemInputs', () => {
  it('keeps well-formed entries', () => {
    expect(
      problemInputs([
        { pointer: '#/name', code: 'too_small', detail: 'd', extra: 1 },
        { pointer: '#/nodes', code: 'missing_reaction' },
      ]),
    ).toEqual([
      { pointer: '#/name', code: 'too_small', detail: 'd' },
      { pointer: '#/nodes', code: 'missing_reaction' },
    ]);
  });

  it('drops anything else', () => {
    expect(problemInputs([{ pointer: 1, code: 'x' }, 'x', null])).toEqual([]);
    expect(problemInputs(undefined)).toEqual([]);
  });
});

describe('afterSave', () => {
  const sent = { name: 'W', nodes };
  const server = { name: 'W', nodes: [trigger(), condition()] };

  it("takes the server's copy when nothing changed during the save", () => {
    expect(afterSave({ name: 'W', nodes: [...nodes] }, sent, server)).toEqual({
      saved: server,
      draft: server,
    });
  });

  it('keeps edits made while saving, which stay unsaved', () => {
    const current = { name: 'W2', nodes };
    expect(afterSave(current, sent, server)).toEqual({
      saved: server,
      draft: current,
    });
  });
});
