// The server address the user sets (subject: "configure the application server's network
// address"). The shared client takes the origin only; generated paths start with /api.
import { setBaseUrl } from '@area/shared';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { signOut } from '../auth/session.ts';
import { queryClient } from '../../query-client.ts';

// Reachable from an emulator or phone with `adb reverse tcp:8080 tcp:8080`, and the only
// address Google login accepts (docs/architecture/api.md §3).
export const DEFAULT_SERVER_ADDRESS = 'http://localhost:8080';
const STORAGE_KEY = 'serverAddress';

let address = DEFAULT_SERVER_ADDRESS;
const listeners = new Set<() => void>();

// The origin of an http(s) address, or null. Plain http must name its port: without one it
// means 80, and the API listens on 8080 (api.md §1), so it would fail without saying why.
export function normalizeAddress(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  // `URL` already refuses http(s) without a host (`http://` throws).
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.protocol === 'http:' && url.port === '') return null;
  return url.origin;
}

function apply(next: string): void {
  address = next;
  setBaseUrl(next);
}

export async function loadServerAddress(): Promise<string> {
  let stored: string | null = null;
  try {
    stored = await AsyncStorage.getItem(STORAGE_KEY);
  } catch (err) {
    // Unreadable storage must not keep the app on its splash screen.
    console.warn('Could not read the server address', err);
  }
  apply(
    (stored !== null && normalizeAddress(stored)) || DEFAULT_SERVER_ADDRESS,
  );
  return address;
}

// null: not a usable address, nothing changed. Rejects when the write fails, and then
// nothing changed either: the old server stays in effect. A new server ends the session,
// revoked on the old one first: its tokens must never be sent to another host.
export async function saveServerAddress(input: string): Promise<string | null> {
  const next = normalizeAddress(input);
  if (next === null) return null;
  await AsyncStorage.setItem(STORAGE_KEY, next);
  if (next !== address) await signOut();
  apply(next);
  // Data fetched from the previous server must not show as this one's.
  queryClient.clear();
  listeners.forEach((listener) => listener());
  return next;
}

export function getServerAddress(): string {
  return address;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
