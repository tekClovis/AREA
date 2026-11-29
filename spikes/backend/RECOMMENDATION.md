# Backend — recommendation

## Chosen technology

**TypeScript / NestJS**: 72, behind C# / .NET (82) and ahead of Rust / Axum (58). We overrule the 10-point gap because the matrix scores each layer in isolation, while NestJS is the only option that fits the whole stack (React, React Native, PostgreSQL).

## The two criteria that drove the decision

- **Third-party API ecosystem (w2): 5 vs 4 vs 2.** NestJS has the only 5. AREA's value is connecting services, and npm has an SDK or a mature HTTP/OAuth client for nearly every one.
- **Stack coherence (persistence driver w3, plus web and mobile reuse):** one language for server, web and mobile, with shared DTOs and one toolchain. The persistence matrix scores PostgreSQL's driver 5 for NestJS (Prisma / TypeORM). The spike reached the full target, `docker compose up --build`, in 47 min.

## Trade-off knowingly accepted and how we survive it

We give up C#'s lead on hooks (5 vs 4), OAuth (5 vs 4) and security (5 vs 3), and accept a single-threaded runtime. Mitigation: pollers run in a separate worker process (`@nestjs/schedule`) that claims jobs with `FOR UPDATE SKIP LOCKED` on PostgreSQL. OAuth uses Passport with `openid-client`; `npm audit` runs in CI. A short follow-up spike proves `@nestjs/swagger` plus one contract test.
