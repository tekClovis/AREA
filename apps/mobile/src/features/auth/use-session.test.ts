import { act, renderHook } from '@testing-library/react-native';
import { useMemorySecureStore } from '../../test/secure-store.ts';
import { startSession } from './session.ts';
import { useSession } from './use-session.ts';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

beforeEach(() => {
  useMemorySecureStore();
});

it('re-renders with the session once it starts', async () => {
  const { result } = await renderHook(() => useSession());
  await act(async () => {
    await startSession({ accessToken: 'a1', refreshToken: 'r1' });
  });
  expect(result.current).toEqual({ status: 'signed-in', accessToken: 'a1' });
});
