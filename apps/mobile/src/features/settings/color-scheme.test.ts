import storage from '@react-native-async-storage/async-storage';
import { Appearance } from 'react-native';
import {
  changeColorScheme,
  getColorSchemeChoice,
  loadColorScheme,
  subscribeColorSchemeChoice,
} from './color-scheme.ts';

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
  it('follows the device when nothing was chosen', async () => {
    await expect(loadColorScheme()).resolves.toBe('auto');
    expect(setScheme).toHaveBeenCalledWith('unspecified');
  });

  it('applies the saved choice', async () => {
    await storage.setItem('colorScheme', 'light');
    await expect(loadColorScheme()).resolves.toBe('light');
    expect(setScheme).toHaveBeenCalledWith('light');
  });

  it('ignores a value that is not a scheme', async () => {
    await storage.setItem('colorScheme', 'purple');
    await expect(loadColorScheme()).resolves.toBe('auto');
    expect(setScheme).toHaveBeenCalledWith('unspecified');
  });

  it('follows the device when storage cannot be read', async () => {
    jest.spyOn(storage, 'getItem').mockRejectedValueOnce(new Error('disk'));
    await expect(loadColorScheme()).resolves.toBe('auto');
    expect(setScheme).toHaveBeenCalledWith('unspecified');
  });

  it('makes the loaded choice the current one', async () => {
    await storage.setItem('colorScheme', 'dark');
    await loadColorScheme();
    expect(getColorSchemeChoice()).toBe('dark');
  });
});

describe('changeColorScheme', () => {
  it('applies the scheme and remembers it', async () => {
    await changeColorScheme('light');
    expect(setScheme).toHaveBeenCalledWith('light');
    await expect(storage.getItem('colorScheme')).resolves.toBe('light');
  });

  it('follows the device again when auto is chosen', async () => {
    await changeColorScheme('auto');
    expect(setScheme).toHaveBeenCalledWith('unspecified');
    await expect(storage.getItem('colorScheme')).resolves.toBe('auto');
  });

  it('still applies it when it cannot be remembered', async () => {
    jest.spyOn(storage, 'setItem').mockRejectedValueOnce(new Error('disk'));
    await changeColorScheme('light');
    expect(setScheme).toHaveBeenCalledWith('light');
    expect(getColorSchemeChoice()).toBe('light');
  });

  it('tells subscribers about the new choice', async () => {
    const listener = jest.fn();
    const unsubscribe = subscribeColorSchemeChoice(listener);
    await changeColorScheme('dark');
    unsubscribe();
    await changeColorScheme('light');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getColorSchemeChoice()).toBe('light');
  });
});
