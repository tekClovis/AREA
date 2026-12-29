// The light/dark/auto choice, set from Settings (the web app has the same three). Auto follows
// the device's own setting; it is the default until the user picks one.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance } from 'react-native';

export type ColorScheme = 'light' | 'dark' | 'auto';

export const DEFAULT_COLOR_SCHEME: ColorScheme = 'auto';
const STORAGE_KEY = 'colorScheme';

let choice: ColorScheme = DEFAULT_COLOR_SCHEME;
const listeners = new Set<() => void>();

function isColorScheme(value: string | null): value is ColorScheme {
  return value === 'light' || value === 'dark' || value === 'auto';
}

// 'unspecified' drops the app's override, so the device's setting applies again.
function apply(next: ColorScheme): void {
  choice = next;
  Appearance.setColorScheme(next === 'auto' ? 'unspecified' : next);
  listeners.forEach((listener) => listener());
}

// At launch: applies the saved choice, else auto. Never rejects: unreadable storage must not
// keep the app on its splash screen.
export async function loadColorScheme(): Promise<ColorScheme> {
  let saved: string | null = null;
  try {
    saved = await AsyncStorage.getItem(STORAGE_KEY);
  } catch (err) {
    console.warn('Could not read the saved colour scheme', err);
  }
  apply(isColorScheme(saved) ? saved : DEFAULT_COLOR_SCHEME);
  return choice;
}

// The switch applies even if remembering it fails: it then lasts until restart.
export async function changeColorScheme(scheme: ColorScheme): Promise<void> {
  apply(scheme);
  try {
    await AsyncStorage.setItem(STORAGE_KEY, scheme);
  } catch (err) {
    console.warn('Could not save the colour scheme', err);
  }
}

// The chosen value, not the applied one: auto stays auto whatever the device shows.
export function getColorSchemeChoice(): ColorScheme {
  return choice;
}

export function subscribeColorSchemeChoice(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
