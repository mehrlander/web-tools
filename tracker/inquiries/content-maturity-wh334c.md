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

### Base level by page (one reading, 2026-12-02, at c05be5c51)

One reading per page, by a subagent of the Content standing session, against main on 2026-12-02. The test: a page is level 3 when the main content the reader sees comes from a data source (a JSON, CSV or JSONL file, a payload in the link, an API or store record, or an inline data model the markup iterates over); level 2 when that content is written into the markup, or when the page is a tool whose content is the reader's input or an arbitrary document. Sample data behind a page whose subject is an interaction or a design counts as level 2. The last column marks pages the reading thought might reach level 4; it is a flag for a later look, not a level.

| Page | Base level | Evidence | Level-4 candidate? |
|---|---|---|---|
| pages/annotate.html | 2 | Tool: renders whatever document it is given, then pins notes | |
| pages/approve.html | 3 | Renders an approval/1 surface payload | |
| pages/audit-render.html | 3 | Colors units from a standoff.json annotation file | maybe |
| pages/bench.html | 2 | Compute page a shortcut calls; no content of its own | |
| pages/branch.html | 3 | Branch status and brief from GitHub API, content.csv registry | |
| pages/cat-map.html | 3 | Poster drawn from research/category-mapping collections.json, timing.json | maybe |
| pages/chat-results.html | 3 | Renders a chat-results envelope (narrative, facets, excerpts) | |
| pages/citations.html | 3 | Joins citation-index.json with state/entities.json | maybe |
| pages/compactions.html | 3 | Compaction summaries read from the session store | |
| pages/compression-helper.html | 2 | Tool: compresses user input | |
| pages/console-playground.html | 2 | Guide written in markup; inline fixtures for the console suite | |
| pages/data-view.html | 2 | Redirect to toss-render; no content | |
| pages/delivery.html | 3 | Snapshots read from docs/delivery.json | |
| pages/dictate.html | 2 | Blank voice page; lists load autocorrect settings only | |
| pages/diff-tool.html | 2 | Tool: diffs user-supplied text | |
| pages/doc-growth.html | 3 | Bubble chart from data/doc-growth/web-tools.json | maybe |
| pages/entities.html | 3 | Recognizer output from state/entities.json, content.csv | maybe |
| pages/gist-editor.html | 2 | Tool: edits the user's gists | |
| pages/idea-board.html | 3 | Board read from demos/idea-board.json | |
| pages/image-board.html | 3 | user-call/1 payload sets the board; icons from Iconify API | |
| pages/index.html | 3 | Inline PAGE_GROUPS model generated from the page catalog | |
| pages/inspection.html | 3 | Renders an inspection envelope payload | |
| pages/launcher.html | 2 | Tool: assembles a bookmarklet from fetched source | |
| pages/links.html | 3 | Portal drawn from links/board.json | maybe |
| pages/passage-reader.html | 3 | Renders a passage-reading/1 file | |
| pages/pdf-inspect.html | 2 | Tool over a user-chosen PDF | |
| pages/peek.html | 2 | Demo page written in markup for kits/peek.js | |
| pages/pip-steps.html | 3 | Steps read from data/pip-steps/probe-automation.json | |
| pages/pivot-concepts.html | 2 | Builder concepts in code; random sample rows are fixtures | |
| pages/pivot-table.html | 3 | Pivot over inline RAW_RECORDS model | |
| pages/probe-snap.html | 2 | Side test for one iOS failure | |
| pages/probe-window.html | 3 | Readout of the model kits/probe.js keeps in the opener | |
| pages/reception.html | 2 | Runs a function carried in its link | |
| pages/repo-atlas.html | 3 | Treemap of a repo's git tree from the API | maybe |
| pages/review.html | 2 | Shows file contents and diffs at a ref | |
| pages/session.html | 3 | Renders a recorded session JSON | |
| pages/shortcut-edit.html | 3 | Renders the #gz payload {name, before, after, cards} | |
| pages/shortcut-errand.html | 3 | Form built from errands/requests/<id>.json | |
| pages/shortcut-log.html | 3 | Phone reports and plists/builds.json | |
| pages/shortcut-run.html | 2 | Redirect to a shortcuts:// link | |
| pages/shortcuts.html | 3 | Estate home read from shortcuts/library.json, catalog.json | |
| pages/shorter.html | 2 | Tool: adjudicates user-supplied texts | |
| pages/skill-lab.html | 3 | List built from exemplar front matter plus standoff.json | |
| pages/standing.html | 3 | Rows from state/sessions.json | |
| pages/stepwise.html | 3 | Renders a stepwise payload (demos/stepwise-writing-sprint.json) | |
| pages/swarm.html | 3 | Renders a swarm/1 ledger | |
| pages/text-lab.html | 3 | Panes read from files.jsonl, probes, runs.csv, resources.csv | maybe |
| pages/toss-render.html | 2 | Renderer for any page or file it is handed | |
| pages/transform.html | 2 | Tool shell for transform-workbench | |
| pages/turn.html | 3 | One turn read from the recorded session | |
| pages/user-call.html | 3 | Renders a user-call/1 file | |
| pages/walkthrough.html | 3 | Renders a branch-review/1 surface | |
| pages/word-select.html | 2 | Selection engine over inline sample paragraphs | |
| pages/xlsx-picker.html | 2 | Tool over a user-chosen workbook | |
| docs/prototypes/content-maturity-options.html | 2 | Four hand-drawn SVG variants in markup | |
| docs/prototypes/content-maturity.html | 3 | Inline MATURITY model: levels, kind, affords, marks | |
| docs/prototypes/doc-call-edit-list-options.html | 3 | Three options rendered from inline EDITS array | |
| docs/prototypes/harness-map.html | 3 | Reads writers, credentials, machines, run-methods CSVs | maybe |
| docs/prototypes/lists-options.html | 3 | Reads lists/*.json and notes/notes.jsonl | |
| docs/prototypes/program-icons-options.html | 3 | Inline OPTIONS icon sets plus .web-tools.json repo marks | |
| docs/prototypes/program-mark-ideas.html | 3 | Cards from inline JSON "pile" of ideas per program | |
| docs/prototypes/session-timeline.html | 3 | Lanes drawn from inline synthetic events, prompts, replies | maybe |
| docs/prototypes/sidebar-row-actions.html | 2 | Row-action variants; inline repo list is fixture | |
| docs/prototypes/talk-page-options.html | 3 | Options rendered from inline DATA of program notes | |
| docs/prototypes/themes-options.html | 3 | Reads docs/themes.csv and doc-overlap CSVs | |
| docs/prototypes/work-channels.html | 3 | Inline model of agents, steps, routes | |

| Folder | Level 2 | Level 3 | Total |
|---|---|---|---|
| pages/ | 21 | 33 | 54 |
| docs/prototypes/ | 2 | 10 | 12 |
| All | 23 | 43 | 66 |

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
- 2026-12-02: The page-by-page reading ([39b6c9ca](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP)) put 43 of 66 pages at level 3 and 23 at level 2 (pages/: 33 and 21; docs/prototypes/: 10 and 2), recorded under Where things stand. The first pass's 27 and 6 were not upper bounds after all: it searched for data-file names and missed pages that read a link payload, an API, a session store or an inline model, and it counted some pages that load only settings. Three classes turn on where the level 2 and 3 line sits, and the reading chose one side of each: tool pages over the reader's input (level 2), generic renderers of one envelope such as session.html and user-call.html (level 3), and design prototypes over sample data (level 2). Next: the owner says whether those three placements match the scale's intent; Content then states the level 2 and 3 test in the figure's notes.
