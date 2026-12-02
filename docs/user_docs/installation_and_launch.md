# Installation and launch

[Lien vers la version française / Link to the French version](installation_and_launch_fr.md)

> ⚠️ **Status:** the stack cannot be launched yet. `.env.example` ([#34](https://github.com/tekClovis/AREA/issues/34)), `compose.yaml` ([#29](https://github.com/tekClovis/AREA/issues/29)) and the APK build ([#33](https://github.com/tekClovis/AREA/issues/33)) are **not implemented yet**. This guide describes the target procedure from the [MVP plan](../../planning/mvp-issues.md). Values marked *not decided yet* will be filled in when those issues are merged.

## 1. Prerequisites

On your computer:

| Tool | Why | Check |
| --- | --- | --- |
| [Git](https://git-scm.com/install/) | Clone the repository | `git --version` |
| [SSH key added to your GitHub account](https://docs.github.com/en/authentication/connecting-to-github-with-ssh) | Clone over SSH | `ssh -T git@github.com` |
| [Docker](https://docs.docker.com/get-started/get-docker/) with Docker Compose v2 | Build and run the whole stack | `docker --version` and `docker compose version` |

For the mobile client:

- an Android phone on the same network (Wi-Fi) as the computer;
- a way to send the APK to the phone: [LocalSend](https://localsend.org/) or a USB cable.

## 2. Get the project

```bash
git clone git@github.com:EpitechPGE3-2026/G-YEP-500-LIL-5-1-area-14.git
```

Then go into the project folder:

```bash
cd G-YEP-500-LIL-5-1-area-14
```

## 3. Configure the environment

*Not implemented yet ([#34](https://github.com/tekClovis/AREA/issues/34)).*

Copy the example file:

```bash
cp .env.example .env
```

Then open `.env` and fill in every value: `.env.example` describes each variable. `.env` holds secrets (keys, OAuth client secrets). It is ignored by git: never commit it.

## 4. Launch the stack

*Not implemented yet ([#29](https://github.com/tekClovis/AREA/issues/29)).*

```bash
docker compose up --build
```

The first build downloads the images and the dependencies, so it can take several minutes. Add `-d` to run the stack in the background.

The stack starts the database (PostgreSQL), the API server, the worker that runs the hooks, the web client and Mailpit, which catches the confirmation e-mails in development.

| What | Address |
| --- | --- |
| Web client | <http://localhost:8081> (planned port) |
| API server | Port *not decided yet* |
| API documentation (Swagger UI) | `<API server address>/api/docs` |
| Mailpit (confirmation e-mails) | Port *not decided yet* |

## 5. Install the Android app

*Not implemented yet ([#33](https://github.com/tekClovis/AREA/issues/33)).*

1. **Build the APK.** The Docker Compose command and the folder where the APK lands are *not decided yet*.
2. **Send the APK to the phone**, with LocalSend (phone and computer on the same Wi-Fi) or with a USB cable (choose "File transfer" on the phone, then copy the APK into `Download`).
3. **Install it.** Open the APK from the phone's Files app. When Android asks, allow this app to install unknown apps. Google Play Protect may scan the app before installing it.
4. **Set the server address.** Open AREA, go to the settings and enter `http://<computer IP>:<API server port>`. Do not use `localhost`: on the phone, `localhost` is the phone itself.

To find the computer's IP address on the local network:

| System | Command |
| --- | --- |
| Linux | `hostname -I` |
| macOS | `ipconfig getifaddr en0` |
| Windows | `ipconfig` (line "IPv4 Address") |

If the app cannot reach the server, check that the phone and the computer are on the same network, and that the computer's firewall allows the API server port.

## 6. Stop the project

- Press `Ctrl + C` in the terminal where `docker compose up` runs.
- If the stack runs in the background (`-d`), run this from the project folder:

```bash
docker compose down
```

- To also delete the Docker volumes, run the command below. **Every piece of data is lost** (accounts, workflows, history):

```bash
docker compose down -v
```

[Back to the main documentation](../../README.md)
