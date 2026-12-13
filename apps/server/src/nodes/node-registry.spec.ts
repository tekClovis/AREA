import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { Provider } from '../integrations/provider';
import { defineTrigger, type NodeDefinition } from './node';
import { NodeRegistry } from './node-registry';

const trigger = (
  type: string,
  params: z.ZodObject = z.object({ repo: z.string() }),
): NodeDefinition =>
  defineTrigger({
    type,
    params,
    publishes: ['title'],
    poll: async (_params, cursor) => ({ cursor, events: [] }),
  });

const provider = (id: string, nodes: NodeDefinition[]): Provider => ({
  id,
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
    expect(registry.providerOf('other.new_issue')).toBe('other');
    expect(registry.providerOf('acme.unknown')).toBeUndefined();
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
    const params = z.object({ n: z.string().transform((v) => v.length) });

    expect(
      () => new NodeRegistry([provider('acme', [trigger('acme.x', params)])]),
    ).toThrow('Transforms cannot be represented');
  });
});
