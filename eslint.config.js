import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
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
    'apps/server/drizzle/',
    'packages/shared/src/api/generated.ts',
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
  prettier,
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
