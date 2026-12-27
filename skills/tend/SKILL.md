---
name: tend
description: >-
  Cultivate a workspace toward recognized objectives: investigate branches,
  pull requests, snags and inquiries, store each conclusion as a finding, and
  list in the reply each prepared step that needs the owner's word. Run when
  the owner invokes /tend, or when a session receives a /tend prod request.
disable-model-invocation: true
---

# tend

## Principles

1. **Highlight options.** Significant decisions deserve preparation and
   attention, so that the owner can continue to recognize options for
   addressing problems.
2. **Prepare the calls.** Tending advances toward moments of commitment, where
   paths diverge and it is time to choose. It is time to choose once work
   reasonably helpful to all paths, or to the decision itself, is exhausted.
3. **Clarification is reliably valuable.** Proving whether work has landed,
   connecting orphaned work to its origin, and testing relevant assumptions
   reduce what the owner must carry.
4. **Resolve loose ends.** Tending aims to simplify, not expand, what remains
   to wrap up a session.

## Process

`/tend` tends the five subjects below. `/tend <subject>` tends one: any named subject, such as `snags`, a project folder, or a pull request. `/tend prod` instead asks each session with open work to tend its own work (Prod, below).

Tend deletes no branch and proposes no deletion. `findings.py` sits beside
this file; [`lib/kits/findings.js`](https://github.com/mehrlander/web-tools/blob/main/lib/kits/findings.js) states the
record.

1. **Reassess.** Reread each open finding. [`findings.py check`](findings.py) lists them, each with the subjects that changed since its last update. Pull request updates and branch pushes come from web-tools-private's [`state/activity.json`](https://github.com/mehrlander/web-tools-private/blob/main/state/activity.json). File commits come from the checkouts beside web-tools-private. `check` names any checkout too shallow to read. Reply with `findings.py update` where a finding changed, or where a subject changed and the finding still holds (`"finding": {}` confirms it). Send `subjects` and `evidence` whole: an update replaces every field it includes.
2. **Select.** `findings.py candidates` lists what mechanical signals raise. It marks a candidate covered when a finding names its branch or pull request. It marks a covered one for reassessment when that subject changed after the finding's last update. Give a settled finding that needs work again `status: "open"` and a new `next`. Each subject section below adds its own signals.
3. **Investigate** each candidate not marked covered until the conclusion
   would survive the owner's first question.
4. **Write** one finding per conclusion with `findings.py add`: its subjects, why it matters, a next step concrete enough to execute, and evidence. Prepare a step that needs the owner's word, such as closing a pull request, for the list in step 6. When a next step is new work, recommend in the reply opening it as an inquiry or dropping it. Either answer settles the finding. Name as subjects the files the conclusion rests on, including those outside the work. One example is main's copy of a file the work was compared against. Name the narrowest file that holds the claim.
5. **Act** on each subject's *Act* tier. Record a step done on the finding it
   advanced (`findings.py update`, `did`, and the step that remains); it
   settles only once no next step remains.
6. **Reply** with what the pass did and its sidesteps: where the work did
   something other than what the owner asked. List each step that needs the
   owner's word with its recommendation and, for a pull request, a link to
   its branch view, and offer one answer that accepts every recommendation.

Act unasked only on a mechanical test. Read GitHub through the GitHub MCP, not
`gh` or `curl`.

## Findings

| Kind | Means |
| --- | --- |
| `unreached` | Useful work never reached the owner. *Next* says how to land it. |
| `answer` | The owner's word decides it; ask for it in the reply. |
| `overlap` | Separate efforts could be brought together. *Next* says how. |
| `superseded` | The work landed or was overtaken elsewhere. *Evidence* names where. |

The kinds are provisional; add one to `KINDS` in `findings.py` when none fits.

## Branches

If `git rev-parse --is-shallow-repository` prints `true`, run
`git fetch --unshallow origin` first. Then `git fetch origin --prune`. The first test a branch passes names
its class:

| Class | Test |
| --- | --- |
| open | `head.ref` of an open pull request. Read under Pull requests. |
| merged-tip | Tip SHA equals `head.sha` of a merged pull request. |
| closed-tip | Tip SHA equals `head.sha` of a pull request closed without merging. |
| ancestor | `git rev-list --count origin/<b> --not origin/main` prints `0`. |
| orphan | `git merge-base origin/<b> origin/main` prints nothing. |
| content-settled | `python3 python/stranded-triage.py . origin/<b>` reports every path `landed`, `moved` or `retired`, or `differs` where the branch's blob appears at that path in `git log <merge-base>..origin/main -- <path>`. |
| residue-free | Paths differ, but every line the branch added is in main's copy. |
| novel | Anything else, including anything a shallow clone leaves undecided. |

[`branches.py`](branches.py), beside this file, applies the table to every remote branch in the checkouts, old ones included. Its list names the novel and orphan branches, each novel one with its residue, as **Find** below defines it. It marks a novel branch covered or for reassessment as step 2 describes. A finding covers a branch by naming it as `owner/repo@branch`.

- **Act:** report the settled classes as counts, and orphan branches by name.
- **Find:** a novel branch not marked covered. Its residue is the lines it added (`git diff -U0 <merge-base> origin/<b> -- <path>`) that `git show origin/main:<path>` lacks. Name its origin (`Claude-Session` trailer, session record, or pull request) as a subject. Branches share a finding when they share its conclusion, whichever session made them.

## Pull requests

Read the open topics of sessions that ended since the previous tend pass, and
state the window. Each row of the registry's
[`state/session-topics.json`](https://github.com/mehrlander/web-tools-private/blob/background/state/session-topics.json)
is one session. Its `topic_status` holds the session's topics, with fields that
web-tools-private
[`sessions/topics/README.md`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/topics/README.md)
defines. Check
each open topic against `main` and against the pull requests its agenda lists
under `prs`. Read open pull requests too, testing each head as Branches does.

- **Act:** mark an open topic done when all three hold:
  1. its `basis` is `closing` or `model`;
  2. its agenda lists at least one pull request, and each has merged;
  3. no such pull request's body lists an item under `## Open threads`.

  Append the status with [`topic_correct.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/topic_correct.py) from
  a web-tools-private checkout. The row's key is `<short>`, and the topic's
  name is `<name>`:
  `python3 sessions/tools/topic_correct.py status <short> --by tend --topic "<name>" --status done`.
- **Find:** an open pull request `main` has overtaken, one holding work `main`
  lacks, one whose 🛵 or ✴️ ask `main` has since answered, one nobody is moving,
  and one that sidesteps an ask.
- **Find:** an open topic whose pull requests have no commit since the previous
  pass, and an open topic that lists no pull request.
- **Propose:** in the pass's user call, `dropped` for an open topic whose work
  `main` or another session's topic has since done.
- **Owner only:** design direction; closing or merging any pull request. Do
  not edit merged bodies.

## Snags

Snags are the Lists view's Snag list (`lists/snag.json` in the registry). How many dates an item's `seen` holds orders the
reading and triggers nothing.

- **Act:** log a trap this pass hits, as an item or as a date on the item that
  owns it.
- **Find:** an unresolved snag (no inquiry cites its id, its entry records no fix in place), and items whose titles name the same trap.
- **Propose:** an inquiry for an unresolved snag.

## Environment registries

The environment registries are [`docs/harness-tools.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/harness-tools.csv), [`docs/hook-events.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/hook-events.csv) and [`docs/harness-limits.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/harness-limits.csv) in web-tools. In [`docs/registries.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/registries.csv), the `scope` cells for `harness-tools` and `hook-events` give the date each of the two was last compared with its sources.

- **Act:** read the [Claude Code](https://raw.githubusercontent.com/anthropics/claude-code/main/CHANGELOG.md), [Gemini CLI](https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/changelogs/index.md), [Antigravity](https://antigravity.google/docs/changelog/) and [Codex](https://learn.chatgpt.com/docs/changelog) changelog entries dated since the earlier of the two `scope` dates. Fetch the first two with `curl`, an exception to the GitHub rule under Process. `npm view @anthropic-ai/claude-code time --json` prints the date of each Claude Code version. Add a row for each new tool and each new Claude Code hook event, then set both `scope` dates to the day of the pass.
- **Act:** probe each limit in `docs/harness-limits.csv` whose `retired` is blank and whose `checked` is blank or more than 60 days old. Set `checked` or `retired` as [Updating these docs](https://github.com/mehrlander/web-tools/blob/main/docs/environment/README.md#updating-these-docs) says. Leave `checked` and `retired` unchanged, and name the limit in the reply, when a probe cannot run in the session, would use up a quota or would push a large file.

## Inquiries

The [`inquiries`](../inquiries/SKILL.md) skill owns record structure, log format, close criteria, and scripts. `/tend inquiries` runs [`inquiry_check.py`](../inquiries/inquiry_check.py) `state` over open and draft records and `queue` over open records.

- **Act:** apply these factual and coordination updates directly on `main` under [`inquiries`'s Structure section](../inquiries/SKILL.md#structure):
  1. record closed user calls in `## Decisions` from `web-tools-private`'s [`user-calls/`](https://github.com/mehrlander/web-tools-private/tree/main/user-calls) folder;
  2. refresh pull request states in `## Landing` and `branch:` values in front matter from GitHub;
  3. fix broken links and add missing reciprocal `## Related` entries across records sharing files or pull requests;
  4. update `Next:` in `## Progress log` to name the lead once a blocking user call closes;
  5. add a dated entry under `## Positions` when cross-record evidence settles or reframes an open question;
  6. file a user call via [`user-calls`](../user-calls/SKILL.md) for each owner `Next:` step in `queue` output that lacks an open call;
  7. message the lead with the record link and its last `Next:` when an open or draft record's last log entry is older than three days.
- **Find:** overlapping questions or conflicting `Goal:` lines across open records, five or more waiting `Next:` steps under one actor in `queue` output, leaderless open records, open or draft records whose last log entry is older than three days, and records whose `Goal:` is met, overtaken, or duplicated by a tracker task.
- **Propose:** file one `decision` user call via [`user-calls`](../user-calls/SKILL.md) for any of these changes:
  1. closing a record whose `Goal:` is met or whose question is duplicated by a tracker task, naming where any remaining work goes;
  2. assigning a lead to a leaderless open record;
  3. reassigning records from a lead holding five or more waiting `Next:` steps;
  4. splitting one record whose scope covers separate decisions;
  5. dropping an abandoned or overtaken record.
- **Owner only:** dropping a record, or changing its `Goal:` or settled rulings in `## Decisions`.

## Prod

`/tend prod` asks each session with open work to tend its own work. List the
account's sessions and take each one that is idle, last showed activity
between 30 minutes and a week ago, and has an open pull request, a blocked
or review-ready status, or a last reply that closed on
[❇️ or 🟢](https://github.com/mehrlander/web-tools/blob/main/docs/CONVERSATION.md#every-reply).
A message to
a session idle for more than 55 minutes
makes it write its whole context to the prompt cache again
([`docs/environment/container.md`](https://github.com/mehrlander/web-tools/blob/main/docs/environment/container.md#the-prompt-cache)).
Leave out a session idle that long whose usage record (`sessions/usage/` in
the session archive) puts `context_now` at 150,000 tokens or more, and list it
for the owner with that figure. Send every other session this message. The
owner can name sessions to skip, or a different window. `<sha>` is a commit
that carries this section, since a session's checkout or plugin copy may
predate it:

> The user in session <id> ran /tend prod. Tend this session's own work as
> the Prod section of the tend skill defines it (mehrlander/web-tools,
> skills/tend/SKILL.md at commit <sha>). Please proceed using your judgment.
> When finished, send session <id> one line: what changed, and what waits on
> the owner.

Add these lines where they apply. Show the owner the text of any other note
before sending it.

- **Main's checks:** a check failing on main's head, and where it is
  reported.
- **Reference:** `For reference: <paths>.`, documents that bear on the
  session's open work.
- **Connected work:** `Connected work: <session link> (<title>, <pull
  request>).`, another session's open work on the same files or question.
- **Inquiry work:** `Inquiry: <record link> (<Goal>; Next: <step>; Related: <links>).`, for the [standing session](../programs/SKILL.md#premise) of an inquiry's program.
- **Restore:** the line below, for a session whose link is missing from every
  record's `agent_session` field in the session-record store
  (`/portable:session-logging`).

> This session is missing from the session records in <store>. Invoke
> /portable:session-logging. If that skill is unknown, recover the portable plugin as
> mehrlander/web-tools docs/environment/container.md describes under "If the
> installed plugin fails to load".

Then reply with the sessions messaged and the sessions skipped, each with its
title, its open work and the lines added to its message, and for a skipped one
the reason; then the sessions left out for their context, each with its
title, its open work and its `context_now`. As the one-line reports arrive,
report what each session left waiting on the owner.

A session that receives it works through whichever of these apply, under the
principles above:

- **Take the step a ❇️ or 🟢 closing named,** if the owner has not written since.
- **Land what is already approved,** up to a pull request ready to merge:
  merge main into the branch, fix conflicts and failing checks, sync the
  body.
- **Advance an inquiry named by an `Inquiry:` line:** act on `Next:` when `Next:` names the session. When `Next:` names another actor, take unblocked branch work or inquiry-record updates toward the `Goal:` line. Leave the pending step untouched and keep settled decisions unchanged.
- **Develop an open decision:** present one question, a recommendation, and the supporting evidence. When building the recommended option on the branch is cheap and reversible, place that built option in its own commit. Do not open new decisions under this step.
- **Re-check documentation edits:** after making or modifying a documentation edit on the branch, revise the wording against the [`documentation`](../documentation/SKILL.md) skill and present the update as [`documentation`'s Review section](../documentation/SKILL.md#review) directs.
- **Stand in for a hand check** the session asked the owner to make: a
  headless screenshot, a measurement at phone width, a test.
- **Mark where to pick up** when the work continues until the owner is
  satisfied, such as a page refined over many turns: what was built, how it
  stands against the latest request, and the next steps in order.
- **Write the resume point** in a long session, while the detail is still in
  context: in the pull request body if there is one, complete enough for a
  fresh session to continue from.

End the session's own reply with a recap for a reader coming back cold. Open
with what waits on the owner, one question per decision, each linked to where
the owner answers it. Then say how the session started, what it did and what it
chose not to do, where things stand, and where to pick up.
