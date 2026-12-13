# Services, Actions and REActions

**Date:** 2026-12-01 · **Issue:** #17

**Requirements (M = 4):**

| Rule | Required | Planned |
| --- | --- | --- |
| Services | ≥ 5 | 5 |
| OAuth2 services | ≥ 3 | 3 (GitHub, Gmail, Todoist), from 3 different providers |
| Actions + REActions | ≥ 10 | 16 |
| Components per service | ≥ 2 | ≥ 2 everywhere |
| Workflows | MVP + one with ≥ 4 reactions | W1′ + W1 + W2 |

## Services

| Service | Auth | Cursor | Actions | REActions |
| --- | --- | --- | --- | --- |
| **GitHub** | OAuth2 | `ETag` / `since` | `new_issue`, `new_pull_request`, `new_release` | `create_issue`, `comment_issue` |
| **Gmail** | OAuth2 (Google, same project as login) | `historyId` | `new_mail` | `send_mail` |
| **Todoist** | OAuth2 | `sync_token` | `new_task`, `task_completed` | `create_task`, `complete_task` |
| **Telegram** | AREA bot token; the user links with `/start <code>` | `getUpdates` offset | `new_message`, `command` | `send_message` |
| **Timer** | none | last time fired | `every_day`, `every_week` | none |

**ENG-EXT:** `github.add_label` (#152) proves it; its commit touches only the node file and the registry.

**MVP scope (2026-12-13):** only GitHub nodes ship at the MVP: `new_issue`, `comment_issue`, `add_label`. Todoist and Telegram move to M3 (#48, #49, #54, #55), so W1′ replaces W1 until then.

## Target workflows

| Id | Workflow |
| --- | --- |
| **W1′ (MVP)** | GitHub new issue → if label `bug` → GitHub comment on the issue + GitHub label `triaged` |
| **W1 (M3)** | GitHub new issue → if label `bug` → Todoist task + Telegram alert |
| **W2 (4 reactions)** | Gmail "deadline" → if attachment → Todoist task + Telegram alert + GitHub issue + Gmail reply |
| **W3** | Telegram `/todo <text>` → Todoist task + Telegram "Added" |
| **W4** | GitHub new release → Gmail to the team + Telegram |
| **W5** | Timer Monday 08:00 → Telegram reminder for the weekly sync |

## Points of attention

- **Telegram:** one update stream per bot, so a single poller job routes updates to subscriptions by `chat_id`. The node interface needs a service-level poller variant.
- **Gmail:** the app stays in testing mode, so refresh tokens expire after 7 days. Reconnect before each demo.
- **Mobile:** every service can also be connected from the app.
