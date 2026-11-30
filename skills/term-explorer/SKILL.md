---
name: term-explorer
description: "Find and weigh candidate names for a concept: sweep wording from several fields, check each candidate against the estate glossary and the files that already use it, then recommend one name. Use when a session or the owner asks what to call something, offers names to compare, renames a concept, or is about to put a new category name into a registry column, a file name or a document sessions read."
---

# term-explorer

## Premise

A concept that needs a name usually gets the first plausible word, and the cost
shows later: the word already means something else in the estate (the owner's
repositories), a second name grows beside it, or a metaphor hides what the
thing is. The owner's peeves name these faults: P10 (term loading), P12 (one
name per thing), P13 (literal names) and P66 (list synonyms). The estate
glossary, [`docs/glossary/`](../../docs/glossary/), records each term of art
with its senses, so a candidate can be checked rather than guessed. The
house policy [h:salt](https://mehrlander.github.io/web-tools/app/?view=map&tab=policy&h=salt) asks that a
new category name bound for a registry column, a file name or a document go to
the owner first; this skill prepares that question.

The [`term-explorer`](../agents/term-explorer.md) agent runs this skill from a
fresh context. A session may also run it in place.

## Goal and output

A report in four parts, in this order:

1. **The concept**, in one sentence that names no candidate: what the thing is,
   what it is not, and where the name will appear (a file name, a column, a
   label, prose).
2. **Candidates**, a table with one row per candidate and the columns
   Candidate, For and Against. For names the field the term comes from and
   what it says about the concept; Against names what it gets wrong and its
   collisions.
3. **Collisions**, each with its evidence: a glossary sense (`term`, `sense`,
   `home`), a file that uses the word in another sense, or a peeve.
4. **Recommendation**: one name, the reason in one clause, and the runner-up
   with what would make it the better choice.

## Process

1. **State the concept.** Write the sentence for part 1. List the distinctions
   the name must carry: one of a kind or one of several, a process or its
   product, a file or what the file describes, a judgment or a measurement.
   When the caller cannot say which side of a distinction holds, the report
   says so and asks; a name cannot settle it.
2. **Sweep.** Collect candidates from at least four fields, chosen for the
   concept: plain English, the field's own standard term (library science,
   software engineering, law, statistics, editing), the platform's own
   vocabulary (Claude Code, GitHub, Git), and the estate's existing terms.
   Include the caller's candidates. Aim for 8 to 15.
3. **Check each candidate.**
   - In `docs/glossary/terms.csv` and `senses.csv`: an existing term with a
     sense in another domain is a collision; a `retired` sense names its
     successor in `replaced_by`.
   - In the files, with `grep -rliw '<term>'` over web-tools and the checkouts
     beside it, skipping `node_modules/` and `dist/`: read three hits and say
     which sense each uses.
   - In `skills/peeves/peeves.csv`: the naming peeves above, and P11's retired
     words.
   - In history, with `git log -S '<term>' --oneline` in the checkout: a name
     tried for this concept before and retired, and the reason it was retired.
   - For a file name or id: the name already given to the same thing elsewhere,
     such as a skill, an agent, a registry or a page of the same name.
4. **Weigh.** Prefer, in order: a name the estate already uses for this
   concept; a standard term whose ordinary sense matches; a plain descriptive
   phrase. Rule out a name with a live collision, a metaphor where a literal
   word exists, and a second name for a concept that has one.
5. **Report**, in the shape above.

## Key insights

- **Reuse before coining.** When the concept already has a name in the estate,
  the recommendation is that name, and the report says where it is defined.
- **A collision needs a quote.** Name the file and the sense it uses; a
  feeling that a word "sounds like" something else is not a collision.
- **Shades are the work.** Two candidates that both fit differ on some axis,
  such as sole versus one of several, or defensible versus distinctive. Name
  the axis in the For and Against cells.
- **The sweep is wide; the judgment is narrow.** A session running this skill
  in place may give step 2 to a subagent on a cheaper model. Steps 3 and 4 need
  the glossary and the files read, not recalled.
- **The report recommends; the owner names.** A name bound for a registry
  column, a file name or a document goes to the owner as a question, with this
  report as its material.
