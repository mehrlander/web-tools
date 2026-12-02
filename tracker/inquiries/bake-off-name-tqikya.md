---
id: bake-off-name-tqikya
title: Choose a name for the bake-off, Discovery's comparison of methods on one task
status: open
lead: session_01Ug8CX8xBZW2Tc9WYVN3zPH
program: discovery
opened: 2026-12-01
---
# Choose a name for the bake-off, Discovery's comparison of methods on one task

Goal: a decision to keep "bake-off" or adopt another name for the comparison that [Discovery's manager notes](../../programs/discovery/manager.md#bake-off) define, and, if a new name wins, the list of places that carry the term.

The owner asked for another name on 2026-12-01, while reviewing the diagram skills bake-off on the inspection page, and then asked for this inquiry, keeping the current name until it settles.

## Questions

1. **The name.** Which name fits a comparison that gives several methods the same brief, or one method several subjects, and records a verdict on each output?
   (A) Keep "bake-off": familiar, informal, and already in use.
   (B) "Trial": the diagram run's data already sits in a `trial/` folder in web-tools-private; the word says every entrant got the same brief under the same conditions.
   (C) "Heat", as in a race heat: one set of entrants run once, with room for another heat.
   (D) "Showdown": lively, but implies one winner, where the inspection page records a verdict per output.
   (E) "Field test": plain, but also reads as testing in production.
2. **Collisions.** Does the chosen word already mean something else in the estate? "Lineup" is ruled out: it names one of the inspection page's layouts.
3. **Scope of a rename.** Which places change, and which keep the old word as history? Known uses: the `## Bake-off` section of `programs/discovery/manager.md`; user calls in web-tools-private's `user-calls/` (`8873f981-discovery-bakeoff-row`, `8873f981-discovery-bakeoff-process`); the diagram run's inspection payload title; the branch `claude/discovery-bake-off`.

## Prior discussion

- Owner, [Discovery standing session](https://claude.ai/code/session_01Ug8CX8xBZW2Tc9WYVN3zPH), 2026-12-01: "Incidentally I'm interested in another name for the bake-off if you want to propose any."
- Owner, same session, 2026-12-01: "Let's create an inquiry on renaming bake-off but for now it stays as it is."

## Positions

- Discovery standing session, 2026-12-01: (B) "trial", for the reasons under question 1. The collision check on 2026-12-02 (progress log) found no defined term "trial" on web-tools' main, so the position stands.

## Related

- [`programs/discovery/manager.md`](../../programs/discovery/manager.md#bake-off): defines the term.

## Progress log

- 2026-12-01: Opened at the owner's request by the Discovery standing session, which leads it. The name stays "bake-off" until the owner decides. Next: Discovery checks the candidates for collisions (question 2) and files a decision user call.
- 2026-12-02: Discovery checked the candidates against web-tools' main with `git grep -i -w` (question 2). "Trial" appears in 27 files, each time as a plain word, for example a "publish trial run" in `docs/artifacts.md` and "a trial page" in the Experiment row of `docs/vocabularies.csv`; no registry or vocabulary defines it as a term. "Heat" collides: the Program view calls an area's weekly activity grid its "heat grid" (`lib/alpineComponents/program.js`). "Showdown" appears only in this record. "Field test" appears in four files outside this record, as a plain phrase. Web-tools-private was not searched. Next: the owner answers the decision user call `8873f981-bakeoff-name`; until then the name stays "bake-off".
