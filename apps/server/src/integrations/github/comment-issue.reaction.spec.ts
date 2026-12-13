import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkPublished, PermanentNodeError } from '../../nodes/node';
import { NodeRegistry } from '../../nodes/node-registry';
import {
  githubCommentIssueParamsSchema,
  githubCommentIssueReaction as reaction,
} from './comment-issue.reaction';
import { github } from './github.provider';

const params = { repo: 'tekClovis/AREA', number: '12', body: 'Fixed in #13' };
const ctx = (accessToken: string | null = 'gho_test') => ({
  connection: accessToken ? { accessToken, externalAccountId: null } : null,
  signal: AbortSignal.timeout(5000),
});

const calls: { url: string; init: RequestInit; headers: Headers }[] = [];
// Answers each fetch with the next response, recording what was asked.
const answer = (...responses: Response[]) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: URL, init: RequestInit) => {
      calls.push({
        url: String(url),
        init,
        headers: new Headers(init.headers),
      });
      const res = responses.shift();
      if (!res) throw new Error('unexpected fetch');
      return res;
    }),
  );
const created = (id: number | string = 987) =>
  new Response(
    JSON.stringify({
      id,
      html_url: `https://github.com/tekClovis/AREA/issues/12#issuecomment-${id}`,
    }),
    { status: 201 },
  );
const status = (code: number, headers: Record<string, string> = {}) =>
  new Response('{}', { status: code, headers });

describe('github.comment_issue', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    calls.length = 0;
  });

  it('is a reaction registered on the github provider', () => {
    expect(new NodeRegistry([github]).get('github.comment_issue')).toBe(
      reaction,
    );
    expect(reaction.kind).toBe('reaction');
    expect(reaction.publishes).toEqual(['comment_id', 'url']);
  });

  describe('params', () => {
    it('accepts a repository, an issue number and a body', () => {
      expect(githubCommentIssueParamsSchema.safeParse(params).success).toBe(
        true,
      );
    });

    it.each(['invalid', '../user', 'a/..', 'a/b?x=1', 'a/b/c'])(
      'refuses the repo %j, which would change the request',
      (repo) => {
        expect(
          githubCommentIssueParamsSchema.safeParse({ ...params, repo }).success,
        ).toBe(false);
      },
    );

    it('accepts a `{{ }}` reference as the number, to be checked at run', () => {
      expect(
        githubCommentIssueParamsSchema.safeParse({
          ...params,
          number: '{{ trigger.number }}',
        }).success,
      ).toBe(true);
    });

    it.each(['', 12, null])('refuses the number %j', (number) => {
      expect(
        githubCommentIssueParamsSchema.safeParse({ ...params, number }).success,
      ).toBe(false);
    });

    it.each(['', '   ', '\n\t'])('refuses the blank body %j', (body) => {
      expect(
        githubCommentIssueParamsSchema.safeParse({ ...params, body }).success,
      ).toBe(false);
    });

    it('allows a body up to 65,536 characters, not more', () => {
      const parse = (body: string) =>
        githubCommentIssueParamsSchema.safeParse({ ...params, body }).success;
      expect(parse('x'.repeat(65_536))).toBe(true);
      expect(parse('x'.repeat(65_537))).toBe(false);
    });
  });

  describe('run', () => {
    it('posts the comment and publishes its id and url', async () => {
      answer(created(987));
      const output = await reaction.run(params, ctx());

      expect(output).toEqual({
        comment_id: '987',
        url: 'https://github.com/tekClovis/AREA/issues/12#issuecomment-987',
      });
      expect(() => checkPublished(reaction, output)).not.toThrow();
      expect(calls).toHaveLength(1);
      const [call] = calls;
      expect(call?.url).toBe(
        'https://api.github.com/repos/tekClovis/AREA/issues/12/comments',
      );
      expect(call?.init.method).toBe('POST');
      expect(call?.headers.get('authorization')).toBe('Bearer gho_test');
      expect(call?.headers.get('content-type')).toBe('application/json');
      expect(call?.headers.get('accept')).toBe('application/vnd.github+json');
      expect(JSON.parse(call?.init.body as string)).toEqual({
        body: 'Fixed in #13',
      });
    });

    it('sends the body as it is: markdown, unicode, even a leftover `{{ }}`', async () => {
      const body = '**Done** ✅\n\n- [x] fix\n`{{ n2.url }}` @alice';
      answer(created());
      await reaction.run({ ...params, body }, ctx());
      expect(JSON.parse(calls[0]?.init.body as string)).toEqual({ body });
    });

    it('publishes the id as text, even when GitHub sends a number', async () => {
      answer(created(4_000_000_001));
      await expect(reaction.run(params, ctx())).resolves.toMatchObject({
        comment_id: '4000000001',
      });
    });

    it.each(['0', '-1', '1.5', '012', ' 12', '1/../../user', '12345678901'])(
      'fails for good on the number %j, and sends nothing',
      async (number) => {
        const err = await reaction
          .run({ ...params, number }, ctx())
          .catch((e) => e);
        expect(err).toBeInstanceOf(PermanentNodeError);
        expect(err.code).toBe('invalid_params');
        expect(calls).toHaveLength(0);
      },
    );

    it('needs a reconnect without a token, and sends nothing', async () => {
      await expect(reaction.run(params, ctx(null))).rejects.toMatchObject({
        code: 'needs_reauth',
      });
      expect(calls).toHaveLength(0);
    });

    it('needs a reconnect on a 401', async () => {
      answer(status(401));
      await expect(reaction.run(params, ctx())).rejects.toMatchObject({
        code: 'needs_reauth',
      });
    });

    it.each([
      ['a missing issue or repo', status(404)],
      ['issues turned off', status(410)],
      ['a locked conversation', status(403)],
      ['a refused comment', status(422)],
      ['a moved repo', status(301, { Location: 'https://api.github.com/x' })],
    ])('fails for good on %s', async (_, res) => {
      answer(res);
      const err = await reaction.run(params, ctx()).catch((e) => e);
      expect(err).toBeInstanceOf(PermanentNodeError);
      expect(err.code).toBe('provider_error');
      expect(calls).toHaveLength(1);
    });

    it.each([
      ['a rate limit', status(403, { 'x-ratelimit-remaining': '0' })],
      ['a secondary rate limit', status(403, { 'retry-after': '60' })],
      ['too many requests', status(429)],
      ['a server error', status(502)],
    ])('lets pg-boss retry %s', async (_, res) => {
      answer(res);
      const err = await reaction.run(params, ctx()).catch((e) => e);
      expect(err).toBeInstanceOf(Error);
      expect(err).not.toBeInstanceOf(PermanentNodeError);
    });

    it.each([
      ['a timeout', new DOMException('timed out', 'TimeoutError'), 'timeout'],
      ['a network error', new TypeError('fetch failed'), 'provider_error'],
    ])(
      'does not retry %s: the comment may be posted',
      async (_, thrown, code) => {
        vi.stubGlobal(
          'fetch',
          vi.fn(async () => {
            throw thrown;
          }),
        );
        const err = await reaction.run(params, ctx()).catch((e) => e);
        expect(err).toBeInstanceOf(PermanentNodeError);
        expect(err.code).toBe(code);
      },
    );

    it.each([
      ['a body that is not JSON', new Response('<html>', { status: 201 })],
      ['no comment id', new Response('{"html_url":"u"}', { status: 201 })],
      [
        'an id that is not a number',
        new Response('{"id":"x","html_url":"u"}', { status: 201 }),
      ],
      ['no url', new Response('{"id":1}', { status: 201 })],
    ])(
      'does not retry after %s: the comment is already posted',
      async (_, res) => {
        answer(res);
        const err = await reaction.run(params, ctx()).catch((e) => e);
        expect(err).toBeInstanceOf(PermanentNodeError);
        expect(err.code).toBe('provider_error');
        expect(calls).toHaveLength(1);
      },
    );
  });
});
