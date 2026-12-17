# AREA

An automation platform in the style of IFTTT and Zapier, built for Epitech's 3rd year. Users chain an
**Action** from one service to a **REAction** in another. AREA has an application server (REST API and
background worker), a web client and an Android client, in English and French.

**Status:** accounts, sign-in, connecting GitHub and the web workflow builder (list, build, save,
turn on and off) are in place, with GitHub's "New issue" Action and "Comment on an issue" and "Add label"
REActions.
Run history, Google sign-in in the clients and the other services are not implemented yet. See
[planning/services.md](planning/services.md) and [planning/features.md](planning/features.md) for what
is planned.

## Tech stack

| Part | Stack | Why |
| --- | --- | --- |
| Server | TypeScript, NestJS, pg-boss | [ADR 0001](docs/adr/0001-backend-typescript-nestjs.md), [ADR 0007](docs/adr/0007-workflow-engine.md) |
| Web | React, Vite | [ADR 0002](docs/adr/0002-web-frontend-react.md) |
| Mobile | React Native, Expo (Android) | [ADR 0003](docs/adr/0003-mobile-react-native-expo.md) |
| Database | PostgreSQL 17 | [ADR 0004](docs/adr/0004-persistence-postgresql.md) |
| Email | SMTP, Mailpit in development | [ADR 0008](docs/adr/0008-transactional-email.md) |

## Getting started

### Prerequisites

- [Git](https://git-scm.com/downloads), with an
  [SSH key on GitHub](https://docs.github.com/en/authentication/connecting-to-github-with-ssh)
  (the repository is private)
- [Docker](https://docs.docker.com/get-docker/) with Compose v2
- OpenSSL (on Windows, use Git Bash)
- For the mobile app: an Android phone or emulator. [adb](https://developer.android.com/tools/releases/platform-tools)
  is optional.

Everything builds in Docker. The Android build needs about 10 GB of disk space.

### Configure

```bash
git clone git@github.com:EpitechPGE3-2026/G-YEP-500-LIL-5-1-area-14.git
cd G-YEP-500-LIL-5-1-area-14
cp .env.example .env
```

Before the first start, fill in these values in `.env`. The file explains every variable.

| Variable | Value |
| --- | --- |
| `POSTGRES_PASSWORD` | letters, digits and `- . _ ~` only |
| `JWT_SECRET` | `openssl rand -base64 48` |
| `TOKEN_ENCRYPTION_KEYS` | `v1:` + `openssl rand -base64 32` |
| `TOKEN_ENCRYPTION_ACTIVE_KEY_ID` | `v1` |

### Run

```bash
docker compose up --build -d
curl http://localhost:8080/api/health   # {"status":"ok",...} within a minute
```

| URL | What |
| --- | --- |
| <http://localhost:8081> | web client |
| <http://localhost:8080/api/docs> | API reference (Swagger UI) |
| <http://localhost:8080/about.json> | catalogue of services, Actions and REActions |
| <http://localhost:8025> | Mailpit, which catches every email (`dev` profile) |

`docker compose down` stops everything. Add `-v` to also delete the database.

### Build and install the Android app

```bash
mkdir -p out                  # otherwise Docker creates it as root
docker compose run --rm apk   # writes out/area.apk
adb install -r out/area.apk
adb reverse tcp:8080 tcp:8080 # the app calls http://localhost:8080 by default
```

Without adb, copy the APK to the phone, then set **Settings → Server address** in the app to
`http://<your computer's IP>:8080`. On the emulator, use `http://10.0.2.2:8080`.

The APK targets phones (`arm64-v8a`) and emulators (`x86_64`). Build one only to halve the
build time:

```bash
docker compose run --rm -e ARCHS=arm64-v8a apk   # phone only
docker compose run --rm -e ARCHS=x86_64 apk      # emulator or Waydroid only
```

The first build takes about 10 minutes, the next ones under a minute. The compiled C++
(`ccache` volume) and the Android project with its build outputs, the native libraries'
included (`android-project` volume), are kept between builds. If a removed native library or plugin still shows up in the app,
delete the project and build again:

```bash
docker volume rm area_android-project
```

On Linux, `./scripts/run-waydroid.sh` rebuilds an `x86_64` APK while Waydroid boots,
then installs it with adb and opens the app. Pass an APK path to install that one instead,
without building.

## Usage

1. Choose **Create account** on the web or in the app. The password needs at least 12 characters.
2. Open the confirmation email in Mailpit, follow its link and enter your password again.
3. Sign in.

You can change the language in the web header, or in **Settings → Language** on mobile.

## Documentation

| Topic | Document |
| --- | --- |
| API: routes, authentication, errors, rate limits, versioning | [docs/architecture/api.md](docs/architecture/api.md) |
| API contract | [openapi.json](openapi.json) |
| Database model, migrations, backup | [docs/architecture/database.md](docs/architecture/database.md) |
| Background jobs and hooks | [docs/architecture/hooks-pg-boss.md](docs/architecture/hooks-pg-boss.md) |
| Where every file goes | [docs/architecture/file-architecture.md](docs/architecture/file-architecture.md) |
| Architecture decisions | [docs/adr](docs/adr) |
| Dependencies | [ADR 0006](docs/adr/0006-third-party-dependencies.md) |
| Technology comparisons | [spikes](spikes) |

## Project structure

```
apps/server/       API and worker (NestJS)
apps/web/          web client (React)
apps/mobile/       Android client (Expo)
packages/shared/   API client generated from openapi.json, translations, design tokens
docs/              architecture and decisions
```

Details: [docs/architecture/file-architecture.md](docs/architecture/file-architecture.md).

## Development

With Node.js from [.nvmrc](.nvmrc), run `npm ci`. Then use `npm test`, `npm run lint`,
`npm run typecheck`, `npm run format:check`, and `npm run generate` (regenerates `openapi.json` and
the client). CI runs all of them ([.github/workflows/ci.yml](.github/workflows/ci.yml)).

Commit subjects follow `[F.LA][scope] type: description`. To enforce it, run
`git config core.hooksPath .githooks`.

## Troubleshooting

| Error | Fix |
| --- | --- |
| `set POSTGRES_PASSWORD in .env` | create `.env` and set `POSTGRES_PASSWORD` |
| `password authentication failed for user "area"` | the database keeps the password it was created with: put the old one back, or `docker compose down -v` |
| `Pool overlaps with other one on this address space` | another Docker network overlaps `172.20.0.0/24`: remove it with `docker network rm <name>` |
| `port is already allocated` | free port 8080, 8081, 8025 or 1025 |
| A second checkout uses the first one's database | the Compose project is always named `area`: stop the other checkout with `docker compose down` first, or start this one with `docker compose -p <other name> up` (the `172.20.0.0/24` network must then be free) |
| `out/ is not writable` | `mkdir -p out` (if it belongs to root, `sudo rm -r out` first) |
| The mobile app can't reach the server | check **Settings → Server address**, rerun `adb reverse`, or use your computer's IP |

## Authors

- Clovis Nedelec (clovis.nedelec@epitech.eu)
- Célestin Bailly (celestin.bailly@epitech.eu)
- Paul Dunas (paul.dunas@epitech.eu)
- Ethan Saintot (ethan.saintot@epitech.eu)
