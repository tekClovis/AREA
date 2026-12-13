import { ZodValidationException } from 'nestjs-zod';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { Provider } from '../integrations/provider';
import {
  defineReaction,
  defineTrigger,
  PermanentNodeError,
} from '../nodes/node';
import { NodeRegistry } from '../nodes/node-registry';
import { toIssue } from '../openapi/problem.filter';
import {
  parseWorkflowStructure,
  validateWorkflowStructure,
} from './workflow-structure';

const connect = {
  kind: 'oauth2',
  authorizationUrl: 'https://p/authorize',
  tokenUrl: 'https://p/token',
  scopes: [],
  clientIdEnv: 'X_CLIENT_ID',
  clientSecretEnv: 'X_CLIENT_SECRET',
} as const;

const providers: Provider[] = [
  {
    id: 'github',
    connect,
    nodes: [
      defineTrigger({
        type: 'github.new_issue',
        params: z.object({ repo: z.string().min(1) }),
        publishes: ['title', 'labels'],
        poll: async () => ({ cursor: null, events: [] }),
      }),
    ],
  },
  {
    id: 'todoist',
    connect,
    nodes: [
      defineReaction({
        type: 'todoist.create_task',
        params: z.object({ content: z.string().min(1) }),
        publishes: ['task_id', 'url'],
        run: async () => ({ task_id: '1', url: 'u' }),
      }),
      defineReaction({
        type: 'todoist.move_task',
        params: z.object({ from: z.string(), to: z.string() }),
        publishes: [],
        validate: ({ from, to }) => {
          if (from === to)
            throw new PermanentNodeError('invalid_params', 'same project');
        },
        run: async () => ({}),
      }),
    ],
  },
];

const registry = new NodeRegistry(providers);

const trigger = (next: string | null, type = 'github.new_issue') => ({
  id: 'trigger',
  kind: 'trigger',
  type,
  params: { repo: 'a/b' },
  next,
});

const reaction = (
  id: string,
  next: string | null,
  params: object = { content: 'x' },
  type = 'todoist.create_task',
) => ({ id, kind: 'reaction', type, params, next });

const condition = (
  id: string,
  then: string | null,
  otherwise: string | null,
) => ({
  id,
  kind: 'condition',
  type: 'core.condition',
  params: {
    value: '{{ trigger.labels }}',
    operator: 'includes',
    operand: 'bug',
  },
  then,
  else: otherwise,
});

// What a client gets in the 400's `errors`: pointer and code.
const issuesOf = (nodes: unknown[]) => {
  const result = validateWorkflowStructure({ nodes }, registry);
  if (result.success) return [];
  return result.error.issues
    .map(toIssue)
    .map(({ pointer, code }) => ({ pointer, code }));
};

describe('validateWorkflowStructure', () => {
  it('accepts a trigger, a condition and a reaction, with ui metadata', () => {
    const nodes = [
      trigger('n1'),
      condition('n1', 'n2', null),
      { ...reaction('n2', null), ui: { x: 100, y: 200 } },
    ];
    expect(validateWorkflowStructure({ nodes }, registry).success).toBe(true);
  });

  it('accepts a chain of 5 reactions', () => {
    const chain = [1, 2, 3, 4, 5].map((i) =>
      reaction(`r${i}`, i < 5 ? `r${i + 1}` : null),
    );
    expect(issuesOf([trigger('r1'), ...chain])).toEqual([]);
  });

  it('stores the parsed params, without unknown keys', () => {
    const result = validateWorkflowStructure(
      {
        nodes: [trigger('r1'), reaction('r1', null, { content: 'x', junk: 1 })],
      },
      registry,
    );
    expect(result.success && result.data.nodes[1]?.params).toEqual({
      content: 'x',
    });
  });

  it.each([
    [
      'no trigger',
      [reaction('r1', null)],
      [{ pointer: '#/nodes', code: 'invalid_trigger_count' }],
    ],
    [
      'two triggers',
      [trigger('r1'), trigger(null), reaction('r1', null)],
      [
        { pointer: '#/nodes/1/id', code: 'duplicate_node_id' },
        { pointer: '#/nodes', code: 'invalid_trigger_count' },
      ],
    ],
    [
      'a reaction using the trigger id',
      [trigger('r1'), reaction('r1', null), reaction('trigger', null)],
      [{ pointer: '#/nodes/2/id', code: 'reserved_trigger_id' }],
    ],
    [
      'two conditions',
      [
        trigger('c1'),
        condition('c1', 'c2', null),
        condition('c2', 'r1', null),
        reaction('r1', null),
      ],
      [{ pointer: '#/nodes', code: 'too_many_conditions' }],
    ],
    [
      'a condition with two empty branches',
      [trigger('r1'), reaction('r1', 'c1'), condition('c1', null, null)],
      [{ pointer: '#/nodes/2', code: 'empty_condition' }],
    ],
    [
      'no reaction',
      [trigger(null)],
      [{ pointer: '#/nodes', code: 'missing_reaction' }],
    ],
    [
      'a merge',
      [trigger('c1'), condition('c1', 'r1', 'r1'), reaction('r1', null)],
      [{ pointer: '#/nodes/1/else', code: 'merge_not_allowed' }],
    ],
    [
      'a cycle',
      [trigger('r1'), reaction('r1', 'trigger')],
      [{ pointer: '#/nodes/1/next', code: 'cycle_detected' }],
    ],
    [
      'a link to an unknown id',
      [trigger('r1'), reaction('r1', 'missing')],
      [{ pointer: '#/nodes/1/next', code: 'unknown_node_target' }],
    ],
    [
      'an unreachable node',
      [trigger('r1'), reaction('r1', null), reaction('r2', null)],
      [{ pointer: '#/nodes/2/id', code: 'unreachable_node' }],
    ],
    [
      'an unknown type',
      [trigger('r1', 'github.unknown'), reaction('r1', null)],
      [{ pointer: '#/nodes/0/type', code: 'unknown_node_type' }],
    ],
    [
      'a reaction type on the trigger',
      [trigger('r1', 'todoist.create_task'), reaction('r1', null)],
      [{ pointer: '#/nodes/0/kind', code: 'invalid_node_kind' }],
    ],
    [
      'params the schema refuses',
      [trigger('r1'), reaction('r1', null, { content: '' })],
      [{ pointer: '#/nodes/1/params/content', code: 'too_small' }],
    ],
    [
      "params the node's validate() refuses",
      [
        trigger('r1'),
        reaction('r1', null, { from: 'a', to: 'a' }, 'todoist.move_task'),
      ],
      [{ pointer: '#/nodes/1/params', code: 'invalid_params' }],
    ],
  ])('rejects %s, and only for that', (_, nodes, expected) => {
    expect(issuesOf(nodes)).toEqual(expected);
  });

  it('throws ZodValidationException from parseWorkflowStructure on failure', () => {
    expect(() => parseWorkflowStructure({ nodes: [] }, registry)).toThrow(
      ZodValidationException,
    );
  });
});
