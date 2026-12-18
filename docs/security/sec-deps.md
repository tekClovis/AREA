# SEC-DEPS: dependency scanning

**Date:** 2026-12-18 · **Issue:** #85 (D5) · **Pipeline:** [ci.yml](../../.github/workflows/ci.yml) job `trivy` · **Accepted findings:** [.trivyignore.yaml](../../.trivyignore.yaml) · **Template:** [area-security_evidence.pdf](../../resources/area-security_evidence.pdf)

## Feature

- **Identifier:** SEC-DEPS
- **Claim:** vulnerable dependencies become visible and actionable. A HIGH or CRITICAL finding fails the pipeline and is reported in the GitHub Security tab. Every accepted finding has a written reason and an expiry date.

## Attack scenario

- **Start:** anyone who can get a vulnerable package or base image into the project. The npm lockfiles and the images in the compose files are the targets.
- **Asset:** the server, web and mobile builds, and the images that run.
- **Action:** a contribution adds or keeps a package with a known HIGH or CRITICAL CVE.
- **Impact without the control:** the vulnerable code is merged and shipped with nobody seeing the finding.

## Reproduction

The scanner is the version pinned in CI (`VERSION: 0.77.0`), run from its image so nothing is installed locally.

```sh
mkdir -p .scan-tmp

# 1. lockfiles of the repository, same threshold as CI
docker run --rm -v "$PWD":/src:ro -v "$PWD/.scan-tmp":/out aquasec/trivy:0.77.0 \
  fs --scanners vuln --severity HIGH,CRITICAL --ignorefile /src/.trivyignore.yaml \
  --skip-dirs /src/spikes --skip-dirs /src/node_modules --skip-dirs /src/.claude --skip-dirs /src/out \
  --format json --output /out/fs-real.json /src

# 2. the Postgres image, with the accepted findings applied
docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v "$PWD/.scan-tmp":/out \
  -v "$PWD/.trivyignore.yaml":/src/.trivyignore.yaml:ro \
  aquasec/trivy:0.77.0 image --scanners vuln --severity HIGH,CRITICAL \
  --ignorefile /src/.trivyignore.yaml --format json --output /out/img-pg.json postgres:17-alpine

# 3. the same image without the ignore file, to list what is accepted
docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v "$PWD/.scan-tmp":/out \
  aquasec/trivy:0.77.0 image --scanners vuln --severity HIGH,CRITICAL \
  --format json --output /out/img-pg-noignore.json postgres:17-alpine
```

`spikes/` is skipped as CI does (`TRIVY_SKIP_DIRS`). `.claude/` and `out/` are skipped because they hold local worktrees and build output that CI never sees.

## Observed evidence

Run 2026-12-18 on commit `b35737a`:

| Scan | Result |
| --- | --- |
| Repository lockfiles (step 1), with the ignore file | **0** HIGH or CRITICAL |
| Repository lockfiles (step 1), without the ignore file | **0** |
| `postgres:17-alpine` (step 2), with the ignore file | **0** open |
| `postgres:17-alpine` (step 3), without the ignore file | **31** (1 CRITICAL, 30 HIGH) |

All 31 are Go standard-library CVEs (stdlib `v1.24.6`) in `usr/local/bin/gosu`, a helper binary of the official Postgres image. The ignore file lists exactly these 31 IDs: none missing, none extra.

**Most severe open finding:** none in the repository. The most severe accepted finding is CVE-2025-68121 (CRITICAL) in `gosu`.

## Protection

- **Mechanism:** Trivy runs on every push and on every pull request to `dev` and `main`. The job fails on a HIGH or CRITICAL finding that is not in the ignore file. SARIF is uploaded to the Security tab under `trivy/<name>/`.
- **Where:** [ci.yml](../../.github/workflows/ci.yml) job `trivy`. It scans the filesystem (lockfiles, Dockerfiles, misconfiguration), each Dockerfile built from the root, and each service image in the compose files.
- **Accepted findings:** [.trivyignore.yaml](../../.trivyignore.yaml). Each entry has the CVE, its path, a statement of why it is acceptable, and `expired_at: 2027-03-09`. After that date the finding fails the job again, so the acceptance is reviewed.
- **Rationale for the 31 `gosu` CVEs:** `gosu` runs only at container start to drop root, then executes Postgres. No Postgres image ships a `gosu` built with a fixed Go version yet. The database publishes no port and is reachable only on the compose network.

## Verification

- Step 3 without the ignore file shows the 31 findings; step 2 with it shows 0. The difference is exactly the accepted list, so both sides can be reproduced.
- The threshold is set by `TRIVY_SEVERITY: HIGH,CRITICAL` and `TRIVY_EXIT_CODE: 1`. **Not run yet:** a PR that adds a known-vulnerable package, to show the job failing.

## Limits

- **Blocking depends on branch protection.** The job fails, but it blocks a merge only if it is a required check. Not checked.
- **Detection is per push, not per day.** There is no scheduled scan. A CVE disclosed after the last push is caught at the next push; an unchanged lockfile can carry it unnoticed.
- **Suppression is per path and CVE.** A new CVE in `gosu` is accepted only if it is listed; the same CVE in another binary would still fail.
- **Known advisories only.** Trivy's database does not know zero-days.
- **Not in CI scope:** `spikes/` is skipped. The APK build image (`apps/mobile/Dockerfile`) is linted but its Android toolchain image is not vulnerability-scanned. Local git-excluded worktrees in `.claude/worktrees/` hold a copy of a spike with a CRITICAL `cross-spawn` CVE (CVE-2026-137199); it is not in the repository.
- **Local images are not evidence.** `area-server:latest` was scanned locally (0 open) but is not verified to match `b35737a`. The CI run is the evidence.

## Next steps

1. Confirm branch protection requires the `trivy` job on `dev` and `main`.
2. Add a scheduled scan so new CVEs are found without a push.
3. Demonstrate the blocking: a throwaway branch with a known-vulnerable package, the failing job shown, then the branch deleted.
