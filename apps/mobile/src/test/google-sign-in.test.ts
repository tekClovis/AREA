import { setBaseUrl, setHeaders } from '@area/shared';
import { getRandomBytes } from 'expo-crypto';
import { openAuthSessionAsync, WebBrowserResultType } from 'expo-web-browser';
import { redirectSystemPath } from '../../app/+native-intent.tsx';
import {
  createPkce,
  googleLoginUrl,
  isGoogleReturn,
  readCallback,
  signInWithGoogle,
  toBase64Url,
} from '../features/auth/google-sign-in.ts';
import { getSession } from '../features/auth/session.ts';
import { json, problem, sent, session } from './http.ts';
import { useMemorySecureStore } from './secure-store.ts';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
jest.mock('expo-web-browser', () => ({
  openAuthSessionAsync: jest.fn(),
  WebBrowserResultType: { CANCEL: 'cancel' },
}));
jest.mock('expo-crypto', () => {
  const { createHash } = jest.requireActual('node:crypto');
  const bytes = [
    116, 24, 223, 180, 151, 153, 224, 37, 79, 250, 96, 125, 216, 173, 187, 186,
    22, 212, 37, 77, 105, 214, 191, 240, 91, 88, 5, 88, 83, 132, 141, 121,
  ];
  return {
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    CryptoEncoding: { BASE64: 'base64' },
    getRandomBytes: jest.fn(() => new Uint8Array(bytes)),
    digestStringAsync: jest.fn(async (_: string, data: string) =>
      createHash('sha256').update(data).digest('base64'),
    ),
  };
});

const VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

let fetchMock: jest.Mock;

beforeEach(() => {
  useMemorySecureStore();
  fetchMock = jest.fn();
  globalThis.fetch = fetchMock;
  setBaseUrl('http://localhost:8080');
  setHeaders(() => ({}));
});

afterEach(() => {
  jest.mocked(openAuthSessionAsync).mockReset();
});

function browserReturns(url: string) {
  jest.mocked(openAuthSessionAsync).mockResolvedValueOnce({
    type: 'success',
    url,
  });
}

it('turns base64 into base64url without padding', () => {
  expect(toBase64Url('a+b/c==')).toBe('a-b_c');
});

it('makes the PKCE pair of RFC 7636 appendix B', async () => {
  await expect(createPkce()).resolves.toEqual({
    verifier: VERIFIER,
    challenge: CHALLENGE,
  });
  expect(getRandomBytes).toHaveBeenCalledWith(32);
});

it('builds the mobile login address on the saved server', () => {
  expect(googleLoginUrl(CHALLENGE)).toBe(
    `http://localhost:8080/api/auth/google?client=mobile&codeChallenge=${CHALLENGE}`,
  );
});

it('recognises the return address', () => {
  expect(isGoogleReturn('area://callback?code=abc')).toBe(true);
  expect(isGoogleReturn('area://settings')).toBe(false);
});

it('reads the code or the error of the return address', () => {
  expect(readCallback('area://callback?code=abc')).toEqual({ code: 'abc' });
  expect(readCallback('area://callback?error=access-denied')).toEqual({
    error: 'oauthErrors.access-denied',
  });
  expect(readCallback('area://callback?error=unknown')).toEqual({
    error: 'oauthErrors.provider-error',
  });
  expect(readCallback('area://callback')).toEqual({
    error: 'oauthErrors.provider-error',
  });
});

it('signs in: opens Google, then redeems the code with the verifier', async () => {
  browserReturns('area://callback?code=one-time');
  fetchMock.mockResolvedValueOnce(session('a1', 'r1'));
  await expect(signInWithGoogle()).resolves.toBeNull();
  expect(openAuthSessionAsync).toHaveBeenCalledWith(
    `http://localhost:8080/api/auth/google?client=mobile&codeChallenge=${CHALLENGE}`,
    'area://callback',
  );
  expect(sent(fetchMock.mock.calls[0])).toMatchObject({
    url: 'http://localhost:8080/api/auth/google/exchange',
    method: 'POST',
    body: { code: 'one-time', codeVerifier: VERIFIER },
  });
  expect(getSession().status).toBe('signed-in');
});

it('does nothing when the browser is closed', async () => {
  jest
    .mocked(openAuthSessionAsync)
    .mockResolvedValueOnce({ type: WebBrowserResultType.CANCEL });
  await expect(signInWithGoogle()).resolves.toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});

it('returns the error the server sent back', async () => {
  browserReturns('area://callback?error=email-not-verified');
  await expect(signInWithGoogle()).resolves.toBe(
    'oauthErrors.email-not-verified',
  );
  expect(fetchMock).not.toHaveBeenCalled();
});

it('returns the problem when the code is refused', async () => {
  browserReturns('area://callback?code=expired');
  fetchMock.mockResolvedValueOnce(problem(401, 'invalid-token'));
  await expect(signInWithGoogle()).resolves.toBe('errors.invalid-token');
});

it('returns a generic error when the server cannot be reached', async () => {
  browserReturns('area://callback?code=one-time');
  fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
  await expect(signInWithGoogle()).resolves.toBe('errors.internal');
});

it('returns a generic error when the server sends no refresh token', async () => {
  browserReturns('area://callback?code=one-time');
  fetchMock.mockResolvedValueOnce(json(200, { accessToken: 'a1' }));
  await expect(signInWithGoogle()).resolves.toBe('errors.internal');
});

it('keeps area://callback away from the router', () => {
  const path = 'area://callback?code=abc';
  expect(redirectSystemPath({ path, initial: false })).toBeNull();
  expect(redirectSystemPath({ path, initial: true })).toBe('/');
  expect(redirectSystemPath({ path: '/settings', initial: false })).toBe(
    '/settings',
  );
});
