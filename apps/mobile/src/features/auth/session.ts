// The mobile session (docs/architecture/api.md §3, "mobile" channel). The access token lives
// in memory only; the refresh token is in expo-secure-store and travels in the request body,
// never in a cookie. Each refresh rotates it, so the new one is saved before it is relied on.
import {
  getBaseUrl,
  logout,
  refresh,
  type ErrorType,
  type SessionResponseDtoOutput,
} from '@area/shared';
import { queryClient } from '../../query-client.ts';
import {
  clearRefreshToken,
  loadRefreshToken,
  saveRefreshToken,
} from './token-store.ts';

export type SessionStatus = 'loading' | 'signed-in' | 'signed-out';
export type Session = { status: SessionStatus; accessToken: string | null };

// A server that does not answer must not keep the app on its splash screen (the server
// address, the only way out, is a setting) or leave "Log out" hanging.
const REQUEST_TIMEOUT_MS = 10_000;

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

function setAccessToken(token: string | null): void {
  session = {
    status: token === null ? 'signed-out' : 'signed-in',
    accessToken: token,
  };
  listeners.forEach((listener) => listener());
}

// Read by the shared client on every request (setHeaders). No `X-Area-Client`: its absence
// is what makes the mobile channel, and the server refuses the marker without an `Origin`.
export function clientHeaders(): Record<string, string> {
  return session.accessToken === null
    ? {}
    : { Authorization: `Bearer ${session.accessToken}` };
}

async function withTimeout<T>(
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await run(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

// A login, or a refresh, that succeeded. The mobile channel always gets the refresh token in
// the body; without it the session could not outlive the app, so it is refused.
async function saveSession(tokens: SessionResponseDtoOutput): Promise<void> {
  if (tokens.refreshToken === undefined) {
    throw new Error('The server returned no refresh token');
  }
  await saveRefreshToken(getBaseUrl(), tokens.refreshToken);
  setAccessToken(tokens.accessToken);
}

// Best effort: a refresh token that is dropped, not rotated, must not stay valid on the server.
async function revoke(refreshToken: string): Promise<void> {
  try {
    await withTimeout((signal) => logout({ refreshToken }, { signal }));
  } catch (err) {
    console.warn('Could not revoke the session on the server', err);
  }
}

// A login that succeeded. A token still saved here was kept by a restore that could not reach
// the server; the new one replaces it, so it is revoked first.
export async function startSession(
  tokens: SessionResponseDtoOutput,
): Promise<void> {
  if (tokens.refreshToken === undefined) {
    throw new Error('The server returned no refresh token');
  }
  const leftover = await loadRefreshToken(getBaseUrl());
  if (leftover !== null && leftover !== tokens.refreshToken) {
    await revoke(leftover);
  }
  await saveSession(tokens);
}

// Local sign-out: forgets both tokens and whatever was fetched for this user.
async function endSession(): Promise<void> {
  await clearRefreshToken();
  setAccessToken(null);
  queryClient.clear();
}

// A refresh the server answered with a client error will never succeed: the token is refused
// (401) or unusable (400). No status (network, timeout), 5xx, 408 and 429 may pass.
function isRefused(err: unknown): boolean {
  const { status } = err as Partial<ErrorType<unknown>>;
  return (
    typeof status === 'number' &&
    status >= 400 &&
    status < 500 &&
    status !== 408 &&
    status !== 429
  );
}

// true: a new access token is ready. false: the session is over (no token, or the server
// refused it). Throws on a temporary failure: the saved token is kept to try again later.
async function requestRefresh(): Promise<boolean> {
  const saved = await loadRefreshToken(getBaseUrl());
  if (saved === null) {
    await endSession();
    return false;
  }
  try {
    const { data } = await withTimeout((signal) =>
      refresh({ refreshToken: saved }, { signal }),
    );
    await saveSession(data);
    return true;
  } catch (err) {
    if (!isRefused(err)) throw err;
    await endSession();
    return false;
  }
}

let inFlight: Promise<boolean> | null = null;
let signingOut = false;

// Rotation: the refresh token is single use, so two refreshes at once would log the user out.
// Every caller shares the one in flight. None starts during a sign-out: it would reuse the
// token being revoked and could sign in again once the session ended.
export function refreshSession(): Promise<boolean> {
  if (signingOut) return Promise.resolve(false);
  inFlight ??= requestRefresh().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

// For the shared client (setUnauthorizedHandler), on a 401 `unauthorized`. A network failure
// keeps the session: the expired token is replaced by the next request that gets through.
export async function refreshOnUnauthorized(): Promise<boolean> {
  try {
    return await refreshSession();
  } catch {
    return false;
  }
}

// At launch: the access token is gone, so a saved refresh token buys a new one.
export async function restoreSession(): Promise<void> {
  let restored = false;
  try {
    restored = await refreshSession();
  } catch (err) {
    console.warn('Could not restore the session', err);
  }
  // Server unreachable (or no session to restore): show the sign-in screen, with its settings
  // link. A saved token the server did not refuse stays for the next launch.
  if (!restored) setAccessToken(null);
}

// The local session ends even when the server cannot be reached.
export async function signOut(): Promise<void> {
  signingOut = true;
  try {
    // A refresh in flight would save a new token, and sign in again, after this ended.
    await inFlight?.catch(() => undefined);
    const refreshToken = await loadRefreshToken(getBaseUrl());
    if (refreshToken !== null) await revoke(refreshToken);
  } finally {
    await endSession();
    signingOut = false;
  }
}
