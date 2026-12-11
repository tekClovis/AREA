import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC emits the decorator metadata Nest's dependency injection reads; esbuild does not.
export default defineConfig({
  plugins: [swc.vite()],
  test: {
    env: {
      TOKEN_ENCRYPTION_KEYS: `test:${Buffer.alloc(32, 7).toString('base64')}`,
      TOKEN_ENCRYPTION_ACTIVE_KEY_ID: 'test',
      JWT_SECRET: `${Buffer.alloc(32, 7).toString('base64')}`,
    },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // main.ts only binds port 8080; app.ts holds the setup it runs and is covered.
      // worker.ts only bootstraps the worker context, like main.ts.
      // openapi/emit.ts only writes the document; CI runs it and diffs openapi.json.
      exclude: [
        'src/**/*.spec.ts',
        'src/main.ts',
        'src/worker.ts',
        'src/openapi/emit.ts',
        'src/openapi/emit-env.ts',
      ],
      // Below these, `npm test` exits non-zero and CI fails.
      thresholds: {
        branches: 90,
        'src/config/**': { branches: 100 },
      },
    },
  },
});
