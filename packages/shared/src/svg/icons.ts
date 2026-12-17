// Icons as plain data, drawn by each client's <Icon>: <svg> on the web, react-native-svg on
// mobile. A shape is stroked in the ink colour, or painted when it has a `fill`: `true`
// for the ink colour, or its own colour (a brand's, kept in every theme).
export type IconShape = (
  | { kind: 'circle'; cx: number; cy: number; r: number }
  | { kind: 'path'; d: string }
) & { fill?: true | string };

export type IconData = {
  viewBox: { width: number; height: number };
  // Only for stroked shapes.
  strokeWidth?: number;
  shapes: readonly IconShape[];
};

// How a client paints one shape; `ink` is its text colour ('currentColor' on the web).
export function shapePaint(
  shape: IconShape,
  ink: string,
): { fill: string; stroke: string } {
  const { fill } = shape;
  return fill === undefined
    ? { fill: 'none', stroke: ink }
    : { fill: fill === true ? ink : fill, stroke: 'none' };
}

// The AREA mark (mock/style/wire.html): a filled and an outlined plug joined by a wire.
export const logoIcon: IconData = {
  viewBox: { width: 44, height: 20 },
  strokeWidth: 2,
  shapes: [
    { kind: 'circle', cx: 10, cy: 10, r: 8, fill: true },
    { kind: 'path', d: 'M18 10h8' },
    { kind: 'circle', cx: 34, cy: 10, r: 7 },
  ],
};

// Google's own "G" (Sign in with Google branding): its colours are fixed, never the theme's.
export const googleIcon: IconData = {
  viewBox: { width: 48, height: 48 },
  shapes: [
    {
      kind: 'path',
      fill: '#EA4335',
      d: 'M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z',
    },
    {
      kind: 'path',
      fill: '#4285F4',
      d: 'M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z',
    },
    {
      kind: 'path',
      fill: '#FBBC05',
      d: 'M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z',
    },
    {
      kind: 'path',
      fill: '#34A853',
      d: 'M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z',
    },
  ],
};

// The Timer service has no brand: a clock in the Wire line style.
export const timerIcon: IconData = {
  viewBox: { width: 24, height: 24 },
  strokeWidth: 2,
  shapes: [
    { kind: 'circle', cx: 12, cy: 12, r: 9 },
    { kind: 'path', d: 'M12 7v5l3 2' },
  ],
};
