// The refresh token, in expo-secure-store (Android Keystore). Only this one is kept on the
// phone: the access token lives in memory (docs/architecture/api.md §3). It is saved with the
// server that issued it, and only ever handed out for that server: another host must never
// receive it, even when clearing it failed or the app stopped while the address changed.
import * as SecureStore from 'expo-secure-store';

const KEY = 'refreshToken';

type Saved = { origin: string; token: string };

function parse(raw: string): Saved | null {
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return null;
    const { origin, token } = value as Partial<Saved>;
    return typeof origin === 'string' && typeof token === 'string'
      ? { origin, token }
      : null;
  } catch {
    return null;
  }
}

// A store that cannot be read, written or cleared must not block signing in or out: the
// session then lasts until the app restarts, which is what this does for the caller.
// null also for a token another server issued (or in an unknown format): it is deleted
// without being sent anywhere.
export async function loadRefreshToken(origin: string): Promise<string | null> {
  let raw: string | null;
  try {
    raw = await SecureStore.getItemAsync(KEY);
  } catch (err) {
    console.warn('Could not read the saved session', err);
    return null;
  }
  if (raw === null) return null;
  const saved = parse(raw);
  if (saved !== null && saved.origin === origin) return saved.token;
  await clearRefreshToken();
  return null;
}

export async function saveRefreshToken(
  origin: string,
  token: string,
): Promise<void> {
  try {
    await SecureStore.setItemAsync(KEY, JSON.stringify({ origin, token }));
  } catch (err) {
    console.warn('Could not save the session', err);
  }
}

export async function clearRefreshToken(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(KEY);
  } catch (err) {
    console.warn('Could not clear the saved session', err);
  }
}
