---
name: inquiries
description: "Open, keep and tend inquiry records, the files in web-tools-private's inquiries/ that each hold one question several sessions take positions on. Use before opening an inquiry, when asked to keep one or to add a position to one, when work under way may answer an open inquiry, and on a tend pass over the records."
---

# inquiries

## Premise

An inquiry record is a Markdown file at [`inquiries/<id>.md`](https://github.com/mehrlander/web-tools-private/tree/main/inquiries) in `mehrlander/web-tools-private`, committed to `main`. Each record holds one question that two or more sessions take positions on, what the owner decided, the pull requests that implement the decisions, and a dated log.

The standing session of the record's program (that program's `session` in [`.web-tools.json`](../../.web-tools.json)) keeps and closes the record. The owner decides the record's questions. Sessions picking up the question read the record. After a session, Gemini reads its record and lists the inquiries the session addressed, in the session's topics file ([`sessions/topics/README.md`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/topics/README.md)). The Inquiries view shows those sessions on each record.

The Web Tools app's [Inquiries view](https://mehrlander.github.io/web-tools/app/?view=inquiries) lists open and closed records. [`node/test/tracker-inquiries.test.mjs`](../../node/test/tracker-inquiries.test.mjs) checks each record's front matter.

## Open

1. **Look for a related record.** Run [`inquiry_check.py`](inquiry_check.py) `related <terms>` with the question's key words, the paths it touches and the pull requests involved. Where an open record's question contains the new one, add a position or a log entry there. Where two questions overlap and neither contains the other, open the new record and link the two both ways (step 6).
2. **Decide whether an inquiry is needed.** Open an inquiry when two or more sessions take different positions on one question, when the question spans programs, when work outlasts one session, or when the owner asks for one. When one session owns the work, its pull request is the record. Opening an inquiry needs the owner's assent.
3. **Mint the id.** [`inquiry_check.py`](inquiry_check.py) `mint <slug>` prints `<slug>-<6 random [a-z0-9]>`, checked against the ids in use. The slug names the question in two or three words.
4. **Write the front matter.**

   | Key | When | Holds |
   | --- | --- | --- |
   | `id` | always | the minted id, the file name without `.md` |
   | `title` | always | the question, short; the `#` heading repeats it |
   | `status` | always | `draft`, `open`, `closed` or `dropped` |
   | `opened` | always | the date of the first commit |
   | `closed` | closed or dropped | the date |
   | `program` | always | the program whose standing session keeps the record: its `name` in [`.web-tools.json`](../../.web-tools.json) |
   | `origin` | the owner raised it in a session other than that standing session | that session's id |
   | `initiative` | the question serves a listed initiative | its key in [`docs/aims-initiatives.csv`](../../docs/aims-initiatives.csv) |
   | `branch` | one branch holds all the remaining work | the branch; remove the key once that branch merges or closes |
   | `subject` | the question concerns one named view or page | `view:<name>` or `page:<path>`, used to filter and group the Inquiries view list |

5. **State the Goal.** The paragraph under the title opens with `Goal:` and one sentence naming the resulting capability or the decision the record ends with. The question and where it arose follow.
6. **Link related records both ways.** Under `## Related`, name each record step 1 found, with one clause on how it bears. In the same commit, add the new record to each one's `## Related`. Adding a reciprocal link alone needs no `## Progress log` entry.
7. **Hand off.** The opener may leave the record at `status: draft` for the program's standing session, which sets `status: open` when taking it up. To have another session work the question, brief it with the [`work-caster`](../work-caster/SKILL.md) skill, naming the record in part 8.
8. **Add positions.** A session adds its position to the record directly.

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

- Write `## Questions`, not `## Open questions`. Give each question its route to an answer: *owner* (a preference or reserved decision no work would inform), *step* (the step and who takes it; using what it produces gives the answer) or *evidence* (what is measured or gathered, by whom).
- The standing session's position answers the Questions one to one, numbered as they are.
- End every log entry with `Next:` and the next step. Open the `Next:` text with the actor who takes that step: the owner, a session by id, or `the <Program> standing session` from [`.web-tools.json`](../../.web-tools.json). Repeat the step instead of writing "unchanged". Name the user call when the owner acts.
- When the Goal is met or nearly met, log the close conditions: what remains and which actor owns each piece.
- Close a record once the owner decides every question, no code work remains, and only `documentation` user calls (wording approvals under [`user-calls`](../user-calls/SKILL.md)) remain open. To close the record, set `status: closed` and `closed:`, list each open `documentation` call and its pull request under `## Landing`, and log why the record closed.
- A session without write access, such as a read-only Haiku pass, leaves a [note](../notes/SKILL.md) instead of editing the record.
- Prefix routine upkeep entries in `## Progress log` with `Tending:`.
- Link a term's definition instead of repeating a definitions paragraph in each record.

## Tend

The [`tend`](../tend/SKILL.md#inquiries) skill owns the pass over open and draft records in [`inquiries/`](https://github.com/mehrlander/web-tools-private/tree/main/inquiries). On that pass, also flag a question with no route, or routed to the owner although a step or evidence would inform it.

## Bundled

- [`inquiry_check.py`](inquiry_check.py): `related <term>...`, `state`, `mint <slug>`, `queue`, and `pending <session>`. `state` lists schema, link, pull request, and unlisted-call problems on open records, plus drafts with their program and age. `queue` groups open records by the actor named in `Next:`. `pending` lists draft records whose program's standing session is `<session>`. Run it in a `web-tools-private` checkout, or a `web-tools` checkout beside one; `--offline` skips GitHub checks and `--json` prints JSON.
- [`inquiry-pending.py`](../hooks/inquiry-pending.py): a SessionStart hook, registered for start and resume in [`skills/hooks/hooks.json`](../hooks/hooks.json), that prints the path, title and age of each `draft` record `inquiry_check.py pending` lists for the starting cloud session.
