---
name: tasks
description: "Operate and enforce a repository's project tracker across sessions: file, claim, update, assess, refine, and close tasks, and regenerate board files. Owns both the tracker file contracts (tasks, generated board files, and tracker-assessment/1 records) and the operating rules, including committing tracker files directly to main. Invoke bare (/tasks) to display open-task tables. Use when asked to add, file, make, claim, update, check, close, assess, refine, groom, audit, or prune tasks, check the board, regenerate the board, or persist cross-session work."
---

# tasks

## Premise

A project tracker stores cross-session work on `main`: individual task files in `tracker/tasks/`, generated board files beside `tasks/`, and optional dated assessment records in `tracker/assessments/`. Each repository's `CLAUDE.md` sets tracker placement, which may name another repository.

## Resources

- **Tracker folder:** `tracker/` on the tracker repository's `main` branch (`tasks/<id>.md`, generated board files `board.md`, `board.csv`, and `board-tags.csv`, dated `assessments/YYYY-MM-DD.json`, and `inquiries/<id>.md`).
- **Board generator:** [`build-board.py`](build-board.py) (Python 3, stdlib only, shipped with the plugin). A repository running without the plugin fetches the same tracked file from its [raw GitHub path](https://raw.githubusercontent.com/mehrlander/web-tools/main/skills/tasks/build-board.py) into a gitignored path.
- **Contract tests:** [`node/test/tracker-tasks.test.mjs`](../../node/test/tracker-tasks.test.mjs) (task file contract) and [`node/test/tracker-assessments.test.mjs`](../../node/test/tracker-assessments.test.mjs) (assessment JSON contract).
- **App views and calls:** the Web Tools app's [Board view](https://mehrlander.github.io/web-tools/app/?view=board) (reads `board.csv`) and [Calls view](https://mehrlander.github.io/web-tools/app/?view=calls) (links tasks with `awaiting: user-call <call id>` to an open [user call](../../docs/envelopes/user-call.md), verified by [`user-call.py`](../user-calls/user-call.py)).
- **Adjacent skills and docs:** [`inquiries`](../inquiries/SKILL.md) (cross-session inquiry records), [`default`](../default/SKILL.md) (loads [`docs/CONVERSATION.md`](../../docs/CONVERSATION.md) for PR bodies and `[new]`, `[main]`, and `[diff]` links), and [`docs/manifest.md`](../../docs/manifest.md#errands-errandsrequests--errandsresults) (errands).

## Task file contract

Task frontmatter consists of flat `key: value` scalar pairs split on the first colon, with no YAML lists or nesting. Recognized keys drive [`build-board.py`](build-board.py); any unknown scalar key becomes an open tag preserved in the file and exported to `board-tags.csv`. Task files contain no em dashes.

### Frontmatter keys

| Key | Role | Holds |
| --- | --- | --- |
| `id` | required | `<slug>-<rrrrrr>`: lowercase hyphenated slug (under 40 characters) plus six random base36 characters matching the filename without `.md`, frozen at filing |
| `title` | required | short imperative title repeated in the `#` heading |
| `status` | required | `backlog`, `in-progress`, `blocked`, `done`, or `dormant` |
| `project` | recognized, optional | workspace or partition name within a tracker |
| `depends-on` | recognized, optional | comma-separated task ids within the same `tasks/` folder; omit when empty, and name cross-repo dependencies in prose with `owner/repo` and title |
| `opened` | recognized, optional | `YYYY-MM-DD` date filed |
| `closed` | recognized, optional | `YYYY-MM-DD` date completed (required when `status` is `done`) |
| `session` | recognized, optional | owning branch while `in-progress`, kept on `done` as the completing branch |
| `size` | recognized, optional | session effort: `XS` (folds into another pass), `S` (under one session), `M` (one full session), `L` (several sessions), `XL` (oversized, split into phases), `?` (needs a design pass) |
| `awaiting` | recognized, optional | free-text blocker cleared by hand; colons after the first are preserved (example: `awaiting: Office of Financial Management ruling: candidate 1`), and `awaiting: user-call <call id>` links the [Calls view](https://mehrlander.github.io/web-tools/app/?view=calls); valid on `backlog` and `blocked` tasks |
| `venue` | open tag, conventional | execution channel (`cli`, `cowork`, `dispatch`, or `daemon`) when work requires a specific machine or environment; omit for anywhere |
| `action` | open tag, conventional | skill name (`<skill>` or `<namespace>:<skill>`, resolved repo-first then plugin) when the procedure is already a skill |
| any other scalar | open tag | unpromoted metadata preserved in `board-tags.csv` (examples: `priority: high`, `resolution: superseded`); promote a tag to `board.csv` only when board grouping or sorting requires code support |

### Body sections

| Section | Order | Holds |
| --- | --- | --- |
| Intro (under `# <title>`) | first | what the task is, why it matters, and the machine constraint for any `venue`-pinned task |
| `## Parameters` | when `action` is set | inputs for `action`, preferring a derivation rule ("every month in X missing Y") over a literal list |
| `## Related` | optional, before `## Done when` | one pointer per line (`path/to/file`: role, `task <id>`: role, or `PR #<n>`: role); [`node/test/tracker-tasks.test.mjs`](../../node/test/tracker-tasks.test.mjs) verifies that backticked tokens before the first colon resolve to existing repo paths, while backticks after the colon are unchecked prose |
| `## Done when` | before `## Progress log` | one or two sentences stating the observable exit condition; folding a task into another copies its exit condition into the host task's `## Done when` |
| `## Progress log` | always last | dated entries appended at the bottom, oldest first (`- YYYY-MM-DD: <what happened>. Next: <next step>`); append a new entry to correct a past fact instead of rewriting an old entry |

### Generated board files

[`build-board.py`](build-board.py) reads `tracker/tasks/*.md` and writes three deterministic, timestamp-free files beside `tasks/`. Do not hand-edit any generated board file.

| File | Reader | Holds |
| --- | --- | --- |
| `board.md` | sessions, GitHub diffs, clones | four sections (`On deck` for `backlog`, `In progress` with `session`, `Blocked`, `Done`), omitting `dormant` rows and open tags; each line formats `🎫 [title](tasks/<file>.md)` relative to the board's folder and shows unmet dependencies as `(needs: <blocker title>; ...)` or raw dangling ids |
| `board.csv` | Web Tools app, scripts | one row per task (including `dormant`) with every recognized column plus derived `href`, `lastActivity` (newest log date, blank when no log exists), and `logEntries` |
| `board-tags.csv` | scripts | one row per `(task, tag)` pair joined on `id`, written with a header row even when no task has open tags |

## Filing rules

1. **The bar:** File only work a future session would otherwise need rebuilt context to rediscover. Complete small tasks directly during the session instead of filing them, and keep durable findings in reports or PR bodies rather than duplicating them in the tracker.
2. **The gate:** Creating a task requires the owner's explicit assent. Propose candidate tasks in one line each at the end of a pass, and file only the ones the owner approves. All other tracker updates run unattended: claiming, updating logs, delivery closes, approved refinement closes, requested assessments, board regeneration, and pushing `tracker/` to `main`.
3. **No fragmenting:** File by outcome rather than by observation. Combine fixes that land together into one task with a scoped list, and split tasks only along real dependency, timing, or claimant boundaries without pre-authorizing future splits inside a task file.

### Dormant tasks

Exclude `status: dormant` tasks from summaries, counts, assessments, and revival proposals unless the owner explicitly names them. Mentioning their exclusion violates this rule. Propose setting `dormant` the same way as a close.

## Bare invocation: open-task table

When `/tasks` runs without arguments, read `tracker/tasks/*.md` directly instead of `board.md`. Render one single-column table per non-empty open status, omitting `Done` and `dormant`. Group `In progress` rows under a bold owning-branch row with each task prefixed `↳ 🎫`. Keep `BACKLOG` and `BLOCKED` flat. Link each task title to its GitHub blob URL. End with a one-line next-action offer.

```markdown
| IN PROGRESS |
|---|
| **branch-name-abc123** |
| ↳ 🎫 [Task title](<blob url>) |

| BACKLOG |
|---|
| 🎫 [Task title](<blob url>) |
```

## File, claim, update, close

If `tracker/tasks/` does not exist and the repo's `CLAUDE.md` places the tracker nowhere else, report the absence and offer to bootstrap `tracker/tasks/` with an initial task rather than inventing a custom layout.

1. **Mint an id** after owner approval:

```bash
python3 -c "import random,string,sys;print(sys.argv[1]+'-'+''.join(random.choices(string.digits+string.ascii_lowercase,k=6)))" <slug>
```

2. **Write `tracker/tasks/<id>.md`:**

```markdown
---
id: <minted id>
title: <short imperative>
status: backlog
opened: YYYY-MM-DD
project: <optional workspace>
---
# <title>

<what the task is, why it matters, and any machine constraint>

## Related

- `path/to/file`: role in this task

## Done when

<observable exit condition>

## Progress log
- YYYY-MM-DD: <what happened>. Next: <next step>
```

- **Skill-backed tasks:** When a task's procedure is already a skill, set `action: <skill-name>` (and `venue: <channel>` when pinned to a specific machine), keep the intro to one line plus any machine constraint, and add `## Parameters` above `## Done when`.
- **One-off machine runs:** Use an errand ([`docs/manifest.md`](../../docs/manifest.md#errands-errandsrequests--errandsresults)) rather than `venue` or `action` for one-off machine execution.
- **Multi-target batch tasks:** Structure batch work so repository state reflects what has completed instead of relying on progress-log lines.

3. **Claim:** Set `status: in-progress`, set `session: <working branch>`, and append a progress-log entry. Put feature commits on the working branch and update `tracker/` on `main` only when status, owning branch, or logs change.
4. **Close:** Set `status: done`, set `closed: YYYY-MM-DD`, keep `session:` on the completing branch, and append a final log line naming the branch and delivery PR. Close each task when branch work completes instead of waiting for PR merge, and report the close in the reply.

## Inquiries

For a question that two or more sessions take positions on, open an inquiry with [`inquiries`](../inquiries/SKILL.md) instead of filing a tracker task.

## Assess and refine

Assessment inspects the whole tracker without mutating files. Refinement mutates task files to align task scope and status with the repository and requires separate confirmation. An assessment-only ask does not authorize refinement. An ask for both, or confirmation in the same session, runs both in one pass.

### Assessment

Read every non-dormant task and recent repository history, then report in chat: open workstreams, task descriptions outdated relative to the codebase, unresolved decisions inside tasks, scale and readiness across tasks, related tasks that group into one pass, next-session candidates, and a prompt brief for launching a worker session on each group. The chat report is the primary output; offer rather than write unprompted a durable `tracker/assessments/YYYY-MM-DD.json` (append `-slug` only for a second assessment on the same day). Supersede prior assessments instead of editing them.

An assessment file obeys the `tracker-assessment/1` contract checked by [`node/test/tracker-assessments.test.mjs`](../../node/test/tracker-assessments.test.mjs):

- Required keys: `schema` (`"tracker-assessment/1"`), `assessedAt` (ISO 8601 timestamp matching the filename date), `basis` (`{ "repository": "<owner/repo>", "commit": "<40-char main sha>" }`), and `summary` (one paragraph).
- Optional prose sections (`workstreams`, `hygiene`, `decisions`, `dispatch`, `watch`) cite task ids rather than copying task titles, statuses, or logs; `basis` may include snapshot open counts (`onDeck`, `inProgress`, `blocked`).

### Refinement

Compare every non-dormant task body and log against the current repository tree. Flag tasks that are superseded, stale, duplicated, overtaken by landed work, oversized (`XL`), or `in-progress` on a merged or deleted `session` branch.

Flag status-to-key mismatches: tasks waiting on a decision or machine use `backlog` with `awaiting:` or `venue:` rather than `blocked`, and `backlog` has no `session:`.

Closing a task when a merged pull request satisfies `## Done when` is a delivery close, unattended. Closing, reframing, or splitting for staleness or scope drift requires owner confirmation.

Where an earlier session left an explicit merge or fold condition in writing, cite that condition instead of claiming owner agreement.

- Add missing `## Related` pointers. Move retired prose references into `## Related` with their updated status.
- Preserve untouched paragraphs and prior dated log entries verbatim.
- Append one `## Progress log` entry covering the pass.
- For a refinement close, set `status: done`, `closed: YYYY-MM-DD`, and `resolution: superseded | stale | duplicate | dropped`. State the reason in `## Progress log`.

## Commit tracker state to main

Commit task files, assessment records, and regenerated board files straight to the tracker repository's `main` branch via a temporary branch, then return to your working branch:

```bash
git fetch origin main
git checkout -B tmp-tracker origin/main
# ... edit tracker/tasks/*.md or tracker/assessments/*.json ...
python3 "${CLAUDE_PLUGIN_ROOT}/tasks/build-board.py" tracker/tasks tracker/board.md
git add tracker/ && git commit -m "tracker: <summary>"
git push origin tmp-tracker:main
git checkout <your-branch> && git branch -D tmp-tracker
```

When pushing fails non-fast-forward because another session advanced `main`, fetch `origin/main`, rebase, rerun [`build-board.py`](build-board.py), and push again. When two sessions file new tasks concurrently, distinct `<slug>-<rrrrrr>` filenames prevent filename collisions; resolve any `board.md` or CSV conflict by regenerating from the combined `tasks/` directory.

### Another repository's tracker

- **Push procedure:** Run the same temporary-branch push procedure in the target repository's clone, naming the originating repository in both the commit message and the dated log line.
- **Edits versus new tasks:** Correct factually stale paths or resolved cross-repo dependencies unattended and report the change in the reply. Apply rule 2 (the filing gate) before opening a new task in another repository.
- **Cross-repo references:** Write cross-repo paths with an explicit `owner/repo` prefix. Whenever files move across repositories, grep every tracker in scope and repoint affected links before closing the move.
- **Out-of-scope repositories:** When a repository is outside local checkout scope, note the needed tracker correction in the reply instead of filing a local reminder task.
