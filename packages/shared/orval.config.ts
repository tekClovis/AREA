import { defineConfig } from 'orval';

// The mutator (apiFetch) throws on non-2xx, so forceSuccessResponse types each hook as success-only.
export default defineConfig({
  area: {
    input: { target: '../../openapi.json' },
    output: {
      target: 'src/api/generated.ts',
      client: 'react-query',
      httpClient: 'fetch',
      mode: 'single',
      override: {
        mutator: { path: 'src/api/fetcher.ts', name: 'apiFetch' },
        fetch: { forceSuccessResponse: true },
      },
    },
  },
});
