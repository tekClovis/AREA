# Additional features — selection

**Date:** 2026-11-29 · **Members (M):** 4 · **Required:** D ≥ 2 × M = 8 · **Selected:** D = 10

| Id | Diff. | Owner | Learning rationale |
| --- | --- | --- | --- |
| SEC-CRYPTO | 2 | Célestin Bailly | Authenticated encryption (AES-256-GCM), key provisioning and rotation for the OAuth tokens we store |
| ENG-ADR | 1 | Clovis Nédélec | Record decisions with real alternatives and costs; ADRs 0001–0005 already exist |
| SYS-BACKUP | 2 | Paul Dunas | Prove a restore, not just a backup; state the worst-case data loss from the schedule |
| SEC-DEPS | 1 | Ethan Saintot | Supply-chain risk on 3 npm codebases; a severity threshold that blocks PRs |
| SYS-SECRETS | 1 | Ethan Saintot | Keep secrets out of the source, git history, images and logs; a fresh clone starts from `.env.example` |
| SYS-HEALTH | 1 | Célestin Bailly | Report each dependency separately, with bounded checks (< 1 s) and no leaked internals |
| ENG-EXT | 2 | Clovis Nédélec | Design a node interface that lets us add a new node type without changing the engine; feeds `HOWTOCONTRIBUTE.md` |

**Load:** Clovis 3 · Paul 2 · Ethan 2 · Célestin 3.

## Why this selection

- **Margin:** 10 > 8, so one unfinished feature is survivable.
- **Reuse:** each feature extends work the common base needs anyway (tokens, CI, Docker, `HOWTOCONTRIBUTE.md`).
- **Evidence:** each SEC feature gets a note following `area-security_evidence.pdf`.
- **Revision:** we can change this selection once, at the MVP (week 4).
