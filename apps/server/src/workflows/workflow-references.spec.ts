import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { Provider } from '../integrations/provider';
import { defineReaction, defineTrigger } from '../nodes/node';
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
        params: z.object({
          content: z.string(),
          meta: z
            .object({ note: z.string(), tags: z.array(z.string()) })
            .optional(),
        }),
        publishes: ['task_id', 'url'],
        run: async () => ({ task_id: '1', url: 'u' }),
      }),
    ],
  },
];

const registry = new NodeRegistry(providers);

const trigger = (next: string | null, repo = 'a/b') => ({
  id: 'trigger',
  kind: 'trigger',
  type: 'github.new_issue',
  params: { repo },
  next,
});

const reaction = (id: string, next: string | null, params: object) => ({
  id,
  kind: 'reaction',
  type: 'todoist.create_task',
  params,
  next,
});

const condition = (
  id: string,
  value: string,
  then: string | null,
  otherwise: string | null,
) => ({
  id,
  kind: 'condition',
  type: 'core.condition',
  params: { value, operator: 'includes', operand: 'bug' },
  then,
  else: otherwise,
});

// What a client gets in the 400's `errors`.
const issuesOf = (nodes: unknown[]) => {
  const result = validateWorkflowStructure({ nodes }, registry);
  return result.success ? [] : result.error.issues.map(toIssue);
};

const unknown = (pointer: string, reference: string) =>
  expect.objectContaining({ pointer, code: 'unknown_reference', reference });

describe('validateWorkflowStructure: {{ }} references', () => {
  it('accepts keys declared by an ancestor, at any depth of a string param', () => {
    expect(
      issuesOf([
        trigger('n1'),
        condition('n1', '{{ trigger.labels }}', 'n2', null),
        reaction('n2', 'n3', { content: 'Fix: {{trigger.title}}' }),
        reaction('n3', null, {
          content: '{{ n2.url }} for {{ trigger.title }}',
          meta: { note: '{{ n2.task_id }}', tags: ['{{ trigger.title }}'] },
        }),
      ]),
    ).toEqual([]);
  });

  it('leaves text that is not a reference alone', () => {
    expect(
      issuesOf([
        trigger('n1'),
        reaction('n1', null, { content: '{{foo}} {{ a.b.c }} {{ lone' }),
      ]),
    ).toEqual([]);
  });

  it('refuses a key the node does not declare', () => {
    expect(
      issuesOf([
        trigger('n1'),
        reaction('n1', null, { content: 'x {{ trigger.subjct }}' }),
      ]),
    ).toEqual([unknown('#/nodes/1/params/content', 'trigger.subjct')]);
  });

  it('refuses a node that does not exist', () => {
    expect(
      issuesOf([
        trigger('n1'),
        reaction('n1', null, { content: '{{ n9.url }}' }),
      ]),
    ).toEqual([unknown('#/nodes/1/params/content', 'n9.url')]);
  });

  it('refuses a later node, the node itself and the trigger reading itself', () => {
    expect(
      issuesOf([
        trigger('n1', '{{ trigger.title }}'),
        reaction('n1', 'n2', { content: '{{ n2.url }} {{ n1.url }}' }),
        reaction('n2', null, { content: 'ok' }),
      ]),
    ).toEqual([
      unknown('#/nodes/0/params/repo', 'trigger.title'),
      unknown('#/nodes/1/params/content', 'n2.url'),
      unknown('#/nodes/1/params/content', 'n1.url'),
    ]);
  });

  it('refuses a node on the other branch of the condition', () => {
    expect(
      issuesOf([
        trigger('c'),
        condition('c', '{{ trigger.labels }}', 'a', 'b'),
        reaction('a', null, { content: 'x' }),
        reaction('b', null, { content: '{{ a.url }}' }),
      ]),
    ).toEqual([unknown('#/nodes/3/params/content', 'a.url')]);
  });

  it('refuses a reference to the condition, which publishes nothing', () => {
    expect(
      issuesOf([
        trigger('c'),
        condition('c', '{{ trigger.labels }}', 'a', null),
        reaction('a', null, { content: '{{ c.value }}' }),
      ]),
    ).toEqual([unknown('#/nodes/2/params/content', 'c.value')]);
  });

  it('points into nested objects and arrays', () => {
    expect(
      issuesOf([
        trigger('n1'),
        reaction('n1', null, {
          content: 'x',
          meta: { note: '{{ trigger.nope }}', tags: ['ok', '{{ x.y }}'] },
        }),
      ]),
    ).toEqual([
      unknown('#/nodes/1/params/meta/note', 'trigger.nope'),
      unknown('#/nodes/1/params/meta/tags/1', 'x.y'),
    ]);
  });

  it('checks the condition value too', () => {
    expect(
      issuesOf([
        trigger('c'),
        condition('c', '{{ trigger.labelz }}', 'a', null),
        reaction('a', null, { content: 'x' }),
      ]),
    ).toEqual([unknown('#/nodes/1/params/value', 'trigger.labelz')]);
  });

  it('reports structure errors first, without checking references on a broken graph', () => {
    expect(
      issuesOf([
        trigger('nowhere'),
        reaction('n1', null, { content: '{{ trigger.nope }}' }),
      ]),
    ).toEqual([
      expect.objectContaining({
        pointer: '#/nodes/0/next',
        code: 'unknown_node_target',
      }),
      expect.objectContaining({
        pointer: '#/nodes/1/id',
        code: 'unreachable_node',
      }),
    ]);
  });

  it('returns the parsed definition when every reference is declared', () => {
    const definition = parseWorkflowStructure(
      {
        nodes: [
          trigger('n1'),
          reaction('n1', null, { content: '{{ trigger.title }}', junk: 1 }),
        ],
      },
      registry,
    );
    expect(definition.nodes[1]?.params).toEqual({
      content: '{{ trigger.title }}',
    });
  });
});
