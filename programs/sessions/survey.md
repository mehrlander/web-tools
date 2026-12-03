# Session survey

A session survey reports on every open session at one moment. It lists each session's open items, the links between items in different sessions, and the next steps. It only reads its sources.

The survey is a process of the [Sessions program](README.md). This file sets out its procedure, version `survey/2`, a draft under trial. Each revision of the procedure takes the next version number. The survey differs from the program's other processes in what one run covers:

| Process | One run covers |
| --- | --- |
| [`tend`](../../skills/tend/SKILL.md) | a repository object: branch, pull request, tracker task, snag |
| [Open calls](README.md#open-calls) | a user call |
| [`session-review`](../../skills/session-review/SKILL.md), [`reorient-me`](../../skills/reorient-me/SKILL.md) | one session |
| Session survey | every open session, and the links between their items |

## Inputs

Record each input's commit or call time under `inputs` in `snapshot.json` (below) as you read it.

1. **Topic readings.** A reading is Gemini's summary of one session's topics, one file per session at `sessions/topics/YYYY/MM/<day>-<short>.json` on [web-tools-private](https://github.com/mehrlander/web-tools-private)'s `background` branch. Its fields:
   - `topic_status`: one entry per item of the session. Its `waits_on` names the kind of party the item waits on, and `waiting` names the party.
   - `agenda`: take each item's `state` and `prs` from the topic's last entry here. `state` holds the item's [closing state](../../docs/CONVERSATION.md#every-reply) as glyph and name, a one-line summary, and `at`, when the state was set. `prs` lists the pull requests the item names.
   - `source_ended`: how current the reading is.
2. **Live sessions.** The claude-code-remote MCP server's `list_sessions` tool, called with `mine: true`, every page of it: each session's `status_bucket`, `updated_at` and `needs_action`. A reading joins a session by the `agent_session` of the session's [record](https://github.com/mehrlander/web-tools-private/blob/main/sessions/README.md) on web-tools-private's main.
3. **Primary sources.** Pull request state on GitHub; each repository's tracker board, [`tracker/board.csv`](https://github.com/mehrlander/web-tools-private/blob/main/tracker/board.csv) in web-tools-private for web-tools, as [`docs/TRACKER.md`](../../docs/TRACKER.md) describes; open user calls in [web-tools-private](https://github.com/mehrlander/web-tools-private) [`user-calls/`](https://github.com/mehrlander/web-tools-private/tree/main/user-calls).

**Window.** A session is open when it has at least one item whose [topic status](https://github.com/mehrlander/web-tools-private/blob/main/sessions/topics/README.md) is not done or dropped. It must also be recent, by one of these:

- its record's `ended` on main is within the last 7 days;
- `list_sessions` shows it working;
- `list_sessions` shows it blocked, and its `updated_at` is within the window.

Record the window and the count of sessions it admitted.

List a recent session that has no reading as `unread` in `snapshot.json`, with its `needs_action` as its single row.

**Budget.** At most 40 sessions. Past that, take those whose record `ended` most recently and record how many were left out.

## Output

Three sections in one Markdown file, plus `snapshot.json`.

### 1. Open items

One row per open item, grouped by session, newest session first.

| Column | Content |
| --- | --- |
| `id` | `I<n>`, numbered in order; grades refer to rows by this id |
| session | the short id (the session id's first eight characters), linked to `https://mehrlander.github.io/web-tools/pages/session.html#id=<short>` |
| item | the item, in a few words |
| waits on | owner, another session (named), someone outside (named), or nothing. Where the reading's `waits_on` is external, name the session its `waiting` phrase names, or else write "outside, unnamed" |
| state | what is true now, in one sentence |
| basis | `checked`: the state was confirmed against a primary source, which is linked; `reading`: taken from the topic reading alone; `contradicted`: a primary source disagrees with the reading; the row states both. Where the work moved, the row also names the new call or pull request |
| age | days since the item's state last changed, by the primary source's date for a `contradicted` row |

Prefer `checked`. A pull request named in `prs` or in the state line is checked by reading its state; resolve a bare `#n` through the reading's `prs`. A row that names a task id is checked against that repository's tracker board. A user call matches an item by its file path, not its session id. Check the items that wait on the owner before the rest.

An item that a primary source shows done is not a row. Each session lists such items in one "closed since the reading" line.

### 2. Connections

One row per link between items in different sessions, `C<n>`:

- **same target**: two items change or wait on the same file, pull request or task;
- **duplicate**: two items are the same work;
- **blocks**: one item cannot finish until another does;
- **supersedes**: a later item made an earlier one moot.

Each row names the item ids and the shared target, with a link.

### 3. Next steps

At most 10, ranked by how much each would unblock. Each, `N<n>`, names who acts (the owner, or a session by short id), the action in one sentence, and the item ids it would close. Group the owner's steps first. Word each so that one word answers it.

### `snapshot.json`

```json
{"form": "survey/2", "at": "<UTC>", "window_days": 7, "admitted": 0, "left_out": 0,
 "inputs": {"<input>": "<commit or call time>"},
 "sessions": [{"short": "", "reading_blob": "", "reading_at": "", "record_ended": "", "status_bucket": ""}]}
```

`reading_blob` is the git blob id of the reading's file, and `reading_at` is the reading's own timestamp.

## Grading

The owner, or a session on the owner's behalf, marks each row by its id. An open-item row is marked `right`, `stale` or `wrong`. An item the survey should have listed is added and marked `missing`. A connection is marked `useful` or `not`. A next step is marked `taken` or `ignored` a week after the survey. The marks go in `grades.jsonl` beside the survey, one line per mark: `{"id", "mark", "note", "by", "at"}`.

Two measures follow from the grades, compared run to run: the share of open-item rows marked stale or wrong, and the share of next steps taken. A change to this procedure names the grades that motivated it in a change log at the end of this file.

## Where a survey goes

A survey lives in [web-tools-private](https://github.com/mehrlander/web-tools-private) at `surveys/sessions/<date>/`, as in [web-tools-private#246](https://github.com/mehrlander/web-tools-private/pull/246). The folder goes on a branch with a draft pull request. Grades can then also be left as review comments on rows.

## Change log

- `survey/1`, 2026-11-30: first draft. [f51aeecd](https://mehrlander.github.io/web-tools/pages/session.html#id=f51aeecd) ran the first trial that day ([web-tools-private#246](https://github.com/mehrlander/web-tools-private/pull/246), draft).
- `survey/2`, 2026-12-02: [28cc5a0f](https://mehrlander.github.io/web-tools/pages/session.html#id=28cc5a0f) ran the second trial. Its 47 `contradicted` rows of 125 led to this revision.
