import storage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Appearance } from 'react-native';
import { initI18n } from '../../i18n.ts';
import { loadColorScheme } from './color-scheme.ts';
import { ColorSchemeToggle } from './color-scheme-toggle.tsx';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual(
    '@react-native-async-storage/async-storage/jest/async-storage-mock',
  ),
);
// A light device. useColorScheme reads the OS through RN internals that Appearance spies
// cannot reach.
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: () => 'light',
}));
jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en' }],
}));

let setScheme: jest.SpyInstance;

beforeEach(async () => {
  await storage.clear();
  setScheme = jest.spyOn(Appearance, 'setColorScheme').mockImplementation();
  await initI18n();
});

afterEach(() => {
  jest.restoreAllMocks();
});

function selected(name: string): boolean {
  return screen.getByRole('tab', { name }).props.accessibilityState.selected;
}

it('marks System as chosen when nothing was picked', async () => {
  await loadColorScheme();
  await render(<ColorSchemeToggle />);
  expect(selected('System')).toBe(true);
  expect(selected('Dark')).toBe(false);
  expect(selected('Light')).toBe(false);
});

it('marks the saved choice, not the device scheme', async () => {
  await storage.setItem('colorScheme', 'dark');
  await loadColorScheme();
  await render(<ColorSchemeToggle />);
  expect(selected('Dark')).toBe(true);
  expect(selected('Light')).toBe(false);
});

it('applies and remembers the scheme that is pressed', async () => {
  await loadColorScheme();
  await render(<ColorSchemeToggle />);
  await fireEvent.press(screen.getByRole('tab', { name: 'Light' }));
  expect(setScheme).toHaveBeenCalledWith('light');
  await expect(storage.getItem('colorScheme')).resolves.toBe('light');
  expect(selected('Light')).toBe(true);
});

it('follows the device again when System is pressed', async () => {
  await storage.setItem('colorScheme', 'light');
  await loadColorScheme();
  await render(<ColorSchemeToggle />);
  await fireEvent.press(screen.getByRole('tab', { name: 'System' }));
  expect(setScheme).toHaveBeenLastCalledWith('unspecified');
  await expect(storage.getItem('colorScheme')).resolves.toBe('auto');
  expect(selected('System')).toBe(true);
});
