# Session survey

Form `survey/1`, a draft under trial. A session survey looks across the open sessions at one moment, lists what each has left open, finds where those items touch each other, and distills a short list of next steps. It is a process of the [Sessions program](README.md). It differs from its neighbors by its unit:

| Process | Unit |
| --- | --- |
| [`tend`](../../skills/tend/SKILL.md) | a repository object: branch, pull request, tracker task, snag |
| [Open calls](manager.md#open-calls) | a user call |
| `session-review`, `reorient-me` | one session |
| Session survey | every open session, and the links between their items |

A survey reads and reports. It merges, closes and comments on nothing.

## Inputs

Freeze the inputs first and record them in `snapshot.json` (below), so a later run of a revised form can be compared with this one on the same data.

1. **Topic readings.** Gemini's reading of each session, one file per session at `sessions/topics/YYYY/MM/<day>-<short>.json` on web-tools-private's `background` branch. A reading's `agenda` lists the session's topics; each carries `state` (glyph, name, line, `at`) and `prs`. `topic_status` and `source_ended` say how current the reading is.
2. **Live sessions.** `list_sessions` (claude-code-remote) with `mine: true`: each session's `status_bucket` and `updated_at`.
3. **Primary sources.** Pull request state on GitHub; `tracker/board.csv` in each repository's tracker; open user calls in web-tools-private `user-calls/`.

**Window.** A session is open when it has at least one agenda item not in a done or dropped state, and its record ended within the last 7 days or `list_sessions` shows it working or blocked. Record the window and the count of sessions it admitted.

**Budget.** At most 40 sessions. Past that, take the most recently active and record how many were left out.

## Output

Three sections in one Markdown file, plus `snapshot.json`.

### 1. Inventory

One row per open item, grouped by session, newest session first.

| Column | Content |
| --- | --- |
| `id` | `I<n>`, numbered in order; the grading key |
| session | short id, linked to `https://mehrlander.github.io/web-tools/pages/session.html#id=<short>` |
| item | the topic, in a few words |
| waits on | owner, another session (named), someone outside (named), or nothing |
| state | what is true now, in one sentence |
| basis | `checked`: the state was confirmed against a primary source, which is linked; `reading`: taken from the topic reading alone; `contradicted`: a primary source disagrees with the reading, and the row states both |
| age | days since the item's state last changed |

Prefer `checked`. A pull request named in `prs` or in the state line is checked by reading its state. Spend checking on items that wait on the owner first, since those are the ones a stale row costs the owner time on.

### 2. Connections

One row per link between items in different sessions, `C<n>`:

- **same target**: two items change or wait on the same file, pull request or task;
- **duplicate**: two items are the same work;
- **blocks**: one item cannot finish until another does;
- **supersedes**: a later item made an earlier one moot.

Each row names the item ids and the shared target, with a link.

### 3. Next steps

At most 10, ranked by how much each would unblock. Each, `N<n>`, names who acts (the owner, or a session by short id), the action in one sentence, and the item ids it would close. Group the owner's steps first, and make each one answerable in a word where possible.

### `snapshot.json`

```json
{"form": "survey/1", "at": "<UTC>", "window_days": 7, "admitted": 0, "left_out": 0,
 "sessions": [{"short": "", "reading_blob": "", "reading_at": "", "record_ended": "", "status_bucket": ""}]}
```

## Grading

The owner, or a session on the owner's behalf, marks each row by id: inventory rows `right`, `stale`, `wrong` or `missing` (an item the survey should have listed); connections `useful` or `not`; next steps `taken` or `ignored` within a week. The marks go in `grades.jsonl` beside the survey, one line per mark: `{"id", "mark", "note", "by", "at"}`.

Two measures follow from the grades, compared run to run: the share of inventory rows marked stale or wrong, and the share of next steps taken. A change to this form names the grades that motivated it in a change log at the end of this file.

## Where a survey goes

Surveys name private work, so they live in web-tools-private at `surveys/sessions/<date>/`: `survey.md`, `snapshot.json` and later `grades.jsonl`, on a branch with a draft pull request, so grades can also be left as review comments on rows.

## Change log

- `survey/1`, 2026-11-30: first draft, for the first trial run.
