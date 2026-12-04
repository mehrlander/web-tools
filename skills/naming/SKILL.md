---
name: naming
description: "Lay out a wide field of candidate names for a concept, grouped by the field each comes from. Check each against the glossary of the owner's repositories and the files that use it. Use when a session or the owner asks what to call something, compares names, renames a concept, or is about to name a new category in a registry column, a file name or a document sessions read."
---

# naming

## Premise

Effective naming should pinpoint an idea. A skill can help explore terms to promote focus, attention and retrieval, by scouring possibilities and guarding against internal conflicts that cause confusion.

## Resources

- The glossary of the owner's repositories, in web-tools' `docs/glossary/`. [`terms.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/glossary/terms.csv) has a row per term. [`senses.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/glossary/senses.csv) has a row per sense, one meaning of a term in one domain; its columns include `domain`, `status`, `replaced_by` (a retired sense's successor) and `home` (the file that defines the sense).
- [`peeves.csv`](../peeves/peeves.csv), the owner's pet peeves, a row per peeve; Process step 4 names the ones about names.
- web-tools-private's [`tracker/inquiries/`](https://github.com/mehrlander/web-tools-private/tree/main/tracker/inquiries) folder. Each inquiry there records one open question that several sessions take positions on. Supporting files go in `materials/<inquiry id>/`.
- The [`naming` agent](../agents/naming.md), which runs this skill as a subagent and returns the study to its caller.

No script. The checks in Process step 3 run with `grep` and `git`.

## Goal and output

A naming study in four parts, in this order:

1. **The concept** and the distinctions the name must carry.
2. **Candidates**, grouped under a heading for each field they come from. Include every candidate the sweep finds worth showing, commonly 20 or more. Each group is a table with the columns Candidate, What it means in its source, and Notes. Notes gives what the word says about the concept, what it gets wrong, and its collisions.
3. **Ruled out**: each word set aside for a collision with a sense still in use, with the collision.
4. **What would separate them**: the axes on which the strongest candidates differ, such as lineage against plainness, or a kind against a size.

The study makes no pick. The owner picks. The owner also approves any new category name bound for a registry column, a file name or a document sessions read (the house policy on [new category names](https://mehrlander.github.io/web-tools/app/?view=map&tab=policy&h=salt)). A caller who asks for a recommendation gets one after part 4, marked as the caller's request.

When an inquiry asked for the name, save the study in that inquiry's `materials/` folder. Otherwise it stays in chat. When the owner picks a name, add a row for it to `senses.csv`. If the study was saved, put its path in the row's `home` column.

## Process

1. **State the concept** in one sentence: what the thing is, where it ends, and where the name will appear. List the distinctions the name must carry, such as one of a kind or one of several, a process or its product, a file or what the file describes. Where the caller cannot say which side of a distinction holds, stop and ask the caller which.
2. **Sweep** widely before narrowing. Collect candidates from these sources:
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
4. **Weigh, without ranking.** Note against each candidate the faults that the owner's naming peeves P10, P12, P13 and P66 record. The art of memory judges a place and its image by three qualities. Note whether each candidate has them: distinct from its neighbours, stable in its order, vivid enough to recall. Move a candidate to Ruled out only for a collision with a sense still in use.
