import type { CatalogDtoOutput } from '@area/shared';
import { describe, expect, it } from 'vitest';
import { describeStep, menuGroups, paramsSchema } from './catalog.ts';

const text = (en: string, fr = en) => ({ en, fr });
const node = (type: string, en: string, fr: string) => ({
  type,
  name: text(en, fr),
  description: text(''),
  params: {},
  publishes: [],
});

const catalog: CatalogDtoOutput = {
  version: 1,
  services: [
    {
      id: 'github',
      name: text('GitHub'),
      actions: [node('github.new_issue', 'New issue', 'Nouveau ticket')],
      reactions: [
        node('github.create_issue', 'Create an issue', 'Créer un ticket'),
      ],
    },
    {
      id: 'timer',
      name: text('Timer', 'Minuteur'),
      actions: [node('timer.every_day', 'Every day', 'Chaque jour')],
      reactions: [],
    },
  ],
};

describe('menuGroups', () => {
  it('lists reactions by service in the chosen language', () => {
    expect(menuGroups(catalog, 'fr', 'reactions')).toEqual([
      {
        service: 'GitHub',
        items: [{ type: 'github.create_issue', name: 'Créer un ticket' }],
      },
    ]);
  });

  it('lists actions for the trigger', () => {
    expect(menuGroups(catalog, 'fr', 'actions').map((g) => g.service)).toEqual([
      'GitHub',
      'Minuteur',
    ]);
  });

  it('is empty without a catalogue', () => {
    expect(menuGroups(undefined, 'en', 'reactions')).toEqual([]);
  });
});

describe('describeStep', () => {
  it('names a reaction and its service', () => {
    expect(describeStep(catalog, 'en', 'github.create_issue')).toEqual({
      serviceId: 'github',
      service: 'GitHub',
      name: 'Create an issue',
    });
  });

  it('names a trigger event', () => {
    expect(describeStep(catalog, 'fr', 'timer.every_day')).toEqual({
      serviceId: 'timer',
      service: 'Minuteur',
      name: 'Chaque jour',
    });
  });

  it('is undefined for an unknown type', () => {
    expect(describeStep(catalog, 'en', 'gone.node')).toBeUndefined();
  });

  it('is undefined without a catalogue', () => {
    expect(describeStep(undefined, 'en', 'github.new_issue')).toBeUndefined();
  });
});

describe('paramsSchema', () => {
  it('returns the schema of a node type', () => {
    expect(paramsSchema(catalog, 'github.create_issue')).toEqual({});
  });

  it('is undefined for an unknown type or no catalogue', () => {
    expect(paramsSchema(catalog, 'gone.node')).toBeUndefined();
    expect(paramsSchema(undefined, 'github.create_issue')).toBeUndefined();
  });
});
