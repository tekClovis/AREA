import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { checkPublished, defineReaction, PermanentNodeError } from './node';

const reaction = defineReaction({
  type: 'acme.create_task',
  name: { en: 'Create a task', fr: 'Créer une tâche' },
  description: { en: 'Adds a task', fr: 'Ajoute une tâche' },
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
