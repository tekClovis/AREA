import { act, renderHook } from '@testing-library/react-native';
import { queryClient } from '../../query-client.ts';
import { saveServerAddress } from './server-address.ts';
import { useServerAddress } from './use-server-address.ts';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual(
    '@react-native-async-storage/async-storage/jest/async-storage-mock',
  ),
);

afterEach(() => {
  queryClient.clear();
});

it('re-renders with the new address once it is saved', async () => {
  const { result } = await renderHook(() => useServerAddress());
  expect(result.current).toBe('http://localhost:8080');

  await act(() => saveServerAddress('http://10.0.2.2:8080'));

  expect(result.current).toBe('http://10.0.2.2:8080');
});
