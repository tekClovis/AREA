# AREA PROJECT - English version 🇬🇧

[Lien vers la version française / Link to the French version](README_FR.md)

AREA is an automation platform inspired by IFTTT and Zapier. A user connects third-party services (GitHub, Gmail, Todoist, Telegram, Timer) and builds workflows: one trigger (an Action), an optional condition, then one or more REActions. The server runs the workflows on its own, even when no client is open.

| Part | Role | Stack |
| --- | --- | --- |
| Application server | API, business logic, hooks and workflow engine | TypeScript, NestJS ([ADR 0001](docs/adr/0001-backend-typescript-nestjs.md)), PostgreSQL 17 ([ADR 0004](docs/adr/0004-persistence-postgresql.md)) |
| Web client | Account, services, workflow builder | React + Vite ([ADR 0002](docs/adr/0002-web-frontend-react.md)) |
| Mobile client (Android) | Account, workflow list and run history, configurable server address | React Native + Expo ([ADR 0003](docs/adr/0003-mobile-react-native-expo.md)) |

The whole stack is built and run with Docker Compose.

## Project status

> ⚠️ The MVP is in progress. The application code, `compose.yaml`, `.env.example` and the APK build are **not implemented yet**. For now the repository holds the decisions (`docs/`), the plan (`planning/`) and the exploratory code (`spikes/`). Progress is tracked in [planning/mvp-issues.md](planning/mvp-issues.md).

## How to install and launch the project

Follow the guide: [docs/user_docs/installation_and_launch.md](docs/user_docs/installation_and_launch.md).

In short (target procedure, see the status above):

```bash
git clone git@github.com:EpitechPGE3-2026/G-YEP-500-LIL-5-1-area-14.git
cd G-YEP-500-LIL-5-1-area-14
cp .env.example .env
docker compose up --build
```

## Public API

The server describes its API with OpenAPI ([ADR 0006](docs/adr/0006-third-party-dependencies.md)). Both endpoints are **not implemented yet** ([#36](https://github.com/tekClovis/AREA/issues/36)):

| Endpoint | Content |
| --- | --- |
| `GET /api/openapi.json` | The OpenAPI description of every endpoint |
| `GET /api/docs` | Swagger UI to browse and try the API |

## Documentation

| Document | Content |
| --- | --- |
| [docs/user_docs/installation_and_launch.md](docs/user_docs/installation_and_launch.md) | Install and launch the project |
| [docs/adr/](docs/adr/) | Architecture decision records: stack, project management, dependencies |
| [docs/architecture/file-architecture.md](docs/architecture/file-architecture.md) | Where every file of the repository goes |
| [docs/architecture/hooks-pg-boss.md](docs/architecture/hooks-pg-boss.md) | How hooks detect Actions and start workflows |
| [planning/mvp-issues.md](planning/mvp-issues.md) | MVP task breakdown |
| [planning/services.md](planning/services.md) | Services, Actions, REActions and target workflows |
| [planning/features.md](planning/features.md) | Additional features and their owners |
| [spikes/](spikes/) | Exploratory code written to choose the stack |
| `HOWTOCONTRIBUTE.md` | How to add services, Actions, REActions and nodes: **not written yet** |

## Contributing

- One branch per issue, named `<area>/<issue#>-<slug>`, cut from `dev` and merged into `dev` by pull request.
- Commit messages follow `[F.LA][scope] type: description`, for example `[E.SA][docs] docs: write the README`. A hook checks it; enable it once per clone:

```bash
git config core.hooksPath .githooks
```

## Contributors

* Clovis Nedelec (clovis.nedelec@epitech.eu)
* Paul Dunas (paul.dunas@epitech.eu)
* Célestin Bailly (celestin.bailly@epitech.eu)
* Ethan Saintot (ethan.saintot@epitech.eu)
