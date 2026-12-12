// An in-memory expo-secure-store for tests. The test file declares the mock itself (jest.mock
// factories are hoisted there) with jest.fn() for the three functions used.
import * as SecureStore from 'expo-secure-store';

export function useMemorySecureStore(): Map<string, string> {
  const data = new Map<string, string>();
  jest
    .mocked(SecureStore.getItemAsync)
    .mockImplementation(async (key) => data.get(key) ?? null);
  jest
    .mocked(SecureStore.setItemAsync)
    .mockImplementation(async (key, value) => {
      data.set(key, value);
    });
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async (key) => {
    data.delete(key);
  });
  return data;
}

// How token-store.ts saves a refresh token: with the server that issued it.
export function savedToken(token: string, origin = 'http://api.test'): string {
  return JSON.stringify({ origin, token });
}
