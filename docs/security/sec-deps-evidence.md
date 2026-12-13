# SEC-DEPS: Dependency scanning

> "Show that vulnerable dependencies become visible and actionable."

The tool is **[Trivy](https://trivy.dev/) 0.77.0** ([ADR 0006](../adr/0006-third-party-dependencies.md)).
It runs in the `trivy` job of [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml). Accepted
findings live in [`.trivyignore.yaml`](../../.trivyignore.yaml).

State described here: `dev` at `febaba0`, on 2026-12-13.

| Criterion | Evidence | Status |
| --- | --- | --- |
| Scanning runs automatically on every contribution, for the server and both clients | [§1](#1-automatic-scan-on-every-contribution) | Done. Android native (Gradle) dependencies are not scanned. |
| A stated threshold blocks contributions | [§2](#2-a-stated-threshold-blocks-contributions) | Done: 3 failed runs in the history, plus a live procedure. Trivy is not a required check for merging yet. |
| The current report is reachable; the most severe open finding is explained | [§3](#3-current-report-and-most-severe-open-finding) | Done |
| Accepted findings record rationale and compensating measures | [§4](#4-accepted-findings) | Done |
| How a newly disclosed vulnerability reaches us | [§5](#5-how-a-new-vulnerability-reaches-us) | Done on every push and PR. No scheduled scan. |

## 1. Automatic scan on every contribution

**When.** The `trivy` job runs:

- on every push to any branch,
- on every pull request to `dev` or `main`,
- on demand (`workflow_dispatch`).

It does not run in the Epitech repository. Code only reaches that repository through the `mirror` job,
which waits for `trivy` to pass (see [§2](#2-a-stated-threshold-blocks-contributions)).

**What.** Each run scans the whole commit, not only the files it changed:

| Part | What is scanned |
| --- | --- |
| Server | npm dependencies, from the root `package-lock.json` (workspace `@area/server`); the built image of `apps/server/Dockerfile` |
| Web client | npm dependencies (workspace `@area/web`); the built image of `apps/web/Dockerfile` (nginx) |
| Mobile client | npm dependencies (workspace `@area/mobile`), so every JavaScript package bundled in the APK; `apps/mobile/Dockerfile` is checked for misconfigurations |
| Shared code | npm dependencies (workspace `@area/shared`) |
| Third-party images | every image `compose.yaml` pulls: `postgres:17-alpine`, `axllent/mailpit:v1.35` |
| Dockerfiles | misconfigurations, for example a container that runs as root |

- **One lockfile for everything.** The repository is a single npm workspace, so the root
  `package-lock.json` holds the dependencies of the server, both clients and the shared package.
- **Development dependencies are included** (`TRIVY_INCLUDE_DEV_DEPS`). They run in CI and in the build
  images.
- **`spikes/` is skipped.** It holds the throwaway prototypes of the technology choice, which are never
  built or shipped.
- **The mobile build image is not scanned for vulnerabilities.** `apps/mobile/Dockerfile` only builds the
  APK and is never deployed. It is still checked for misconfigurations.

**Not covered for now:**

- the Android native dependencies that Gradle downloads while building the APK (React Native, Expo
  modules). They have no committed lockfile: `android/` is generated at build time.
- a scheduled scan (see [§5](#5-how-a-new-vulnerability-reaches-us)).

## 2. A stated threshold blocks contributions

**Threshold: `HIGH` and `CRITICAL`.**

- The job is set with `TRIVY_SEVERITY=HIGH,CRITICAL` and `TRIVY_EXIT_CODE=1`. Any HIGH or CRITICAL
  finding that is not accepted in `.trivyignore.yaml` fails it.
- A finding with no fix available fails it too.
- `MEDIUM` and `LOW` findings are not reported.

**What "blocks" means:**

| Where | Effect |
| --- | --- |
| Commit and pull request | the `trivy` check turns red, with an error naming the failing target (`<target> has HIGH or CRITICAL findings, see the table above.`) |
| Epitech repository | the `mirror` job needs `checks`, `secrets` and `trivy`: a branch whose scan fails is not copied there |
| Merge into `dev` / `main` | the rulesets require an approving review but no status check, so a red pull request can still be merged. Making `trivy` a required check: not decided for now. |

### In the automation history

| Date | Run | What Trivy found | Fix |
| --- | --- | --- | --- |
| 2026-12-11 | [PR from `ci/31-trivy`](https://github.com/tekClovis/AREA/actions/runs/48810138954/job/150071016320) | `axllent/mailpit:v1.31`: CVE-2026-116591, HIGH, in `github.com/klauspost/compress` v1.20.1 | Mailpit bumped to v1.35 |
| 2026-12-13 | PR from `mobile/33-apk-build`: [first run](https://github.com/tekClovis/AREA/actions/runs/49100061271/job/151035886626), [second run](https://github.com/tekClovis/AREA/actions/runs/49100426390/job/151037028132) | `apps/mobile/Dockerfile`: DS-0002, HIGH (runs as root). Its Android build image: 743 findings (722 HIGH, 21 CRITICAL) | `USER node` added; the build image is no longer scanned for vulnerabilities, since it is never deployed ([§1](#1-automatic-scan-on-every-contribution)) |

The latest run on `dev` passes:
[run 49138173555](https://github.com/tekClovis/AREA/actions/runs/49138173555/job/151156679087).

### Provoke it live

Add a dependency with a known vulnerability on a throwaway branch. `lodash` 4.17.20 has CVE-2021-23337
(HIGH).

1. Create the branch:

   ```bash
   git switch -c demo/sec-deps
   ```

2. Add the dependency. This command uses Node 24 in Docker, so the lockfile stays the same as in CI:

   ```bash
   docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -e npm_config_cache=/tmp/.npm -v "$PWD":/repo -w /repo node:24-alpine npm install --package-lock-only lodash@4.17.20 --workspace @area/server
   ```

3. Commit with your initials, then push:

   ```bash
   git commit -am "[X.XX][demo] test: add a vulnerable lodash to provoke Trivy"
   ```

   ```bash
   git push -u origin demo/sec-deps
   ```

4. In the Actions tab, the `trivy` job of this push fails on `fs`, listing CVE-2021-23337 for `lodash`
   4.17.20. The `mirror` job is skipped.

5. Delete the branch:

   ```bash
   git push origin --delete demo/sec-deps
   ```

The same check runs locally, without pushing. Docker is the only requirement:

```bash
docker run --rm -v "$PWD":/repo:ro -w /repo aquasec/trivy:0.77.0 fs --scanners vuln --severity HIGH,CRITICAL --exit-code 1 --ignorefile .trivyignore.yaml --skip-dirs spikes --include-dev-deps .
```

It exits with `1` and lists the findings when a dependency is vulnerable, and with `0` otherwise. We
checked both results on 2026-12-13, with a lockfile containing `lodash` 4.17.20.

## 3. Current report and most severe open finding

### Where the report is

- **Every run's log.** The `Scan the lockfiles, Dockerfiles and images` step prints one table per
  target. For example, the
  [latest `dev` run](https://github.com/tekClovis/AREA/actions/runs/49138173555/job/151156679087).
- **The Security tab.** Each run uploads one SARIF report per target to **Security → Code scanning**,
  [filtered on Trivy and `dev`](https://github.com/tekClovis/AREA/security/code-scanning?query=tool%3ATrivy+branch%3Adev).
  - The categories are `trivy/fs`, `trivy/apps-server-Dockerfile`, `trivy/apps-web-Dockerfile`,
    `trivy/postgres` and `trivy/axllent-mailpit`.
  - `main` has no analysis yet: nothing has been pushed to it since the job was added. Its first push will
    add one.
- **Pull requests.** The `Code scanning results / Trivy` check lists the alerts the pull request adds.

The Epitech repository has no code scanning, so the report lives on the team repository,
`tekClovis/AREA`.

### Current state

| | Count |
| --- | --- |
| Open code scanning alerts on `dev` | 0 |
| HIGH or CRITICAL findings not accepted | 0 |
| Accepted findings | 26 (1 CRITICAL, 25 HIGH), all in `gosu` inside `postgres:17-alpine` |

### Most severe open finding: CVE-2025-68121 (CRITICAL)

| | |
| --- | --- |
| Where | `/usr/local/bin/gosu` in the `postgres:17-alpine` image (the `db` service) |
| Package | Go standard library v1.24.6, compiled into `gosu` 1.20 |
| Fixed in | Go 1.24.13, 1.25.7 |
| Advisory | <https://avd.aquasec.com/nvd/cve-2025-68121> |
| Status | accepted, review on 2027-03-09 ([§4](#4-accepted-findings)) |

**What it is.** It is a bug in Go's `crypto/tls`. When a TLS session is resumed, the handshake can
succeed even though the trusted certificate authorities were changed since the first handshake. So a
client could keep talking to a server it should no longer trust.

**Why it does not affect us:**

- `gosu` never uses TLS. The official PostgreSQL image runs it once, at container start
  (`exec gosu postgres ...` in its entrypoint): it switches from root to the `postgres` user, then
  replaces itself with the entrypoint script, which starts PostgreSQL.
- It makes no network connection, so the vulnerable code is never reached.
- PostgreSQL itself is not affected: the finding is in the Go code of `gosu` only.

**Why it is still open.** Every current PostgreSQL image ships the same `gosu` build. We checked
`postgres:17-alpine`, `postgres:18-alpine`, `postgres:17` and `postgres:18` on 2026-12-13: all four
have the same 26 findings. The fix is a `gosu` rebuilt with a newer Go, which only the image maintainers
can ship.

## 4. Accepted findings

Each accepted finding is an entry in [`.trivyignore.yaml`](../../.trivyignore.yaml):

| Field | Role |
| --- | --- |
| `id` | the CVE |
| `paths` | where it is accepted: `usr/local/bin/gosu` only. The same CVE anywhere else still blocks. |
| `statement` | the rationale. Trivy prints it next to the finding when run with `--show-suppressed`. |
| `expired_at` | the review date. After it, Trivy reports the finding again, the job fails, and the group must fix or renew it. |

### Current entries

| Findings | Rationale | Compensating measures |
| --- | --- | --- |
| 26 CVEs in the Go standard library of `gosu`, in `postgres:17-alpine` (1 CRITICAL, 25 HIGH). Review on 2027-03-09. | `gosu` only runs at container start to drop root, then hands over to PostgreSQL. No PostgreSQL image ships a fixed `gosu` yet. | See the list below. |

Compensating measures:

- **The exception is narrow.** It is limited to the `gosu` binary: the same CVEs in any other file or
  image still fail the job.
- **There is no running `gosu` to attack.** No `gosu` process stays alive after startup.
- **The database is not exposed.** The `db` service publishes no port, so it is reachable only from `api`
  and `worker`, on the Compose network `area`.
- **The database always has a password.** `POSTGRES_PASSWORD` has no default: Compose refuses to start
  without it.
- **The exception expires.** On 2027-03-09, the findings block again until someone checks for a fixed
  image.

### Accepting a new finding

1. Add an entry with `id`, `paths`, `statement` and `expired_at` to `.trivyignore.yaml`.
2. Open a pull request. The `dev` and `main` rulesets require an approving review, so a second member
   checks the rationale.

A finding with a fix available is fixed, not accepted. For example, Mailpit was bumped from v1.31 to v1.35
instead of ignoring CVE-2026-116591.

## 5. How a new vulnerability reaches us

1. **Fresh data on every run.** Every run of the `trivy` job starts by downloading Trivy's latest
   vulnerability database (`Downloading vulnerability DB...` in the log). Nothing is cached between runs.
2. **The whole commit is scanned.** Every run checks the whole lockfile and every image, not just the
   changes. So a CVE published today in a dependency we already use fails the next push or pull request,
   on any branch, even one that changes no dependency.
3. **It shows up in three places:**
   - the red `trivy` check, with the error naming the target;
   - a new alert in the Security tab;
   - the `mirror` job, which stops for that branch.
4. **The group acts.** We bump the dependency or image, then push again. If no fix exists, we accept the
   finding with a rationale and a review date ([§4](#4-accepted-findings)).
5. **Accepted findings come back** on their review date, through the same failing job.

**Limits, not decided for now:**

- **No scheduled scan.** If nobody pushes for some days, a new CVE stays unseen until the next push.
- **Dependabot alerts are disabled** in the repository settings.
