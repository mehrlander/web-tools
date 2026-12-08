---
name: research-method
description: Plan a test, trial, probe or comparison so it answers the question asked, then keep its conclusions to what it observed. Use before running any test of a skill, page, prompt, classifier or process, before a trial or bake-off, when choosing who or what judges the outputs, and before writing a test's headline, user call or commit message. Not for scoring a mechanical classifier against labels (use gold-set) and not for reviewing a finished artifact (use review-panel).
---

# Research method

## Premise

Sessions in this estate have run tests whose premise did not hold, built apparatus larger than the question, drifted from the owner's question during a run, and stated conclusions stronger than the evidence. An error analysis of 21 earlier write-ups found each failure more than once, and found the honest qualifications in the limits sections and the overstated claims in the headlines, user calls and commit messages written from them ([past-tests.md](https://github.com/mehrlander/web-tools-private/blob/main/tracker/inquiries/materials/research-method-br0ehp/past-tests.md)). The owner's own statements of the standard are collected in [owner-commentary.md](https://github.com/mehrlander/web-tools-private/blob/main/tracker/inquiries/materials/research-method-br0ehp/owner-commentary.md).

## Goal and output

A pre-flight, written before the first run, and a claim ledger, written after the last. Both go in the record the test belongs to: the inquiry, task or trial folder.

## Process

1. **Write the pre-flight before running anything.**
   - **Question:** the owner's question, quoted.
   - **Decision:** what the result will change. When no result would change anything, stop and ask the owner what the test is for.
   - **Weakest assumption:** the assumption the design leans on most, such as "the subjects differ in the property measured" or "the data holds the property at all". Check it first, by the cheapest means: read ten items, run one case.
   - **Smallest test:** the least apparatus that could change the decision, and the result that would change it. Build more only after the small test shows the question is well posed.
   - **Judge:** the owner judges quality unless the owner has stated criteria. A model grader judges only after its agreement with owner labels on a sample is measured. Fix any answer key before the run, and keep it from the session that writes the subjects.
   - **Controls:** a baseline without the method under test, one variable changed at a time, and more than one run per arm where outputs vary.
2. **Re-read the question at each stage boundary.** Before building the next stage, compare it with the quoted question and decision. When they have drifted apart, say so and return to the question.
3. **Write the claim ledger.** One row per claim: the claim, the observation behind it, n, who or what judged it, and what was not varied. Mark choices made after seeing results.
4. **Hold every summary to the ledger.** A headline, user call, commit message or reply states no claim stronger than its ledger row. State a tie as a tie and a single run as a single run.

## Key insights

- **Concept before rigor.** When the property is not yet defined well enough to stratify the subjects, define it first; measuring an undefined property produces numbers without meaning.
- **Scale the apparatus to the stage.** An early test is cheap and may be thrown away; a large harness built before the premise is checked tends to be kept because it was built.
- **A grader the session chose is a hypothesis.** A rubric or answer key the session wrote, and a model that applies it, measure agreement with the session, not quality.
