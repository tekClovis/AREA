import { isGoogleReturn } from '../src/features/auth/google-sign-in.ts';

type SystemPath = { path: string; initial: boolean };

// area://callback belongs to the Google sign-in in progress (expo-web-browser reads it), not to
// the router: without this it would open the "not found" screen.
export function redirectSystemPath({ path, initial }: SystemPath) {
  if (!isGoogleReturn(path)) return path;
  if (initial) return '/';
  return null;
}
