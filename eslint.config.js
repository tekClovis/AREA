import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  // Lint only the workspaces and root configs; everything else is skipped.
  globalIgnores([
    '*',
    '!apps/',
    '!packages/',
    '!*.config.js',
    '**/dist/',
    '**/build/',
    '**/coverage/',
    '**/.expo/',
    'apps/mobile/android/',
    'apps/mobile/ios/',
    'apps/server/drizzle/',
    'packages/shared/src/api/generated.ts',
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
  prettier,
  {
    // WCAG AA is not automatic (docs/adr/0002-web-frontend-react.md).
    files: ['apps/web/**/*.{ts,tsx}'],
    extends: [
      jsxA11y.flatConfigs.recommended,
      reactHooks.configs.flat['recommended-latest'],
    ],
  },
  {
    // Accessibility lint for mobile (react-native-a11y) comes with the first real screens.
    files: ['apps/mobile/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat['recommended-latest']],
  },
  {
    // #38: every response in the server tests is checked against openapi.json.
    files: ['apps/server/**/*.spec.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'supertest',
              message:
                'Use request from test/contract.ts: it checks every response against openapi.json.',
            },
          ],
        },
      ],
    },
  },
);
