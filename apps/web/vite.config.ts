import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  server: {
    // Same origin in development, like nginx in the container (docs/architecture/api.md §1).
    // changeOrigin stays false: the API compares Origin with Host, so Host must stay localhost:5173.
    proxy: { '/api': { target: 'http://localhost:8080' } },
  },
  test: {
    environment: 'jsdom',
  },
});
