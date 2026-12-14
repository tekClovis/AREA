import storage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen } from '@testing-library/react-native';
import i18next from 'i18next';
import { Appearance } from 'react-native';
import { initI18n } from '../../i18n.ts';
import { queryClient } from '../../query-client.ts';
import { loadServerAddress } from './server-address.ts';
import { SettingsScreen } from './settings-screen.tsx';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual(
    '@react-native-async-storage/async-storage/jest/async-storage-mock',
  ),
);
jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en' }],
}));

beforeEach(async () => {
  await storage.clear();
  await loadServerAddress();
  await initI18n();
});

afterEach(() => {
  queryClient.clear();
  jest.restoreAllMocks();
});

async function submit(address: string): Promise<void> {
  await fireEvent.changeText(screen.getByLabelText('Server address'), address);
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
}

it('shows the current address in the field', async () => {
  await render(<SettingsScreen />);
  expect(screen.getByLabelText('Server address').props.value).toBe(
    'http://localhost:8080',
  );
});

it('refuses an address without a port for http', async () => {
  await render(<SettingsScreen />);
  await submit('http://10.0.2.2');
  expect(
    await screen.findByText('Enter an address like http://192.168.1.10:8080.'),
  ).toBeTruthy();
  await expect(storage.getItem('serverAddress')).resolves.toBeNull();
});

it('saves a valid address and shows it cleaned up', async () => {
  await render(<SettingsScreen />);
  await submit('http://10.0.2.2:8080/');
  expect(await screen.findByText('Server address saved.')).toBeTruthy();
  expect(screen.getByLabelText('Server address').props.value).toBe(
    'http://10.0.2.2:8080',
  );
});

it('says so when the address cannot be saved', async () => {
  jest.spyOn(storage, 'setItem').mockRejectedValueOnce(new Error('disk'));
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await render(<SettingsScreen />);
  await submit('http://10.0.2.2:8080');
  expect(
    await screen.findByText('The address could not be saved. Try again.'),
  ).toBeTruthy();
  expect(warn).toHaveBeenCalled();
});

it('switches the language and marks the chosen one', async () => {
  await render(<SettingsScreen />);
  await fireEvent.press(screen.getByRole('radio', { name: 'Français' }));
  expect(
    await screen.findByRole('button', { name: 'Enregistrer' }),
  ).toBeTruthy();
  expect(i18next.language).toBe('fr');
  expect(
    screen.getByRole('radio', { name: 'Français' }).props.accessibilityState,
  ).toMatchObject({ checked: true });
});

it('switches the colour scheme', async () => {
  const set = jest.spyOn(Appearance, 'setColorScheme').mockImplementation();
  await render(<SettingsScreen />);
  await fireEvent.press(screen.getByRole('tab', { name: 'Light' }));
  expect(set).toHaveBeenCalledWith('light');
});
