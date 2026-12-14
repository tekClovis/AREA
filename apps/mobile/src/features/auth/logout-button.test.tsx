import { setBaseUrl, setHeaders } from '@area/shared';
import storage from '@react-native-async-storage/async-storage';
import { fireEvent, screen } from '@testing-library/react-native';
import { initI18n } from '../../i18n.ts';
import { queryClient } from '../../query-client.ts';
import { sent } from '../../test/http.ts';
import { renderWithClient } from '../../test/render.tsx';
import { useMemorySecureStore } from '../../test/secure-store.ts';
import { LogoutButton } from './logout-button.tsx';
import { getSession, startSession } from './session.ts';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual(
    '@react-native-async-storage/async-storage/jest/async-storage-mock',
  ),
);
jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en' }],
}));

let store: Map<string, string>;
let fetchMock: jest.Mock;

beforeEach(async () => {
  await storage.clear();
  store = useMemorySecureStore();
  fetchMock = jest.fn().mockResolvedValue(new Response(null, { status: 204 }));
  globalThis.fetch = fetchMock;
  setBaseUrl('http://api.test');
  setHeaders(() => ({}));
  await initI18n();
  await startSession({ accessToken: 'a1', refreshToken: 'r1' });
});

afterEach(() => {
  queryClient.clear();
  jest.restoreAllMocks();
});

it('logs out: revokes the refresh token and forgets the session', async () => {
  await renderWithClient(<LogoutButton />);
  await fireEvent.press(screen.getByRole('button', { name: 'Log out' }));
  await screen.findByRole('button', { name: 'Log out' });
  await jest.requireActual('react').act(async () => {});
  expect(sent(fetchMock.mock.calls[0])).toMatchObject({
    url: 'http://api.test/api/auth/logout',
    body: { refreshToken: 'r1' },
  });
  expect(getSession().status).toBe('signed-out');
  expect(store.size).toBe(0);
});

it('is labelled in French when the app is', async () => {
  await storage.setItem('language', 'fr');
  await initI18n();
  await renderWithClient(<LogoutButton />);
  expect(screen.getByRole('button', { name: 'Se déconnecter' })).toBeTruthy();
});
