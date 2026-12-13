import storage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Appearance } from 'react-native';
import { initI18n } from '../../i18n.ts';
import { ColorSchemeToggle } from './color-scheme-toggle.tsx';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual(
    '@react-native-async-storage/async-storage/jest/async-storage-mock',
  ),
);
// useColorScheme reads the OS through RN internals that Appearance spies cannot reach.
let mockScheme: 'light' | 'dark' = 'dark';
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: () => mockScheme,
}));
jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en' }],
}));

beforeEach(async () => {
  await storage.clear();
  await initI18n();
});

afterEach(() => {
  jest.restoreAllMocks();
});

function selected(name: string): boolean {
  return screen.getByRole('tab', { name }).props.accessibilityState.selected;
}

it('marks Dark as chosen when the app is dark', async () => {
  mockScheme = 'dark';
  await render(<ColorSchemeToggle />);
  expect(selected('Dark')).toBe(true);
  expect(selected('Light')).toBe(false);
});

it('marks Light as chosen when the app is light', async () => {
  mockScheme = 'light';
  await render(<ColorSchemeToggle />);
  expect(selected('Light')).toBe(true);
  expect(selected('Dark')).toBe(false);
});

it('applies and remembers the scheme that is pressed', async () => {
  mockScheme = 'dark';
  const set = jest.spyOn(Appearance, 'setColorScheme').mockImplementation();
  await render(<ColorSchemeToggle />);
  await fireEvent.press(screen.getByRole('tab', { name: 'Light' }));
  expect(set).toHaveBeenCalledWith('light');
  await expect(storage.getItem('colorScheme')).resolves.toBe('light');
});
