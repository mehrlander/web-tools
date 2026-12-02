# Sessions

The sessions program covers what equips and runs a session, and how its work
reaches its reader, the owner. The files it governs are declared under `programs` in
[`.web-tools.json`](../../.web-tools.json) and listed in the Map view's Programs
tab; a program is defined in
[CONSTELLATION.md](../../docs/CONSTELLATION.md#projects-and-research).

## Areas

| Area | Covers |
| --- | --- |
| Reply | what a reply hands over: its closing state, caption and links, stated in [`CONVERSATION.md`](../../docs/CONVERSATION.md) |
| Skills | the skills the portable plugin ships, listed in [`manifest.csv`](../../skills/manifest.csv), and the examples they are built from, shown on the [Skill Lab page](../../pages/skill-lab.html) |
| Agents | the agent definitions a session can summon, listed in [`agents.csv`](../../docs/agents.csv) |
| Context | the instructions, hook output and settings that reach a session, each source listed in [`context-sources.csv`](../../docs/context-sources.csv) |
| Automation | the hooks and scheduled jobs indexed in [`harness.csv`](../../docs/harness.csv) |

## Processes

A process is a recurring question or duty the program answers for;
[`manager.md`](manager.md) says how the manager answers each one.

| Process | Starts when |
| --- | --- |
| Find a session | the owner or a session asks for an earlier session |
| Open calls | the owner or a session asks which user calls and stalled handovers are waiting on the owner or hold an unmerged answer |
| Session cost | the owner or a session asks what one session, or the sessions of a day or a repository, cost |
| Session survey | the owner asks for a view across open sessions: their open items, the links between them and next steps; the form is in [`survey.md`](survey.md) |

## Measures

| Area | Measure | Working means |
| --- | --- | --- |
| Reply | web-tools-private `state/closings.json` on the `background` branch: the closing state each turn ends on, by day | the share of Choice needed closings falls, and a reply whose path is already clear closes on Ready to continue |

## Reviewers

A proposed change to a governed file goes to
[owner-proxy](../../skills/agents/owner-proxy.md) and
[peeves-critic](../../skills/agents/peeves-critic.md) before the owner sees it; a
change to a page also goes to
[house-style-critic](../../skills/agents/house-style-critic.md).

## Not this program's

- How a page looks: the [html-style](../../skills/html-style/SKILL.md) skill.
- Which link shows a changed page or file, and the standard form for showing content of a kind: the Showing and Forms areas of the [Content program](../content/README.md).
- The prose rules in [`QUALIFIED-WRITING.md`](../../docs/QUALIFIED-WRITING.md) and the
  approval of documentation wording ([doc-craft](../../skills/doc-craft/SKILL.md)).

An area whose measure, reviewers and tasks no longer involve the other areas
could become a program of its own.
