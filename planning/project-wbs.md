# Project WBS: milestone 2 (MVP)

**Date:** 2026-12-02 · **Issue:** #21 · **Issue list:** [mvp-issues.md](mvp-issues.md) · **Why this file:** [ADR 0005](../docs/adr/0005-project-management-kanban-github.md) (GitHub Projects has no critical-path view)

## Assumptions

- **Unit:** ½ day. Most issues are 1 unit ([ADR 0005](../docs/adr/0005-project-management-kanban-github.md)); 10 riskier ones are 2 (#22, #23, #29, #33, #46, #63, #64, #66, #71, #72).
- **Calendar:** work starts Thu 2026-12-03, Monday to Friday, 2 units per person per day.
- **People:** 4, interchangeable (issues are not assigned yet).
- **MVP deadline:** Mon 2026-12-21, four weeks after the start. **To confirm.**
- **Predecessors** are the "blocked by" links on GitHub.

## Result

| Measure | Value |
| --- | --- |
| Tasks | 70 |
| Total work | 80 units = 40 person-days |
| Critical path, unlimited people | 21 units, ends Thu 17 am |
| Schedule with 4 people | 23 units, ends Fri 18 am |
| Margin before the deadline | ½ day (deadline Mon 21 morning) to 1½ days (Mon 21 evening) |

Four people lengthen the path by only 2 units, but the margin is thin: one critical task slipping by 2 days misses the MVP.

## Critical path

#22 → #90 → #28 → #34 → #35 → #41 → #42 → #46 → #47 → #53 → #63 → #64 → #65 → #79 → #86 → #87 → #88

1. **#22** APK spike → **#90** file architecture → **#28** workspaces → **#34** NestJS scaffold → **#35** Drizzle
2. **#41** register → **#42** login → **#46** generic OAuth flow → **#47** GitHub connection → **#53** `github.new_issue`
3. **#63** hook poll → **#64** run executor → **#65** runs API → **#79** mobile run history
4. **#86** fresh-clone run → **#87** plan update → **#88** plan-change analysis

#36 (OpenAPI) also has zero float: it starts and ends together with #35 and feeds #41.

**Near-critical (float ≤ 2 units):** the workflow chain #57 → #58 → #59 → #60, the builder #71 → #72 → #73, the other reactions #54 and #55, the token cipher #45, and the W1 test #66. A 1-day slip on any of them makes it critical.

## The three questions

**Which task can slip by 2 days without moving the deadline?**
Any task with float ≥ 4 units. Examples: #30 CI checks (16), #31 Trivy (15), #32 gitleaks (17), #38 contract test (14), #83 catalogue doc (13).
#91 database architecture shows 19 only because nothing waits on it yet (see Risks).

**Which task moves everything the moment it slips by an hour?**
**#22**, the APK + workspaces spike. It is the first task, has zero float, and blocks #90, which blocks every code issue.
After it, the riskiest zero-float tasks are **#63** hook poll and **#64** run executor: 2 units each, and the hardest code of the MVP.

**Where do two tasks fight over the same person on the same day?**
Mon 07 pm to Thu 10 am (units 5–10), as soon as #34 and #35 unblock the server. Up to 9 tasks become ready at once for 4 people:

| Unit | Ready at the same time |
| --- | --- |
| Tue 08 am | #29, #37, #38, #40, #41, #52, #56, #57, #61 |
| Tue 08 pm | #39, #42, #58, #62, #67, #76, #83 |
| Wed 09 am | #33, #43, #44, #46, #59, #68, #77 |

Rule: in that window, take the tasks with the lowest float first (#41 → #42 → #46 on the critical path, then #57 → #60). Tasks with float ≥ 4 wait.

## Risks

- **#91 (database architecture) blocks nothing,** so #35 Drizzle and #57 workflow tables can start before the schema is written. Making it block them costs nothing: #91 can end Thu 03 pm, before #35 can start (Mon 07 pm).
- **#22 fails** → fallback layout (ADR 0006), #90 is rewritten, the start slips by about ½ day.
- **Gmail is out of the MVP**, but the Google OAuth app used by #44 (OIDC) has the same 7-day refresh-token limit in testing mode.
- **The durations are guesses.** P2 (#87) replaces them with the real ones.

## Schedule

Bold = critical path. Earliest start assumes enough people; float is in units.

| # | ID | Task | Duration | Predecessors | Earliest start | Float |
| --- | --- | --- | --- | --- | --- | --- |
| [#21](https://github.com/tekClovis/AREA/issues/21) | A1 | Write the MVP critical path | 1 | — | Thu 03 am | 1 |
| **[#22](https://github.com/tekClovis/AREA/issues/22)** | **A2** | **Prove the APK builds from npm workspaces** | **2** | **—** | **Thu 03 am** | **0** |
| [#23](https://github.com/tekClovis/AREA/issues/23) | A3 | Prove pg-boss inside a Drizzle transaction | 2 | — | Thu 03 am | 4 |
| [#24](https://github.com/tekClovis/AREA/issues/24) | A4 | Prove nestjs-zod → OpenAPI → Orval | 1 | — | Thu 03 am | 4 |
| [#25](https://github.com/tekClovis/AREA/issues/25) | A5 | Prove a contract test fails CI | 1 | #24 | Thu 03 pm | 18 |
| [#91](https://github.com/tekClovis/AREA/issues/91) | A9 | Document the database architecture | 1 | #21 | Thu 03 pm | 19 |
| [#26](https://github.com/tekClovis/AREA/issues/26) | A6 | Close the open points of the hook design | 1 | #23 | Fri 04 am | 4 |
| **[#90](https://github.com/tekClovis/AREA/issues/90)** | **A8** | **Document the file architecture** | **1** | **#21, #22** | **Fri 04 am** | **0** |
| [#27](https://github.com/tekClovis/AREA/issues/27) | A7 | ADR 0007: workflow engine | 1 | #26 | Fri 04 pm | 4 |
| **[#28](https://github.com/tekClovis/AREA/issues/28)** | **R1** | **Set up npm workspaces** | **1** | **#90, #22** | **Fri 04 pm** | **0** |
| [#32](https://github.com/tekClovis/AREA/issues/32) | R5 | Scan git history for secrets | 1 | #90 | Fri 04 pm | 17 |
| [#30](https://github.com/tekClovis/AREA/issues/30) | R3 | Run lint, test and build on every PR | 1 | #90, #28 | Mon 07 am | 16 |
| [#31](https://github.com/tekClovis/AREA/issues/31) | R4 | Block PRs on HIGH/CRITICAL dependency findings | 1 | #90, #28 | Mon 07 am | 15 |
| **[#34](https://github.com/tekClovis/AREA/issues/34)** | **S1** | **Scaffold NestJS with validated config** | **1** | **#90, #28** | **Mon 07 am** | **0** |
| [#29](https://github.com/tekClovis/AREA/issues/29) | R2 | Write docker-compose for the stack | 2 | #90, #28, #34 | Mon 07 pm | 8 |
| **[#35](https://github.com/tekClovis/AREA/issues/35)** | **S2** | **Set up Drizzle and migrations** | **1** | **#90, #34** | **Mon 07 pm** | **0** |
| [#36](https://github.com/tekClovis/AREA/issues/36) | S3 | Serve the OpenAPI description | 1 | #90, #34, #24 | Mon 07 pm | 0 |
| [#45](https://github.com/tekClovis/AREA/issues/45) | S15 | Encrypt tokens with AES-256-GCM | 1 | #90, #34 | Mon 07 pm | 2 |
| [#51](https://github.com/tekClovis/AREA/issues/51) | S17 | Define the node interface and registry | 1 | #90, #34, #27 | Mon 07 pm | 3 |
| [#85](https://github.com/tekClovis/AREA/issues/85) | D5 | Write the SEC-DEPS evidence | 1 | #31 | Mon 07 pm | 15 |
| [#37](https://github.com/tekClovis/AREA/issues/37) | S4 | Generate the API client with Orval | 1 | #90, #36 | Tue 08 am | 3 |
| [#38](https://github.com/tekClovis/AREA/issues/38) | S5 | Add the contract test | 1 | #90, #36, #25 | Tue 08 am | 14 |
| [#40](https://github.com/tekClovis/AREA/issues/40) | S7 | Add the worker entry point | 1 | #90, #35, #23 | Tue 08 am | 4 |
| **[#41](https://github.com/tekClovis/AREA/issues/41)** | **S8** | **Register with email confirmation** | **1** | **#90, #35, #36** | **Tue 08 am** | **0** |
| [#52](https://github.com/tekClovis/AREA/issues/52) | S18 | Serve the catalogue | 1 | #90, #51, #36 | Tue 08 am | 6 |
| [#56](https://github.com/tekClovis/AREA/issues/56) | S22 | Add the condition node | 1 | #90, #51 | Tue 08 am | 7 |
| [#57](https://github.com/tekClovis/AREA/issues/57) | S23 | Store workflows as immutable versions | 1 | #90, #35 | Tue 08 am | 2 |
| [#61](https://github.com/tekClovis/AREA/issues/61) | S27 | Substitute `{{ }}` values | 1 | #90, #51, #27 | Tue 08 am | 7 |
| [#39](https://github.com/tekClovis/AREA/issues/39) | S6 | Add the health endpoint | 1 | #90, #35, #40 | Tue 08 pm | 13 |
| **[#42](https://github.com/tekClovis/AREA/issues/42)** | **S9** | **Log in with JWT and rotating refresh token** | **1** | **#90, #41** | **Tue 08 pm** | **0** |
| [#58](https://github.com/tekClovis/AREA/issues/58) | S24 | Validate the workflow structure on save | 1 | #90, #57, #51 | Tue 08 pm | 2 |
| [#62](https://github.com/tekClovis/AREA/issues/62) | S28 | Schedule polls with `hook.tick` | 1 | #90, #40, #57 | Tue 08 pm | 4 |
| [#67](https://github.com/tekClovis/AREA/issues/67) | W1 | Scaffold the web app | 1 | #90, #28, #37 | Tue 08 pm | 3 |
| [#76](https://github.com/tekClovis/AREA/issues/76) | M1 | Scaffold the mobile app | 1 | #90, #28, #37 | Tue 08 pm | 7 |
| [#83](https://github.com/tekClovis/AREA/issues/83) | D3 | Document the catalogue schema | 1 | #52 | Tue 08 pm | 13 |
| [#33](https://github.com/tekClovis/AREA/issues/33) | R6 | Build the APK with Docker | 2 | #90, #76, #29 | Wed 09 am | 7 |
| [#43](https://github.com/tekClovis/AREA/issues/43) | S10 | Rate-limit the auth routes | 1 | #90, #42 | Wed 09 am | 12 |
| [#44](https://github.com/tekClovis/AREA/issues/44) | S33 | Log in with Google OIDC | 1 | #90, #42 | Wed 09 am | 8 |
| **[#46](https://github.com/tekClovis/AREA/issues/46)** | **S11** | **Add the generic OAuth2 connection flow** | **2** | **#90, #42, #45** | **Wed 09 am** | **0** |
| [#59](https://github.com/tekClovis/AREA/issues/59) | S25 | Validate `{{ }}` references on save | 1 | #90, #58 | Wed 09 am | 2 |
| [#68](https://github.com/tekClovis/AREA/issues/68) | W2 | Add register, confirm, login and logout | 1 | #90, #67, #42 | Wed 09 am | 3 |
| [#77](https://github.com/tekClovis/AREA/issues/77) | M2 | Add register and login | 1 | #90, #76, #42 | Wed 09 am | 7 |
| [#60](https://github.com/tekClovis/AREA/issues/60) | S26 | Add workflow CRUD and enable/disable | 1 | #90, #59 | Wed 09 pm | 2 |
| [#75](https://github.com/tekClovis/AREA/issues/75) | W9 | Add "Sign in with Google" | 1 | #90, #68, #44 | Wed 09 pm | 8 |
| [#80](https://github.com/tekClovis/AREA/issues/80) | M5 | Add "Sign in with Google" | 1 | #90, #77, #44 | Wed 09 pm | 8 |
| **[#47](https://github.com/tekClovis/AREA/issues/47)** | **S12** | **Connect GitHub** | **1** | **#90, #46** | **Thu 10 am** | **0** |
| [#48](https://github.com/tekClovis/AREA/issues/48) | S13 | Connect Todoist | 1 | #90, #46 | Thu 10 am | 2 |
| [#49](https://github.com/tekClovis/AREA/issues/49) | S14 | Link Telegram with a code | 1 | #90, #46, #40 | Thu 10 am | 2 |
| [#50](https://github.com/tekClovis/AREA/issues/50) | S16 | Refresh tokens and flag re-auth | 1 | #90, #46 | Thu 10 am | 10 |
| [#70](https://github.com/tekClovis/AREA/issues/70) | W4 | List workflows | 1 | #90, #68, #60 | Thu 10 am | 2 |
| [#78](https://github.com/tekClovis/AREA/issues/78) | M3 | List workflows with an enable switch | 1 | #90, #77, #60 | Thu 10 am | 6 |
| [#81](https://github.com/tekClovis/AREA/issues/81) | D1 | Write the README | 1 | #29, #33 | Thu 10 am | 7 |
| **[#53](https://github.com/tekClovis/AREA/issues/53)** | **S19** | **Add trigger `github.new_issue`** | **1** | **#90, #51, #47** | **Thu 10 pm** | **0** |
| [#54](https://github.com/tekClovis/AREA/issues/54) | S20 | Add reaction `todoist.create_task` | 1 | #90, #51, #48 | Thu 10 pm | 2 |
| [#55](https://github.com/tekClovis/AREA/issues/55) | S21 | Add reaction `telegram.send_message` | 1 | #90, #51, #49 | Thu 10 pm | 2 |
| [#69](https://github.com/tekClovis/AREA/issues/69) | W3 | Add the services page | 1 | #90, #68, #47, #48, #49 | Thu 10 pm | 9 |
| [#71](https://github.com/tekClovis/AREA/issues/71) | W5 | Add the builder canvas | 2 | #90, #70, #52 | Thu 10 pm | 2 |
| **[#63](https://github.com/tekClovis/AREA/issues/63)** | **S29** | **Poll, dedup and enqueue runs** | **2** | **#90, #62, #53** | **Fri 11 am** | **0** |
| [#72](https://github.com/tekClovis/AREA/issues/72) | W6 | Add the node settings panel | 2 | #90, #71 | Fri 11 pm | 2 |
| **[#64](https://github.com/tekClovis/AREA/issues/64)** | **S30** | **Execute runs** | **2** | **#90, #63, #61, #56, #54, #55** | **Mon 14 am** | **0** |
| [#73](https://github.com/tekClovis/AREA/issues/73) | W7 | Save workflows and show errors | 1 | #90, #72, #60 | Mon 14 pm | 2 |
| **[#65](https://github.com/tekClovis/AREA/issues/65)** | **S31** | **Expose run history** | **1** | **#90, #64** | **Tue 15 am** | **0** |
| [#66](https://github.com/tekClovis/AREA/issues/66) | S32 | Test W1 end to end | 2 | #90, #64 | Tue 15 am | 2 |
| [#82](https://github.com/tekClovis/AREA/issues/82) | D2 | Document the core architecture | 1 | #64 | Tue 15 am | 4 |
| [#74](https://github.com/tekClovis/AREA/issues/74) | W8 | Show run history | 1 | #90, #70, #65 | Tue 15 pm | 3 |
| **[#79](https://github.com/tekClovis/AREA/issues/79)** | **M4** | **Show run history** | **1** | **#90, #78, #65** | **Tue 15 pm** | **0** |
| [#84](https://github.com/tekClovis/AREA/issues/84) | D4 | Write the SEC-CRYPTO evidence | 1 | #45, #66 | Wed 16 am | 2 |
| **[#86](https://github.com/tekClovis/AREA/issues/86)** | **P1** | **Run the MVP from a fresh clone** | **1** | **#81, #73, #75, #79, #80** | **Wed 16 am** | **0** |
| **[#87](https://github.com/tekClovis/AREA/issues/87)** | **P2** | **Update the plan** | **1** | **#86** | **Wed 16 pm** | **0** |
| **[#88](https://github.com/tekClovis/AREA/issues/88)** | **P3** | **Analyse the plan changes** | **1** | **#87** | **Thu 17 am** | **0** |
