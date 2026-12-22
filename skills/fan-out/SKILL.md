---
name: fan-out
description: "Cost, pilot, check and report a fan-out, a run of several workers (subagents or worker sessions) on one task. Use before dispatching several workers on one task, when estimating what such a run will cost, and when writing up how one went. The method for each kind of task is in a skill this one links."
---

# Fan-out

## Premise

A fan-out splits one task among several workers. A worker is one subagent or worker session given a share of the task's units, such as records, files or pages. A checker is a script, a [gold set](../gold-set/SKILL.md) (a labeled sample), or a worker that wrote none of the findings it checks.

This skill holds the cost and checking rules every fan-out shares. Use these skills for the task's own method:

| Task | Skill |
| --- | --- |
| An answer from the web | `deep-research` (account skill, `anthropic-skills:deep-research`) |
| A corpus of sources on disk | [scour](../scour/SKILL.md) |
| A review of a document, page, plan or change | [review-panel](../review-panel/SKILL.md) |
| A classifier's or extractor's correctness | [gold-set](../gold-set/SKILL.md) |
| A test's plan | [research-method](../research-method/SKILL.md) |
| The workers' briefs | [work-caster](../work-caster/SKILL.md) |

## Process

1. **Name the checker** before any worker starts. When nothing can check the findings, say so in the proposal (step 5).
2. **Have workers write as they go.** Choose one folder for the run's findings, in the repository the task concerns. In each brief, name the worker's findings file in that folder, and tell the worker to append to it after each unit.
3. **Pilot three workers** on real units, and record each one's cost and minutes. When the run has three workers or fewer, the pilot is the run. Correct the brief from their output. The pilot's workers and cost count toward the number of workers and the cost the owner approves. Propose the run before the pilot when the owner named a cost the pilot could exceed.
4. **Estimate the cost and length.** Multiply the pilot's cost per worker by the number of workers. Multiply its minutes per worker by the number of waves (step 6). Compare the cost with the daily and weekly limits on the owner's [usage page](https://claude.ai/settings/usage); when the session cannot open the page, ask the owner for the limits. When the run would outlast the time left before a limit resets, say so in the proposal. While a limit is unknown, run one fan-out at a time.
5. **Propose the run.** Tell the owner the task, the checker, the number of workers and the estimate. Wait for the owner's approval. Skip the wait when the owner already named the number of workers or the cost. Skip it also when the owner asked for a run whose skill fixes the number of workers, such as review-panel. Run no more workers, and spend no more, than the owner approved or named.
6. **Run in waves.** A wave is a group of workers no larger than the subagent concurrency cap. After each wave, compare the workers dispatched with those that finished and wrote findings. Dispatch again any worker that did not ([capabilities.md](https://github.com/mehrlander/web-tools/blob/main/docs/environment/capabilities.md#subagents-share-the-container-not-just-the-budget)). Commit the wave's findings files.
7. **Check.** Run the checker over every finding, or over a random sample whose seed is recorded. With no checker, mark every finding not checked.
8. **Merge the findings** into one CSV in the findings folder, one row per finding.
9. **Write an action report** in the form below, whether or not the run finished. Commit it in the findings folder, and link it from the [inquiry](../inquiries/SKILL.md) record the run serves, if there is one.

## Action report

Copy this form, and omit a section with nothing to report. The [action report of 2026-12-19](https://mehrlander.github.io/web-tools/pages/toss-render.html#data=mehrlander/web-tools-private@main:research/2026-12-19-duet-fan-outs/README.md) is a filled-in example.

```markdown
# Action report: <the run>

<What was asked, by whom, and how the run ended, in two or three sentences.>

## The runs

| Run | To deliver | Done | Not done | Cost |
| --- | --- | --- | --- | ---: |
| [<run>](<session link>) | <the deliverable> | <what finished, with counts and commits; the check's result> | <what did not: units not read, findings not checked> | <dollars or tokens> |

<The total, and what the figures count: list price, tokens, or the amount billed.>

## What went wrong

- <one observed fact per line>

## Next time

- <a rule, as a condition and an action>

## Open

- <what remains, and what it waits on>
```
