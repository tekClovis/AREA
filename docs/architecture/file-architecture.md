# File architecture

**Status:** accepted · **Related:** [ADR 0006](../adr/0006-third-party-dependencies.md), [hooks-pg-boss.md](hooks-pg-boss.md)

Where every file goes. A file with no place here gets one added in the same PR.

## Repository

```
apps/server/        NestJS, api + worker, one image
apps/web/           React + Vite
apps/mobile/        Expo (Android)
packages/shared/    @area/shared: Orval client, i18n, tokens
openapi.json        the contract, emitted by the server, committed
compose.yaml  .env.example  tsconfig.base.json  eslint.config.js
scripts/            restore.sh, APK build
docs/  planning/  spikes/ (never imported)
```

- The server never imports `@area/shared`; `openapi.json` is the only bridge.
- `@area/shared` has no DOM or React Native code.
- Dockerfiles sit at each app root and build from the repo root.

## Server

```
src/
  main.ts  app.module.ts         api: HTTP, only sends jobs
  app.ts                         HTTP setup (helmet, proxy, prefix), shared with tests
  worker.ts  worker.module.ts    worker: pg-boss handlers, no HTTP
  config/  db/schema/  crypto/  health/  openapi/  boss/
  auth/          register, login, refresh, Google OIDC
  connections/   generic connect flow: OAuth2, refresh, needs_reauth
  integrations/  one folder per provider; http.ts maps HTTP errors to node errors
  nodes/         node interface, registry, condition node, value ↔ text
  catalog/  workflows/  engine/  hooks/
drizzle/         generated SQL migrations, committed
test/            integration tests (testcontainers)
```

- One Nest module per folder: `<x>.module.ts`, `.controller.ts`, `.service.ts`, `.schemas.ts` (Zod).
- All tables are in `db/schema/`; applied migrations are never edited.

**Adding a service** = one folder, plus its texts:

```
integrations/github/
  github.provider.ts      connect: { kind: 'oauth2', urls, scopes, env names }
  github.client.ts        API calls: base URL, headers, errors via http.ts
  new-issue.trigger.ts
catalog/i18n/en.json      "github": { name, nodes: { new_issue: { name, description, params } } }
catalog/i18n/fr.json      same keys; a missing one falls back to English
```

`connections/` runs the flow for every `oauth2` provider. Non-OAuth providers (Telegram) declare another `kind` and keep their handler in their folder. Register the folder in `integrations/integrations.ts`. Shapes: #46, #51. Texts: [api.md §10](api.md#10-catalogue-languages).

## Shared, web, mobile

```
packages/shared/src/   api/generated.ts (Orval, never hand-edited)  api/fetcher.ts  i18n/{en,fr}.json  tokens/  svg/ (icons as data)
apps/web/src/          main.tsx  routes/  features/{auth,services,workflows,builder}/  components/
apps/web/e2e/          Playwright + axe
apps/mobile/app/       expo-router routes
apps/mobile/src/       features/{auth,settings,workflows}/  components/
```

Routes stay thin; logic lives in `features/<feature>/`; UI used by several features goes in `components/`.

Icons live once in `packages/shared/src/svg/` as data (view box and shapes); each client draws them with its `components/icon.tsx`: `<svg>` on the web, `react-native-svg` on mobile.

## Tests

Unit tests sit next to the code (`x.spec.ts` server, `x.test.tsx` clients). Server integration tests go in `apps/server/test/`, web end-to-end tests in `apps/web/e2e/`.

## Naming

| Kind               | Rule                                            | Example                              |
| ------------------ | ----------------------------------------------- | ------------------------------------ |
| Files and folders  | kebab-case                                      | `workflow-list.tsx` → `WorkflowList` |
| Nodes              | `<name>.trigger.ts`, `.reaction.ts`, `.node.ts` | `new-issue.trigger.ts`               |
| Node type id       | `<provider>.<snake_name>`                       | `github.new_issue`                   |
| Tables and columns | snake_case                                      | `service_connection.needs_reauth`    |
| pg-boss queues     | `<domain>.<verb>`                               | `hook.poll`, `workflow.run`          |
| Env variables      | UPPER_SNAKE, provider prefix                    | `GITHUB_CLIENT_ID`                   |
