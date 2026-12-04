---
name: naming
description: "Lay out a wide field of candidate names for a concept, grouped by the field each comes from. Check each against the glossary of the owner's repositories and the files that use it. Use when a session or the owner asks what to call something, compares names, renames a concept, or is about to name a new category in a registry column, a file name or a document sessions read."
---

# naming

## Premise

Effective naming should pinpoint an idea. A skill can help explore terms to promote focus, attention and retrieval, by scouring possibilities and guarding against internal conflicts that cause confusion.

## Resources

- **Collision check:** the glossary of the owner's repositories, in web-tools' [`docs/glossary/`](https://github.com/mehrlander/web-tools/tree/main/docs/glossary). [`terms.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/glossary/terms.csv) has a row per term. [`senses.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/glossary/senses.csv) has a row per sense, one meaning of a term in one domain. Its columns include `domain`, `status` and `replaced_by`, a retired sense's successor.
- **Weighing:** [`peeves.csv`](../peeves/peeves.csv), the owner's pet peeves, a row per peeve; Process step 4 names the ones about names.
- **Delegation:** the [`naming` agent](../agents/naming.md), which runs this skill as a subagent and returns the study to its caller.

## Goal and output

A naming study, in Markdown, in four parts:

1. **The concept** and the distinctions the name must carry.
2. **Candidates**: a table per field, with the columns Candidate, Meaning in its field, and Notes.
3. **Collisions**: each candidate that clashes with a sense still in use, and that sense.
4. **Contrasts**: how the strongest candidates differ, such as an established term against a plain one.

## Process

1. **State the concept** in one sentence: what the thing is, where it ends, and where the name will appear. List the distinctions the name must carry, such as one of a kind or one of several, a process or its product, a file or what the file describes. Where the caller cannot say which side of a distinction holds, stop and ask the caller which.
2. **Sweep** widely before narrowing. Collect candidates from these fields:
   - plain English;
   - the concept's own discipline, such as library science, software engineering, law, statistics or editing;
   - neighbouring trades, such as journalism, archaeology, cartography or medicine;
   - the art of memory and the commonplace book. A head is the subject an excerpt is filed under. A locus is a place in an imagined building where a memory image is set. A room holds several loci;
   - the platform's vocabulary: Claude Code, GitHub, Git;
   - the terms the repositories already use.

   Add the caller's candidates only after the sweep.
3. **Check each candidate.**
   - In the glossary's `terms.csv` and `senses.csv`: a sense in another domain is a collision. Follow a retired sense to its successor.
   - In the files: give the count per repository. Run `grep -rliw '<term>'` over web-tools and the repository checkouts beside it, skipping `node_modules/` and `dist/`. Read three hits for the sense each uses.
   - In history, with `git log -S '<term>' --oneline`: a name tried for this concept before, and why it was dropped. In a shallow clone (`git rev-parse --is-shallow-repository` prints `true`), an empty result does not show that the name was never tried.
   - For a file name or an id: a skill, agent, registry or page that already has the name.
4. **Weigh, without ranking.** Note against each candidate the faults that the owner's naming peeves P10, P12, P13 and P66 record. The art of memory judges a place and its image by three qualities. Note whether each candidate has them: distinct from its neighbours, stable in its order, vivid enough to recall. Do not rule a candidate out for these faults.
