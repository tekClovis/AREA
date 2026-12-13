import type { CatalogDtoOutput, ConnectionDtoOutput } from '@area/shared';
import { describe, expect, it } from 'vitest';
import {
  initials,
  isSafeRedirect,
  oauthErrorKey,
  toServiceCards,
} from './services.ts';

const text = (en: string, fr = en) => ({ en, fr });
const node = (type: string, en: string, fr: string) => ({
  type,
  name: text(en, fr),
  description: text(''),
  params: {},
  publishes: [],
});

const github: ConnectionDtoOutput = {
  provider: 'github',
  connected: true,
  needsReauth: false,
};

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
      actions: [],
      reactions: [],
    },
  ],
};

describe('toServiceCards', () => {
  it('maps catalogue nodes in the chosen language', () => {
    expect(toServiceCards([github], catalog, 'fr')).toEqual([
      {
        provider: 'github',
        name: 'GitHub',
        connected: true,
        triggers: [{ type: 'github.new_issue', name: 'Nouveau ticket' }],
        reactions: [{ type: 'github.create_issue', name: 'Créer un ticket' }],
      },
    ]);
  });

  it('falls back to the provider id without a catalogue', () => {
    expect(toServiceCards([github], undefined, 'en')).toEqual([
      {
        provider: 'github',
        name: 'github',
        connected: true,
        triggers: [],
        reactions: [],
      },
    ]);
  });

  it('ignores catalogue services that have no connection', () => {
    const cards = toServiceCards([github], catalog, 'en');
    expect(cards.map((c) => c.provider)).toEqual(['github']);
  });
});

describe('oauthErrorKey', () => {
  it('is null without an error', () => {
    expect(oauthErrorKey(null)).toBeNull();
  });

  it.each(['invalid-state', 'access-denied', 'provider-error'])(
    'maps %s to its message',
    (key) => {
      expect(oauthErrorKey(key)).toBe(`oauthErrors.${key}`);
    },
  );

  it.each(['', '<b>x', 'email-not-verified', 'toString'])(
    'maps unknown %j to the generic message',
    (key) => {
      expect(oauthErrorKey(key)).toBe('oauthErrors.provider-error');
    },
  );
});

describe('initials', () => {
  it.each([
    ['GitHub', 'GH'],
    ['Gmail', 'GM'],
    ['github', 'GI'],
  ])('%s → %s', (name, expected) => {
    expect(initials(name)).toBe(expected);
  });
});

describe('isSafeRedirect', () => {
  it('accepts https', () => {
    expect(isSafeRedirect('https://github.com/login/oauth/authorize?x=1')).toBe(
      true,
    );
  });

  it('works on browsers without URL.parse (Safari 17)', () => {
    // Shadows the inherited static for this test only.
    Object.defineProperty(URL, 'parse', {
      value: undefined,
      configurable: true,
    });
    try {
      expect(isSafeRedirect('https://github.com/')).toBe(true);
      expect(isSafeRedirect('not a url')).toBe(false);
    } finally {
      Reflect.deleteProperty(URL, 'parse');
    }
  });

  it.each([
    'http://github.com',
    'javascript:alert(1)',
    '//evil.com',
    'not a url',
  ])('refuses %j', (url) => {
    expect(isSafeRedirect(url)).toBe(false);
  });
});
