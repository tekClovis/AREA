import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type SessionModule = typeof import('./session.ts');

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

// jsdom has no Locks API: each test decides whether the tab has one.
function setLocks(value: unknown): void {
  Object.defineProperty(navigator, 'locks', { value, configurable: true });
}

describe('session', () => {
  let s: SessionModule;
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(async () => {
    vi.resetModules();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    setLocks(undefined);
    s = await import('./session.ts');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setLocks(undefined);
  });

  it('starts loading with no token', () => {
    expect(s.getSession()).toEqual({ status: 'loading', accessToken: null });
    expect(s.clientHeaders()).toEqual({ 'X-Area-Client': 'web' });
  });

  it('forgets the cached data on sign-out, not on sign-in', async () => {
    const { queryClient } = await import('../../query-client.ts');
    queryClient.setQueryData(['me'], { email: 'jo@example.com' });
    s.setAccessToken('a1');
    expect(queryClient.getQueryData(['me'])).toBeDefined();
    s.setAccessToken(null);
    expect(queryClient.getQueryData(['me'])).toBeUndefined();
  });

  it('signs in with the token a 200 returns', async () => {
    fetchMock.mockResolvedValue(json(200, { accessToken: 'a1' }));
    await expect(s.refreshSession()).resolves.toBe('a1');
    expect(s.getSession()).toEqual({ status: 'signed-in', accessToken: 'a1' });
    expect(s.clientHeaders()).toEqual({
      'X-Area-Client': 'web',
      Authorization: 'Bearer a1',
    });
  });

  it('posts to /api/auth/refresh with no body', async () => {
    fetchMock.mockResolvedValue(json(200, { accessToken: 'a1' }));
    await s.refreshSession();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/auth/refresh');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBeUndefined();
  });

  it('signs out on 401', async () => {
    fetchMock.mockResolvedValue(json(401, { type: '/errors/invalid-token' }));
    await expect(s.refreshSession()).resolves.toBeNull();
    expect(s.getSession()).toEqual({ status: 'signed-out', accessToken: null });
  });

  it('signs out and rethrows on 403', async () => {
    fetchMock.mockResolvedValue(
      json(403, { type: '/errors/forbidden-origin' }),
    );
    await expect(s.refreshSession()).rejects.toMatchObject({ status: 403 });
    expect(s.getSession().status).toBe('signed-out');
  });

  it('signs out and rethrows on a network error', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(s.refreshSession()).rejects.toThrow('Failed to fetch');
    expect(s.getSession().status).toBe('signed-out');
  });

  it('makes one request for concurrent calls in a tab', async () => {
    fetchMock.mockResolvedValue(json(200, { accessToken: 'a1' }));
    const both = await Promise.all([s.refreshSession(), s.refreshSession()]);
    expect(both).toEqual(['a1', 'a1']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('makes a new request once the previous one settled', async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, { accessToken: 'a1' }))
      .mockResolvedValueOnce(json(200, { accessToken: 'a2' }));
    await s.refreshSession();
    await expect(s.refreshSession()).resolves.toBe('a2');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('runs the request inside the "refresh" lock', async () => {
    const order: string[] = [];
    setLocks({
      request: vi.fn(async (name: string, cb: () => Promise<unknown>) => {
        order.push(`lock:${name}`);
        return cb();
      }),
    });
    fetchMock.mockImplementation(async () => {
      order.push('fetch');
      return json(200, { accessToken: 'a1' });
    });
    await s.refreshSession();
    expect(order).toEqual(['lock:refresh', 'fetch']);
  });

  it('works without navigator.locks', async () => {
    fetchMock.mockResolvedValue(json(200, { accessToken: 'a1' }));
    await expect(s.refreshSession()).resolves.toBe('a1');
  });

  it('notifies subscribers and signs out on setAccessToken(null)', () => {
    const listener = vi.fn();
    const off = s.subscribe(listener);
    s.setAccessToken('a1');
    s.setAccessToken(null);
    expect(s.getSession()).toEqual({ status: 'signed-out', accessToken: null });
    off();
    s.setAccessToken('a3');
    expect(listener).toHaveBeenCalledTimes(2);
    expect(s.getSession()).toEqual({ status: 'signed-in', accessToken: 'a3' });
  });
});
