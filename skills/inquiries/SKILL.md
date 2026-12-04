---
name: inquiries
description: "Open, keep and tend inquiry records, the files in web-tools-private's tracker/inquiries/ that each hold one question several sessions take positions on. Use before opening an inquiry, when asked to lead one or to add a position to one, when work under way may answer an open inquiry, and on a tend pass over the records."
---

# inquiries

## Premise

An inquiry record is a Markdown file at [`tracker/inquiries/<id>.md`](https://github.com/mehrlander/web-tools-private/tree/main/tracker/inquiries) in `mehrlander/web-tools-private`, committed to that repository's `main` the way a tracker task is. It holds one question that two or more sessions take positions on, what the owner decided, the pull requests that carry the decisions out, and a dated log. A lead session keeps and closes the record; the owner decides its questions. Sessions picking up the question read the record. The Web Tools app's Inquiries view (`?view=inquiries`) lists it. [`node/test/tracker-inquiries.test.mjs`](../../node/test/tracker-inquiries.test.mjs) checks its front matter.

## Open

1. **Look for a related record.** Run [`inquiry_check.py`](inquiry_check.py) `related <terms>` with the question's key words, the paths it touches and the pull requests involved. Where an open record's question contains the new one, add a position or a log entry there. Where two questions overlap and neither contains the other, open the new record and link the two both ways (step 6).
2. **Choose a task or an inquiry.** File a tracker task with the [`tasks`](../tasks/SKILL.md) skill when one session owns the work and a merged pull request can meet its `## Done when`. Open an inquiry when two or more sessions take different positions on one question, when the question spans programs, or when the owner asks for one. A list of the sessions and pull requests behind one task's work belongs in that task's log, not in an inquiry. Opening an inquiry needs the owner's assent, as filing a task does.
3. **Mint the id.** `inquiry_check.py mint <slug>` prints `<slug>-<6 random [a-z0-9]>`, checked against the ids in use. The slug names the question in two or three words. The file is `<id>.md`.
4. **Write the front matter.**

   | Key | When | Holds |
   | --- | --- | --- |
   | `id` | always | the minted id, the file name without `.md` |
   | `title` | always | the question, short; the `#` heading repeats it |
   | `status` | always | `draft`, `open`, `closed` or `dropped`; a `draft` has `lead:` |
   | `opened` | always | the date of the first commit |
   | `closed` | closed or dropped | the date |
   | `lead` | a lead is assigned | the lead's session id, `session_…` |
   | `program` | a program governs the question | the program's `name` in [`.web-tools.json`](../../.web-tools.json) |
   | `origin` | the owner raised it in a session other than the lead | that session's id |
   | `initiative` | the question serves a listed initiative | its key in [`docs/aims-initiatives.csv`](../../docs/aims-initiatives.csv) |
   | `branch` | one branch holds all the remaining work | the branch; remove the key once that branch merges or closes |

5. **State the Goal.** The paragraph under the title opens with `Goal:` and one sentence naming the resulting capability or the decision the record ends with. The question and where it arose follow.
6. **Link related records both ways.** Under `## Related`, name each record step 1 found, with one clause on how it bears. In the same commit, add the new record to each one's `## Related`, with a log entry there.
7. **Brief the lead.** Set `lead:` when the owner wants the question coordinated. Write the lead's brief with the [`work-caster`](../work-caster/SKILL.md) skill; the skill's part 8 names this record. Log the lead's session and the time of the brief.

   The opener may leave the record at `status: draft` for the lead to complete; the lead sets `status: open` when it takes the record up.

   A session with a position on a record that has a lead sends the position to the lead; on a record without one, it adds the position itself.

## Structure

Sections in this order. Leave out an empty section, except `## Progress log`.

| Section | Holds |
| --- | --- |
| (intro, no heading) | `Goal:`, then the question and where it arose |
| `## Where things stand (<date>, at <ref>)` | optional: the facts the questions start from, as read on that date at that ref |
| `## Questions` | numbered, each with a bold label; where the answers are alternatives, lettered (A), (B), (C), with the evidence bearing on each |
| `## Starting material` | optional: what a worker reads first |
| `## Prior discussion` | the exchanges that raised the question: the owner quoted verbatim, each with its session and UTC time |
| `## Positions` | per session or the owner: who, a link to the turn or message, the position; a revised position is a new dated entry |
| `## Decisions` | what the owner settled: a [user call](../user-calls/SKILL.md) with its answer, or an owner message quoted with its time. A superseded user call stays, marked closed with the reason. An open user call whose `inquiry_record` names the record is listed here, marked open. |
| `## Landing` | the pull requests and tasks that carry out the decisions, each with its state and when that state was read: `Open draft`, `Merged <date>`, `Closed unmerged <date>` |
| `## Related` | other records, tasks and files, each with one clause on how it bears |
| `## Progress log` | dated entries, oldest first; always last |

- Write `## Questions`, not `## Open questions`.
- A lead's position answers the Questions one to one, numbered as they are.
- End every log entry with `Next:` and the next step, opening with who takes it. Name the owner, the lead, or a session by its id. Name the session that [`.web-tools.json`](../../.web-tools.json) declares for a program as `the <Program> standing session`. Write the step again rather than "unchanged". Where the owner takes the step, name the user call that puts it to the owner.
- When the Goal is met or nearly met, log the close conditions: what remains and who holds each piece.
- Close the record when the owner has decided every question and the only open user calls on it are documentation calls. An open decision call, or work other than documentation, keeps it open. To close it, set `status: closed` and `closed:`, list each open documentation call with its pull request under `## Landing`, and log why it closed.
- Link a term's definition instead of repeating a definitions paragraph in each record.

## Tend

On a [`tend`](../tend/SKILL.md) pass, or when asked to tend the inquiries:

1. Run [`inquiry_check.py state`](inquiry_check.py). For each open record it lists:
   - a missing `Goal:` or `Next:`;
   - a last log entry more than three days old;
   - headings outside the order above;
   - Landing pull request states GitHub contradicts, and a stale `branch:`;
   - a link to a record not on `main`, and a `## Related` link the linked record does not link back;
   - an open user call whose `inquiry_record` names the record and that `## Decisions` does not list.

   `inquiry_check.py state` then lists each draft record with its lead and the age of its last log entry. [`inquiry_check.py queue`](inquiry_check.py) lists each open record's current `Next:` step under the actor named by the step's first words. File a user call with the [`user-calls`](../user-calls/SKILL.md) skill for each step `queue` lists under the owner, unless an open user call already puts that step to the owner.
2. Correct facts directly on `main`: pull request and branch states, as GitHub reports them; `branch:` values; broken links; missing reciprocal Related entries. In each record changed, log the date, what tending changed, and `Next:`. Leave the Goal, Positions and Decisions as written; where one is stale, say so in the log entry.
3. For an open or draft record whose last log entry is more than three days old, send its lead one line naming the record and its last `Next:`. List a record without a lead for the owner.
4. File one user call of kind `decision` with the [`user-calls`](../user-calls/SKILL.md) skill, recommending a close for each record whose Goal is met and each that duplicates a tracker task. For each, name where its remaining work goes.
5. Commit the corrections together, and report the counts and the user call.

## Bundled

- [`inquiry_check.py`](inquiry_check.py): `related`, `state`, `mint`, `queue` and `pending <session>`. `pending` lists the drafts a session leads and the open records whose current `Next:` names it. Run the script in a web-tools-private checkout, or in a web-tools checkout with a web-tools-private checkout beside it; `--offline` skips GitHub, `--json` prints JSON.
- [`inquiry-pending.py`](../hooks/inquiry-pending.py): a SessionStart hook that prints `pending` for the starting session at start, on resume and after a compaction, each line with the record's Goal and its `Next:`.
