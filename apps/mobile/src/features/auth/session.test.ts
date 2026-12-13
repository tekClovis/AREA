import {
  apiFetch,
  setBaseUrl,
  setHeaders,
  setUnauthorizedHandler,
} from '@area/shared';
import * as SecureStore from 'expo-secure-store';
import { queryClient } from '../../query-client.ts';
import {
  json,
  problem,
  session as sessionBody,
  sent,
} from '../../test/http.ts';
import { savedToken, useMemorySecureStore } from '../../test/secure-store.ts';
import {
  clientHeaders,
  getSession,
  refreshOnUnauthorized,
  refreshSession,
  restoreSession,
  signOut,
  startSession,
  subscribe,
} from './session.ts';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

let store: Map<string, string>;
let fetchMock: jest.Mock;

// Lets pending promises settle until fetch has been called.
async function waitForRequest(): Promise<void> {
  while (fetchMock.mock.calls.length === 0) {
    await new Promise<void>((resolve) => setImmediate(() => resolve()));
  }
}

const calls = () => fetchMock.mock.calls.map((call) => sent(call));

beforeEach(async () => {
  store = useMemorySecureStore();
  fetchMock = jest.fn();
  globalThis.fetch = fetchMock;
  setBaseUrl('http://api.test');
  setHeaders(clientHeaders);
  setUnauthorizedHandler(refreshOnUnauthorized);
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  // The store is module state: start every test signed out (no token, so no request).
  await refreshSession();
  fetchMock.mockClear();
});

afterEach(() => {
  queryClient.clear();
  setUnauthorizedHandler(null);
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('starts loading, before the launch restore has answered', () => {
  jest.isolateModules(() => {
    const fresh = jest.requireActual(
      './session.ts',
    ) as typeof import('./session.ts');
    expect(fresh.getSession()).toEqual({
      status: 'loading',
      accessToken: null,
    });
  });
});

describe('startSession', () => {
  it('saves the refresh token and keeps the access token in memory', async () => {
    await startSession({ accessToken: 'a1', refreshToken: 'r1' });
    expect(store.get('refreshToken')).toBe(savedToken('r1'));
    expect(getSession()).toEqual({ status: 'signed-in', accessToken: 'a1' });
  });

  it('refuses a response without a refresh token', async () => {
    await expect(startSession({ accessToken: 'a1' })).rejects.toThrow(
      'no refresh token',
    );
    expect(getSession().status).toBe('signed-out');
    expect(store.size).toBe(0);
  });

  it('revokes a token a failed restore left behind before replacing it', async () => {
    store.set('refreshToken', savedToken('stale'));
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await startSession({ accessToken: 'a1', refreshToken: 'r1' });
    expect(calls()).toMatchObject([
      {
        url: 'http://api.test/api/auth/logout',
        body: { refreshToken: 'stale' },
      },
    ]);
    expect(store.get('refreshToken')).toBe(savedToken('r1'));
    expect(getSession().status).toBe('signed-in');
  });

  it('does not revoke a left-over token on a server that did not issue it', async () => {
    store.set('refreshToken', savedToken('stale', 'http://old.test'));
    await startSession({ accessToken: 'a1', refreshToken: 'r1' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(store.get('refreshToken')).toBe(savedToken('r1'));
  });

  it('signs in even when the left-over token cannot be revoked', async () => {
    store.set('refreshToken', savedToken('stale'));
    fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
    await startSession({ accessToken: 'a1', refreshToken: 'r1' });
    expect(store.get('refreshToken')).toBe(savedToken('r1'));
    expect(getSession().status).toBe('signed-in');
  });

  it('still signs in when the token cannot be saved', async () => {
    jest
      .mocked(SecureStore.setItemAsync)
      .mockRejectedValueOnce(new Error('keystore'));
    await startSession({ accessToken: 'a1', refreshToken: 'r1' });
    expect(getSession().status).toBe('signed-in');
  });
});

describe('clientHeaders', () => {
  it('has no header while signed out', () => {
    expect(clientHeaders()).toEqual({});
  });

  it('sends the access token, and never the web marker', async () => {
    await startSession({ accessToken: 'a1', refreshToken: 'r1' });
    expect(clientHeaders()).toEqual({ Authorization: 'Bearer a1' });
  });
});

describe('subscribe', () => {
  it('tells listeners about changes until they unsubscribe', async () => {
    const listener = jest.fn();
    const unsubscribe = subscribe(listener);
    await startSession({ accessToken: 'a1', refreshToken: 'r1' });
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    await startSession({ accessToken: 'a2', refreshToken: 'r2' });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('restoreSession', () => {
  it('signs out without a request when nothing is saved', async () => {
    await restoreSession();
    expect(getSession().status).toBe('signed-out');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('trades the saved refresh token for a session and saves the rotated one', async () => {
    store.set('refreshToken', savedToken('r1'));
    fetchMock.mockResolvedValueOnce(sessionBody('a2', 'r2'));
    await restoreSession();
    expect(calls()).toMatchObject([
      {
        url: 'http://api.test/api/auth/refresh',
        method: 'POST',
        body: { refreshToken: 'r1' },
      },
    ]);
    expect(getSession()).toEqual({ status: 'signed-in', accessToken: 'a2' });
    expect(store.get('refreshToken')).toBe(savedToken('r2'));
  });

  it('forgets a refresh token the server refuses', async () => {
    store.set('refreshToken', savedToken('old'));
    fetchMock.mockResolvedValueOnce(problem(401, 'invalid-token'));
    await restoreSession();
    expect(getSession().status).toBe('signed-out');
    expect(store.size).toBe(0);
  });

  it.each([
    [400, 'validation'],
    [403, 'forbidden-origin'],
  ])(
    'forgets a refresh token the server answers %i %s to',
    async (status, type) => {
      store.set('refreshToken', savedToken('bad'));
      fetchMock.mockResolvedValueOnce(problem(status, type));
      await restoreSession();
      expect(getSession().status).toBe('signed-out');
      expect(store.size).toBe(0);
    },
  );

  it('never sends a token another server issued, and deletes it', async () => {
    // The app stopped while the address changed: the new address was saved, the old
    // server's token was not cleared yet.
    store.set('refreshToken', savedToken('r1', 'http://old.test'));
    await restoreSession();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getSession().status).toBe('signed-out');
    expect(store.size).toBe(0);
  });

  it('keeps the saved token when the server fails (5xx)', async () => {
    store.set('refreshToken', savedToken('r1'));
    fetchMock.mockResolvedValueOnce(problem(503, 'unavailable'));
    await restoreSession();
    expect(getSession().status).toBe('signed-out');
    expect(store.get('refreshToken')).toBe(savedToken('r1'));
  });

  it('keeps the saved token when the server cannot be reached', async () => {
    store.set('refreshToken', savedToken('r1'));
    fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
    await restoreSession();
    expect(getSession().status).toBe('signed-out');
    expect(store.get('refreshToken')).toBe(savedToken('r1'));
  });

  it('gives up on a server that does not answer', async () => {
    jest.useFakeTimers();
    store.set('refreshToken', savedToken('r1'));
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new Error('aborted')),
          );
        }),
    );
    const restoring = restoreSession();
    await jest.advanceTimersByTimeAsync(10_000);
    await restoring;
    expect(getSession().status).toBe('signed-out');
    expect(store.get('refreshToken')).toBe(savedToken('r1'));
  });

  it('does not trust an answer that carries no refresh token', async () => {
    store.set('refreshToken', savedToken('r1'));
    fetchMock.mockResolvedValueOnce(sessionBody('a2'));
    await restoreSession();
    expect(getSession().status).toBe('signed-out');
  });
});

describe('refreshSession', () => {
  it('shares one request between callers: the token is single use', async () => {
    store.set('refreshToken', savedToken('r1'));
    fetchMock.mockResolvedValueOnce(sessionBody('a2', 'r2'));
    await expect(
      Promise.all([refreshSession(), refreshSession()]),
    ).resolves.toEqual([true, true]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('refresh on 401', () => {
  async function signedIn(): Promise<void> {
    await startSession({ accessToken: 'a1', refreshToken: 'r1' });
  }

  it('refreshes an expired access token and replays the request with the new one', async () => {
    await signedIn();
    fetchMock
      .mockResolvedValueOnce(problem(401, 'unauthorized'))
      .mockResolvedValueOnce(sessionBody('a2', 'r2'))
      .mockResolvedValueOnce(json(200, []));
    const res = await apiFetch<{ status: number }>('/api/workflows', {});
    expect(res.status).toBe(200);
    const [first, refresh, replay] = calls();
    expect(first?.headers.get('authorization')).toBe('Bearer a1');
    expect(refresh).toMatchObject({
      url: 'http://api.test/api/auth/refresh',
      body: { refreshToken: 'r1' },
    });
    expect(replay?.headers.get('authorization')).toBe('Bearer a2');
    expect(store.get('refreshToken')).toBe(savedToken('r2'));
  });

  it('ends the session when the refresh token is refused, and drops cached data', async () => {
    await signedIn();
    queryClient.setQueryData(['workflows'], [1]);
    fetchMock
      .mockResolvedValueOnce(problem(401, 'unauthorized'))
      .mockResolvedValueOnce(problem(401, 'invalid-token'));
    await expect(apiFetch('/api/workflows', {})).rejects.toMatchObject({
      status: 401,
    });
    expect(getSession().status).toBe('signed-out');
    expect(store.size).toBe(0);
    expect(queryClient.getQueryData(['workflows'])).toBeUndefined();
  });

  it('keeps the session when the refresh fails on the network', async () => {
    await signedIn();
    fetchMock
      .mockResolvedValueOnce(problem(401, 'unauthorized'))
      .mockRejectedValueOnce(new TypeError('Network request failed'));
    await expect(apiFetch('/api/workflows', {})).rejects.toMatchObject({
      status: 401,
    });
    expect(getSession().status).toBe('signed-in');
    expect(store.get('refreshToken')).toBe(savedToken('r1'));
  });

  it('does not refresh for a wrong password', async () => {
    fetchMock.mockResolvedValueOnce(problem(401, 'invalid-credentials'));
    await expect(apiFetch('/api/auth/login', {})).rejects.toMatchObject({
      status: 401,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('signOut', () => {
  it('revokes the refresh token, then forgets everything', async () => {
    await startSession({ accessToken: 'a1', refreshToken: 'r1' });
    queryClient.setQueryData(['workflows'], [1]);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await signOut();
    expect(calls()).toMatchObject([
      {
        url: 'http://api.test/api/auth/logout',
        method: 'POST',
        body: { refreshToken: 'r1' },
      },
    ]);
    expect(getSession()).toEqual({ status: 'signed-out', accessToken: null });
    expect(store.size).toBe(0);
    expect(queryClient.getQueryData(['workflows'])).toBeUndefined();
  });

  it('ends the local session even when the server cannot be reached', async () => {
    await startSession({ accessToken: 'a1', refreshToken: 'r1' });
    fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
    await signOut();
    expect(getSession().status).toBe('signed-out');
    expect(store.size).toBe(0);
    expect(console.warn).toHaveBeenCalled();
  });

  it('makes no request when no refresh token was saved', async () => {
    await signOut();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getSession().status).toBe('signed-out');
  });

  it('waits for a refresh in flight, so it cannot sign in again afterwards', async () => {
    store.set('refreshToken', savedToken('r1'));
    let answer!: (res: Response) => void;
    fetchMock.mockImplementationOnce(
      () => new Promise<Response>((resolve) => (answer = resolve)),
    );
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const refreshing = refreshSession();
    const signingOut = signOut();
    // The refresh request goes out once the saved token is read.
    await waitForRequest();
    answer(sessionBody('a2', 'r2'));
    await Promise.all([refreshing, signingOut]);
    // The logout carries the rotated token, and the refresh did not leave a session behind.
    expect(calls()[1]).toMatchObject({
      url: 'http://api.test/api/auth/logout',
      body: { refreshToken: 'r2' },
    });
    expect(getSession().status).toBe('signed-out');
    expect(store.size).toBe(0);
  });

  it('starts no refresh while signing out, so it cannot sign in again', async () => {
    await startSession({ accessToken: 'a1', refreshToken: 'r1' });
    let answerLogout!: (res: Response) => void;
    fetchMock.mockImplementationOnce(
      () => new Promise<Response>((resolve) => (answerLogout = resolve)),
    );
    fetchMock.mockResolvedValueOnce(problem(401, 'unauthorized'));
    const signingOut = signOut();
    await waitForRequest();
    // A query whose access token expired while the logout is pending.
    await expect(apiFetch('/api/workflows', {})).rejects.toMatchObject({
      status: 401,
    });
    answerLogout(new Response(null, { status: 204 }));
    await signingOut;
    expect(calls().map((call) => call.url)).toEqual([
      'http://api.test/api/auth/logout',
      'http://api.test/api/workflows',
    ]);
    expect(getSession().status).toBe('signed-out');
    expect(store.size).toBe(0);
  });

  it('still signs out when the refresh in flight failed', async () => {
    store.set('refreshToken', savedToken('r1'));
    fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const refreshing = refreshSession().catch(() => undefined);
    await signOut();
    await refreshing;
    expect(getSession().status).toBe('signed-out');
  });
});
