---
name: term-explorer
description: "Find and weigh candidate names for a concept, check each against the glossary of the owner's repositories and the files that use it, and recommend one. Use when a session or the owner asks what to call something, compares names, renames a concept, or is about to name a new category in a registry column, a file name or a document sessions read."
---

# term-explorer

## Premise

A concept often gets the first plausible word as its name. That word may already mean something else in the owner's repositories, a second name may grow beside the first, or a metaphor may hide what the thing is. The owner's naming peeves record these faults: P10, P13 and P66 in [peeves.csv](../peeves/peeves.csv). The [glossary](https://github.com/mehrlander/web-tools/tree/main/docs/glossary) lists the repositories' terms of art with their senses.

## Goal and output

A report in four parts, in this order:

1. **Recommendation**: one name and the reason in one clause, then the runner-up and what would make it the better choice. The owner approves a new category name bound for a registry column, a file name or a document sessions read (the house policy on [new category names](https://mehrlander.github.io/web-tools/app/?view=map&tab=policy&h=salt)). For such a name, end with the question whether to adopt the recommendation.
2. **The concept**, the sentence from Process step 1.
3. **Candidates**, a table of 5 to 10 rows with the columns Candidate, For and Against. For gives the field the term comes from and what it says about the concept. Against gives what it gets wrong and its collisions.
4. **Collisions**, each with its evidence: a glossary row (`term`, `sense`, `home`), a file and line that uses the word in another sense, or a peeve id. For a candidate with none, say none was found. The glossary lists few terms, and a name absent from it may still collide.

## Process

1. **State the concept** in one sentence: what the thing is, where it ends, and where the name will appear. List the distinctions the name must carry, such as one of a kind or one of several, a process or its product, a file or what the file describes. Where the caller cannot say which side of a distinction holds, stop and ask the caller which.
2. **Sweep.** Collect candidates from plain English, the concept's own discipline (library science, software engineering, law, statistics, editing), the platform's vocabulary (Claude Code, GitHub, Git) and the terms the repositories already use. Add the caller's candidates only after the sweep.
3. **Check each candidate.**
   - In the glossary's [`terms.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/glossary/terms.csv) and [`senses.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/glossary/senses.csv): a sense in another domain is a collision. A sense whose `status` is `retired` names its successor in `replaced_by`.
   - In the files, with `grep -rliw '<term>'` over web-tools and the repository checkouts beside it, skipping `node_modules/` and `dist/`: read three hits and give the sense each uses.
   - In history, with `git log -S '<term>' --oneline`: a name tried for this concept before, and why it was dropped. In a shallow clone (`git rev-parse --is-shallow-repository` prints `true`), an empty result does not show that the name was never tried.
   - For a file name or an id: a skill, agent, registry or page that already has the name.
4. **Weigh and report.** Prefer, in order: a name the repositories already use for this concept, with where it is defined; a standard term whose ordinary sense matches; a plain descriptive phrase. Rule out a name with a collision, a metaphor where a literal word exists, and a second name for a concept that has one. Where two candidates both fit, name the axis that separates them in their For and Against cells.
