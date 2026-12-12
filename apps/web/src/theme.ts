// Mantine theme from the shared Wire tokens; the web adds px. The Geist file and the
// colour mapping come with the first page.
import { tokens } from '@area/shared';
import { createTheme } from '@mantine/core';

const px = (n: number) => `${n}px`;

export const theme = createTheme({
  fontFamily: `${tokens.font.family}, system-ui, sans-serif`,
  headings: {
    fontFamily: `${tokens.font.family}, system-ui, sans-serif`,
    sizes: {
      h1: { fontSize: px(tokens.font.size.title) },
      h2: { fontSize: px(tokens.font.size.heading) },
    },
  },
  fontSizes: {
    sm: px(tokens.font.size.label),
    md: px(tokens.font.size.body),
  },
  defaultRadius: px(tokens.radius.card),
});
