import storage from '@react-native-async-storage/async-storage';
import { Appearance } from 'react-native';
import { changeColorScheme, loadColorScheme } from './color-scheme.ts';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual(
    '@react-native-async-storage/async-storage/jest/async-storage-mock',
  ),
);

let setScheme: jest.SpyInstance;

beforeEach(async () => {
  await storage.clear();
  setScheme = jest.spyOn(Appearance, 'setColorScheme').mockImplementation();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('loadColorScheme', () => {
  it('is dark when nothing was chosen', async () => {
    await expect(loadColorScheme()).resolves.toBe('dark');
    expect(setScheme).toHaveBeenCalledWith('dark');
  });

  it('applies the saved choice', async () => {
    await storage.setItem('colorScheme', 'light');
    await expect(loadColorScheme()).resolves.toBe('light');
    expect(setScheme).toHaveBeenCalledWith('light');
  });

  it('ignores a value that is not a scheme', async () => {
    await storage.setItem('colorScheme', 'purple');
    await expect(loadColorScheme()).resolves.toBe('dark');
  });

  it('falls back to dark when storage cannot be read', async () => {
    jest.spyOn(storage, 'getItem').mockRejectedValueOnce(new Error('disk'));
    await expect(loadColorScheme()).resolves.toBe('dark');
    expect(setScheme).toHaveBeenCalledWith('dark');
  });
});

describe('changeColorScheme', () => {
  it('applies the scheme and remembers it', async () => {
    await changeColorScheme('light');
    expect(setScheme).toHaveBeenCalledWith('light');
    await expect(storage.getItem('colorScheme')).resolves.toBe('light');
  });

  it('still applies it when it cannot be remembered', async () => {
    jest.spyOn(storage, 'setItem').mockRejectedValueOnce(new Error('disk'));
    await changeColorScheme('light');
    expect(setScheme).toHaveBeenCalledWith('light');
  });
});
