import { logout } from '@area/shared';
import { refreshSession, setAccessToken } from './session.ts';

// A successful login: the refresh token is already in the httpOnly cookie.
export function startSession(accessToken: string): void {
  setAccessToken(accessToken);
}

// The local session ends even when the request fails: the access token only lives in memory.
export async function signOut(): Promise<void> {
  try {
    await logout();
  } finally {
    setAccessToken(null);
  }
}

// For the shared client (setUnauthorizedHandler): true when a new access token is ready.
export async function refreshOnUnauthorized(): Promise<boolean> {
  try {
    return (await refreshSession()) !== null;
  } catch {
    return false;
  }
}
