---
id: model-diagram-2b56ww
title: Make the Model tab's diagram interactive and align it with the UI codebook
status: open
opened: 2026-12-02
lead: session_01Ug8CX8EkCAFrqStmn38YoP
program: content
---
# Make the Model tab's diagram interactive and align it with the UI codebook

Goal: a Model tab whose diagram names the same concepts as the UI codebook, where every concept drawn can be hovered for its definition and tapped for what the coding holds for it.

The owner raised the question in the Content standing session on 2026-12-02, after finding the diagram on the Map's Browser › Model tab had no hover or interaction, and recalling earlier work toward one.

## Where things stand (2026-12-02, at main)

- **The figures.** [`lib/alpineComponents/map.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/map.js) draws two SVG figures (`modelTreeSvg`, `modelKindsSvg`), unchanged in content since 2026-11-04 (`cf1b15f1f`): a page as nested boxes (Shell, Page, Chrome, Content, Unit, Fields, Collection, Item, Overlay), then the kinds of unit (Figure, Document, Record, Tool) and of collection (List, Card grid, Table, Strip, Deck), and three arrangements (list and detail, header over, linked).
- **The codebook.** [`data/ui-units/codebook.md`](https://github.com/mehrlander/web-tools/blob/main/data/ui-units/codebook.md) and its registries define the vocabulary the Map's other Browser tabs read: dimensions in `dimensions.csv` (Frame, Body, Phone and others), codes in `codes.csv`, parts in `parts.csv`. In the codebook, a *unit* is a whole view, tab or page (`units.csv`); in the figure, a Unit is "one thing" inside a page's content.
- **Earlier interactive work.** [web-tools#1267](https://github.com/mehrlander/web-tools/pull/1267), closed unmerged 2026-11-16 with no stated reason, redrew the figure (Frame and Body for Chrome and Content, no "unit" for a thing inside a body, each pattern sketched with its parts numbered) and gave every part drawn a hover with its definition from `parts.csv` and `codes.csv`. Its PR body held the renames for the owner's judgment.
- **"Layout".** No row of `codes.csv` or `dimensions.csv` uses the word. The codebook's term for a page's main arrangement is the Body dimension, whose codes it calls patterns.

## Questions

1. **Names.** Whether the figure adopts the codebook's names (Frame for Chrome, Body for Content), the codebook adopts the figure's, or the two keep both with one marked as the gloss of the other.
2. **"Unit".** The figure's Unit ("one thing") and the codebook's unit (a whole view, tab or page) name different things. (A) rename the figure's to the codebook's nearest term for one object's region (Fields, or the `form` field's "one object"); (B) rename the codebook's; (C) keep both and define the difference on the tab.
3. **Marks with no row.** Shell, Page, Unit, Collection, Strip and Overlay have no registry row, so they carry no hover. Whether each gets a row (in which registry), is redrawn as something that has one (Strip as the swiper patterns), or stays a plain label.
4. **"Layout".** Whether the codebook takes "layout" as a term, as the Body dimension's plain name or as something else, or keeps "pattern".
5. **The closed redraw.** Which of #1267's drawings to bring back: the per-pattern sketches with their parts numbered, and the parts table.

## Prior discussion

- The owner, in the Content standing session ([39b6c9ca](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP)), 2026-12-02 22:27Z: "Does this page have unlanded work? I see currently there is no hover or interaction on the diagram but I think clearly I would have been looking for that and I vaguely recall working on it. Do you see anything unlanded?"
- The owner, same session, 2026-12-02 22:50Z: "Ok interesting. Well we would like the diagram to be interactive, and I assume there was insight in that direction on the prior branch. Yes please draw from what it did and adjust as needed to move ahead with the interactive features of the diagram so we can see more relevant information together with it. We can make that an inquiry if it is hepful, to focus on working through the diagram and related modeling, which I think would also benefit from attention. I looked in part to see if we use the term \"layout\" with our UI glossary there."

## Positions

- **Content standing session (lead), 2026-12-03, questions 1 to 5** ([39b6c9ca](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP)).
  1. The figure adopts the codebook's names, Frame and Body, with Chrome and Content kept as the gloss in each mark's tip. The codebook is where pages are coded and counted; the figure explains it, so it should not name the same thing differently.
  2. (A): the figure's Unit becomes Object, the `form` field's "one object", and "unit" stays the codebook's whole view, tab or page.
  3. Strip is redrawn as the swiper patterns it stands for (`body:header-swiper`, `body:linked-swiper`), which have rows. Collection maps to the list family of Body patterns. Shell, Page and Overlay stay plain labels until a dimension or code exists for them; a registry row made only to give a mark a hover would be a registry entry with no coding behind it.
  4. Keep "pattern" as the code's name. "Layout" goes into the Body dimension's gloss ("the page's main layout") so a reader searching for it lands there, without a second term for the same thing.
  5. The per-pattern sketches with numbered parts, shown in [web-tools#1719](https://github.com/mehrlander/web-tools/pull/1719)'s detail pane when a pattern is picked. The parts table comes from `parts.csv` rather than being drawn again.

## Landing

- [web-tools#1719](https://github.com/mehrlander/web-tools/pull/1719): each mark a registry row defines answers a hover with its definition and a tap with a detail (definition, test, and the pages coded with it, or a dimension's codes with counts). Open draft, read 2026-12-02.

## Related

- [view-search-9l12tr](view-search-9l12tr.md): open, same lead; assigns each Body pattern a kind of search, so it reads the same pattern vocabulary.

## Progress log

- 2026-12-02: Opened by the Content standing session at the owner's suggestion; Content leads. The interactive step is on `claude/model-diagram-interactive`. Next: Content records a position on questions 1 to 5; the owner reviews the interactive branch.
- 2026-12-03: The Content standing session, lead, recorded its position on questions 1 to 5: codebook names with the figure's as gloss, Object for the figure's Unit, Strip redrawn as the swiper patterns, "layout" in the Body gloss only, and #1267's sketches in #1719's detail pane. Next: the owner rules on questions 1 to 5 with #1719's review; Content then makes the agreed changes on that branch.
