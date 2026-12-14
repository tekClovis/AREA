import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  server: {
    // Same origin in development, like nginx in the container (docs/architecture/api.md §1).
    // changeOrigin stays false: the API compares Origin with Host, so Host must stay localhost:5173.
    proxy: {
      '/api': { target: 'http://localhost:8080' },
      // The catalogue, the one API route outside /api.
      '/about.json': { target: 'http://localhost:8080' },
    },
  },
  test: {
    environment: 'jsdom',
    coverage: {
      provider: 'v8',
      // Logic only: routes, main.tsx and the theme are wiring, checked by running the app.
      include: ['src/features/**/*.ts', 'src/i18n.ts'],
      exclude: ['src/**/*.test.ts'],
      // Below this, `npm test` exits non-zero and CI fails.
      thresholds: { branches: 90 },
    },
  },
});
