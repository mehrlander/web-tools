---
name: research-method
description: Plan a test, trial, probe or comparison so it answers the question asked, then keep its conclusions to what it observed. Use before running any test of a skill, page, prompt, classifier or process, before a Discovery trial, when choosing who or what judges the outputs, and before writing a test's headline, user call or commit message. Not for scoring a mechanical classifier against labels (use gold-set) and not for reviewing a finished artifact (use review-panel).
---

# Research method

## Premise

Sessions in the owner's repositories have run tests whose premise did not hold, built apparatus larger than the question, drifted from the owner's question during a run, and stated conclusions stronger than the evidence. An error analysis of 21 earlier write-ups found each of these failures more than once ([past-tests.md](https://github.com/mehrlander/web-tools-private/blob/main/tracker/inquiries/materials/research-method-br0ehp/past-tests.md)). The write-ups' limits sections were mostly accurate. The overstated claims appeared in the headlines, user calls and commit messages that summarized them. The owner's own statements of the standard are collected in [owner-commentary.md](https://github.com/mehrlander/web-tools-private/blob/main/tracker/inquiries/materials/research-method-br0ehp/owner-commentary.md).

## Goal and output

A pre-flight, written before the first run, and a claims table, written after the last. Both go in the record the test belongs to, such as an [inquiry](../inquiries/SKILL.md) or a [task](../tasks/SKILL.md).

## Process

1. **Write the pre-flight before running anything.**
   - **Question:** the owner's question, quoted.
   - **Decision:** what the result will change. When you cannot name a result that would change a decision, ask the owner what the test is for before running it.
   - **Weakest assumption:** the assumption the design leans on most, such as "the subjects differ in the property measured" or "the data holds the property at all". Check it first, by the cheapest means: read ten items, or run one case.
   - **Smallest test:** the least apparatus that could change the decision, and the result that would change it. Build more only after the small test shows the question is well posed.
   - **Judge:** the owner judges quality unless the owner has stated criteria. Use a model grader only after measuring its agreement with owner labels on a sample. Fix any answer key before the run, and keep it from the session that writes the subjects.
   - **Controls:** a baseline run without the method under test, one variable changed at a time, and more than one run of each condition where outputs vary.
2. **Re-read the question at each stage boundary.** Before building the next stage, compare its plan with the quoted question and decision. When the stage would answer a different question, say so to the owner and return to the quoted one.
3. **Write the claims table.** One row per claim: the claim, the observation behind it, the number of cases, who or what judged it, and what was not varied. Mark choices made after seeing results.
4. **Hold every summary to the claims table.** A headline, user call, commit message or reply states no claim stronger than its row, and reports a tie or a single run as such.

## Key insights

- **Define the property before measuring it.** When the property cannot yet sort the subjects into distinct groups, work on its definition first. A measurement of an undefined property yields numbers that answer no question.
- **Scale the apparatus to the stage.** An early test should be cheap enough to discard. A large harness built before the premise is checked is costly to abandon, which pressures the session to keep it.
- **A grader the session chose measures agreement with the session.** A rubric or answer key the session wrote, and a model that applies it, show how closely outputs match the session's expectations. They show quality only after the owner's labels confirm them.
