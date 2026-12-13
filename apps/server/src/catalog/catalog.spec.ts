import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { Provider } from '../integrations/provider';
import {
  defineReaction,
  defineTrigger,
  type NodeDefinition,
} from '../nodes/node';
import { buildCatalog, type CatalogMessages } from './catalog';

const trigger = (
  type: string,
  params: z.ZodObject = z.object({ repo: z.string() }),
) =>
  defineTrigger({
    type,
    params,
    publishes: ['title'],
    poll: async (_params, cursor) => ({ cursor, events: [] }),
  });

const reaction = (type: string) =>
  defineReaction({
    type,
    params: z.object({ content: z.string() }),
    publishes: ['task_id', 'url'],
    run: async () => ({ task_id: '1', url: 'u' }),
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

const params = {
  repo: 'Repository',
  branch: 'Branch',
  state: 'State',
  note: 'Note',
};
const paramsFr = {
  repo: 'Dépôt',
  branch: 'Branche',
  state: 'État',
  note: 'Note',
};

// Fresh per test, so a test can break one key.
const messages = (): CatalogMessages => ({
  en: {
    acme: {
      name: 'Acme',
      nodes: {
        new_issue: {
          name: 'New issue',
          description: 'An issue is opened',
          params: { ...params },
        },
        create_task: {
          name: 'Create a task',
          description: 'Adds a task',
          params: { content: 'Content' },
        },
      },
    },
    bare: { name: 'Bare' },
  },
  fr: {
    acme: {
      name: 'Acme',
      nodes: {
        new_issue: {
          name: 'Nouveau ticket',
          description: 'Un ticket est ouvert',
          params: { ...paramsFr },
        },
        create_task: {
          name: 'Créer une tâche',
          description: 'Ajoute une tâche',
          params: { content: 'Contenu' },
        },
      },
    },
    bare: { name: 'Nu' },
  },
});

const firstAction = (
  nodeParams: z.ZodObject,
  texts: CatalogMessages = messages(),
) =>
  buildCatalog(
    [provider('acme', [trigger('acme.new_issue', nodeParams)])],
    texts,
  ).services[0]!.actions[0]!;

describe('buildCatalog', () => {
  it('lists each service with its actions and reactions, in both languages', () => {
    const catalog = buildCatalog(
      [
        provider('acme', [
          trigger('acme.new_issue'),
          reaction('acme.create_task'),
        ]),
      ],
      messages(),
    );

    expect(catalog.version).toBe(1);
    expect(catalog.services).toEqual([
      {
        id: 'acme',
        name: { en: 'Acme', fr: 'Acme' },
        actions: [
          {
            type: 'acme.new_issue',
            name: { en: 'New issue', fr: 'Nouveau ticket' },
            description: {
              en: 'An issue is opened',
              fr: 'Un ticket est ouvert',
            },
            params: expect.objectContaining({
              type: 'object',
              properties: {
                repo: {
                  type: 'string',
                  label: { en: 'Repository', fr: 'Dépôt' },
                },
              },
              required: ['repo'],
            }),
            publishes: ['title'],
          },
        ],
        reactions: [
          expect.objectContaining({
            type: 'acme.create_task',
            name: { en: 'Create a task', fr: 'Créer une tâche' },
            publishes: ['task_id', 'url'],
          }),
        ],
      },
    ]);
  });

  it('lists a service with no nodes', () => {
    expect(buildCatalog([provider('bare', [])], messages()).services).toEqual([
      {
        id: 'bare',
        name: { en: 'Bare', fr: 'Nu' },
        actions: [],
        reactions: [],
      },
    ]);
  });

  it('keeps an optional param out of required, with its label', () => {
    const action = firstAction(
      z.object({ repo: z.string(), branch: z.string().optional() }),
    );

    expect(action.params).toMatchObject({
      required: ['repo'],
      properties: { branch: { label: { en: 'Branch', fr: 'Branche' } } },
    });
  });

  it('keeps a defaulted param out of required, since the user may leave it empty', () => {
    const action = firstAction(
      z.object({ repo: z.string(), state: z.string().default('open') }),
    );

    expect(action.params).toMatchObject({
      required: ['repo'],
      properties: { state: { default: 'open' } },
    });
  });

  it('labels a nullable param on the field itself', () => {
    const action = firstAction(
      z.object({ repo: z.string(), note: z.string().nullable() }),
    );

    expect(action.params).toMatchObject({
      properties: { note: { label: { en: 'Note', fr: 'Note' } } },
    });
  });

  it.each<[string, (m: CatalogMessages) => void, string]>([
    [
      'service name',
      (m) => delete (m.en.acme as { name?: string }).name,
      'en:acme.name',
    ],
    [
      'node name',
      (m) => delete (m.en.acme!.nodes!.new_issue as { name?: string }).name,
      'en:acme.nodes.new_issue.name',
    ],
    [
      'empty description',
      (m) => (m.en.acme!.nodes!.new_issue!.description = ''),
      'en:acme.nodes.new_issue.description',
    ],
    [
      'param label',
      (m) => delete m.en.acme!.nodes!.new_issue!.params!.repo,
      'en:acme.nodes.new_issue.params.repo',
    ],
    [
      'whole node',
      (m) => delete m.en.acme!.nodes!.new_issue,
      'en:acme.nodes.new_issue.name',
    ],
  ])('refuses to start without the English %s', (_, breakIt, key) => {
    const texts = messages();
    breakIt(texts);

    expect(() => firstAction(z.object({ repo: z.string() }), texts)).toThrow(
      `Missing translation: ${key}`,
    );
  });

  it('falls back to English for a missing or empty French text', () => {
    const texts = messages();
    delete (texts.fr.acme as { name?: string }).name;
    texts.fr.acme!.nodes!.new_issue!.description = '';
    delete texts.fr.acme!.nodes!.new_issue!.params!.repo;

    const [service] = buildCatalog(
      [provider('acme', [trigger('acme.new_issue')])],
      texts,
    ).services;

    expect(service!.name).toEqual({ en: 'Acme', fr: 'Acme' });
    expect(service!.actions[0]).toMatchObject({
      name: { en: 'New issue', fr: 'Nouveau ticket' },
      description: { en: 'An issue is opened', fr: 'An issue is opened' },
      params: {
        properties: { repo: { label: { en: 'Repository', fr: 'Repository' } } },
      },
    });
  });

  it('falls back to English for a service missing from the French file', () => {
    const texts = messages();
    delete texts.fr.bare;

    expect(
      buildCatalog([provider('bare', [])], texts).services[0]!.name,
    ).toEqual({ en: 'Bare', fr: 'Bare' });
  });

  it('refuses an invalid node', () => {
    expect(() =>
      buildCatalog([provider('acme', [trigger('other.x')])], messages()),
    ).toThrow('Invalid node type for acme');
  });
});
