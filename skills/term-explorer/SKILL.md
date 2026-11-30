---
name: term-explorer
description: "Find and weigh candidate names for a concept, check each against the glossary of the owner's repositories and the files that use it, and recommend one. Use when a session or the owner asks what to call something, compares names, renames a concept, or is about to name a new category in a registry column, a file name or a document sessions read."
---

# term-explorer

## Premise

A concept often gets the first plausible word as its name. That word may already mean something else in the owner's repositories (the estate). A second name may then grow beside the first. A metaphor may hide what the thing is. The owner's naming peeves record these faults: P10, P12, P13 and P66 in [peeves.csv](../peeves/peeves.csv). The estate [glossary](../../docs/glossary/) lists each term of art with its senses, so a candidate can be checked against it. The house policy on readings, [h:salt](https://mehrlander.github.io/web-tools/app/?view=map&tab=policy&h=salt), asks that a new category name go to the owner before it enters a registry column, a file name or a document; this skill's report is the material for that question.

The [`term-explorer`](../agents/term-explorer.md) agent runs this skill from a fresh context.

## Goal and output

A report in four parts, in this order:

1. **Recommendation**: one name and the reason in one clause, then the runner-up and what would make it the better choice. Where the name is bound for a registry column, a file name or a document, end with the question for the owner.
2. **The concept**, in one sentence that names no candidate: what the thing is, what it is not, and where the name will appear.
3. **Candidates**, a table of 5 to 10 rows with the columns Candidate, For and Against. For gives the field the term comes from and what it says about the concept. Against gives what it gets wrong and its collisions.
4. **Collisions**, each with its evidence: a glossary row (`term`, `sense`, `home`), a file and line that uses the word in another sense, or a peeve id.

## Process

1. **State the concept.** Write the sentence for part 2. List the distinctions the name must carry, such as one of a kind or one of several, a process or its product, a file or what the file describes. Where the caller cannot say which side of a distinction holds, stop and ask the caller which.
2. **Sweep.** Collect candidates from at least four fields chosen for the concept: plain English, the field's own standard term (library science, software engineering, law, statistics, editing), the platform's vocabulary (Claude Code, GitHub, Git), and the estate's existing terms. Include the caller's candidates. A session running this skill in place may give this step to a subagent on the haiku model and keep steps 3 to 5 for itself.
3. **Check each candidate.**
   - In [terms.csv](../../docs/glossary/terms.csv) and [senses.csv](../../docs/glossary/senses.csv): a sense in another domain is a collision, and a `retired` sense names its successor in `replaced_by`.
   - In the files, with `grep -rliw '<term>'` over web-tools and the repository checkouts beside it, skipping `node_modules/` and `dist/`: read three hits and give the sense each uses.
   - In history, with `git log -S '<term>' --oneline`: a name tried for this concept before, and why it was dropped.
   - In [peeves.csv](../peeves/peeves.csv): the rows with area `naming`.
   - For a file name or an id: a skill, agent, registry or page that already has the name.
4. **Weigh.** Prefer, in order: a name the estate already uses for this concept, with where it is defined; a standard term whose ordinary sense matches; a plain descriptive phrase. Rule out a name with a collision, a metaphor where a literal word exists, and a second name for a concept that has one. Where two candidates both fit, name the axis that separates them, such as sole or one of several, in their For and Against cells.
5. **Report** in the order above.
