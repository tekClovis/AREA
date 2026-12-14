import { describe, expect, it } from 'vitest';
import { checkField, emptyValue, fieldsOf, type Field } from './schema-form.ts';

const label = (en: string, fr = en) => ({ en, fr });
const REPO = '^[A-Za-z0-9-]+\\/(?!\\.\\.?$)[A-Za-z0-9._-]+$';

// The shape the catalogue sends for github.comment_issue (z.toJSONSchema + labels).
const comment = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  type: 'object',
  properties: {
    repo: { type: 'string', pattern: REPO, label: label('Repository') },
    number: { type: 'string', minLength: 1, label: label('Issue', 'Ticket') },
    body: {
      type: 'string',
      pattern: '\\S',
      maxLength: 65536,
      label: label('Comment'),
    },
  },
  required: ['repo', 'number', 'body'],
};

describe('fieldsOf', () => {
  it('maps the catalogue text fields in order', () => {
    expect(fieldsOf(comment, 'fr')).toEqual([
      {
        key: 'repo',
        label: 'Repository',
        kind: 'text',
        required: true,
        pattern: REPO,
      },
      {
        key: 'number',
        label: 'Ticket',
        kind: 'text',
        required: true,
        minLength: 1,
      },
      {
        key: 'body',
        label: 'Comment',
        kind: 'longText',
        required: true,
        pattern: '\\S',
        maxLength: 65536,
      },
    ]);
  });

  it('maps numbers, booleans and choices', () => {
    const schema = {
      properties: {
        hour: { type: 'integer', minimum: 0, maximum: 23 },
        draft: { type: 'boolean' },
        day: { type: 'string', enum: ['mon', 'tue'] },
        tags: { type: 'array', items: { type: 'string' } },
      },
    };
    expect(fieldsOf(schema, 'en')).toEqual([
      {
        key: 'hour',
        label: 'hour',
        kind: 'number',
        required: false,
        minimum: 0,
        maximum: 23,
      },
      { key: 'draft', label: 'draft', kind: 'boolean', required: false },
      {
        key: 'day',
        label: 'day',
        kind: 'select',
        required: false,
        options: ['mon', 'tue'],
      },
      { key: 'tags', label: 'tags', kind: 'unsupported', required: false },
    ]);
  });

  it('reads a nullable anyOf, keeping it required', () => {
    const schema = {
      properties: {
        note: {
          anyOf: [{ type: 'string', maxLength: 10 }, { type: 'null' }],
          label: label('Note'),
        },
      },
      required: ['note'],
    };
    expect(fieldsOf(schema, 'en')).toEqual([
      {
        key: 'note',
        label: 'Note',
        kind: 'text',
        required: true,
        nullable: true,
        maxLength: 10,
      },
    ]);
  });

  // z.toJSONSchema writes z.string().nullable() as a type array.
  it('reads a nullable type array', () => {
    const schema = {
      properties: { note: { type: ['string', 'null'] } },
      required: ['note'],
    };
    expect(fieldsOf(schema, 'en')).toEqual([
      {
        key: 'note',
        label: 'note',
        kind: 'text',
        required: true,
        nullable: true,
      },
    ]);
  });

  it('names a message field long text', () => {
    const schema = { properties: { message: { type: 'string' } } };
    expect(fieldsOf(schema, 'en')[0]?.kind).toBe('longText');
  });

  it('is empty for anything but an object schema', () => {
    expect(fieldsOf(undefined, 'en')).toEqual([]);
    expect(fieldsOf({ properties: 3 }, 'en')).toEqual([]);
  });
});

const field = (extra: Partial<Field>): Field => ({
  key: 'k',
  label: 'k',
  kind: 'text',
  required: false,
  ...extra,
});

describe('checkField', () => {
  it('asks for a required value', () => {
    expect(checkField(field({ required: true }), '')).toBe(
      'builder.errors.required',
    );
    expect(checkField(field({ required: true }), undefined)).toBe(
      'builder.errors.required',
    );
  });

  it('accepts an empty optional value', () => {
    expect(checkField(field({ pattern: REPO, minLength: 3 }), '')).toBeNull();
  });

  it('checks the pattern', () => {
    expect(checkField(field({ pattern: REPO }), 'not a repo')).toBe(
      'builder.errors.pattern',
    );
    expect(checkField(field({ pattern: REPO }), 'tekClovis/AREA')).toBeNull();
  });

  it('leaves a reference to the server', () => {
    expect(
      checkField(field({ pattern: REPO }), '{{ trigger.title }}'),
    ).toBeNull();
  });

  it('ignores a pattern the browser cannot compile', () => {
    expect(checkField(field({ pattern: '(' }), 'x')).toBeNull();
  });

  it('checks lengths', () => {
    expect(checkField(field({ minLength: 2 }), 'a')).toBe(
      'builder.errors.tooShort',
    );
    expect(checkField(field({ maxLength: 2 }), 'abc')).toBe(
      'builder.errors.tooLong',
    );
  });

  it('checks number bounds', () => {
    const hour = field({ kind: 'number', minimum: 0, maximum: 23 });
    expect(checkField(hour, -1)).toBe('builder.errors.tooSmall');
    expect(checkField(hour, 24)).toBe('builder.errors.tooLarge');
    expect(checkField(hour, 8)).toBeNull();
  });
});

describe('emptyValue', () => {
  it('is null for a required nullable field', () => {
    expect(emptyValue(field({ required: true, nullable: true }))).toBeNull();
  });

  it('removes the key otherwise', () => {
    expect(emptyValue(field({ nullable: true }))).toBeUndefined();
    expect(emptyValue(field({ required: true }))).toBeUndefined();
  });
});

describe('checkField on a nullable field', () => {
  it('accepts null when the field is nullable', () => {
    expect(
      checkField(field({ required: true, nullable: true }), null),
    ).toBeNull();
  });
});
