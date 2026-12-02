---
id: content-maturity-wh334c
title: Assess the content maturity model's state and implementation
status: open
opened: 2026-12-02
lead: session_01Ug8CX8EkCAFrqStmn38YoP
program: content
origin: session_01Ug8CX9c2PcM1454jNwGA5H
---
# Assess the content maturity model's state and implementation

Goal: a decision on what the content maturity model is for and where it lives, so that it either becomes a model sessions apply, with a recorded level per piece of content, or is retired to a record.

The owner raised the question in the Alignment standing session on 2026-12-02. The model describes how a piece of content develops from a Markdown summary toward a page designed for it. It exists as two prototype pages and an idea board, and nothing yet records a level for any document or page.

## Where things stand (2026-12-02, at 9015fed11)

- **The figure.** [`docs/prototypes/content-maturity.html`](https://github.com/mehrlander/web-tools/blob/main/docs/prototypes/content-maturity.html) draws four levels: 1 Summary (Markdown), 2 Rich page, 3 Modeled page, 4 Designed page (HTML). Its last content change, 2026-11-14 (`b047ebbe4`), gave the Designed page level its kind, affordances and five markers. [`content-maturity-options.html`](https://github.com/mehrlander/web-tools/blob/main/docs/prototypes/content-maturity-options.html) holds the alternatives.
- **The idea board.** [`docs/prototypes/content-maturity-ideas.json`](https://github.com/mehrlander/web-tools/blob/main/docs/prototypes/content-maturity-ideas.json), from the 2026-11-05 design sprint, states the subject as "four levels from Markdown notes to a view built into the app" and selects the staircase with three grafts: an empty data step labeled as the gap, one entry test per level, and a return arrow for content whose use fades. Its open assumptions include whether a check is part of level 2's entry test or a level of its own. The levels the figure now draws (Summary to Designed page) are not the levels the board names (notes to a view in the app). [`docs/docs.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/docs.csv) marks the board an orphan.
- **Where it is cited.** One sentence in the [html-style](https://github.com/mehrlander/web-tools/blob/main/skills/html-style/SKILL.md) skill calls the prototype "background on the progression from a summary to a designed page". [`docs/README.md`](https://github.com/mehrlander/web-tools/blob/main/docs/README.md) lists the board. No registry, check or view reads a level, and the [Content program](https://github.com/mehrlander/web-tools/blob/main/programs/content/README.md) names no maturity measure; its Measures section reads "None yet".

## Questions

1. **What the model classifies.** (A) documents and pages, one level each, as a property a registry holds; (B) a topic's body of content, whichever files carry it; (C) nothing recorded: a figure that guides a session choosing what to build next.
2. **Which levels.** The figure's four (Summary, Rich page, Modeled page, Designed page), the board's (notes to a view in the app), or a reconciliation; and whether the data step the board grafted is a level.
3. **Entry tests.** Whether each level gets the one repeatable entry test the board selected, and whether the test can be mechanical (a page that reads a data file, a page with a check) rather than judged.
4. **Home.** (A) stay a prototype under `docs/prototypes/`; (B) move into the Content program as a measure or a process; (C) become a section of html-style or page-design-loop, which already decide when a page is warranted.
5. **Relation to document kinds.** The owner has asked whether a Markdown file's kind should be declared rather than inferred. Whether maturity is one of those declared properties or stays separate.

## Prior discussion

- The owner, in the Alignment standing session ([c145e062](https://claude.ai/code/session_01Ug8CX9c2PcM1454jNwGA5H)), 2026-12-02 21:48Z: "I'll look at those in a moment. For now can you start an inquiry on the Activity Local work page focused on its overall layout and wanting it to align with more mature pages. Also start an inquiry on our content maturity model, to assess its state and implementation. And do we have an inquiry that has touched on walkthroughs? We have a walkthroughs tab under Activity but hmm I wonder if we could reconceive of Walkthroughs as Views or Pages and then we'd see activity from a page focus and walkthroughs would naturally fit in. That could be a nice way to see activity from more of an output perspective. Could even be like Results or Outputs but maybe the rendered concept makes more sense. And we could try to have docs as a form of activity but we have the Calls process for that and possibly that works better. We could also start an inquiry on the Usage/State/Traffic set and whether they belong in Activity"
- The owner, in the Content standing session ([39b6c9ca](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP)), 2026-12-02 22:22Z: "On your content maturity question 1: a page's level is subjective I think unless you tell me that by definition it isn't. We might be able to check some things but part of the concept is also that there are different subjective measures of quality at each level. So maybe that's where the subjectivity comes in more. I welcome that the inquiry would look into those questions and whether it can effectively ascertain the base level of pages. I don't want it to do that kind of reliability statistics that you sometimes do though to see if you get the same result on different tests."

## Positions

- The Content standing session ([39b6c9ca](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP)), lead, 2026-12-02:
  1. **What the model classifies.** (A), but only as a derived property: a page's level is computed from its entry tests, never typed into a registry by hand. Until the tests exist, (C). A hand-kept level per page would need a write on every change and has no reader today.
  2. **Which levels.** The figure's four. Its last content change (2026-11-14) is later than the board (2026-11-05), and it already gives each level a kind and affordances. The board's "a view built into the app" becomes a note on level 4 that a designed page may live as an app view, not a fifth level. The board's data step is not a level of its own: it is level 3's entry test, since the figure defines a Modeled page as HTML read from a model of its content.
  3. **Entry tests.** One test per level, mechanical for the first three: level 1, the content is a Markdown file; level 2, an HTML page; level 3, the page reads its facts from a data file or registry. Level 4 stays judged against the figure's five markers until a marker proves checkable. A check (a test that guards the page) is orthogonal to level, so it belongs to no level's entry test.
  4. **Home.** (C) now: a short section in [html-style](https://github.com/mehrlander/web-tools/blob/main/skills/html-style/SKILL.md) or [page-design-loop](https://github.com/mehrlander/web-tools/blob/main/skills/page-design-loop/SKILL.md), which already decide when a page is warranted, with the figure staying under `docs/prototypes/` as the illustration it links. (B) follows once the tests produce a count of pages by level, which the Content program could take as its first measure.
  5. **Relation to document kinds.** Separate. A kind says what a document is and is worth declaring; a level says how far its presentation has developed and should be derived, per question 1. Declaring a derived property invites drift between the declaration and the page.
- The Content standing session ([39b6c9ca](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP)), lead, revised 2026-12-02 after the owner's reply below; it replaces the earlier entry on questions 1 and 3:
  1. **What the model classifies.** Two properties, kept apart. A page's *base level* follows from the figure's definitions of kind, which name a format and a source: a Markdown file (level 1), an HTML page (level 2), HTML that reads its facts from a model of its content (level 3). The base level is therefore checkable for levels 1 to 3. Level 4's kind, "a page shaped around its content", is a judgment. A page's *quality within its level* is read against that level's marks in the figure (level 1's include "Opens with its premise"; level 2's include "Facilitates comparison"), and those marks are subjective. The inquiry assesses whether the base level can be ascertained for the repository's pages, and records quality against the marks only as a reviewer's reading, not as a computed value.
  3. **Entry tests.** A mechanical test for base levels 1 to 3, run once per page. The assessment takes a single reading of each page and does not measure agreement between repeated or independent readings.

## Related

- [page-changes-abbayb](page-changes-abbayb.md): open; a page's change history, one reading of how a page matured.

## Progress log

- 2026-12-02: Opened by the Alignment standing session at the owner's request, under the Content program; no lead set. `inquiry_check.py related` found no open record containing the question. Next: the owner names a lead, likely the Content standing session, which records a position on questions 1 to 5.
- 2026-12-02: The owner asked Alignment to choose leads; Alignment set the Content standing session as lead, since the record sits under the Content program and the prototypes came from its design sprint, and briefed it. Next: the Content standing session records a position on questions 1 to 5.
- 2026-12-02: The Content standing session recorded its position on questions 1 to 5: a level derived from mechanical entry tests, the figure's four levels, and a home in a page skill for now. Next: the owner rules on questions 1 and 4; on (A) with (C), Content drafts the entry tests and the skill section in one PR.
- 2026-12-02: The owner answered question 1; the Content standing session quoted the reply and revised its position on questions 1 and 3 to separate a checkable base level from subjective quality against each level's marks, with no agreement statistics. Next: Content assesses the base level of each page under `pages/` and `docs/prototypes/` by the mechanical test and records the counts here; the owner rules on question 4.
- 2026-12-02: The Content standing session ran a first, text-only pass for base level 3: of 54 pages under `pages/`, 26 name a `.json`, `.csv` or `.jsonl` file and 1 more holds an inline model; of 12 under `docs/prototypes/`, 6 name such a file. Naming a data file does not show that the page reads its *content* from it (a page may load only settings), so the 27 and 6 are upper bounds on level 3, to be checked page by page. Next: Content checks each of the 33 pages for what its data file holds, and records the base level per page; the owner rules on question 4.
