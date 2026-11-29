# Spike — TypeScript / NestJS

- **Owner:** Clovis Nédélec
- **Timebox:** 47 min 
- **Date:** 2026-11-28

## Where we were when time ran out

Target reached: `GET /ping` → `200 {"status":"ok"}`, `PORT` honoured, runs via `docker compose up --build`. NestJS 12 (Express), built with `tsc`.

## What consumed the most minutes

 Installation and docker file setup, NestJS project creation, and TypeScript configuration.

## What we would need to go further

- Validation + OpenAPI (`ValidationPipe`, `@nestjs/swagger`)
- Tests (`@nestjs/testing`) and HTTP mocking
- Hook scheduler (`@nestjs/schedule`)
