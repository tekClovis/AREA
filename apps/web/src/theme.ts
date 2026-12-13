// Mantine theme from the shared Wire tokens (mock/style/wire.html); the web adds px.
// Colours are CSS variables switched by the colour scheme, so components never hold a hex.
import { tokens } from '@area/shared';
import type { CSSProperties } from 'react';
import {
  Button,
  createTheme,
  Input,
  SegmentedControl,
  Tabs,
  type CSSVariablesResolver,
} from '@mantine/core';

const px = (n: number) => `${n}px`;

const scheme = (c: (typeof tokens.color)['light' | 'dark']) => ({
  '--area-canvas': c.canvas,
  '--area-surface': c.surface,
  '--area-ink': c.ink,
  '--area-muted': c.muted,
  '--mantine-color-body': c.canvas,
  '--mantine-color-text': c.ink,
  '--mantine-color-dimmed': c.muted,
});

export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {},
  light: scheme(tokens.color.light),
  dark: scheme(tokens.color.dark),
});

const family = `${tokens.font.family}, system-ui, sans-serif`;

export const theme = createTheme({
  fontFamily: family,
  headings: {
    fontFamily: family,
    fontWeight: String(tokens.font.weight.semibold),
    sizes: {
      h1: { fontSize: px(tokens.font.size.title), lineHeight: '1.1' },
      h2: { fontSize: px(tokens.font.size.heading), lineHeight: '1.25' },
    },
  },
  fontSizes: {
    sm: px(tokens.font.size.label),
    md: px(tokens.font.size.body),
  },
  defaultRadius: px(tokens.radius.card),
  components: {
    // Filled: ink pill. Outline: ink border, no fill.
    Button: Button.extend({
      defaultProps: { size: 'lg', radius: px(tokens.radius.pill) },
      vars: (_theme, props) => ({
        root:
          props.variant === 'outline'
            ? {
                '--button-bg': 'transparent',
                '--button-hover': 'var(--area-surface)',
                '--button-color': 'var(--area-ink)',
                '--button-bd': '1px solid var(--area-ink)',
              }
            : {
                '--button-bg': 'var(--area-ink)',
                '--button-hover': 'var(--area-ink)',
                '--button-color': 'var(--area-canvas)',
                '--button-bd': '1px solid var(--area-ink)',
              },
      }),
      styles: { root: { fontWeight: tokens.font.weight.semibold } },
    }),
    // Fields sit on the surface colour; the border only shows on focus.
    Input: Input.extend({
      defaultProps: { size: 'lg', variant: 'filled' },
      styles: {
        // Mantine reads this variable (not in its typed list) for the focus border.
        wrapper: { '--input-bd-focus': 'var(--area-ink)' } as CSSProperties,
        input: {
          backgroundColor: 'var(--area-surface)',
          color: 'var(--area-ink)',
        },
      },
    }),
    SegmentedControl: SegmentedControl.extend({
      defaultProps: { radius: px(tokens.radius.card), size: 'md' },
      vars: () => ({
        root: {
          '--sc-color': 'var(--area-canvas)',
        },
      }),
      styles: {
        root: { backgroundColor: 'var(--area-surface)' },
        label: { fontWeight: tokens.font.weight.semibold },
      },
    }),
    // Pills: the active one is an ink pill, like the filled Button.
    Tabs: Tabs.extend({
      defaultProps: { radius: px(tokens.radius.pill) },
      vars: () => ({
        root: {
          '--tabs-color': 'var(--area-ink)',
          '--tabs-text-color': 'var(--area-canvas)',
        },
      }),
    }),
  },
});
