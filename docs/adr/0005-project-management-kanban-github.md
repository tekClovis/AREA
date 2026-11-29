# 5. Use Kanban on GitHub Projects, GitHub Actions and Discord

**Date:** 2026-11-29
**Status:** Accepted

## Context

4 members build 3 apps in parallel toward fixed deadlines: Plan, MVP at week 4, Final. Tasks must be scheduled, assigned and linked by dependency. History must support each member's defense.

## Decision

**Kanban with WIP limits**, no sprints: our milestones are fixed deadlines, not a regular rhythm.

| Column | WIP limit |
| --- | --- |
| To do | none |
| Doing | 1 per member |
| Blocked | 3 (when full, unblock before starting anything new) |
| Review | 4 (1 review before merge) |
| Done | none (merged, CI green) |

| Tool | Usage |
| --- | --- |
| GitHub Projects | 1 issue = 1 task of ½ day or less, with assignee, milestone, dates and "blocked by" links |
| GitHub Actions | Lint, test and build on PRs; mirror to the Epitech repo |
| Discord | Chat and a weekly sync |
| `.githooks/commit-msg` | `[F.LA][scope] type:` names the author of each commit |

## Consequences

- **+** Board, code and CI in one place; blocked work is visible early.
- **−** No sprint checkpoints. → The weekly sync checks the board against the milestones.
- **−** No critical-path view. → We compute it by hand in `planning/project-wbs.md`.
- **−** Discord decisions are untraceable. → If it is not in an issue or an ADR, it was not decided.
- **−** Limited free Actions minutes. → CI runs on PRs only.
