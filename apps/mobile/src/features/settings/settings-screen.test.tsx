import { setHeaders } from '@area/shared';
import storage from '@react-native-async-storage/async-storage';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import i18next from 'i18next';
import { Appearance } from 'react-native';
import { getSession, signOut, startSession } from '../auth/session.ts';
import { initI18n } from '../../i18n.ts';
import { queryClient } from '../../query-client.ts';
import { json, problem, sent } from '../../test/http.ts';
import { renderWithClient } from '../../test/render.tsx';
import { useMemorySecureStore } from '../../test/secure-store.ts';
import { loadServerAddress } from './server-address.ts';
import { SettingsScreen } from './settings-screen.tsx';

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

const ME = {
  email: 'jo@example.com',
  emailConfirmed: true,
  googleLinked: false,
  hasPassword: true,
};

let fetchMock: jest.Mock;

// /api/me answers with `me()`; every other call (logout) with 204.
function meReturns(me: () => Response | Promise<Response>): void {
  fetchMock.mockImplementation((url: string) =>
    Promise.resolve(
      url.endsWith('/api/me') ? me() : new Response(null, { status: 204 }),
    ),
  );
}

beforeEach(async () => {
  await storage.clear();
  useMemorySecureStore();
  fetchMock = jest.fn();
  globalThis.fetch = fetchMock;
  meReturns(() => json(200, ME));
  await loadServerAddress();
  setHeaders(() => ({}));
  await initI18n();
});

afterEach(async () => {
  // The session is module state: a test that signs in must not leave the next one signed in.
  await signOut();
  queryClient.clear();
  jest.restoreAllMocks();
});

async function submit(address: string): Promise<void> {
  await fireEvent.changeText(screen.getByLabelText('Server address'), address);
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
}

it('shows the current address in the field', async () => {
  await renderWithClient(<SettingsScreen />);
  expect(screen.getByLabelText('Server address').props.value).toBe(
    'http://localhost:8080',
  );
});

it('refuses an address without a port for http', async () => {
  await renderWithClient(<SettingsScreen />);
  await submit('http://10.0.2.2');
  expect(
    await screen.findByText('Enter an address like http://192.168.1.10:8080.'),
  ).toBeTruthy();
  await expect(storage.getItem('serverAddress')).resolves.toBeNull();
});

it('saves a valid address and shows it cleaned up', async () => {
  await renderWithClient(<SettingsScreen />);
  await submit('http://10.0.2.2:8080/');
  expect(await screen.findByText('Server address saved.')).toBeTruthy();
  expect(screen.getByLabelText('Server address').props.value).toBe(
    'http://10.0.2.2:8080',
  );
});

it('says so when the address cannot be saved', async () => {
  jest.spyOn(storage, 'setItem').mockRejectedValueOnce(new Error('disk'));
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderWithClient(<SettingsScreen />);
  await submit('http://10.0.2.2:8080');
  expect(
    await screen.findByText('The address could not be saved. Try again.'),
  ).toBeTruthy();
  expect(warn).toHaveBeenCalled();
});

it('opens the language list from the current language', async () => {
  await renderWithClient(<SettingsScreen />);
  const select = screen.getByRole('combobox', { name: 'Language' });
  expect(select.props.accessibilityValue).toMatchObject({ text: 'English' });
  expect(screen.queryByRole('radio', { name: 'Français' })).toBeNull();
  await fireEvent.press(select);
  expect(
    screen.getByRole('radio', { name: 'English' }).props.accessibilityState,
  ).toMatchObject({ checked: true });
  expect(
    screen.getByRole('radio', { name: 'Français' }).props.accessibilityState,
  ).toMatchObject({ checked: false });
});

it('switches the language and closes the list', async () => {
  await renderWithClient(<SettingsScreen />);
  await fireEvent.press(screen.getByRole('combobox', { name: 'Language' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Français' }));
  expect(
    await screen.findByRole('button', { name: 'Enregistrer' }),
  ).toBeTruthy();
  expect(i18next.language).toBe('fr');
  expect(screen.queryByRole('radio', { name: 'English' })).toBeNull();
  expect(
    screen.getByRole('combobox', { name: 'Langue' }).props.accessibilityValue,
  ).toMatchObject({ text: 'Français' });
});

it('switches the colour scheme', async () => {
  const set = jest.spyOn(Appearance, 'setColorScheme').mockImplementation();
  await renderWithClient(<SettingsScreen />);
  await fireEvent.press(screen.getByRole('tab', { name: 'Light' }));
  expect(set).toHaveBeenCalledWith('light');
});

it('shows the account email when signed in', async () => {
  await startSession({ accessToken: 'a1', refreshToken: 'r1' });
  await renderWithClient(<SettingsScreen />);
  expect(await screen.findByText('jo@example.com')).toBeTruthy();
  expect(sent(fetchMock.mock.calls[0])).toMatchObject({
    url: 'http://localhost:8080/api/me',
    method: 'GET',
  });
});

it('hides the account and log out when signed out', async () => {
  await renderWithClient(<SettingsScreen />);
  expect(fetchMock).not.toHaveBeenCalled();
  expect(screen.queryByText('Account')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Log out' })).toBeNull();
  expect(screen.getByLabelText('Server address')).toBeTruthy();
});

it('shows a loader while the account loads', async () => {
  await startSession({ accessToken: 'a1', refreshToken: 'r1' });
  meReturns(() => new Promise(() => {}));
  await renderWithClient(<SettingsScreen />);
  expect(await screen.findByLabelText('Account')).toBeTruthy();
});

it('says so when the account cannot be loaded, and retries', async () => {
  await startSession({ accessToken: 'a1', refreshToken: 'r1' });
  meReturns(() => problem(500, 'internal'));
  await renderWithClient(<SettingsScreen />);
  expect(
    await screen.findByText('We could not load your account.'),
  ).toBeTruthy();
  expect(screen.getByLabelText('Server address')).toBeTruthy();
  meReturns(() => json(200, ME));
  await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('jo@example.com')).toBeTruthy();
});

it('keeps the first tap on Save while the keyboard is open', async () => {
  await renderWithClient(<SettingsScreen />);
  // The screen's root host element is its scroll view.
  expect(screen.root?.props.keyboardShouldPersistTaps).toBe('handled');
});

it('logs out from the settings screen and hides the account', async () => {
  await startSession({ accessToken: 'a1', refreshToken: 'r1' });
  await renderWithClient(<SettingsScreen />);
  await screen.findByText('jo@example.com');
  await fireEvent.press(screen.getByRole('button', { name: 'Log out' }));
  await waitFor(() => expect(getSession().status).toBe('signed-out'));
  const logout = fetchMock.mock.calls.find(([url]: [string]) =>
    url.endsWith('/api/auth/logout'),
  );
  expect(sent(logout)).toMatchObject({ body: { refreshToken: 'r1' } });
  expect(screen.queryByText('jo@example.com')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Log out' })).toBeNull();
});
