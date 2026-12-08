---
name: research-method
description: Plan a test, trial, probe or comparison so it answers the question asked, then keep its conclusions to what it observed. Use before running any test of a skill, page, prompt, classifier or process, before a comparison of methods, when choosing who or what judges the outputs, and before summarizing a test's result. Not for scoring a mechanical classifier against labels (use gold-set) and not for reviewing a finished artifact (use review-panel).
---

# Research method

## Premise

A test can fail its question in four recurring ways. Its premise may not hold. Its apparatus may outgrow the question. The session may drift from the question during the run. The summary may claim more than the evidence shows, even when the write-up's own limits section is accurate. Earlier cases are in [past-tests.md](https://github.com/mehrlander/web-tools-private/blob/main/tracker/inquiries/materials/research-method-br0ehp/past-tests.md), and the owner's statements of the standard are in [owner-commentary.md](https://github.com/mehrlander/web-tools-private/blob/main/tracker/inquiries/materials/research-method-br0ehp/owner-commentary.md).

## Goal and output

A pre-flight, written before the first run, and a claims table, written after the last. Both go in the record the test belongs to, such as an [inquiry](../inquiries/SKILL.md) or a [task](../tasks/SKILL.md).

## Process

1. **Write the pre-flight before running anything.**
   - **Question:** the owner's question, quoted.
   - **Decision:** what the result will change. When you cannot name a result that would change a decision, ask the owner what the test is for before running it.
   - **Weakest assumption:** the assumption the design leans on most, such as "the subjects differ in the property measured" or "the data holds the property at all". Check it first, by the cheapest means: read ten items, or run one case.
   - **Smallest test:** the least apparatus that could change the decision, and the result that would change it. Build more only after the small test shows the question is well posed.
   - **Judge:** the owner judges quality unless the owner has stated criteria. Use a model grader only after measuring its agreement with owner labels on a sample. Fix any answer key before the run. Keep the key from the session that writes the subjects.
   - **Controls:** a baseline run without the method under test, one variable changed at a time, and more than one run of each condition where outputs vary.
2. **Re-read the question before each new stage.** A stage is a step that adds apparatus or subjects, such as a larger sample, a grader or a second round. Before starting one, compare its plan with the quoted question and decision. When the stage would answer a different question, say so to the owner and return to the quoted one.
3. **Write the claims table.** One row per claim: the claim, the observation behind it, the number of cases, who or what judged it, and what was not varied. Mark choices made after seeing results.
4. **Hold every summary to the claims table.** A headline, a [user call](../user-calls/SKILL.md), a commit message or a reply states no claim stronger than its row, and reports a tie or a single run as such.

## Key insights

- **Define the property before measuring it.** When the property cannot yet sort the subjects into distinct groups, work on its definition first.
- **Scale the apparatus to the stage.** Keep an early test cheap enough to discard. A large harness built before the premise is checked is costly to abandon. Sessions then tend to keep it.
