// "Continue with Google" (api.md §3): the server runs the OIDC flow and comes back through
// area://callback with a one-time code; the app proves it started the flow with PKCE.
import { getBaseUrl, getGoogleLoginUrl, googleExchange } from '@area/shared';
import {
  CryptoDigestAlgorithm,
  CryptoEncoding,
  digestStringAsync,
  getRandomBytes,
} from 'expo-crypto';
import { openAuthSessionAsync } from 'expo-web-browser';
import { toFormProblem } from './problem.ts';
import { startSession } from './session.ts';

export const GOOGLE_RETURN_URL = 'area://callback';

const LOGIN_ERRORS = [
  'invalid-state',
  'access-denied',
  'email-not-verified',
  'provider-error',
];

type Pkce = { verifier: string; challenge: string };

type Callback = { code: string } | { error: string };

// RFC 4648 §5: the alphabet of URLs, no padding.
export function toBase64Url(base64: string): string {
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// 32 random bytes give a 43-character verifier, the shortest RFC 7636 allows.
export async function createPkce(): Promise<Pkce> {
  const bytes = getRandomBytes(32);
  const verifier = toBase64Url(btoa(String.fromCharCode(...bytes)));
  const digest = await digestStringAsync(
    CryptoDigestAlgorithm.SHA256,
    verifier,
    { encoding: CryptoEncoding.BASE64 },
  );
  return { verifier, challenge: toBase64Url(digest) };
}

export function googleLoginUrl(codeChallenge: string): string {
  const path = getGoogleLoginUrl({ client: 'mobile', codeChallenge });
  return `${getBaseUrl()}${path}`;
}

export function isGoogleReturn(url: string): boolean {
  return url.startsWith(GOOGLE_RETURN_URL);
}

// The code, or the i18n key of the error the server put in `?error=`.
export function readCallback(url: string): Callback {
  const params = new URL(url).searchParams;
  const code = params.get('code');
  const error = params.get('error');
  if (error === null && code !== null) return { code };
  if (error !== null && LOGIN_ERRORS.includes(error)) {
    return { error: `oauthErrors.${error}` };
  }
  return { error: 'oauthErrors.provider-error' };
}

// Resolves with the i18n key of what went wrong, or null: signed in, or the user closed the
// browser. On success the session store flips and the route guards leave the sign-in screen.
export async function signInWithGoogle(): Promise<string | null> {
  try {
    const { verifier, challenge } = await createPkce();
    const result = await openAuthSessionAsync(
      googleLoginUrl(challenge),
      GOOGLE_RETURN_URL,
    );
    if (result.type !== 'success') return null;
    const callback = readCallback(result.url);
    if ('error' in callback) return callback.error;
    const { data } = await googleExchange({
      code: callback.code,
      codeVerifier: verifier,
    });
    await startSession(data);
    return null;
  } catch (err) {
    return toFormProblem(err, []).root ?? null;
  }
}
