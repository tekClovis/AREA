# AREA PROJECT - Version française 🇫🇷

[Link to the English version / Lien vers la version anglaise](README.md)

AREA est une plateforme d'automatisation inspirée d'IFTTT et de Zapier. Un utilisateur connecte des services tiers (GitHub, Gmail, Todoist, Telegram, Timer) et construit des workflows : un déclencheur (une Action), une condition facultative, puis une ou plusieurs REActions. Le serveur exécute les workflows tout seul, même quand aucun client n'est ouvert.

| Partie | Rôle | Stack |
| --- | --- | --- |
| Serveur d'application | API, logique métier, hooks et moteur de workflows | TypeScript, NestJS ([ADR 0001](docs/adr/0001-backend-typescript-nestjs.md)), PostgreSQL 17 ([ADR 0004](docs/adr/0004-persistence-postgresql.md)) |
| Client web | Compte, services, éditeur de workflows | React + Vite ([ADR 0002](docs/adr/0002-web-frontend-react.md)) |
| Client mobile (Android) | Compte, liste des workflows et historique des exécutions, adresse du serveur réglable | React Native + Expo ([ADR 0003](docs/adr/0003-mobile-react-native-expo.md)) |

Toute la stack se construit et se lance avec Docker Compose.

## État du projet

> ⚠️ Le MVP est en cours. Le code de l'application, `compose.yaml`, `.env.example` et le build de l'APK sont **non implémentés pour le moment**. Pour l'instant, le dépôt contient les décisions (`docs/`), le plan (`planning/`) et le code exploratoire (`spikes/`). L'avancement est suivi dans [planning/mvp-issues.md](planning/mvp-issues.md).

## Comment installer et lancer le projet

Suivez le guide : [docs/user_docs/installation_and_launch_fr.md](docs/user_docs/installation_and_launch_fr.md).

En bref (procédure cible, voir l'état ci-dessus) :

```bash
git clone git@github.com:EpitechPGE3-2026/G-YEP-500-LIL-5-1-area-14.git
cd G-YEP-500-LIL-5-1-area-14
cp .env.example .env
docker compose up --build
```

## API publique

Le serveur décrit son API avec OpenAPI ([ADR 0006](docs/adr/0006-third-party-dependencies.md)). Les deux endpoints sont **non implémentés pour le moment** ([#36](https://github.com/tekClovis/AREA/issues/36)) :

| Endpoint | Contenu |
| --- | --- |
| `GET /api/openapi.json` | La description OpenAPI de tous les endpoints |
| `GET /api/docs` | Swagger UI pour parcourir et tester l'API |

## Documentation

| Document | Contenu |
| --- | --- |
| [docs/user_docs/installation_and_launch_fr.md](docs/user_docs/installation_and_launch_fr.md) | Installer et lancer le projet |
| [docs/adr/](docs/adr/) | Architecture decision records : stack, gestion de projet, dépendances (en anglais) |
| [docs/architecture/file-architecture.md](docs/architecture/file-architecture.md) | L'emplacement de chaque fichier du dépôt (en anglais) |
| [docs/architecture/hooks-pg-boss.md](docs/architecture/hooks-pg-boss.md) | Comment les hooks détectent les Actions et lancent les workflows (en anglais) |
| [planning/mvp-issues.md](planning/mvp-issues.md) | Découpage du MVP en tâches (en anglais) |
| [planning/services.md](planning/services.md) | Services, Actions, REActions et workflows visés (en anglais) |
| [planning/features.md](planning/features.md) | Fonctionnalités additionnelles et leurs responsables (en anglais) |
| [spikes/](spikes/) | Code exploratoire écrit pour choisir la stack |
| `HOWTOCONTRIBUTE.md` | Comment ajouter des services, Actions, REActions et nœuds : **non écrit pour le moment** |

## Contribuer

- Une branche par issue, nommée `<domaine>/<n° issue>-<slug>`, créée depuis `dev` et fusionnée dans `dev` par pull request.
- Les messages de commit suivent `[F.LA][scope] type: description`, par exemple `[E.SA][docs] docs: write the README`. Un hook le vérifie ; activez-le une fois par clone :

```bash
git config core.hooksPath .githooks
```

## Contributeurs

* Clovis Nedelec (clovis.nedelec@epitech.eu)
* Paul Dunas (paul.dunas@epitech.eu)
* Célestin Bailly (celestin.bailly@epitech.eu)
* Ethan Saintot (ethan.saintot@epitech.eu)
