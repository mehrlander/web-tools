---
name: tasks
description: >-
  Operate a repo's project tracker: propose and file a task, claim one, update
  or close it, assess the tracker as a whole, refine the backlog, and
  regenerate the board, following the docs/TRACKER.md schema and the rule that
  task files and board.md commit straight to main (not a feature branch).
  Carries the filing rules: the bar for what deserves a task, the gate that a
  new task is proposed rather than filed unprompted, and the rule against
  fragmenting one outcome into several tasks. Invoking this skill bare (no
  further ask) surfaces a caption of the current board. Use when the user says
  "add a task", "file a task", "make a tracker task", "claim a task", "check
  the tracker", "what's on the board", "regenerate the board", "close task X",
  "assess the tracker", "refine the tracker", "groom the tracker", "clean up
  the backlog", "audit the tasks", "prune stale tasks", "open an inquiry", or
  "assign a lead", or when a follow-up needs to survive across sessions. Owns
  the tracker's operations and filing rules. PR bodies and surfacing links
  belong to the default skill.
---

# tasks

The tracker is cross-session memory on `main`: `tracker/tasks/<id>.md` is the
source of truth, `tracker/board.md` a generated rollup. The repo's `CLAUDE.md`
names where its tracker lives, and that may be another repository. web-tools
keeps its tracker in
[`mehrlander/web-tools-private`](https://github.com/mehrlander/web-tools-private/tree/main/tracker).
Work on web-tools' tasks in a web-tools-private checkout, and commit to that
repository's `main`. **This skill owns every rule about operating a tracker**, including when a task should exist.
[`docs/TRACKER.md`](https://raw.githubusercontent.com/mehrlander/web-tools/main/docs/TRACKER.md)
is the contract behind it (file schema, id scheme, board shape, parser
guarantees); fetch it for the schema in full.
Substitute the current repo into URL templates.

## The filing rules

The failure a tracker actually has is not too few tasks.

**1. The bar.** File only work a later session would otherwise have to rebuild
context to rediscover. Never work this session could do now, and never a
finding already durable in a report, a chron entry, or a PR body.

**2. The gate.** Creating a task needs the user's assent: propose in your reply,
one line each, batched at the end of a pass, and file the ones they name. The
scarce thing is the backlog, not permission to write `main`. Everything else
is unattended and is a standing decision, so do not ask whether to ask:
claiming, updating, closing (a refinement close included, once its findings
are confirmed), an assessment record the user asked for, regenerating the
board, and pushing to `main`.

**3. No fragmenting.** File by outcome, not by observation: related fixes that
land together are one task with a scoped list. Split only where the pieces
decouple (different claimants, different timing, a real dependency boundary),
and never pre-authorize a split inside the file. Delivery stays elastic the
other way: a branch may deliver several tasks and a task may span several PRs;
bundle adjacent small items into the open branch rather than minting a branch
per item.

## Dormant: preserved, and not to be raised

`status: dormant` is kept but off the table. The board renders it in no
section, and you do not surface, count, assess, summarize, or propose reviving
it unless the user names it; mentioning that you are not mentioning it is the
same failure. It is not a weaker `blocked` or a tidier `backlog`, both of which
still ask to be read on every pass. Setting it is the user's call: propose it
the way you propose a close.

## Bare invocation: caption the board

`/tasks` with no further ask captions the board first. Read
`tracker/tasks/*.md` directly, not `board.md`, so rows can link. One
single-column table per status section, no header row, the section name in
caps as the column header; in-progress grouped by owning branch (branch bold
on its own row, each task under it prefixed `↳`, always); backlog and blocked
flat; empty sections omitted; dormant absent. Close with a one-line offer of
the next action.

```
| IN PROGRESS |
|---|
| **claude/some-branch-abc123** |
| ↳ 🎫 [Task title](<blob url>) |

| BACKLOG |
|---|
| 🎫 [Task title](<blob url>) |
```

## No tracker yet

If `tracker/tasks/` does not exist and the repo's `CLAUDE.md` places the tracker
nowhere else, say so and offer to bootstrap one (an empty
`tracker/tasks/` plus a first task) rather than improvising a format. A repo
may deliberately run none.

## File a task

After the gate clears. Mint `<slug>-<rrrrrr>`, a short slug from the title plus
six base36 characters so two sessions cannot collide:

```
python3 -c "import random,string,sys;print(sys.argv[1]+'-'+''.join(random.choices(string.digits+string.ascii_lowercase,k=6)))" cross-corpus-note-index
```

Write `tracker/tasks/<id>.md`:

```markdown
---
id: <minted id>
title: <short imperative>
status: backlog
opened: <YYYY-MM-DD>
project: <optional workspace>
---
# <title>

<what the task is, why, and what "done" means>

## Related

- `path/to/file`: why this file matters for the task

## Done when

<observable condition>

## Progress log
- <YYYY-MM-DD>: <what happened, and the intended next step>
```

`status` is `backlog | in-progress | blocked | done | dormant`. Three optional
keys render on open rows:

- `size: XS | S | M | L | XL | ?`, in sessions: XS folds into another task's
  pass, S is one with room to spare, M one full, L several, XL a project and a
  smell, `?` needs a design pass before sizing.
- `awaiting: <free text>`: what a person has yet to decide. Cleared by hand,
  and valid on a `backlog` row, since a task can be startable in part.
- `depends-on: <id>[, <id>...]`: the tasks this one waits on. Absence means no
  dependency; never write a value meaning "none".

Any other scalar (`priority: high`, `owner: marcus`) is an open tag: kept,
shown, not acted on.

## File a runnable task

A task whose method is already a skill carries `action: <skill-name>` and is
written thin, since the reasoning lives in the skill; the claiming session
discusses scope and results, not method. Add `venue: <channel>` when the session
must happen somewhere particular, and give the body one line naming the
constraint that parked it: a task parked for token cost can move back when
tokens are cheap, one parked because its data stays on the machine never can.
If the procedure is not a skill yet, writing the skill is part of filing the
task. Work needing no session belongs in a hook, a test, or CI, not here.
Prefer a parameter that derives ("every month in X with no file in Y") over a
literal list, and a batch whose progress the repo itself shows, so a run that
stops halfway is legible without trusting the log; such a batch is the one
honest `XL`.

```markdown
---
id: <minted id>
title: <short imperative>
status: backlog
opened: <YYYY-MM-DD>
action: <skill-name>
venue: <channel, when it is pinned>
---
# <title>

Run `<action>` for <the subject, in one line>.

## Parameters
- <key>: <value, or the rule that derives it>

## Done when
<the observable condition>
```

Both tags ride into `board-tags.csv`. Neither is a queue: one-off work for a
machine goes out as an errand (`docs/TRACKER.md`).

## Claim, update, close

**Claim:** `status: in-progress`, `session: <your working branch>`, a
progress-log line. Feature work goes on that branch; the task file on `main`
changes when status, owning branch, or the log does.

**Close:** `status: done`, `closed: <YYYY-MM-DD>`, `session:` to the completing
branch, and a final log line citing branch and delivery PR. Close when the
branch work is complete, not at merge: nothing updates a task at merge time,
so a close deferred to merge never happens. Close each task as it finishes and
report the close in your reply.

## Open and lead an inquiry

Open an
[inquiry](https://github.com/mehrlander/web-tools/blob/main/docs/TRACKER.md#inquiries)
when two or more sessions hold positions on one question, or when the owner
names one. Opening an inquiry needs the owner's assent, as filing a task does
(rule 2 above). A lead is optional, for an inquiry the owner wants coordinated:
set `lead:` to a session id and send that session a brief naming the
inquiry file.

Before working a question, look in the tracker's `inquiries/` folder for an
open inquiry on it. A session with a position sends it to the lead as a
message. Where no lead is set, the session adds its position under
`## Positions`. The session opens a PR on the question only when the lead or the owner
asks for one.

The lead keeps the record. It reconciles the positions and puts the decision to
the owner as a user call
([`user-calls`](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/SKILL.md)).
It records each answer under `## Decisions` and each resulting PR under
`## Landing`, and closes the inquiry when the owner says it is done.

## Assess the tracker

Assessment interprets and never mutates. Read every task body and log plus the
repo's recent motion, then report: the workstreams the open tasks form,
framing that lags the implementation, decisions hiding inside tasks, scale and
readiness, bundles that travel together, next-session candidates, and a
dispatch brief per bundle. Skip dormant tasks entirely, counts included.

The chat report is the deliverable. Offer, rather than write unprompted, a
durable `tracker/assessments/YYYY-MM-DD.json` (schema `tracker-assessment/1`,
keys in TRACKER.md), anchored to the commit of `main` you read, citing task ids
rather than copying them, pushed by the recipe below. Never edit a past
assessment; supersede it. Acting on what an assessment recommends is
refinement, and the boundary is permission: an assessment-only ask does not
imply consent to refine, while an ask for both, or confirmation in the same
conversation, runs the two as one pass.

## Refine the tracker

Refinement restores scope truth by mutating task files ("groom the tracker"
still invokes it). Read every body and log against the tree, since a task
decays by the repo moving under it while every line in the file stays true.
Flag a `backlog` or `blocked` task
that is superseded, stale, a duplicate, framed for work that has since landed
or shifted, or oversized, and an `in-progress` task whose `session:` branch is
merged or gone. Check status, not only prose: waiting on an event or a machine
is `backlog` with `awaiting:` or `venue:`, since `blocked` reads as "do not
try"; a `done` without `closed:` or a `backlog` with `session:` is the same
class of finding. Propose; confirm before closing, reframing, or splitting.
A task whose `## Done when` a merged pull request meets is not a refinement
finding: closing it is a delivery close, unattended like any other.
Dormant tasks are out of scope unless the user just asked about one. Where an
earlier session left a condition for the change you are making ("fold these two
once the owner says so"), cite that condition rather than asserting the owner
agreed. A condition is checkable in the repo afterwards and an assent is not.

**What a refinement pass adds, and what it leaves alone.** The highest-value
output is a `## Related` block: paths, sibling task ids, premise PRs, one line
and one clause of why each matters, per `docs/TRACKER.md`. Against that, do
not disturb what is already true. Never reflow a
paragraph you are not changing, never rewrite a dated log entry to restamp a
fact (add a new entry that corrects it), and write one log line for the pass
rather than one per edit, so a reviewer can see what moved.

A refinement close is `status: done`, `closed: <date>`, the open tag
`resolution: superseded | stale | duplicate | dropped`, and the cause in a log
line.

## Commit tracker state to main

**Task files and `board.md` commit directly to `main`, never to a feature
branch.** Edit on a scratch branch cut from `origin/main`, push it to `main`,
return:

```
git fetch origin main
git checkout -B tmp-tracker origin/main
#   ... edit tracker/tasks/*.md ...
python3 "${CLAUDE_PLUGIN_ROOT}/tasks/build-board.py" tracker/tasks tracker/board.md
git add tracker/ && git commit -m "tracker: <what>"
git push origin tmp-tracker:main
git checkout <your-branch> && git branch -D tmp-tracker
```

This push is the standing exception to keeping commits on the feature branch;
it needs no confirmation, only a note in your reply. A non-fast-forward
rejection means another session advanced `main`: fetch, rebase, regenerate,
push again. Task files with distinct ids never conflict; `board.md` is
generated, so take either side and rerun. Never hand-edit `board.md`; where a
commit hook regenerates it, the explicit call is belt-and-suspenders.

## Another repo's tracker

The same recipe against that repo's clone. A statement now false (a moved path,
a dependency closed elsewhere) is corrected unattended and reported in your
reply; a new task there takes the filing gate, since it spends that repo's
backlog. Name the origin in the commit message and in a dated log line. If the
repo is not in session scope, leave the correction in your reply rather than
filing a task at home to remember it.

A task naming material in another repository writes its `owner/repo` prefix,
even where a reader could infer it, since a bare path reads as in-repo. A
session that moves material across a repo boundary repoints every tracker that
names it, grepping the old path and repo name across every tracker in scope,
before calling the move done.

## Boundary with web-tools

This skill owns the tracker, the 🎫 rows of its board caption included. The
`default` skill loads the conversation rules (`docs/CONVERSATION.md`), which own
PR bodies and the `[new]`, `[main]` and `[diff]` links.
