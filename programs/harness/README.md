# Harness

Harness governs how agents' capacity is put to use on the owner's behalf, and
how to keep that capacity from being squandered: what a session may do without
the owner, how it reads the owner's intention, when and how it asks, and the
machinery that equips, gates and delegates its work. This charter is a
proposal; the program is not yet declared under `programs` in
[`.web-tools.json`](../../.web-tools.json). The plan behind it is
[PLAN.md](PLAN.md). A program is defined in
[CONSTELLATION.md](../../docs/CONSTELLATION.md#projects-and-research).

## Areas

| Area | Covers |
| --- | --- |
| Autonomy | the rules for what a session does without the owner and when it asks: what a session runs with, what it waits on, and when it asks for input; reversible ("two-way door") and irreversible decisions; directional commitment; ripening an open decision; standing mandates such as "merge code, hold documentation", and whether a mandate relayed by a peer session binds the receiver. The rule texts stay in the files that hold them, named under [Named, not governed](#named-not-governed) |
| Gates | the hooks that refuse or redirect an action before it happens, such as [`commit-consent.py`](../../skills/hooks/commit-consent.py), [`ask-question-guard.sh`](../../skills/hooks/ask-question-guard.sh), [`send-later-guard.sh`](../../skills/hooks/send-later-guard.sh) and [`warn-governing-docs.sh`](../../skills/hooks/warn-governing-docs.sh), and the git hooks in [`.githooks/`](../../.githooks/) |
| Equipment | what a session is given to work with: the portable plugin, the environment setup script, the agent definitions in [`skills/agents/`](../../skills/agents/), and the sources listed in [`context-sources.csv`](../../docs/context-sources.csv) and [`agents.csv`](../../docs/agents.csv) |
| Instructions | the text a script hands a model: hook messages, pipeline prompts and fan-out briefs, and the file format they are held in |
| Delegation | work handed to another agent: subagents, workflows, worker sessions, and errands to Codex and Gemini kept in web-tools-private's [`errands/`](https://github.com/mehrlander/web-tools-private/tree/main/errands) |

## Processes

A process is a recurring question or duty the program answers for; a
`manager.md` beside this file will say how the manager answers each one.

| Process | Starts when |
| --- | --- |
| Ask or proceed | a session or the owner asks whether a pending action needs the owner, or a session is about to put a question to the owner that a standing mandate or a reversible build could settle |

## Measures

None yet. Candidates, each to be read with its caveats once a source exists:

| Measure | Working means |
| --- | --- |
| questions put to the owner that the owner answered by pointing to an earlier ruling or a standing mandate | the count falls |
| hours a session sat idle on a decision the owner later called the session's own | the count falls |
| commits reverted or rewritten after an early commitment to a name, category or structure | the count falls |

## Reviewers

A proposed change to a governed file goes to
[owner-proxy](../../skills/agents/owner-proxy.md) and
[peeves-critic](../../skills/agents/peeves-critic.md) before the owner sees it.

## Named, not governed

These files hold rules this program answers for. This program does not govern
the files; each line names the program that does, or says none does:

- [`house-policies.json`](../../lists/house-policies.json), whose Authority
  section holds [Be bold (`h:bold`)](https://mehrlander.github.io/web-tools/app/?view=map&tab=policy&h=bold): ungoverned today.
- [doc-craft's Review](../../skills/doc-craft/SKILL.md#review), which says when
  documentation waits on the owner: the [Content](../content/README.md) program.
- [`user-call.md`](../../docs/envelopes/user-call.md), whose `reversible` field
  marks an irreversible answer: the [Sessions](../sessions/README.md) program.
- [`docs/harness.csv`](../../docs/harness.csv)'s `tested` column, read by the
  [Testing](../testing/README.md) program.

## Not this program's

- The record of a session, its reply and the links it hands over: the
  [Sessions](../sessions/README.md) program.
- Whether a file is tested and where each check runs: the
  [Testing](../testing/README.md) program.
- How the estate's registries and repositories fit together: the
  [Alignment](../alignment/README.md) program.
