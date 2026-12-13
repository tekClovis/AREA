import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { checkPublished, defineReaction, PermanentNodeError } from './node';

const reaction = defineReaction({
  type: 'acme.create_task',
  params: z.object({ content: z.string() }),
  publishes: ['task_id', 'url'],
  run: async ({ content }) => ({ task_id: content, url: '' }),
});

describe('checkPublished', () => {
  it.each([
    ['empty values', { task_id: 0, url: '' }],
    ['false and empty arrays', { task_id: false, url: [] }],
    ['extra keys', { task_id: '1', url: 'u', other: null }],
  ])('accepts %s', (_, output) => {
    expect(() => checkPublished(reaction, output)).not.toThrow();
  });

  it.each([
    ['an absent key', { task_id: '1' }],
    ['a null key', { task_id: '1', url: null }],
    ['an undefined key', { task_id: '1', url: undefined }],
  ])('fails the publishing node on %s', (_, output) => {
    const check = () => checkPublished(reaction, output);

    expect(check).toThrow(PermanentNodeError);
    expect(check).toThrow('missing_value: acme.create_task.url');
  });
});

describe('typedParams', () => {
  // A compile-time check: tsc fails if the `@ts-expect-error` below has no error.
  it('only names keys of the params schema', () => {
    defineReaction({
      type: 'acme.check',
      params: z.object({ value: z.string(), operand: z.string() }),
      publishes: [],
      typedParams: ['value'],
      run: async () => ({}),
    });
    defineReaction({
      type: 'acme.check',
      params: z.object({ value: z.string() }),
      publishes: [],
      // @ts-expect-error `other` is not a param.
      typedParams: ['other'],
      run: async () => ({}),
    });
  });
});
