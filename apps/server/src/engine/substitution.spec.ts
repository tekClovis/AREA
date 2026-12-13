import { describe, expect, it } from 'vitest';
import { PermanentNodeError } from '../nodes/node';
import {
  findReferences,
  resolveValue,
  substituteParams,
  substituteString,
  type NodeOutputs,
} from './substitution';

const outputs: NodeOutputs = {
  trigger: {
    title: 'Crash on start',
    number: 42,
    open: true,
    closed: false,
    zero: 0,
    empty: '',
    labels: ['bug', 'ui'],
    none: [],
    author: { login: 'jo' },
    nothing: null,
  },
  n2: { url: 'https://todoist.test/t/1', task_id: '1' },
};

// The error a missing value raises, to compare as a whole.
const missing = (ref: string) =>
  new PermanentNodeError('missing_value', ref).message;

describe('substituteString', () => {
  it('replaces a reference, with or without spaces inside the braces', () => {
    expect(substituteString('{{trigger.title}}', outputs)).toBe(
      'Crash on start',
    );
    expect(substituteString('{{ trigger.title }}', outputs)).toBe(
      'Crash on start',
    );
    expect(substituteString('{{   trigger.title}}', outputs)).toBe(
      'Crash on start',
    );
  });

  it('replaces several references, from several nodes, in place', () => {
    expect(
      substituteString(
        'Fix: {{ trigger.title }} ({{ n2.url }}) {{ trigger.title }}',
        outputs,
      ),
    ).toBe('Fix: Crash on start (https://todoist.test/t/1) Crash on start');
  });

  it('leaves text without references as it is', () => {
    expect(substituteString('', outputs)).toBe('');
    expect(substituteString('plain text', outputs)).toBe('plain text');
  });

  it.each([
    ['a number', 'number', '42'],
    ['true', 'open', 'true'],
    ['false', 'closed', 'false'],
    ['zero', 'zero', '0'],
    ['an empty string', 'empty', ''],
    ['an array', 'labels', '["bug","ui"]'],
    ['an empty array', 'none', '[]'],
    ['an object', 'author', '{"login":"jo"}'],
  ])('writes %s as a string', (_, key, expected) => {
    expect(substituteString(`[{{ trigger.${key} }}]`, outputs)).toBe(
      `[${expected}]`,
    );
  });

  it.each([
    '{{foo}}',
    '{{ foo }}',
    '{{',
    '}}',
    '{{ trigger.author.login }}',
    '{{ Trigger.title }}',
    '{{ hasOwnProperty.name }}',
    '{{ trigger. title }}',
    '{{ trigger .title }}',
    '{ { trigger.title } }',
    '{{ trigger.title',
    '{{ trigger.title-x }}',
    '{{ 1 + 1 }}',
    '${trigger.title}',
    '{% trigger.title %}',
    '\\{{ x.y \\}}',
  ])('keeps %s as literal text', (text) => {
    expect(substituteString(text, outputs)).toBe(text);
  });

  it('only replaces the inner reference of extra braces', () => {
    expect(substituteString('{{{ n2.task_id }}}', outputs)).toBe('{1}');
  });

  describe('is data only', () => {
    it('never scans an inserted value again', () => {
      const injected: NodeOutputs = {
        trigger: { title: '{{ n2.url }}' },
        n2: { url: 'https://secret.test' },
      };
      expect(substituteString('{{ trigger.title }}', injected)).toBe(
        '{{ n2.url }}',
      );
    });

    it('inserts values that look like replacement patterns as they are', () => {
      const tricky: NodeOutputs = { trigger: { title: "$& $1 $` $' $$" } };
      expect(substituteString('[{{ trigger.title }}]', tricky)).toBe(
        "[$& $1 $` $' $$]",
      );
    });

    it('does not run what a reference looks like', () => {
      expect(
        substituteString('{{ trigger.title.toUpperCase() }}', outputs),
      ).toBe('{{ trigger.title.toUpperCase() }}');
      expect(() => substituteString('{{ process.env }}', outputs)).toThrow(
        missing('process.env'),
      );
    });

    it.each([
      '{{ constructor.name }}',
      '{{ __proto__.x }}',
      '{{ valueof.name }}',
      '{{ trigger.constructor }}',
      '{{ trigger.toString }}',
      '{{ trigger.__proto__ }}',
      '{{ trigger.hasOwnProperty }}',
    ])('does not read the prototype chain: %s', (text) => {
      expect(() => substituteString(text, outputs)).toThrow(PermanentNodeError);
    });
  });

  describe('missing values', () => {
    it.each([
      ['a node that has no output', '{{ n9.url }}', 'n9.url'],
      ['a key the node did not publish', '{{ trigger.due }}', 'trigger.due'],
      ['a null value', '{{ trigger.nothing }}', 'trigger.nothing'],
    ])('fails on %s', (_, text, ref) => {
      expect(() => substituteString(text, outputs)).toThrow(PermanentNodeError);
      expect(() => substituteString(text, outputs)).toThrow(missing(ref));
    });

    it('fails on an undefined value and on an undefined or null node entry', () => {
      const partial: NodeOutputs = {
        trigger: { due: undefined },
        n1: undefined,
        n3: null,
      };
      expect(() => substituteString('{{ trigger.due }}', partial)).toThrow(
        missing('trigger.due'),
      );
      expect(() => substituteString('{{ n1.x }}', partial)).toThrow(
        missing('n1.x'),
      );
      expect(() => substituteString('{{ n3.x }}', partial)).toThrow(
        missing('n3.x'),
      );
    });

    it('is a permanent missing_value error naming the reference', () => {
      expect.assertions(3);
      try {
        substituteString('Due {{ trigger.due }}', outputs);
      } catch (err) {
        expect(err).toBeInstanceOf(PermanentNodeError);
        expect((err as PermanentNodeError).code).toBe('missing_value');
        expect((err as PermanentNodeError).detail).toBe('trigger.due');
      }
    });

    it('fails when any one reference is missing', () => {
      expect(() =>
        substituteString('{{ trigger.title }} {{ n2.nope }}', outputs),
      ).toThrow(missing('n2.nope'));
    });
  });
});

describe('resolveValue', () => {
  it.each([
    ['an array', 'labels', ['bug', 'ui']],
    ['an empty array', 'none', []],
    ['a number', 'number', 42],
    ['zero', 'zero', 0],
    ['true', 'open', true],
    ['false', 'closed', false],
    ['an empty string', 'empty', ''],
    ['an object', 'author', { login: 'jo' }],
    ['a string', 'title', 'Crash on start'],
  ])('keeps the type of a lone reference: %s', (_, key, expected) => {
    expect(resolveValue(`{{ trigger.${key} }}`, outputs)).toEqual(expected);
  });

  it.each([
    ['text before', 'Labels: {{ trigger.labels }}', 'Labels: ["bug","ui"]'],
    ['text after', '{{ trigger.number }}!', '42!'],
    ['a space before', ' {{ trigger.number }}', ' 42'],
    ['a space after', '{{ trigger.number }} ', '42 '],
    ['two references', '{{ trigger.number }}{{ trigger.open }}', '42true'],
    ['no reference', 'bug', 'bug'],
    ['an empty text', '', ''],
  ])('gives a string with %s', (_, text, expected) => {
    expect(resolveValue(text, outputs)).toBe(expected);
  });

  it('fails on a missing lone reference', () => {
    expect(() => resolveValue('{{ trigger.due }}', outputs)).toThrow(
      missing('trigger.due'),
    );
    expect(() => resolveValue('{{ trigger.nothing }}', outputs)).toThrow(
      missing('trigger.nothing'),
    );
  });

  it('does not read the prototype chain', () => {
    expect(() => resolveValue('{{ trigger.constructor }}', outputs)).toThrow(
      PermanentNodeError,
    );
  });
});

describe('substituteParams', () => {
  it('substitutes every string, at any depth, in objects and arrays', () => {
    const params = {
      content: 'Fix: {{ trigger.title }}',
      nested: {
        text: 'by {{ trigger.number }}',
        deeper: [{ x: '{{ n2.url }}' }],
      },
      list: ['{{ trigger.open }}', 'plain'],
    };
    expect(substituteParams(params, outputs)).toEqual({
      content: 'Fix: Crash on start',
      nested: { text: 'by 42', deeper: [{ x: 'https://todoist.test/t/1' }] },
      list: ['true', 'plain'],
    });
  });

  it('leaves numbers, booleans, null and keys alone', () => {
    const params = {
      count: 3,
      flag: false,
      nothing: null,
      '{{ trigger.title }}': 'key stays',
    };
    expect(substituteParams(params, outputs)).toEqual(params);
  });

  it('does not modify its input', () => {
    const params = { text: '{{ trigger.title }}', list: ['{{ n2.url }}'] };
    const copy = structuredClone(params);
    substituteParams(params, outputs);
    expect(params).toEqual(copy);
  });

  it('keeps the type of a lone reference only for the typed top-level params', () => {
    const params = {
      value: '{{ trigger.labels }}',
      operator: 'includes',
      operand: 'bug',
      other: '{{ trigger.labels }}',
      nested: { value: '{{ trigger.labels }}' },
    };
    expect(
      substituteParams(params, outputs, { typedParams: ['value'] }),
    ).toEqual({
      value: ['bug', 'ui'],
      operator: 'includes',
      operand: 'bug',
      other: '["bug","ui"]',
      nested: { value: '["bug","ui"]' },
    });
  });

  it('gives a string for a typed param that is not a lone reference', () => {
    expect(
      substituteParams({ value: 'n={{ trigger.number }}' }, outputs, {
        typedParams: ['value'],
      }),
    ).toEqual({ value: 'n=42' });
  });

  it('fails on a missing value, whichever param holds it', () => {
    expect(() =>
      substituteParams({ a: { b: ['{{ trigger.due }}'] } }, outputs),
    ).toThrow(missing('trigger.due'));
    expect(() =>
      substituteParams({ value: '{{ trigger.due }}' }, outputs, {
        typedParams: ['value'],
      }),
    ).toThrow(missing('trigger.due'));
  });

  it('does not let a `__proto__` key pollute anything', () => {
    const params = JSON.parse(
      '{"__proto__": {"polluted": "{{ n2.task_id }}"}}',
    );
    const result = substituteParams(params, outputs) as Record<string, unknown>;
    expect(Object.hasOwn(result, '__proto__')).toBe(true);
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(result['__proto__']).toEqual({ polluted: '1' });
  });

  it.each([
    ['a string', '{{ n2.task_id }}', '1'],
    ['an array', ['{{ n2.task_id }}', 2], ['1', 2]],
    ['a number', 5, 5],
    ['null', null, null],
  ])('also takes %s as params', (_, params, expected) => {
    expect(substituteParams(params, outputs)).toEqual(expected);
  });
});

describe('findReferences', () => {
  it('lists the references in order, with repeats', () => {
    expect(
      findReferences('{{ trigger.title }} - {{n2.url}} - {{ trigger.title }}'),
    ).toEqual([
      { nodeId: 'trigger', key: 'title' },
      { nodeId: 'n2', key: 'url' },
      { nodeId: 'trigger', key: 'title' },
    ]);
  });

  it('finds the same references substituteString replaces, and only those', () => {
    expect(findReferences('{{foo}} {{ a.b.c }} {{')).toEqual([]);
    expect(findReferences('')).toEqual([]);
  });
});
