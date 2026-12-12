import { tokens } from '@area/shared';
import { useColorScheme } from 'react-native';

// The Wire colours for the device's light or dark mode (app.json: "automatic").
export function usePalette() {
  return tokens.color[useColorScheme() === 'dark' ? 'dark' : 'light'];
}
