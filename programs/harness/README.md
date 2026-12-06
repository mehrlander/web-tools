# Harness

Harness governs how agents' capacity is put to use on the owner's behalf, and how to keep that capacity from being squandered.

Harness covers how agents are equipped, how work is assigned and handed over, and how work continues toward a useful result. That includes reading the owner's intention, exercising discretion, and recognizing decisions that need the owner. The program governs the shared mechanisms; each receiving program keeps responsibility for the substance of its work. A program is defined in [CONSTELLATION.md](../../docs/CONSTELLATION.md#projects-and-research).

This charter is a proposal. The program is not yet declared under `programs` in [`.web-tools.json`](../../.web-tools.json); the case for it is in [PLAN.md](PLAN.md).

The registry [`docs/harness.csv`](../../docs/harness.csv) lists every executable the repository runs on itself, a wider set than this program's. This program would govern the registry file. The files it lists keep their own programs.

## Areas

| Area | Covers |
| --- | --- |
| Autonomy | the rules for what a session does without the owner, and when it asks for input. The rule texts sit in the files listed under [Named, not governed](#named-not-governed) |
| Mandates | standing instructions from the owner, such as "merge code, hold documentation", their source, dates and scope, including how a receiving session checks a relayed instruction |
| Gates | the hooks that refuse or redirect an action before it happens, such as [`commit-consent.py`](../../skills/hooks/commit-consent.py), [`ask-question-guard.sh`](../../skills/hooks/ask-question-guard.sh), [`send-later-guard.sh`](../../skills/hooks/send-later-guard.sh) and [`warn-governing-docs.sh`](../../skills/hooks/warn-governing-docs.sh), and the git hooks in [`.githooks/`](../../.githooks/) |
| Setup | what a session is given to work with: the portable plugin ([`.claude-plugin/`](../../.claude-plugin/)), the environment setup script ([`.claude/environment-setup.sh`](../../.claude/environment-setup.sh)), and the installation and invocation of agents, skills and sources listed in [`context-sources.csv`](../../docs/context-sources.csv) and [`agents.csv`](../../docs/agents.csv) |
| Instructions | how instructions reach a model, including hook messages and prompt files; each instruction's subject rules remain with their program |
| Delegation | choosing agents, tools and work channels for an outcome, handing work to subagents or worker sessions, and continuing after their results arrive; includes [errands](https://github.com/mehrlander/web-tools-private/tree/main/errands) left for Codex and Gemini |

## Processes

A process is a recurring question or duty the program answers for. The [first application](PLAN.md#first-application) develops the initial manager procedures from recorded cases.

| Process | Starts when |
| --- | --- |
| Ask or proceed | a session is about to put a question to the owner, or the owner asks why a session waited on one |
| Put capacity to use | the owner or a session asks how available agents, tools or work channels could advance an outcome with less avoidable waiting or rework |

## Measures

None yet. The first application reads existing session records for useful results, necessary owner attention and subsequent rework. Each recurring measure below needs a source before it can be read:

| Measure | Working means |
| --- | --- |
| questions put to the owner that the owner answered by pointing to an earlier ruling or a standing mandate | the count falls |
| hours a session sat idle on a decision the owner later called the session's own | the count falls |
| commits reverted or rewritten after an early commitment to a name, category or structure | the count falls |

Read waiting and rework alongside the result delivered; fewer questions alone does not show that an agent used its discretion well.

## Reviewers

A proposed change to a governed file goes to [owner-proxy](../../skills/agents/owner-proxy.md) and [peeves-critic](../../skills/agents/peeves-critic.md) before the owner sees it.

When a change alters another program's subject rules, include that program's review. A hook or agent definition can implement a Content or Sessions rule; the file's form does not transfer that rule to Harness.

## Named, not governed

These files hold rules this program answers for. Each line names the program that governs the file, or says none does:

- [`house-policies.json`](../../lists/house-policies.json), whose Authority section holds [Be bold (`h:bold`)](https://mehrlander.github.io/web-tools/app/?view=map&tab=policy&h=bold): no program.
- [doc-craft's Review](../../skills/doc-craft/SKILL.md#review), which says when documentation waits on the owner: the [Content](../content/README.md) program.
- [`user-call.md`](../../docs/envelopes/user-call.md), whose `reversible` field marks an answer that cannot cheaply be undone: the [Sessions](../sessions/README.md) program.
- The `tested` column of [`harness.csv`](../../docs/harness.csv), read by the [Testing](../testing/README.md) program.

## Not this program's

- The record of a session, its reply and the links it hands over: the [Sessions](../sessions/README.md) program.
- Whether a file is tested and where each check runs: the [Testing](../testing/README.md) program.
- Writing and page-design standards, including the rules a subject-specific critic applies: the [Content](../content/README.md) program.
- How the owner's repositories and their registries fit together, exported chat archives and container growth: the [Alignment](../alignment/README.md) program.
