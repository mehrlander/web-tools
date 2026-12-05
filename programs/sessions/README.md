# Sessions

The sessions program covers what equips and runs a session, and how its work reaches its reader, the owner. The files it governs are declared under `programs` in [`.web-tools.json`](../../.web-tools.json) and listed in the Map view's Programs tab; a program is defined in [CONSTELLATION.md](../../docs/CONSTELLATION.md#projects-and-research).

## Areas

| Area | Covers |
| --- | --- |
| Reply | what a reply hands over: its closing state, caption and links, stated in [`CONVERSATION.md`](../../docs/CONVERSATION.md) |
| Skills | the skills the portable plugin ships, listed in [`manifest.csv`](../../skills/manifest.csv), and the examples they are built from, shown on the [Skill Lab page](../../pages/skill-lab.html) |
| Agents | the agent definitions a session can summon, listed in [`agents.csv`](../../docs/agents.csv) |
| Context | the instructions, hook output and settings that reach a session, each source listed in [`context-sources.csv`](../../docs/context-sources.csv) |
| Automation | the hooks and scheduled jobs indexed in [`harness.csv`](../../docs/harness.csv) |

## Processes

A process is a recurring question or duty the program answers for. The program's standing session, taken on with `/portable:programs sessions` ([programs skill](../../skills/programs/SKILL.md)), answers each one by the steps in its subsection below.

First read the owner's rulings, the [notes](../../skills/notes/SKILL.md) addressed to `mehrlander/web-tools:programs/sessions/README.md` or its earlier path `mehrlander/web-tools:programs/surfacing/README.md`. Name any source you could not read.

| Process | Starts when |
| --- | --- |
| Find a session | the owner or a session asks for an earlier session |
| Open calls | the owner or a session asks which user calls and stalled handovers are waiting on the owner or hold an unmerged answer |
| Session cost | the owner or a session asks what one session, or the sessions of a day or a repository, cost |
| Session survey | the owner asks for a view across open sessions: their open items, the links between them and next steps |

### Find a session

Follow the [find-session](https://github.com/mehrlander/web-tools/blob/main/skills/find-session/SKILL.md) skill.

### Open calls

Check every open user call ([`forms/README.md`](../../docs/forms/README.md)) unless the question narrows the sweep to repositories or a session window. Read three sources, starting with the `user-calls/` folder:

- **User calls:** [`user-calls/`](https://github.com/mehrlander/web-tools-private/tree/main/user-calls) in web-tools-private holds each call's `.json` record (`kind`, `status`, `session` and target file or pull request) and any `.answers.jsonl` picks the owner recorded on the call's page.
- **Pull requests and branches:** GitHub pull request state and comments on the branch behind each call show whether an answered call was applied and merged, sits unapplied on an open branch, or belongs to a pull request already closed.
- **Trackers and session records:** [`board.csv`](https://github.com/mehrlander/web-tools-private/blob/main/tracker/board.csv) (rows with a non-empty `awaiting` field) and the originating session record in [`sessions/`](https://github.com/mehrlander/web-tools-private/tree/main/sessions) in web-tools-private supply the surrounding task and branch context.

Return one line for each open call, answered-but-unmerged call, or awaiting task, oldest first:

```
<waiting | answered-unmerged | stale-closed> · <call id or task id> · <kind> · <pull request or branch> · <date created> · <session id[:8]>
```

### Session cost

Inputs: a session id, or a day or a repository whose sessions to price. Without a session id, find the sessions first, as [Find a session](#find-a-session) describes. Read each session's usage file in web-tools-private, `sessions/usage/YYYY/MM/<day>-<session id[:8]>.json`, whose fields [`usage.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/usage.py) states. Report two totals from the file:

- **Reported total:** `harness_cost`, Claude Code's own dollar figure for the session and its agents, or null.
- **Priced total:** the tokens per prompt and model, priced by `SessionUsage.fromExtract` in [`session-usage.js`](../../lib/kits/session-usage.js). The priced total runs below the reported total. The reported total also counts calls the transcript does not record.

Return one line per session, newest first, with the sum of each total last:

```
<day> · <session id[:8]> · <reported total or "no reported total"> · <priced total> · <prompts> prompts · <compactions> compactions
```

Name any session without a usage file.

### Session survey

Follow [`survey.md`](survey.md), which defines the survey's inputs, output and grading.

## Measures

| Area | Measure | Working means |
| --- | --- | --- |
| Reply | web-tools-private [`state/closings.json`](https://github.com/mehrlander/web-tools-private/blob/background/state/closings.json) on the `background` branch: the closing state each turn ends on, by day | the share of ⚖️ Choice needed closings falls. A reply whose path is already clear closes on 🟢 Ready to continue ([closing states](../../docs/CONVERSATION.md#every-reply)) |

## Reviewers

A proposed change to a governed file goes to [owner-proxy](../../skills/agents/owner-proxy.md) and [peeves-critic](../../skills/agents/peeves-critic.md) before the owner sees it; a change to a page also goes to [house-style-critic](../../skills/agents/house-style-critic.md).

## Not this program's

- How a page looks: the [html-style](../../skills/html-style/SKILL.md) skill.
- Which link shows a changed page or file, and the standard form for showing content of a kind: the Showing and Forms areas of the [Content program](../content/README.md).
- The prose rules in [`QUALIFIED-WRITING.md`](../../docs/QUALIFIED-WRITING.md) and the approval of documentation wording ([documentation](../../skills/documentation/SKILL.md)).

An area whose measure, reviewers and tasks no longer involve the other areas could become a program of its own.
