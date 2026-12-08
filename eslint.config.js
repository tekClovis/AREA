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
);
