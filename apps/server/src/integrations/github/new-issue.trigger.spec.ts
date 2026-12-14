import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkPublished, PermanentNodeError } from '../../nodes/node';
import { NodeRegistry } from '../../nodes/node-registry';
import { github } from './github.provider';
import {
  githubNewIssueParamsSchema,
  githubNewIssueTrigger as trigger,
} from './new-issue.trigger';

const API = 'https://api.github.com';
const params = { repo: 'tekClovis/AREA' };
const cursor = {
  since: '2026-12-13T12:00:00.000Z',
  baselineAt: '2026-12-13T12:00:00.000Z',
};
const ctx = (accessToken: string | null = 'gho_test') => ({
  connection: accessToken ? { accessToken, externalAccountId: null } : null,
  signal: AbortSignal.timeout(5000),
});

const calls: { url: string; headers: Headers }[] = [];
// Answers each fetch with the next response, recording what was asked.
const answer = (...responses: Response[]) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: URL, init: RequestInit) => {
      calls.push({ url: String(url), headers: new Headers(init.headers) });
      const res = responses.shift();
      if (!res) throw new Error('unexpected fetch');
      return res;
    }),
  );
const json = (body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers });
const status = (code: number, headers: Record<string, string> = {}) =>
  new Response(code === 304 ? null : '{}', { status: code, headers });

// `number` (the repo's "#n") differs from `id` (GitHub-wide) on purpose.
const issue = (id: number, created: string, extra: object = {}) => ({
  id,
  number: id + 100,
  title: `Issue ${id}`,
  html_url: `https://github.com/tekClovis/AREA/issues/${id}`,
  created_at: created,
  updated_at: created,
  user: { login: 'alice' },
  labels: [],
  ...extra,
});

describe('github.new_issue', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    calls.length = 0;
  });

  it('is registered on the github provider', () => {
    expect(new NodeRegistry([github]).get('github.new_issue')).toBe(trigger);
  });

  it.each(['tekClovis/AREA', 'a-b/c.d_e', 'o/.github'])(
    'accepts the repo %j',
    (repo) => {
      expect(githubNewIssueParamsSchema.safeParse({ repo }).success).toBe(true);
    },
  );

  it.each([
    'invalid',
    '../user',
    '../..',
    'a/..',
    'a/.',
    'a/b?state=open',
    'a/b#x',
    'a/%2e%2e',
    'a b/c',
    'a/b/c',
  ])('refuses the repo %j, which would change the request', (repo) => {
    expect(githubNewIssueParamsSchema.safeParse({ repo }).success).toBe(false);
  });

  it('takes a baseline at GitHub time on a null or broken cursor, firing nothing', async () => {
    for (const raw of [null, { since: 'yesterday' }]) {
      answer(
        json([issue(1, '2026-12-13T11:00:00Z')], {
          Date: 'Sun, 13 Dec 2026 12:00:00 GMT',
        }),
      );
      await expect(trigger.poll(params, raw, ctx())).resolves.toEqual({
        cursor,
        events: [],
      });
    }
    expect(calls[0]?.url).toBe(`${API}/repos/tekClovis/AREA/issues?per_page=1`);
    expect(calls[0]?.headers.get('authorization')).toBe('Bearer gho_test');
  });

  it('re-reads a minute before `since` and keeps the cursor on a 304', async () => {
    answer(status(304));
    const etagged = { ...cursor, etag: '"e1"' };

    await expect(trigger.poll(params, etagged, ctx())).resolves.toEqual({
      cursor: etagged,
      events: [],
    });
    expect(calls[0]?.headers.get('if-none-match')).toBe('"e1"');
    expect(new URL(calls[0]?.url ?? '').searchParams.get('since')).toBe(
      '2026-12-13T11:59:00.000Z',
    );
  });

  it('fires issues created from the baseline on, oldest first, skipping pull requests', async () => {
    answer(
      json(
        [
          issue(4, '2026-12-13T12:05:00Z', { pull_request: {} }),
          issue(3, '2026-12-13T12:02:00Z', {
            user: null,
            labels: ['plain'],
          }),
          issue(2, '2026-12-13T12:00:00Z', {
            labels: [{ name: 'bug' }, { name: 'ui' }],
          }),
          issue(1, '2026-12-13T10:00:00Z', {
            updated_at: '2026-12-13T12:03:00Z',
          }),
        ],
        { ETag: '"e2"' },
      ),
    );

    const res = await trigger.poll(params, cursor, ctx());

    expect(res.events).toEqual([
      {
        externalId: '2',
        payload: {
          title: 'Issue 2',
          number: 102,
          labels: ['bug', 'ui'],
          url: 'https://github.com/tekClovis/AREA/issues/2',
          author: 'alice',
        },
      },
      {
        externalId: '3',
        payload: {
          title: 'Issue 3',
          number: 103,
          labels: ['plain'],
          url: 'https://github.com/tekClovis/AREA/issues/3',
          author: '',
        },
      },
    ]);
    for (const event of res.events)
      expect(() => checkPublished(trigger, event.payload)).not.toThrow();
    expect(res.cursor).toEqual({
      since: '2026-12-13T12:05:00.000Z',
      baselineAt: cursor.baselineAt,
      etag: '"e2"',
    });
  });

  it('follows the next pages', async () => {
    const next = `${API}/repositories/1/issues?page=2`;
    answer(
      json([issue(2, '2026-12-13T12:02:00Z')], {
        Link: `<${next}>; rel="next", <${API}/x?page=9>; rel="last"`,
      }),
      json([issue(1, '2026-12-13T12:01:00Z')]),
    );

    const res = await trigger.poll(params, cursor, ctx());

    expect(res.events.map((e) => e.externalId)).toEqual(['1', '2']);
    expect(calls[1]?.url).toBe(next);
  });

  it('never sends the token to a next page off the API', async () => {
    answer(json([], { Link: '<https://evil.test/steal>; rel="next"' }));

    await expect(trigger.poll(params, cursor, ctx())).rejects.toMatchObject({
      code: 'provider_error',
    });
    expect(calls).toHaveLength(1);
  });

  it('needs a reconnect without a token or on a 401', async () => {
    await expect(trigger.poll(params, null, ctx(null))).rejects.toMatchObject({
      code: 'needs_reauth',
    });
    expect(calls).toHaveLength(0);

    answer(status(401));
    await expect(trigger.poll(params, null, ctx())).rejects.toMatchObject({
      code: 'needs_reauth',
    });
  });

  it.each([
    ['a missing repo', status(404)],
    ['a moved repo', status(301, { Location: `${API}/repositories/2` })],
  ])('fails for good on %s', async (_, res) => {
    answer(res);
    await expect(trigger.poll(params, cursor, ctx())).rejects.toMatchObject({
      code: 'provider_error',
    });
  });

  it.each([
    ['a rate limit', status(403, { 'x-ratelimit-remaining': '0' })],
    ['a server error', status(500)],
    ['an answer of the wrong shape', json([{ id: 'x' }])],
  ])('lets pg-boss retry %s', async (_, res) => {
    answer(res);
    const err = await trigger.poll(params, cursor, ctx()).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(PermanentNodeError);
  });

  it.each([
    ['a timeout', new DOMException('timed out', 'TimeoutError')],
    ['a network error', new TypeError('fetch failed')],
  ])('lets pg-boss retry %s: a poll only reads', async (_, thrown) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw thrown;
      }),
    );
    const err = await trigger.poll(params, cursor, ctx()).catch((e) => e);
    expect(err).toBe(thrown);
  });
});
