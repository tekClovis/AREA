import { tokens } from '@area/shared';
import { useColorScheme } from 'react-native';

// The Wire colours for the scheme in effect (color-scheme.ts): the device's unless Settings forces one.
export function usePalette() {
  return tokens.color[useColorScheme() === 'dark' ? 'dark' : 'light'];
}
