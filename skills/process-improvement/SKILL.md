---
name: process-improvement
description: "Assess an existing workflow, compare current and proposed operation, or evaluate a process change. Use when the user asks to investigate or improve how recurring work is carried out. For how a declared program is doing, or a change to its charter, use the programs skill."
---

# Process improvement

## Premise

Understand and improve recurring work across people, tools and records. Include the steps, waits and rework that affect the user's outcome: a change to one step can move waiting or rework to another step.

## Goal and output

Produce the assessment, map, change proposal, trial plan or result the user requested. An explanatory map can be a complete result. In a proposal, name the operating change, expected effect and observation that would support or challenge that expectation. For a trial, keep its inputs, actual route, measurements and decision inspectable in the process's existing records.

Use the task's existing authorization and the process owner's rules when executing a trial or adopting a change.

## Key insights

- **Establish the starting condition.** Read the current instructions, implementation and available run records. Distinguish observed operation, implemented code, documented capabilities and proposed connections. Trace a handoff through its input and output; repository access or a product feature alone does not establish a working connection. A route not found in the inspected sources remains unknown.
- **Keep the comparison readable.** Identify the process owner and outcome. Compare current and proposed operation using consistent actors, boundaries and step detail. Keep the versions distinguishable. A dated snapshot describes its recorded state; recheck its claims before treating the snapshot as the current baseline.
- **Measure the proposed effect.** Define the measure, its start and end, and the comparison before the trial. Keep elapsed time distinct from work time or processor time. Include failures and owner rework where those affect the outcome. A single completed request can check a connection; a performance comparison needs repeated comparable work.
- **Keep judgments attributable.** Check claims against their sources and independently established acceptance criteria. Model self-comparisons are attributed judgments, not independent validation of method value. Preserve the produced artifacts and limitations for assessment.
- **Record adoption separately.** Keep a proposed change distinct from current operating instructions. After an accepted change, update the owning program's instructions and any maintained map. The [Alignment current-map contract](https://github.com/mehrlander/web-tools/blob/main/programs/alignment/current/README.md) applies to maps kept there.

## Choose a representation

Use a diagram where its relationships help answer the user's question. Choose the view by the question:

| Question | Useful view |
| --- | --- |
| Who hands work to whom? | Actor lanes and explicit handoffs |
| What happens next, including a return or retry? | Steps, branches and loops |
| What would change? | Comparable current and proposed views |
| What belongs where, or depends on what? | Ownership matrix or dependency map |
| Where does time accumulate across delivery? | Flow with measured work time, waiting time and volume |

Use an existing renderer when its view fits. For a page's information structure and presentation, use [page design loop](../page-design-loop/SKILL.md); for competing visual concepts, use [Design Sprint](../design-sprint/SKILL.md). Comparing methods by their outputs is a separate inquiry from choosing a finished concept.

## Inquiries and further reading

A process question that several sessions work on is recorded as an inquiry, with its evidence, decisions and resulting PRs. Look in [`tracker/inquiries/`](https://github.com/mehrlander/web-tools/tree/main/tracker/inquiries) for one on the process at hand.

The [Library](https://github.com/mehrlander/home/blob/main/projects/library/README.md) keeps outside studies, including visual representation theory. Lean Enterprise Institute's [value-stream mapping](https://www.lean.org/lexicon-terms/value-stream-mapping/) and [Plan, Do, Check, Act](https://www.lean.org/lexicon-terms/pdca/) describe current and target flows and the cycle connecting a change to observed results.
