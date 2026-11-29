# Frontend — recommendation

## Chosen technology

**React (TSX) + Vite**: 69 in the matrix, against Angular 59 and Svelte 49.

## The two criteria that drove the decision

- **Builder feasibility (weight 3): React 5 vs Angular 3 and Svelte 4.** The workflow builder is the core feature of the client, and React has the strongest canvas ecosystem for it.
- **Spike distance (weight 3): 5.** The spike hit the full target: `vite build`, `API_URL` injected at runtime by `docker-entrypoint-config.sh`, nginx on :8081. Svelte (3) served on :5173 and never called the backend.

## Trade-off knowingly accepted and how we survive it

React is a library, not a framework: no built-in router, forms or i18n, and it scores 4 on testing where Angular scores 5. Mitigation: we pick the stack on day 1 and never reopen it: React Router, TanStack Query, react-hook-form, react-i18next, an OpenAPI-generated client, and Vitest + RTL + Playwright. We add eslint-plugin-jsx-a11y and axe to CI to hold WCAG AA. The same TypeScript and API client carry over to React Native.
