import { messages } from '@area/shared';
import { splitLink } from './link-text.ts';

it('splits around the link', () => {
  expect(splitLink('No email? <link>use another address</link>.')).toEqual({
    before: 'No email? ',
    label: 'use another address',
    after: '.',
  });
});

it.each([
  'no link here',
  '<link>never closed',
  'two <link>a</link> and <link>b</link>',
])('is null unless there is exactly one link: %s', (text) => {
  expect(splitLink(text)).toBeNull();
});

it.each(['en', 'fr'] as const)('reads the shared %s message', (lang) => {
  const parts = splitLink(messages[lang].auth.confirmEmail.noEmail);
  expect(parts?.label).not.toBe('');
  expect(parts?.after).toBe('.');
});
