import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { Provider } from '../integrations/provider';
import { defineTrigger, type NodeDefinition } from './node';
import { NodeRegistry } from './node-registry';

const label = { en: 'Repository', fr: 'Dépôt' };

const trigger = (
  type: string,
  params: z.ZodObject = z.object({ repo: z.string().meta({ label }) }),
): NodeDefinition =>
  defineTrigger({
    type,
    name: { en: 'New issue', fr: 'Nouveau ticket' },
    description: { en: 'An issue is opened', fr: 'Un ticket est ouvert' },
    params,
    publishes: ['title'],
    poll: async (_params, cursor) => ({ cursor, events: [] }),
  });

const provider = (id: string, nodes: NodeDefinition[]): Provider => ({
  id,
  name: { en: id, fr: id },
  connect: {
    kind: 'oauth2',
    authorizationUrl: 'https://p/authorize',
    tokenUrl: 'https://p/token',
    scopes: [],
    clientIdEnv: 'X_CLIENT_ID',
    clientSecretEnv: 'X_CLIENT_SECRET',
  },
  nodes,
});

describe('NodeRegistry', () => {
  it('looks a node up by type', () => {
    const node = trigger('acme.new_issue');
    const registry = new NodeRegistry([
      provider('acme', [node]),
      provider('other', [trigger('other.new_issue')]),
    ]);

    expect(registry.get('acme.new_issue')).toBe(node);
    expect(registry.get('acme.unknown')).toBeUndefined();
  });

  it.each([
    'acme',
    'acme.',
    'acme.New_issue',
    'acme.new-issue',
    'acme.new.issue',
    'other.new_issue',
    'acmex.new_issue',
  ])('refuses the type %j under acme', (type) => {
    expect(() => new NodeRegistry([provider('acme', [trigger(type)])])).toThrow(
      'Invalid node type for acme',
    );
  });

  it('refuses a duplicate type', () => {
    expect(
      () =>
        new NodeRegistry([
          provider('acme', [trigger('acme.x'), trigger('acme.x')]),
        ]),
    ).toThrow('Duplicate node type: acme.x');
  });

  it('refuses params the JSON Schema export would lose', () => {
    const params = z.object({
      n: z
        .string()
        .transform((v) => v.length)
        .meta({ label }),
    });

    expect(
      () => new NodeRegistry([provider('acme', [trigger('acme.x', params)])]),
    ).toThrow('Transforms cannot be represented');
  });

  it.each([
    ['no label', z.object({ repo: z.string() })],
    ['no fr', z.object({ repo: z.string().meta({ label: { en: 'Repo' } }) })],
    [
      'an empty fr',
      z.object({ repo: z.string().meta({ label: { en: 'Repo', fr: '' } }) }),
    ],
    ['an unlabeled optional', z.object({ repo: z.string().optional() })],
  ])('refuses a param with %s', (_, params) => {
    expect(
      () => new NodeRegistry([provider('acme', [trigger('acme.x', params)])]),
    ).toThrow('Missing en/fr label: acme.x.repo');
  });

  it('accepts a labeled optional param', () => {
    const params = z.object({ repo: z.string().optional().meta({ label }) });

    expect(
      () => new NodeRegistry([provider('acme', [trigger('acme.x', params)])]),
    ).not.toThrow();
  });
});
