# Harness

Harness governs how agents' capacity is put to use on the owner's behalf, and how to keep that capacity from being squandered.

It covers what a session may do without the owner, how it reads the owner's intention, and when and how it asks. It also covers the files that carry those rules into a session: the hooks, the setup files and the agent definitions. A program is defined in [CONSTELLATION.md](../../docs/CONSTELLATION.md#projects-and-research).

This charter is a proposal. The program is not yet declared under `programs` in [`.web-tools.json`](../../.web-tools.json); the case for it is in [PLAN.md](PLAN.md).

The registry [`docs/harness.csv`](../../docs/harness.csv) lists every executable the repository runs on itself, a wider set than this program's. This program would govern the registry file. The files it lists keep their own programs.

## Areas

| Area | Covers |
| --- | --- |
| Autonomy | the rules for what a session does without the owner, and when it asks for input. The rule texts sit in the files listed under [Named, not governed](#named-not-governed) |
| Mandates | standing instructions from the owner, such as "merge code, hold documentation", their dates and scope, and whether one relayed by a peer session binds the session that receives it |
| Gates | the hooks that refuse or redirect an action before it happens, such as [`commit-consent.py`](../../skills/hooks/commit-consent.py), [`ask-question-guard.sh`](../../skills/hooks/ask-question-guard.sh), [`send-later-guard.sh`](../../skills/hooks/send-later-guard.sh) and [`warn-governing-docs.sh`](../../skills/hooks/warn-governing-docs.sh), and the git hooks in [`.githooks/`](../../.githooks/) |
| Setup | what a session is given to work with: the portable plugin ([`.claude-plugin/`](../../.claude-plugin/)), the environment setup script ([`.claude/environment-setup.sh`](../../.claude/environment-setup.sh)), the agent definitions in [`skills/agents/`](../../skills/agents/), and the sources listed in [`context-sources.csv`](../../docs/context-sources.csv) and [`agents.csv`](../../docs/agents.csv) |
| Instructions | the text a script hands a model, such as a hook's message or a prompt file a script sends, and the file format that text is kept in |
| Delegation | work handed to another agent: subagents, workflows and worker sessions, and [errands](https://github.com/mehrlander/web-tools-private/tree/main/errands) left for Codex and Gemini |

## Processes

A process is a recurring question or duty the program answers for. A `manager.md` file, to be written beside this one, will say how the manager answers each one.

| Process | Starts when |
| --- | --- |
| Ask or proceed | a session is about to put a question to the owner, or the owner asks why a session waited on one |

## Measures

None yet. Each candidate needs a source before it can be read:

| Measure | Working means |
| --- | --- |
| questions put to the owner that the owner answered by pointing to an earlier ruling or a standing mandate | the count falls |
| hours a session sat idle on a decision the owner later called the session's own | the count falls |
| commits reverted or rewritten after an early commitment to a name, category or structure | the count falls |

## Reviewers

A proposed change to a governed file goes to [owner-proxy](../../skills/agents/owner-proxy.md) and [peeves-critic](../../skills/agents/peeves-critic.md) before the owner sees it.

## Named, not governed

These files hold rules this program answers for. Each line names the program that governs the file, or says none does:

- [`house-policies.json`](../../lists/house-policies.json), whose Authority section holds [Be bold (`h:bold`)](https://mehrlander.github.io/web-tools/app/?view=map&tab=policy&h=bold): no program.
- [doc-craft's Review](../../skills/doc-craft/SKILL.md#review), which says when documentation waits on the owner: the [Content](../content/README.md) program.
- [`user-call.md`](../../docs/envelopes/user-call.md), whose `reversible` field marks an answer that cannot cheaply be undone: the [Sessions](../sessions/README.md) program.
- The `tested` column of [`harness.csv`](../../docs/harness.csv), read by the [Testing](../testing/README.md) program.

## Not this program's

- The record of a session, its reply and the links it hands over: the [Sessions](../sessions/README.md) program.
- Whether a file is tested and where each check runs: the [Testing](../testing/README.md) program.
- How the owner's repositories and their registries fit together: the [Alignment](../alignment/README.md) program.
