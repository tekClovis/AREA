import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { Provider } from '../integrations/provider';
import {
  defineReaction,
  defineTrigger,
  type NodeDefinition,
} from '../nodes/node';
import { buildCatalog } from './catalog';

const label = { en: 'Repository', fr: 'Dépôt' };
const name = { en: 'New issue', fr: 'Nouveau ticket' };
const description = { en: 'An issue is opened', fr: 'Un ticket est ouvert' };

const trigger = (
  type: string,
  params: z.ZodObject = z.object({ repo: z.string().meta({ label }) }),
) =>
  defineTrigger({
    type,
    name,
    description,
    params,
    publishes: ['title'],
    poll: async (_params, cursor) => ({ cursor, events: [] }),
  });

const reaction = (type: string) =>
  defineReaction({
    type,
    name,
    description,
    params: z.object({ content: z.string().meta({ label }) }),
    publishes: ['task_id', 'url'],
    run: async () => ({ task_id: '1', url: 'u' }),
  });

const provider = (id: string, nodes: NodeDefinition[]): Provider => ({
  id,
  name: { en: 'Acme', fr: 'Acme' },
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

describe('buildCatalog', () => {
  it('lists each service with its actions and reactions', () => {
    const catalog = buildCatalog([
      provider('acme', [
        trigger('acme.new_issue'),
        reaction('acme.create_task'),
      ]),
    ]);

    expect(catalog.version).toBe(1);
    expect(catalog.services).toEqual([
      {
        id: 'acme',
        name: { en: 'Acme', fr: 'Acme' },
        actions: [
          {
            type: 'acme.new_issue',
            name,
            description,
            params: expect.objectContaining({
              type: 'object',
              properties: {
                repo: expect.objectContaining({ type: 'string', label }),
              },
              required: ['repo'],
            }),
            publishes: ['title'],
          },
        ],
        reactions: [
          expect.objectContaining({
            type: 'acme.create_task',
            publishes: ['task_id', 'url'],
          }),
        ],
      },
    ]);
  });

  it('lists a service with no nodes', () => {
    expect(buildCatalog([provider('bare', [])]).services).toEqual([
      expect.objectContaining({ id: 'bare', actions: [], reactions: [] }),
    ]);
  });

  it('keeps an optional param out of required, with its label', () => {
    const params = z.object({
      repo: z.string().meta({ label }),
      branch: z.string().optional().meta({ label }),
    });

    const [action] = buildCatalog([
      provider('acme', [trigger('acme.x', params)]),
    ]).services[0]!.actions;

    expect(action!.params).toMatchObject({
      required: ['repo'],
      properties: { branch: { label } },
    });
  });

  it('keeps a defaulted param out of required, since the user may leave it empty', () => {
    const params = z.object({
      repo: z.string().meta({ label }),
      state: z.string().default('open').meta({ label }),
    });

    const [action] = buildCatalog([
      provider('acme', [trigger('acme.x', params)]),
    ]).services[0]!.actions;

    expect(action!.params).toMatchObject({
      required: ['repo'],
      properties: { state: { default: 'open', label } },
    });
  });

  it('refuses an invalid node', () => {
    expect(() =>
      buildCatalog([provider('acme', [trigger('other.x')])]),
    ).toThrow('Invalid node type for acme');
  });
});
