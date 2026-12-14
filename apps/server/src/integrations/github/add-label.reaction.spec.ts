import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkPublished, PermanentNodeError } from '../../nodes/node';
import { NodeRegistry } from '../../nodes/node-registry';
import {
  githubAddLabelParamsSchema,
  githubAddLabelReaction as reaction,
} from './add-label.reaction';
import { github } from './github.provider';

const params = { repo: 'tekClovis/AREA', number: '12', label: 'bug' };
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
const labelled = (...names: string[]) =>
  new Response(JSON.stringify(names.map((name) => ({ id: 1, name }))), {
    status: 200,
  });
const status = (code: number, headers: Record<string, string> = {}) =>
  new Response('{}', { status: code, headers });

describe('github.add_label', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    calls.length = 0;
  });

  it('is a reaction registered on the github provider', () => {
    expect(new NodeRegistry([github]).get('github.add_label')).toBe(reaction);
    expect(reaction.kind).toBe('reaction');
    expect(reaction.publishes).toEqual(['labels']);
  });

  describe('params', () => {
    const parse = (change: object) =>
      githubAddLabelParamsSchema.safeParse({ ...params, ...change }).success;

    it('accepts a repository, an issue number and a label', () => {
      expect(parse({})).toBe(true);
    });

    it('accepts a `{{ }}` reference as the number, to be checked at run', () => {
      expect(parse({ number: '{{ trigger.number }}' })).toBe(true);
    });

    it.each(['../user', 'a/b?x=1'])('refuses the repo %j', (repo) => {
      expect(parse({ repo })).toBe(false);
    });

    it.each(['', '   ', '\n\t'])('refuses the blank label %j', (label) => {
      expect(parse({ label })).toBe(false);
    });

    it('allows a label up to 50 characters, not more', () => {
      expect(parse({ label: 'x'.repeat(50) })).toBe(true);
      expect(parse({ label: 'x'.repeat(51) })).toBe(false);
    });
  });

  describe('run', () => {
    it('adds the label and publishes every label of the issue', async () => {
      answer(labelled('triage', 'bug'));
      const output = await reaction.run(params, ctx());

      expect(output).toEqual({ labels: ['triage', 'bug'] });
      expect(() => checkPublished(reaction, output)).not.toThrow();
      expect(calls).toHaveLength(1);
      const [call] = calls;
      expect(call?.url).toBe(
        'https://api.github.com/repos/tekClovis/AREA/issues/12/labels',
      );
      expect(call?.init.method).toBe('POST');
      expect(call?.headers.get('authorization')).toBe('Bearer gho_test');
      expect(JSON.parse(call?.init.body as string)).toEqual({
        labels: ['bug'],
      });
    });

    it.each(['0', '012', ' 12', '1/../../user'])(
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
      ['no push access', status(403)],
      ['a refused label', status(422)],
    ])('fails for good on %s', async (_, res) => {
      answer(res);
      const err = await reaction.run(params, ctx()).catch((e) => e);
      expect(err).toBeInstanceOf(PermanentNodeError);
      expect(err.code).toBe('provider_error');
    });

    it.each([
      ['too many requests', status(429)],
      ['a server error', status(502)],
    ])('lets pg-boss retry %s', async (_, res) => {
      answer(res);
      const err = await reaction.run(params, ctx()).catch((e) => e);
      expect(err).toBeInstanceOf(Error);
      expect(err).not.toBeInstanceOf(PermanentNodeError);
    });

    it('does not retry a timeout', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
          throw new DOMException('timed out', 'TimeoutError');
        }),
      );
      await expect(reaction.run(params, ctx())).rejects.toMatchObject({
        code: 'timeout',
      });
    });

    it.each([
      ['a body that is not JSON', new Response('<html>', { status: 200 })],
      ['no list', new Response('{"name":"bug"}', { status: 200 })],
      ['a label without a name', new Response('[{"id":1}]', { status: 200 })],
    ])(
      'does not retry after %s: the label is already added',
      async (_, res) => {
        answer(res);
        const err = await reaction.run(params, ctx()).catch((e) => e);
        expect(err).toBeInstanceOf(PermanentNodeError);
        expect(err.code).toBe('provider_error');
      },
    );
  });
});
