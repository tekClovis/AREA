# Plan changes since the Defense Plan

**Date:** 2026-12-18 · **Baseline:** [mvp-issues.md at 2026-12-02](https://github.com/tekClovis/AREA/blob/d0832d806efa0181f22ccefe61e24c9524d8ac99/planning/mvp-issues.md) (commit `d0832d8`) · **Issue:** #88 (P3)

For the four members and the evaluator. Costs are scope counts from the issue tracker, not time estimates. This file records changes and does not edit the baseline.

## 1. W1 scoped to GitHub only (W1 → W1′)

- **Evidence:** commit `743237d` (2026-12-13); [mvp-issues.md](mvp-issues.md) "Out of the MVP".
- **Cost:** Todoist and Telegram leave the MVP (#48, #49, #54, #55), and the W1 variant with them. MVP workflow: trigger `github.new_issue`, a condition, reactions `github.comment_issue` and `github.add_label`.
- **Decision:** one end-to-end workflow on one provider, not two half-finished ones. The engine and node interface (ADR 0007, #51) are not provider-specific, so Todoist and Telegram can return in M3 without engine changes.

## 2. Token refresh moved to M3 (#50)

- **Evidence:** [mvp-issues.md](mvp-issues.md) row #50 "Moved to M3"; GitHub OAuth App tokens do not expire.
- **Cost:** no `needs_reauth` flow. A revoked GitHub grant shows as a failed run, not a flagged connection. The services page (#69) has connect and disconnect only.
- **Decision:** no MVP code path needs a refresh. It returns with the first provider whose tokens expire (Todoist/Telegram in M3).

## 3. Workflow engine rules recorded (ADR 0007)

- **Evidence:** [ADR 0007](../docs/adr/0007-workflow-engine.md), accepted 2026-12-04; commits `5f753e8`, `4a507de`.
- **Cost:** `{{ }}` substitution restricted to string params; empty branches and two empty branches rejected on save. These constrain node implementations and the builder.
- **Decision:** engine rules written down before the builder relies on them, with failure semantics and substitution recorded against the alternatives considered.

## 4. Transactional email decided (ADR 0008)

- **Evidence:** ADR 0008, accepted 2026-12-11; commits `354ea80`, `3a6c263`.
- **Cost:** confirmation mail sent from the worker, not the request. Resends capped at one per minute per account. Switching mail provider is an environment change only.
- **Decision:** the worker sends mail so an SMTP outage cannot break registration. Resend responses do not reveal whether an account exists.

## 5. Connect and run history added to the MVP

- **Evidence:** commits `4b13bab`, `834279c`, `b35737a` (run history API and web); `1d357bb` (Google link and unlink); `00ed25e` (settings page). No commit for mobile run history (#79).
- **Cost:** run history per workflow with per-node status (#65, #74), and the settings page. "See runs" in the usable end-to-end row requires it.
- **Decision:** run history makes a workflow demonstrable live, so it is in the MVP, not M3.

## 6. Scans restricted to the pushed commit (CI)

- **Evidence:** commit `5e368d8` (2026-12-12); gitleaks and Trivy jobs in `.github/workflows/ci.yml`.
- **Cost:** gitleaks checks only the new commits of a push, and the mirror job syncs only the pushed branch. A secret already in history before the push is not reported by that job.
- **Decision:** the full-history scan stays in the plan (SYS-SECRETS, #32); this keeps per-push CI fast. Historical findings are documented as revoked, per #32.

## 7. ENG-EXT reduced to a write-up with one proof

- **Evidence:** [mvp-issues.md](mvp-issues.md) "Out of the MVP"; commit `b7edb1f` (`github.add_label`, #152) changed 8 files: node file, GitHub client, provider, shared `comment-issue` reaction, catalogue i18n files, two test files.
- **Cost:** #152 says its commit touches only the node file and the registry, which is not what the commit shows. The claim "adding a node changes nothing else" is not yet true for this node. `HOWTOCONTRIBUTE.md` is not written (M3 deliverable).
- **Decision:** correct or prove the claim before the defense: show which of the 8 files are node-specific and which are shared plumbing, or add a second node with a clean commit that leaves the engine untouched.

## Catalogue selection

- **Decision:** the 29 Nov selection stands with 10 points: SEC-CRYPTO, ENG-ADR, SYS-BACKUP, SEC-DEPS, SYS-SECRETS, SYS-HEALTH, ENG-EXT ([features.md](features.md)). Not changed here.
- **Why:** the MVP covers 6 of the 10 points (SYS-SECRETS, SYS-HEALTH, SEC-DEPS, ENG-ADR, SEC-CRYPTO), above the one-third requirement. The one-time change is not used.
- **Open:** SEC-CRYPTO and SEC-DEPS evidence notes (#84, #85) exist but are incomplete (see Known gaps), so that progress is only partly defensible.

## Known gaps

- `HOWTOCONTRIBUTE.md` does not exist (ENG-EXT); "one node, one commit" is not yet demonstrated (change 7).
- Mobile run history (#79) has no commit.
- SEC-CRYPTO and SEC-DEPS evidence notes exist ([sec-crypto.md](../docs/security/sec-crypto.md), [sec-deps.md](../docs/security/sec-deps.md)) but are incomplete: no before/after token dump, no key-rotation command, no demonstration that the Trivy job blocks a PR.
- The core architecture overview (#82) is not a single document yet.
- [mvp-issues.md](mvp-issues.md) still shows the Dec 2 scope in some rows; it is not edited here.
