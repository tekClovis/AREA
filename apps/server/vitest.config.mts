import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC emits the decorator metadata Nest's dependency injection reads; esbuild does not.
export default defineConfig({
  plugins: [swc.vite()],
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // main.ts only binds port 8080; app.ts holds the setup it runs and is covered.
      exclude: ['src/**/*.spec.ts', 'src/main.ts'],
      // Below these, `npm test` exits non-zero and CI fails.
      thresholds: {
        branches: 90,
        'src/config/**': { branches: 100 },
      },
    },
  },
});
