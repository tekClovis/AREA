// The web session (docs/architecture/api.md §3). The access token lives in memory only;
// the refresh token is an httpOnly cookie this code never sees.
import { refresh, type ErrorType } from '@area/shared';
import { queryClient } from '../../query-client.ts';

export type SessionStatus = 'loading' | 'signed-in' | 'signed-out';
export type Session = { status: SessionStatus; accessToken: string | null };

// Replaced, never mutated: useSyncExternalStore compares snapshots by identity.
let session: Session = { status: 'loading', accessToken: null };
const listeners = new Set<() => void>();

export function getSession(): Session {
  return session;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setAccessToken(token: string | null): void {
  session = {
    status: token === null ? 'signed-out' : 'signed-in',
    accessToken: token,
  };
  // Signed out by logout or a refused refresh: the next account must not see this one's data.
  if (token === null) queryClient.clear();
  listeners.forEach((listener) => listener());
}

// Read by the shared client on every request (setHeaders).
export function clientHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'X-Area-Client': 'web' };
  if (session.accessToken !== null) {
    headers.Authorization = `Bearer ${session.accessToken}`;
  }
  return headers;
}

async function requestRefresh(): Promise<string | null> {
  try {
    // No body: the cookie carries the refresh token.
    const { data } = await refresh();
    setAccessToken(data.accessToken);
    return data.accessToken;
  } catch (err) {
    setAccessToken(null);
    if ((err as ErrorType<unknown>).status === 401) return null;
    throw err;
  }
}

let inFlight: Promise<string | null> | null = null;

// Each refresh rotates the cookie, so two at once would log a tab out: tabs take turns
// through the Locks API. Without it (plain http off localhost), one in flight per tab.
export function refreshSession(): Promise<string | null> {
  inFlight ??= (
    navigator.locks
      ? navigator.locks.request('refresh', requestRefresh)
      : requestRefresh()
  ).finally(() => {
    inFlight = null;
  });
  return inFlight;
}
