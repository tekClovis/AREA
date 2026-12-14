import * as SecureStore from 'expo-secure-store';
import { savedToken, useMemorySecureStore } from '../../test/secure-store.ts';
import {
  clearRefreshToken,
  loadRefreshToken,
  saveRefreshToken,
} from './token-store.ts';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

const A = 'http://a.test';
const B = 'http://b.test';
let store: Map<string, string>;
let warn: jest.SpyInstance;

beforeEach(() => {
  store = useMemorySecureStore();
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('keeps the refresh token in the secure store, and forgets it', async () => {
  await expect(loadRefreshToken(A)).resolves.toBeNull();
  await saveRefreshToken(A, 'r1');
  expect(store.get('refreshToken')).toBe(savedToken('r1', A));
  await expect(loadRefreshToken(A)).resolves.toBe('r1');
  await clearRefreshToken();
  await expect(loadRefreshToken(A)).resolves.toBeNull();
});

it('never hands out a token another server issued, and deletes it', async () => {
  await saveRefreshToken(A, 'r1');
  await expect(loadRefreshToken(B)).resolves.toBeNull();
  expect(store.size).toBe(0);
});

it.each(['r1', '{"token":"r1"}', 'null', '{'])(
  'deletes a token saved in an unknown format (%j)',
  async (raw) => {
    store.set('refreshToken', raw);
    await expect(loadRefreshToken(A)).resolves.toBeNull();
    expect(store.size).toBe(0);
  },
);

it("still refuses another server's token when it cannot be deleted", async () => {
  await saveRefreshToken(A, 'r1');
  jest
    .mocked(SecureStore.deleteItemAsync)
    .mockRejectedValueOnce(new Error('keystore'));
  await expect(loadRefreshToken(B)).resolves.toBeNull();
  await expect(loadRefreshToken(B)).resolves.toBeNull();
  expect(warn).toHaveBeenCalled();
});

it('reads as signed out when the store cannot be read', async () => {
  jest
    .mocked(SecureStore.getItemAsync)
    .mockRejectedValueOnce(new Error('keystore'));
  await expect(loadRefreshToken(A)).resolves.toBeNull();
  expect(warn).toHaveBeenCalled();
});

it('does not throw when the store cannot be written or cleared', async () => {
  jest
    .mocked(SecureStore.setItemAsync)
    .mockRejectedValueOnce(new Error('keystore'));
  jest
    .mocked(SecureStore.deleteItemAsync)
    .mockRejectedValueOnce(new Error('keystore'));
  await expect(saveRefreshToken(A, 'r1')).resolves.toBeUndefined();
  await expect(clearRefreshToken()).resolves.toBeUndefined();
  expect(warn).toHaveBeenCalledTimes(2);
});
