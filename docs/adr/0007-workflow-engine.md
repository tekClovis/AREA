# 7. Workflow engine: definition, substitution and failures

**Date:** 2026-12-04
**Status:** Accepted

## Context

A workflow is one trigger, at most one condition, and reactions. Polling, dedup and queueing a `workflow.run` are in [hooks-pg-boss.md](../architecture/hooks-pg-boss.md); the builder's ports and `next` / `then` / `else` fields come from [0006](0006-third-party-dependencies.md#builder-canvas-with-ports-links-are-only-a-view). This record fixes what the engine does once a run starts: definition shape, `{{ }}` substitution, missing values, failures, empty branches.

Constraints: provider data (a mail subject, an issue title) is untrusted; a reaction runs twice only in cases we name; every rule must be defensible live.

## Decision

### Definition model

`workflow_version.definition` is a **flat list of nodes**; links are only `next` / `then` / `else` fields holding a node id.

```json
{ "nodes": [
  { "id": "trigger", "kind": "trigger", "type": "github.new_issue", "params": { "repo": "tekClovis/AREA" }, "next": "n1" },
  { "id": "n1", "kind": "condition", "type": "core.condition",
    "params": { "value": "{{ trigger.labels }}", "operator": "includes", "operand": "bug" }, "then": "n2", "else": null },
  { "id": "n2", "kind": "reaction", "type": "todoist.create_task", "params": { "content": "Fix: {{ trigger.title }}" }, "next": "n3" },
  { "id": "n3", "kind": "reaction", "type": "telegram.send_message", "params": { "text": "Bug filed: {{ n2.url }}" }, "next": null }
] }
```

- **Ids:** the trigger is always `trigger`; others are client-generated, match `^[a-z0-9_]+$`, unique, never shown to users (the picker shows labels).
- **Shape, checked on save ([#58](https://github.com/tekClovis/AREA/issues/58)):** exactly one trigger, ≤ 1 condition, every link to an existing id, every id reachable from `trigger`, no merge (≤ 1 parent per node), no cycle, ≥ 1 reaction, and a condition has ≥ 1 non-empty branch, even when a reaction precedes it (it would test and never act).
- **Sequential:** each output has ≤ 1 target, so every path is a chain; reactions run **one after another**, never in parallel, so a later one can use an earlier one's output (`{{ n2.url }}`).
- **Filtering:** the condition tests one value; anything else goes in the trigger's own params (W2's "deadline" is a Gmail search query; the condition tests the attachment).
- **Operators:** `equals`, `contains`, `includes` ([#56](https://github.com/tekClovis/AREA/issues/56)). The operand, typed as text, is **converted to the value's type** first (`"true"` → `true`), accepted only as `{{ }}` writes it (`"1.5"`, not `"1.50"`), so what a message shows matches.
- **`ui: { x, y }`** may sit on any node; the engine ignores it.

### Empty branch

- A reaction's `next`, or a condition's `then` / `else`, may be `null`: the path ends.
- Taking an empty branch is **not** a failure: the run `succeeded`, the untaken branch's nodes are recorded `skipped`, so history shows why nothing was sent. (Two empty branches: rejected on save, see Shape.)

### `{{ }}` substitution

- **Syntax:** `{{ <nodeId>.<key> }}`, inner spaces optional. No object paths, filters or expressions. Non-matching text (`{{foo}}`, a lone `{{`) stays **literal**; no escape.
- **Scope, checked on save ([#59](https://github.com/tekClovis/AREA/issues/59)):** `<nodeId>` is an ancestor, `<key>` a key its type declares; else `unknown_reference`.
- **Where:** only params whose schema type is `string` (any depth) plus the condition's `value`; a reference in a number, boolean or array param is rejected on save. So the node's Zod schema still checks the raw params, templates in place, on save.
- **Typing:** a string param always gets a string (strings as is, numbers/booleans via `String()`, arrays/objects as JSON). Exception: a param the node lists in `typedParams` (the condition's `value`) that is **exactly one reference** keeps its type (`{{ trigger.labels }}` stays an array for `includes`).
- **Data only:** **one regex pass**, inserted values never rescanned (an issue titled `{{ n2.url }}` stays text), nothing evaluated.
- **Plain text out:** nodes send values as plain text **encoded for the target**: no Telegram `parse_mode`, encoded mail headers (no raw CRLF), so provider text never becomes markup downstream.
- **Then validate:** substituted params are re-parsed with the node's Zod schema and `validate()` ([0006](0006-third-party-dependencies.md#schema-library-zod)) before `run()`, so a bad value fails there, not in the provider call.

### Missing values

**Missing** = the declaring node did not publish the key, or published `null` / `undefined`.

- **Contract ([#51](https://github.com/tekClovis/AREA/issues/51)):** a node publishes **every** declared key, every time. `""`, `[]`, `0`, `false` are values (no labels → `labels: []`).
- **Checked at the source:** the trigger payload at poll time, before `hook_event` is inserted; a reaction's output before its `node_run` is written `succeeded`. A breach fails **the publishing node** (the poll or that reaction) with `missing_value`, pointing at the buggy node.
- **Reader side:** a reference that still resolves to nothing fails the reading node with `missing_value: <ref>`; the run fails **without retry** (a retry reads the same stored output).

### Failures

One `node_run` row per node, keyed `(run_id, node_id)`, `status` ∈ `running` / `succeeded` / `failed` / `skipped` (DDL and resume: [database.md §5](../architecture/database.md#5-workflows-hooks-and-runs)).

- **The trigger is a row:** the poll transaction creating the run writes `node_run(trigger, succeeded, output = payload)`. Nodes read every value **only from `node_run`**, never `hook_event`, so a run keeps its data when an edited trigger deletes old events.
- **Unfinished** = no row, `running` or `failed`; a retry upserts it back to `running`.
- **`error`** = a code from a closed list + detail (`missing_value: trigger.due`). Codes: `missing_value`, `invalid_params`, `provider_error`, `needs_reauth`, `not_connected`, `timeout`, `internal`. Clients translate the code; the detail may quote provider data, **never a token**.

| Case | What happens |
| --- | --- |
| Success | `succeeded` + `output` (published keys). |
| **Transient:** network error before any answer, 5xx, 408, 429, 403 with rate-limit headers | `failed`; the job throws, pg-boss retries. `Retry-After` ignored: the backoff is ours. |
| **Permanent:** `missing_value`, `invalid_params`, other 4xx; nodes throw `PermanentNodeError` | `failed`; run `failed` at once, no retry. Any other error is transient, except after a 2xx (below). |
| 401 (token revoked / expired) | Permanent + connection marked `needs_reauth`: the tick skips its hooks and clients show "reconnect" ([database.md](../architecture/database.md) §4). |
| Timeout, or error after a 2xx | **Permanent for a reaction** (it may have taken effect); **transient for a poll** (read-only). |
| Retry | Walk the same version from `trigger`, skip `succeeded` / `skipped` nodes reloading their output, resume at the first unfinished node. A condition is re-evaluated from stored outputs: same branch. |
| Reaction fails for good | **The path stops.** Later nodes get no row and show "not reached", distinct from `skipped` (branch not taken). |
| Last attempt fails | Handler compares the retry count with `retryLimit`, marks node and run `failed`, then throws. |
| Worker dies / job expires | Job retried; the `running` node runs again. On the last attempt pg-boss moves the job to dead-letter `workflow.run.dead`, whose handler marks the run and its `running` node `failed` (`internal`). |

**Queue (`workflow.run`):** `retryLimit: 3`, `retryDelay: 30` s + `retryBackoff`, `expireInSeconds: 900`; 10 s `AbortSignal.timeout` per provider call, so expiry needs ~90 calls (no expected workflow is that long). Expiry does not stop a slow handler, so it must stay **well above the worst case**.

**Accepted limit:** a reaction runs twice only if the worker dies (or the job expires) after the provider took the call but before `succeeded` is written. No idempotency key for now.

## Options

### Definition model

| Option | Verdict |
| --- | --- |
| **Node list, `next` / `then` / `else` on the source node** | **Chosen.** Matches the builder's ports ([0006](0006-third-party-dependencies.md)); one target per output by construction. Merges, cycles, unknown ids still checked on save. |
| Nodes + separate `edges` (React Flow's model) | Edges can contradict nodes; one output can have two edges; more to check. |
| Fixed `{ trigger, condition?, then[], else[] }` | Simplest; a second condition later changes the format. |

### Substitution

| Option | Verdict |
| --- | --- |
| **Own `{{ }}` replacer in string params, data only** | **Chosen.** A few lines, no dependency; node schema still checks params on save. |
| `{ "$ref": "trigger.labels" }` as whole value, `{{ }}` only in text | Typed refs anywhere, but a second syntax for builder and save check; our one typed case is the condition `value`. |
| Handlebars / Mustache | Helpers/partials are excess surface; HTML-escapes by default (`&amp;` in Telegram); string output only. |
| JSONata / JS expressions | Real power, but evaluating user text is the risk we rule out. |

### Missing values

| Option | Verdict |
| --- | --- |
| **Fail the node (`missing_value`), checked where published** | **Chosen.** One rule, visible in history, keeps nodes honest. |
| Substitute `""` | Never fails, but a Todoist task can silently get a blank field. |
| Per-key `required` / `optional` | Most flexible; widens the node interface, unneeded while nodes publish every key. |

### Failures

| Option | Verdict |
| --- | --- |
| **`node_run` per node, resume at first unfinished, stop path on permanent failure** | **Chosen.** One more table; a reaction repeats only in the accepted case. |
| Retry the whole run | No table, but a Telegram outage after Todoist recreates the task each retry. |
| Continue later reactions after a failure | More done in W2, but a later reaction may reference the failed output. |
| No retry | Simplest; any network blip loses the event. |

## Consequences

- **+** One model canvas → engine: same `next` / `then` / `else`, checked by the builder and again on save.
- **+** No template engine, no evaluated code: provider text can't become a reference or expression.
- **+** Run history shows per node what ran, was skipped, was never reached, and why it failed.
- **−** A node that forgets a declared key fails.
- **−** A reaction timeout fails the run even if the provider did the work; the user re-runs by hand.
- **−** A reaction can repeat if the worker dies at the wrong moment; no idempotency keys (Todoist's `X-Request-Id` to be checked).
- **−** A failed reaction stops every later one on its path (W2: a GitHub error also stops the Gmail reply).
- **−** No references in number / boolean / array params, no object paths (`{{ trigger.author.login }}`): nodes publish flat keys.
- **−** Sequential reactions: 4 reactions take as long as all four calls.
