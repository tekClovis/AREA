# AREA

AREA is the last 3rd-year Epitech project (excluding the EIP). It is an automation platform inspired by
IFTTT and Zapier, with three parts:

- an **application server** (REST API and a background worker),
- a **web client**,
- an **Android client**.

This README is in English only. The web and mobile apps are also available in **French**: pick
**Français** in the language menu (see [Change the language](#change-the-language)).

This guide takes you from a machine with nothing installed to a running product: download, build,
install and use.

## Contents

1. [Install the prerequisites](#1-install-the-prerequisites)
2. [Get the code](#2-get-the-code)
3. [Configure the environment](#3-configure-the-environment)
4. [Start the server and the web client](#4-start-the-server-and-the-web-client)
5. [Build the Android app](#5-build-the-android-app)
6. [Install the Android app](#6-install-the-android-app)
7. [Use AREA](#7-use-area)
8. [Endpoints and artifacts](#8-endpoints-and-artifacts)
9. [Public API](#9-public-api)
10. [Troubleshooting](#10-troubleshooting)

## 1. Install the prerequisites

Everything is built and run inside Docker: you do not need Node.js, Java or the Android SDK on your
machine.

| Tool | Why | Install |
| --- | --- | --- |
| Git | download the code | <https://git-scm.com/downloads> |
| Docker with Docker Compose v2 | build and run everything | Windows and macOS: [Docker Desktop](https://docs.docker.com/desktop/). Linux: [Docker Engine](https://docs.docker.com/engine/install/) and the [Compose plugin](https://docs.docker.com/compose/install/linux/) |
| OpenSSL | generate the secrets | already on Linux and macOS; on Windows, use the Git Bash terminal installed with Git |

To install the Android app you also need one of these:

- an **Android phone**,
- or an **Android emulator**, for example the one in [Android Studio](https://developer.android.com/studio).

[adb](https://developer.android.com/tools/releases/platform-tools) (Android platform-tools) is optional
but makes installing easier.

On Linux, to run `docker` without `sudo`, follow
[these steps](https://docs.docker.com/engine/install/linux-postinstall/).

Check that everything is installed:

```bash
git --version
docker --version
docker compose version
openssl version
```

Disk space: building the Android app needs about 10 GB. On our machine, the build image took 4.1 GB,
the Android SDK 2.7 GB and the Gradle cache 3.0 GB. The server and web images take about 0.5 GB.

## 2. Get the code

The repository is private: your GitHub account needs access to it, with an
[SSH key added to GitHub](https://docs.github.com/en/authentication/connecting-to-github-with-ssh).

```bash
git clone git@github.com:EpitechPGE3-2026/G-YEP-500-LIL-5-1-area-14.git
cd G-YEP-500-LIL-5-1-area-14
```

Every command below runs from this folder.

## 3. Configure the environment

All settings and secrets live in a `.env` file at the root of the repository. It is never committed.
Create it from the example:

```bash
cp .env.example .env
```

Then open `.env` in a text editor and fill in these values. Each variable is explained in the file
itself.

| Variable | Value |
| --- | --- |
| `POSTGRES_PASSWORD` | a password of your choice, with only letters, digits and `- . _ ~` |
| `JWT_SECRET` | the output of `openssl rand -base64 48` |
| `TOKEN_ENCRYPTION_KEYS` | `v1:` followed by the output of `openssl rand -base64 32` |
| `TOKEN_ENCRYPTION_ACTIVE_KEY_ID` | `v1` |

Generate the two secrets with:

```bash
openssl rand -base64 48
```

```bash
openssl rand -base64 32
```

Leave the other variables as they are for a local run. `COMPOSE_PROFILES=dev` also starts
[Mailpit](https://mailpit.axllent.org/), which catches every email the server sends, so you can read
them without a real mail server.

> Set `POSTGRES_PASSWORD` before the first start. The database keeps the password it was created
> with. To change it later, see [Troubleshooting](#10-troubleshooting).

## 4. Start the server and the web client

```bash
docker compose up --build -d
```

The first run builds the images, so it takes a few minutes. Later runs reuse them.

Check that the containers are running:

```bash
docker compose ps
```

You should see `db`, `api`, `worker`, `web` and `mailpit`. Then check the server's health:

```bash
curl http://localhost:8080/api/health
```

It answers `{"status":"ok",...}` once the database and the worker are both up. The worker reports
in once a minute, so right after the first start, wait up to a minute before checking.

The web client is now at <http://localhost:8081>.

Useful commands:

| Command | What it does |
| --- | --- |
| `docker compose logs -f api worker` | follow the server logs |
| `docker compose down` | stop everything and keep the data |
| `docker compose down -v` | stop everything and **delete** the database |

## 5. Build the Android app

```bash
mkdir -p out
```

```bash
docker compose run --rm apk
```

The app is written to **`out/area.apk`**.

- **Create `out` first.** Otherwise Docker creates it as root, and the build stops with
  `out/ is not writable`.
- **The first build takes several minutes.** It downloads the Android SDK, the NDK and the Gradle
  dependencies. Later builds reuse them from the `android-sdk` and `gradle-cache` Docker volumes.
- **The APK targets two architectures.** It contains `arm64-v8a` for phones and `x86_64` for
  emulators.
- **It installs directly.** It is signed with the Android debug key, so no extra signing step is
  needed. It is not meant for the Play Store.

## 6. Install the Android app

The app talks to the server on port 8080. Its default server address is `http://localhost:8080`, and
you can change it in the app's **Settings** screen. Pick one of these options.

### Option A: phone or emulator over USB, with adb

1. On a phone, enable
   [Developer options and USB debugging](https://developer.android.com/studio/debug/dev-options), then
   plug it in. An emulator needs nothing more.
2. Install the app:

   ```bash
   adb install -r out/area.apk
   ```

3. Make `localhost:8080` on the device reach your computer:

   ```bash
   adb reverse tcp:8080 tcp:8080
   ```

   The default address `http://localhost:8080` then works as is. Run this command again each time you
   reconnect the device.

### Option B: phone on the same Wi-Fi, without adb

1. Copy `out/area.apk` to the phone (cable, cloud drive, email…), open it, and allow the install when
   Android asks about apps from unknown sources.
2. Find your computer's local IP address:
   - Linux: `hostname -I`
   - macOS: `ipconfig getifaddr en0`
   - Windows: `ipconfig`
3. In the app, open **Settings**, set **Server address** to `http://<that address>:8080` (for example
   `http://192.168.1.10:8080`), and tap **Save**.

Your firewall must allow incoming connections on port 8080.

On the Android emulator, `http://10.0.2.2:8080` also reaches your computer, without adb.

## 7. Use AREA

### Create an account and sign in (web)

1. Open <http://localhost:8081> and choose **Create account**.
2. Enter your email address and a password.
3. Open Mailpit at <http://localhost:8025> and open the confirmation email.
4. Click its link. It opens the web client: enter your password and choose **Confirm account**.
5. Sign in with your email address and password.

### Create an account and sign in (mobile)

1. Open the AREA app. If needed, set the server address first (see
   [Install the Android app](#6-install-the-android-app)).
2. Choose **Create account**, or **Sign in** if you already have an account.
3. Open the confirmation link on your computer, as in the web steps above. The link points to the web
   client at `http://localhost:8081`, which your phone cannot reach.
4. Sign in in the app.

### Change the language

The apps are available in English and French. They start in your browser's or phone's language if it
is one of these two, and in English otherwise.

- **Web:** use the language menu in the page header.
- **Mobile:** open **Settings**, then **Language**.

Your choice is remembered.

### Not available yet

These parts are not implemented for now:

- connecting services, Actions and REActions,
- creating and running workflows (AREAs),
- run history,
- "Sign in with Google",
- `GET /about.json`.

## 8. Endpoints and artifacts

With the stack running (`docker compose up`):

| What | Where |
| --- | --- |
| Web client | <http://localhost:8081> |
| API (every route is under `/api`) | <http://localhost:8080/api> |
| Health check | <http://localhost:8080/api/health> |
| API documentation (Swagger UI) | <http://localhost:8080/api/docs> |
| OpenAPI document | <http://localhost:8080/api/openapi.json>, also committed as [`openapi.json`](openapi.json) |
| Mailpit (emails, `dev` profile only) | <http://localhost:8025> |
| Android app | `out/area.apk`, after `docker compose run --rm apk` |
| `about.json` | not implemented for now |

The web client also serves the API on its own origin: <http://localhost:8081/api/...> is forwarded to
the server. The database and Mailpit are not reachable from other machines.

## 9. Public API

The API is described by an OpenAPI document. Read it in the browser at
<http://localhost:8080/api/docs>, or open the committed [`openapi.json`](openapi.json).

| Method | Route | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/register` | create an account; sends the confirmation email |
| `POST` | `/api/auth/confirm` | confirm the email address |
| `POST` | `/api/auth/confirm/resend` | send the confirmation email again |
| `POST` | `/api/auth/login` | sign in |
| `POST` | `/api/auth/refresh` | get a new access token |
| `POST` | `/api/auth/logout` | sign out |
| `GET` | `/api/connections` | list the connected services |
| `POST` | `/api/connections/{provider}/start` | start connecting a service |
| `GET` | `/api/connections/{provider}/callback` | end of a service's OAuth flow |
| `DELETE` | `/api/connections/{provider}` | disconnect a service |
| `GET` | `/api/health` | state of the database and the worker |

No service can be connected yet: the `connections` routes exist, but no service is implemented.

- Requests and responses are JSON.
- Errors follow [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) (`application/problem+json`).
- A signed-in client sends its access token in `Authorization: Bearer <token>`.

Authentication, errors, rate limits and versioning are detailed in
[docs/architecture/api.md](docs/architecture/api.md). The other technical documents are in
[docs/architecture](docs/architecture), and the decisions in [docs/adr](docs/adr).

## 10. Troubleshooting

**`set POSTGRES_PASSWORD in .env`**
`.env` is missing or `POSTGRES_PASSWORD` is empty. Go back to
[Configure the environment](#3-configure-the-environment).

**`password authentication failed for user "area"` in the `api` or `worker` logs**
The database was created with another password. PostgreSQL reads `POSTGRES_PASSWORD` only when it
creates the database. Either put the old password back in `.env`, or delete the local database and
start again:

```bash
docker compose down -v
```

```bash
docker compose up --build -d
```

**`failed to create network area_area: ... Pool overlaps with other one on this address space`**
The stack uses the fixed subnet `172.20.0.0/24`, and another Docker network already uses an
overlapping range. List the networks and their subnets:

```bash
docker network ls -q | xargs docker network inspect --format '{{.Name}} {{range .IPAM.Config}}{{.Subnet}}{{end}}'
```

If the overlapping network is no longer used, remove it with `docker network rm <name>`, then start
again.

**`port is already allocated`**
Another program uses port 8080, 8081, 8025 or 1025. Stop it, then start again.

**`out/ is not writable` during the Android build**
Run `mkdir -p out` before `docker compose run --rm apk`. If `out` already belongs to root, remove it
(`sudo rm -r out`) and create it again.

**The mobile app cannot reach the server**
Check the server address in the app's **Settings**. With a USB cable, run
`adb reverse tcp:8080 tcp:8080` again. Over Wi-Fi, use your computer's IP address, not `localhost`,
and allow port 8080 in its firewall.

## Contributors

- Clovis Nedelec (clovis.nedelec@epitech.eu)
- Célestin Bailly (celestin.bailly@epitech.eu)
- Paul Dunas (paul.dunas@epitech.eu)
- Ethan Saintot (ethan.saintot@epitech.eu)
