import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { apiFetch, setBaseUrl, type ErrorType } from './fetcher.ts';

const realFetch = globalThis.fetch;

function stubFetch(
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
): void {
  globalThis.fetch = ((input: string, init?: RequestInit) =>
    Promise.resolve(handler(input, init))) as typeof fetch;
}

const json = (body: string, status: number): Response =>
  new Response(body, {
    status,
    headers: { 'content-type': 'application/json' },
  });

describe('apiFetch', () => {
  afterEach(() => {
    globalThis.fetch = realFetch;
    setBaseUrl('');
  });

  it('joins the base URL without a double slash', async () => {
    let seen = '';
    stubFetch((url) => {
      seen = url;
      return json('{}', 200);
    });
    setBaseUrl('http://h/');
    await apiFetch('/api/x', {});
    assert.equal(seen, 'http://h/api/x');
  });

  it('resolves data, status and headers on 2xx', async () => {
    stubFetch(() => json('{"a":1}', 200));
    const res = await apiFetch<{
      data: unknown;
      status: number;
      headers: Headers;
    }>('/x', {});
    assert.deepEqual(res.data, { a: 1 });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/json');
  });

  it('resolves undefined data on 204', async () => {
    stubFetch(() => new Response(null, { status: 204 }));
    const res = await apiFetch<{ data: unknown; status: number }>('/x', {});
    assert.equal(res.data, undefined);
    assert.equal(res.status, 204);
  });

  it('throws the problem body on 4xx', async () => {
    stubFetch(() => json('{"type":"/errors/email-taken","status":409}', 409));
    await assert.rejects(
      apiFetch('/x', {}),
      (err: ErrorType<{ type: string }>) => {
        assert.equal(err.status, 409);
        assert.equal(err.info.type, '/errors/email-taken');
        return true;
      },
    );
  });

  it('throws with the raw text when the error body is not JSON', async () => {
    stubFetch(
      () =>
        new Response('<html>bad gateway</html>', {
          status: 502,
          headers: { 'content-type': 'text/html' },
        }),
    );
    await assert.rejects(apiFetch('/x', {}), (err: ErrorType<string>) => {
      assert.equal(err.status, 502);
      assert.equal(err.info, '<html>bad gateway</html>');
      return true;
    });
  });

  it('throws with the raw text when a JSON error body is malformed', async () => {
    stubFetch(
      () =>
        new Response('{"type":', {
          status: 500,
          headers: { 'content-type': 'application/problem+json' },
        }),
    );
    await assert.rejects(apiFetch('/x', {}), (err: ErrorType<string>) => {
      assert.equal(err.status, 500);
      assert.equal(err.info, '{"type":');
      return true;
    });
  });

  it('rejects on a malformed JSON success body', async () => {
    stubFetch(() => json('{', 200));
    await assert.rejects(apiFetch('/x', {}), SyntaxError);
  });

  it('forwards method, headers and body to fetch', async () => {
    let seen: RequestInit | undefined;
    stubFetch((_url, init) => {
      seen = init;
      return json('{}', 200);
    });
    const init = {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"a":1}',
    };
    await apiFetch('/x', init);
    assert.equal(seen, init);
  });

  it('propagates a network failure', async () => {
    const failure = new TypeError('fetch failed');
    globalThis.fetch = (() => Promise.reject(failure)) as typeof fetch;
    await assert.rejects(apiFetch('/x', {}), (err) => err === failure);
  });
});
