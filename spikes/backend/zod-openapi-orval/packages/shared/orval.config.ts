import { defineConfig } from "orval";

// react-query hooks (web + mobile both use TanStack Query, ADR 0006) over plain fetch.
// The mutator adds the runtime base URL and throws on non-2xx; forceSuccessResponse makes
// the return type success-only so it matches, and the thrown error is ErrorType<error bodies>.
export default defineConfig({
  area: {
    input: { target: "../../openapi.json" },
    output: {
      target: "src/api/generated.ts",
      client: "react-query",
      httpClient: "fetch",
      mode: "single",
      override: {
        mutator: { path: "src/api/fetcher.ts", name: "apiFetch" },
        fetch: { forceSuccessResponse: true },
      },
    },
  },
});
