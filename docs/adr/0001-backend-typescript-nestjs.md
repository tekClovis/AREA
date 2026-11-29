# 1. Use TypeScript / NestJS for the application server

**Date:** 2026-11-29

## Context

The server needs an OpenAPI contract, hooks running with no client open, OAuth2 / OIDC, and many third-party API calls. Three spikes shared the same target: `GET /ping` on `PORT`, run in Docker.

## Options

| Option | Matrix | Spike |
| --- | --- | --- |
| C# / .NET | **82** | Target + Docker in 30 min |
| TypeScript / NestJS | 72 | Target + `docker compose up` in 47 min |
| Rust / Axum | 58 | `/ping` in < 30 min, no Docker |

## Decision

**NestJS**, overruling C#'s 10-point lead, because the matrix scores each layer alone:

- **Stack coherence:** one TypeScript stack across server, web ([0002](0002-web-frontend-react.md)) and mobile ([0003](0003-mobile-react-native-expo.md)), with shared DTOs.
- **Third-party ecosystem: 5**, the only 5. Connecting services is AREA's core.
- **PostgreSQL driver: 5** ([0004](0004-persistence-postgresql.md)).

## Consequences

- **+** Types and the API client are shared by all three parts.
- **−** C# is stronger on hooks, OAuth (5 vs 4) and security (5 vs 3). → Passport + `openid-client`, `npm audit` in CI.
- **−** Node runs on a single thread. → Pollers run in a separate worker that claims jobs with `FOR UPDATE SKIP LOCKED`.
- **−** The OpenAPI contract is not proven yet. → A follow-up spike: `@nestjs/swagger` plus one contract test.

## Evidence

[Spikes](../../spikes/backend/) · [MATRIX](../../spikes/backend/MATRIX.md) · [DISTANCE](../../spikes/backend/DISTANCE.md)
