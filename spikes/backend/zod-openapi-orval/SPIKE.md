# Spike — nestjs-zod → OpenAPI → Orval

- **Owner:** Clovis Nédélec
- **Date:** 2026-12-02
- **Issue:** #24, ADR [0006](../../../docs/adr/0006-third-party-dependencies.md) "To prove"

## Result: passed

`docker compose run --rm --build prove` (NestJS 12.6.3, nestjs-zod 5.6.0, zod 4.6.7, @nestjs/swagger 12.1.3, orval 8.51.0, TypeScript 6.0.3) exits 0:

```
ok - committed openapi.json and generated client are up to date
ok - tsc --noEmit (success + error types, every @ts-expect-error fires)
ok - 201 {"id":"9f45ef28-…","email":"4c198716-…@example.com"} (password stripped)
ok - 409 {"message":"Email already registered","error":"Conflict","statusCode":409} -> Conflict: Email already registered
ok - 400 {"statusCode":400,"message":"Validation failed","errors":[{"origin":"string","code":"invalid_format","format":"email",…,"path":["email"],"message":"Invalid email address"}]} -> invalid email: Invalid email address
PASS
```

- One endpoint, `POST /api/auth/register`: Zod body via `createZodDto`, 201 via `@ZodResponse` (the serializer strips the `password` the handler returns), 400 and 409 via `@ApiBadRequestResponse` / `@ApiConflictResponse({ type: Dto.Output })`. `cleanupOpenApiDoc` is required.
- `openapi.json` is written by bootstrapping the app without listening (`emit-openapi.ts`), then Orval writes `packages/shared/src/api/generated.ts`. `prove` regenerates both and diffs them against the committed files.
- Orval mode: **`react-query` + `httpClient: 'fetch'` + a mutator + `forceSuccessResponse`**. Web and mobile both use TanStack Query. The mutator adds a runtime base URL (mobile reads the server address from storage) and throws on non-2xx. The return type is then success-only and the thrown error is `ErrorType<ValidationErrorOutput | ConflictErrorOutput>`, discriminated by the body's literal `statusCode`.
- Platform-neutral: the output imports only `@tanstack/react-query` and our `fetcher.ts`, and type-checks with `lib: ["ES2023"]` (no DOM).
- The types are real: the consumer has 6 `@ts-expect-error` lines (wrong body, stripped field, 400 field on a 409 body, …). Removing `@ApiConflictResponse` and regenerating makes `tsc` fail (`Property 'error' does not exist on type 'ValidationErrorOutput'`).

## For the real repo

- Keep A+Z; the fallback (hand-written `@nestjs/swagger` decorators) is not needed.
- **nestjs-zod 5.6.0 declares peers `@nestjs/common` ^10 || ^11 and `@nestjs/swagger` ≤ ^11.** On Nest 12 `npm install` fails with `ERESOLVE`; a root `overrides` entry for `nestjs-zod` fixes it and everything above runs on Nest 12. Alternative: pin Nest 11.
- Give every error body a literal `statusCode` (`z.literal(409)`) so clients can narrow the error union.
- Set `operationIdFactory: (_, method) => method`, or Orval names the hook `useAuthControllerRegister`.
- Without the mutator, Orval's fetch mode does not throw on non-2xx but still types the hook's `TError` as the error bodies, so TanStack `onError` would never fire. Keep the throwing mutator.
- Orval reads `packages/shared/tsconfig.json` (NodeNext → `./fetcher.js` imports). Generate with that file present, or the CI diff fails.

## Not covered

- Rendering the hooks in React or React Native (the mutation runs through `MutationObserver`, no render).
- Query endpoints (`GET` + `useQuery` keys) and auth headers.
- The contract test (a deliberately wrong response fails CI), still its own ADR 0006 row.
- Importing `@area/shared` from an app at runtime: the consumer imports `../src`.
