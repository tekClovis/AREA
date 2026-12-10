// The Wire style (mock/style/wire.html). Sizes are unitless: React Native wants
// numbers, the web adds px. Each app loads the Geist font file itself.
export const tokens = {
  color: {
    light: {
      canvas: '#FFFFFF',
      surface: '#F1F1F1',
      ink: '#000000',
      muted: '#5E5E5E',
    },
    dark: {
      canvas: '#000000',
      surface: '#1F1F1F',
      ink: '#FFFFFF',
      muted: '#A3A3A3',
    },
  },
  font: {
    family: 'Geist',
    weight: { regular: 400, semibold: 600 },
    size: { title: 34, heading: 22, body: 16, label: 13 },
  },
  // Cards are rounded 22; buttons are pills (fully rounded).
  radius: { card: 22, pill: 9999 },
} as const;
