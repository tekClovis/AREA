import { tokens } from '@area/shared';
import { useColorScheme } from 'react-native';

// The Wire colours for the scheme chosen in Settings (color-scheme.ts), dark by default.
export function usePalette() {
  return tokens.color[useColorScheme() === 'dark' ? 'dark' : 'light'];
}
