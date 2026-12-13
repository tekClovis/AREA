// The light/dark choice, set from Settings (the web app has the same toggle). Dark until the
// user picks one: the device's own setting is not followed.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance } from 'react-native';

export type ColorScheme = 'light' | 'dark';

export const DEFAULT_COLOR_SCHEME: ColorScheme = 'dark';
const STORAGE_KEY = 'colorScheme';

function isColorScheme(value: string | null): value is ColorScheme {
  return value === 'light' || value === 'dark';
}

// At launch: applies the saved choice, else dark. Never rejects: unreadable storage must not
// keep the app on its splash screen.
export async function loadColorScheme(): Promise<ColorScheme> {
  let saved: string | null = null;
  try {
    saved = await AsyncStorage.getItem(STORAGE_KEY);
  } catch (err) {
    console.warn('Could not read the saved colour scheme', err);
  }
  const scheme = isColorScheme(saved) ? saved : DEFAULT_COLOR_SCHEME;
  Appearance.setColorScheme(scheme);
  return scheme;
}

// The switch applies even if remembering it fails: it then lasts until restart.
export async function changeColorScheme(scheme: ColorScheme): Promise<void> {
  Appearance.setColorScheme(scheme);
  try {
    await AsyncStorage.setItem(STORAGE_KEY, scheme);
  } catch (err) {
    console.warn('Could not save the colour scheme', err);
  }
}
