---
class: reference
---

# Diagrams in the Web Tools app

The Web Tools app draws diagrams of its registries, records and processes. This document tells a session that adds or changes one where to find the existing diagrams, where the new diagram's data goes, and what its code and its drawing must satisfy. It does not cover a diagram in a chat reply or in a committed Markdown file.

## Start from the registry

[`figures.csv`](figures.csv) is the [registry](registries.md) of the app's diagrams, and the Map view's [Diagrams tab](https://mehrlander.github.io/web-tools/app/?view=map&tab=diagrams) shows them as a gallery. Before building a diagram, look in both for one that already draws the subject or uses the layout.

Two kits lay out boxes and the connections between them. [`lib/kits/diagram.js`](../lib/kits/diagram.js) draws a tree, a layered flow, a chain of steps or a set of tiles. [`lib/kits/figure-lanes.js`](../lib/kits/figure-lanes.js) draws boxes grouped into lanes or stages.

## Where the data goes

| The diagram shows | Its data | What draws it |
| --- | --- | --- |
| A procedure someone follows | A `flow/1` file ([`formats.csv`](formats.csv)) | [`pages/flow.html`](../pages/flow.html), opened as `#src=owner/repo:path` |
| Parts that hand work or files to one another, such as scheduled jobs | A nodes CSV and an edges CSV, declared in the `diagrams` array of web-tools-private's manifest ([`manifest-fields.csv`](manifest-fields.csv)) | A Map tab: `TABS` in [`lib/alpineComponents/diagram-map.js`](../lib/alpineComponents/diagram-map.js) maps the diagram's `key` to its tab |
| Rows of a registry or of another source the app reads | That source | A function in the view that shows it |

A Mermaid block is not one of these forms: the app does not render Mermaid.

A skill's procedure needs no hand-written file. The commit hook writes [`data/skill-flows/<skill>.json`](../data/skill-flows/) for each skill whose `## Process` section is a numbered list in which every step opens with a bold name. The [Skills tab](https://mehrlander.github.io/web-tools/app/?view=map&tab=skills) draws that file on the skill's card.

## The code

1. Read the diagram's marks from a file or a live read, and label each mark in that source's words. Write no mark or label as a literal in the code. A mark is a box, dot, bar or icon that stands for a row, a file or a step, or for a count of them.
2. Draw the diagram from one function or getter. Where it produces markup, return the markup as a string for `x-html`.
3. Put `data-diagram="<id>"` on the diagram's outermost element and add a row with that id to `figures.csv`. [`figures.test.mjs`](../node/test/figures.test.mjs) fails when a `data-diagram` value has no row, or a row marked drawn has no element.
4. Escape text with `window.esc`.
5. In the comment above the function, state how the diagram fits a phone: unchanged, by a variant it switches to at a stated container width, or by a sideways scroll, with the reason.
6. Write "diagram" in every label a reader sees. Code names such as `figures.csv` and `figure-lanes.js` still say "figure".

After adding or redrawing a diagram, run `npm run diagram-shots -- --only <id>` once in the session. [The script](../node/build/diagram-shots.mjs) writes a screenshot and updates `diagram-shots.json` in the web-tools-private checkout; commit both there.

## The drawing

- **Members drawn.** Where the diagram has room to draw each member of a group, as with eight agents, draw each member as its own mark. Do not draw one mark that stands for the group.
- **More than a list.** Draw what a list of the same rows does not show: their order, timing, connections or proportions. Do not add a diagram that only regroups rows a list already shows.
- **Named.** Name each mark and each icon in print or with a title-tip ([`html-style`](../skills/html-style/SKILL.md), rule 10). A name placed in an SVG `<title>` element does not show on a touch screen.
- **Few words.** Show a mark's category with an icon or a colour, not with a line of small text.
- **A tap gives detail.** Where a mark stands for a script, a file or a record, answer a tap on the mark by showing that script, file or record. Give the mark a `key`, read the tap with `Diagram.keyAt`, and keep the picked key in the address.

## A Map tab's opening diagram

To open a Map tab with a diagram, name the diagram's id in the `opener` column of [`map-tabs.csv`](map-tabs.csv) and draw the diagram first in the tab, below only the tab's own controls ([`map-openers.test.mjs`](../node/test/map-openers.test.mjs)). Leave `opener` empty when no diagram of the tab's data passes **More than a list**.

Keep the opening diagram within a phone's first screen, 390 by 844 px, and above the app's [standing footer](APP.md#navigation). After adding or changing one, run `npm run map-openers` beside a web-tools-private checkout. The command fails when a tab's opening diagram does not draw or ends below the top of the standing footer. [`map-openers.yml`](../.github/workflows/map-openers.yml) runs it on pull requests, where it skips the tabs that draw only from web-tools-private.
