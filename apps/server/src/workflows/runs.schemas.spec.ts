import { describe, expect, it } from 'vitest';
import { encodeRunCursor, ListRunsQueryDto } from './runs.schemas';

const parse = (query: Record<string, unknown>) =>
  ListRunsQueryDto.schema.safeParse(query);

const base64url = (text: string) => Buffer.from(text).toString('base64url');

describe('ListRunsQueryDto', () => {
  it('defaults limit to 20 without a cursor', () => {
    const result = parse({});
    expect(result.success).toBe(true);
    expect(result.data).toEqual({ limit: 20 });
  });

  it('accepts limit 100', () => {
    expect(parse({ limit: '100' }).data).toEqual({ limit: 100 });
  });

  it.each(['0', '101', 'abc', '1.5'])('rejects limit %s', (limit) => {
    expect(parse({ limit }).success).toBe(false);
  });

  it('decodes a cursor it encoded', () => {
    const id = '0b9c1f3e-6a8d-4c2b-9e4f-1a2b3c4d5e6f';
    // Microseconds, as Postgres stores them: a Date would drop them.
    const createdAt = '2026-01-01T00:00:00.123456Z';
    const result = parse({ cursor: encodeRunCursor(createdAt, id) });
    expect(result.success).toBe(true);
    expect(result.data?.cursor).toEqual({ createdAt, id });
  });

  it.each([
    ['not base64url', 'not base64!'],
    ['no separator', base64url('2026-01-01T00:00:00.000Z')],
    ['bad datetime', base64url('x|0b9c1f3e-6a8d-4c2b-9e4f-1a2b3c4d5e6f')],
    ['bad uuid', base64url('2026-01-01T00:00:00.000Z|nope')],
    // Valid ISO, but out of Postgres' range: would be a 500, not a 400.
    [
      'year 0000',
      base64url('0000-01-01T00:00:00Z|0b9c1f3e-6a8d-4c2b-9e4f-1a2b3c4d5e6f'),
    ],
  ])('rejects a cursor with %s', (_, cursor) => {
    expect(parse({ cursor }).success).toBe(false);
  });
});
