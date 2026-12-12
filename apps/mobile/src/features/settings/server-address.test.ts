import * as shared from '@area/shared';
import storage from '@react-native-async-storage/async-storage';
import * as queries from '../../query-client.ts';
import * as store from './server-address.ts';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual(
    '@react-native-async-storage/async-storage/jest/async-storage-mock',
  ),
);

let fetchMock: jest.Mock;

// Empty storage each test; every test that depends on the current address sets it through
// loadServerAddress() first, so no state carries over.
beforeEach(async () => {
  await storage.clear();
  fetchMock = jest.fn().mockResolvedValue(new Response(null, { status: 204 }));
  globalThis.fetch = fetchMock;
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

// Cached queries hold a 5-minute garbage-collection timer that would keep Jest running.
afterEach(() => {
  queries.queryClient.clear();
  jest.restoreAllMocks();
});

// Where the shared client sends a request right now: the real fetcher, stubbed at fetch.
async function requestUrl(): Promise<string> {
  fetchMock.mockClear();
  await shared.apiFetch('/api/x', {});
  return fetchMock.mock.calls[0][0];
}

describe('normalizeAddress', () => {
  it.each([
    ['http://10.0.2.2:8080/', 'http://10.0.2.2:8080'],
    ['https://area.example/api', 'https://area.example'],
    ['  HTTP://LocalHost:8080/  ', 'http://localhost:8080'],
    ['http://[::1]:8080', 'http://[::1]:8080'],
  ])('normalizes %j to %j', (input, expected) => {
    expect(store.normalizeAddress(input)).toBe(expected);
  });

  it.each([
    '10.0.2.2:8080',
    'http://10.0.2.2',
    'ftp://x:21',
    '',
    '   ',
    'http://',
  ])('rejects %j', (input) => {
    expect(store.normalizeAddress(input)).toBeNull();
  });
});

describe('loadServerAddress', () => {
  it('uses http://localhost:8080 when nothing is stored', async () => {
    await expect(store.loadServerAddress()).resolves.toBe(
      'http://localhost:8080',
    );
    expect(store.getServerAddress()).toBe('http://localhost:8080');
    await expect(requestUrl()).resolves.toBe('http://localhost:8080/api/x');
  });

  it('uses a stored valid address', async () => {
    await storage.setItem('serverAddress', 'http://192.168.1.10:8080');
    await expect(store.loadServerAddress()).resolves.toBe(
      'http://192.168.1.10:8080',
    );
    await expect(requestUrl()).resolves.toBe('http://192.168.1.10:8080/api/x');
  });

  it('falls back to the default when the stored value is not an address', async () => {
    await storage.setItem('serverAddress', 'garbage');
    await expect(store.loadServerAddress()).resolves.toBe(
      'http://localhost:8080',
    );
  });

  it('falls back to the default when storage cannot be read', async () => {
    jest.spyOn(storage, 'getItem').mockRejectedValueOnce(new Error('disk'));
    await expect(store.loadServerAddress()).resolves.toBe(
      'http://localhost:8080',
    );
    await expect(requestUrl()).resolves.toBe('http://localhost:8080/api/x');
  });
});

describe('saveServerAddress', () => {
  beforeEach(async () => {
    await store.loadServerAddress();
    queries.queryClient.setQueryData(['x'], 1);
  });

  it('stores a valid address, points the client at it and clears cached data', async () => {
    const listener = jest.fn();
    store.subscribe(listener);

    await expect(
      store.saveServerAddress('http://10.0.2.2:8080/'),
    ).resolves.toBe('http://10.0.2.2:8080');

    await expect(storage.getItem('serverAddress')).resolves.toBe(
      'http://10.0.2.2:8080',
    );
    expect(store.getServerAddress()).toBe('http://10.0.2.2:8080');
    await expect(requestUrl()).resolves.toBe('http://10.0.2.2:8080/api/x');
    expect(queries.queryClient.getQueryData(['x'])).toBeUndefined();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('changes nothing for an invalid address', async () => {
    const listener = jest.fn();
    store.subscribe(listener);

    await expect(store.saveServerAddress('foo')).resolves.toBeNull();

    await expect(storage.getItem('serverAddress')).resolves.toBeNull();
    expect(store.getServerAddress()).toBe('http://localhost:8080');
    await expect(requestUrl()).resolves.toBe('http://localhost:8080/api/x');
    expect(queries.queryClient.getQueryData(['x'])).toBe(1);
    expect(listener).not.toHaveBeenCalled();
  });

  it('leaves everything unchanged when the write fails', async () => {
    jest.spyOn(storage, 'setItem').mockRejectedValueOnce(new Error('disk'));

    await expect(
      store.saveServerAddress('http://10.0.2.2:8080'),
    ).rejects.toThrow('disk');

    expect(store.getServerAddress()).toBe('http://localhost:8080');
    await expect(requestUrl()).resolves.toBe('http://localhost:8080/api/x');
    expect(queries.queryClient.getQueryData(['x'])).toBe(1);
  });

  it('stops notifying a listener after it unsubscribes', async () => {
    const listener = jest.fn();
    store.subscribe(listener)();

    await store.saveServerAddress('http://10.0.2.2:8080');

    expect(listener).not.toHaveBeenCalled();
  });
});
