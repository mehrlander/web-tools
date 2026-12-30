---
name: html-style
description: The binding house conventions for HTML page structure, appearance, interaction, and shared implementations. Read it BEFORE laying out any page and BEFORE any general design, dashboard, or charting skill, which recommend what these rules forbid, such as stat cards, explanatory prose on the page, embedded browsing, and shrunken type. Use when creating or reviewing an HTML page, artifact, single-file web app, dashboard, prototype, web UI component, or browser tool; when asked why a page looks wrong; and whenever the user mentions the style guide, house style, page layout, or stat cards. Building mechanics (DaisyUI 5, Tailwind CSS 4, Alpine.js, tooltips, CDN loading) are in references/mechanics.md.
---

# HTML house style

Use this skill to choose a page's structure and interactions, apply the house style, and find the shared implementations.

## "Project what matters"

A good page projects just the right properties onto the viewport to build
insight. Getting there is usually iterative: present the pieces, pare the
representation down, layer it, and manage each disclosure tightly, until it
builds a dense web of connected information.

## "A page is for comparing"

Most often, insight comes from a comparison. Ask Tufte's question, "Compared to
what?", then give the compared things one place:

- **Side by side, when they fit:** columns, small multiples, a table whose rows
  share columns.
- **In one frame, when they do not:** tabs or the
  [swipe deck](https://github.com/mehrlander/web-tools/blob/main/lib/kits/swipe-deck.js),
  with each field at the same spot on every card and tab.
- **Not down a long scroll:** split stacked sections and long forms along the
  dimension the reader compares. A long table is exempt; its rows share columns.

## Shared page patterns

Start with the reader's job and reuse a [standard presentation](https://github.com/mehrlander/web-tools/blob/main/docs/forms/README.md) where one fits. A **card** is a bordered box that shows one object. A **tile** is a card in a packed grid. A **panel** is content that a control reveals, such as a panel-tip. A **deck** is a swipeable sequence of cards. A **takeover** opens content in an expanded reader with a header, content area, navigation, and a return path to the page beneath it (rule 4).

| Page need | Pattern | Shared implementation |
| --- | --- | --- |
| Browse one item at a time | A card deck in a takeover | [Swipe Deck](https://github.com/mehrlander/web-tools/blob/main/lib/kits/swipe-deck.js): `open()` (rule 4) |
| Scan a list while reading details | A list and cards with synchronized selection | [Linked Swiper](https://github.com/mehrlander/web-tools/blob/main/lib/kits/linked-swiper.js), using Swipe Deck's `core()` for the embedded cards (rule 11) |
| Reveal detail in context | A brief title-tip or an interactive panel-tip | [title-tip](https://github.com/mehrlander/web-tools/blob/main/lib/kits/title-tip.js), [panel-tip](https://github.com/mehrlander/web-tools/blob/main/lib/kits/panel-tip.js) (rule 10) |
| Adjust adjoining areas | A drag-splitter, a line the reader drags | [Drag Splitter](https://github.com/mehrlander/web-tools/blob/main/lib/kits/drag-splitter.js), or its Alpine component [`dragSplitter`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/drag-splitter.js) |
| Read Markdown or its changes | Rendered Markdown with changes marked inline | [Guide Renderer](https://github.com/mehrlander/web-tools/blob/main/lib/kits/guide-render.js), [Markdown Diff](https://github.com/mehrlander/web-tools/blob/main/lib/kits/md-diff.js) (rule 13) |

Kits supply shared behavior; Alpine components render and hold reactive state, often using kits. [Code layers](https://github.com/mehrlander/web-tools/blob/main/docs/code-layers.md) defines the boundary: [cm6.js](https://github.com/mehrlander/web-tools/blob/main/lib/kits/cm6.js) supplies an editor and [cm-editor.js](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/cm-editor.js) wraps the editor in Alpine. Browse [Kits](https://mehrlander.github.io/web-tools/app/?view=map&tab=kits) and [Alpine components](https://github.com/mehrlander/web-tools/tree/main/lib/alpineComponents) for other implementations; read each file's header for its interface.

Simple pages can remain self-contained. Loading shared code is covered by the [loader contract](https://github.com/mehrlander/web-tools/blob/main/docs/loader.md). When the information structure needs development, use [page-design-loop](https://github.com/mehrlander/web-tools/blob/main/skills/page-design-loop/SKILL.md).

## Content maturity

The [content maturity figure](https://github.com/mehrlander/web-tools/blob/main/docs/prototypes/content-maturity.html) draws four levels of presentation, from a Markdown summary to a page designed around its content. When you name the level of a document or page, apply that level's entry test:

| Level | Entry test |
| --- | --- |
| 1 Summary | The content is a Markdown file. |
| 2 Rich page | The content is an HTML page. |
| 3 Modeled page | The page reads its facts from a model of its content, such as a data file, a registry or a Markdown file it parses, rather than holding them in its markup. |
| 4 Designed page | No mechanical test yet: judge the page against the figure's markers of quality for level 4. |

A tool whose content is the reader's input is level 2. A prototype over sample data is level 2. A page that renders records of one format, such as [session.html](https://github.com/mehrlander/web-tools/blob/main/pages/session.html) showing a recorded session, is level 3.

## The rules

**1. No stat cards.** A row of cards, each a label over a big number, spends the page's best space on figures with no comparison, baseline, denominator, or movement. Show a count with the content or controls that give it context. Filter pills can be especially effective to associate counts with the categories and units that they speak to.

**2. No explanatory prose.** GitHub doesn't explain and neither should we. Use
structure, labels, and controls to show relationships: a range control starting
at 2015 says the data starts in 2015.

**3. No reading column, no balanced lines.** Leave out
`text-balance` and `text-pretty`. `max-w-prose`, `max-w-2xl`, `max-w-3xl`,
`max-w-4xl`, `container mx-auto`, and a `prose` class without `!max-w-none`
(typography's unlayered CSS beats a plain `max-w-none`) all cap the text, with
or without `mx-auto`. So does an arbitrary value: any `ch` cap, such as
`max-w-[64ch]`, and an absolute cap from 42rem to 64rem, such as
`max-w-[920px]`. The page's own layout sets the width. Where a measure is
needed, take it from a grid track
(`lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]`, `min-w-0` on the wide track),
which lets copy fill the page when the tracks stack. The `reading-column` hook
refuses these at edit time and `npm run reading-column` lists them; `modal-box`
sizing is exempt, and an exception takes a `reading-column-ok` comment on the
line or the line above.

**4. Give browsing the whole view.** A deck, gallery, diff, or result set uses the frame below, built on a standalone page as `fixed inset-0 grid grid-rows-[auto_1fr_auto]`. Over another page, use the Swipe Deck takeover, which fills the window on a phone and the content pane on a wide screen.

```text
├── header   identity, controls, counter
├── content  the thing; large, top-aligned, scrollable
└── footer   previous, progress, next
```

Leave out a slot the content would leave empty, such as a footer for a single item. Use dots for up to about 25 items, then a progress bar. Support arrow keys, Escape, and the phone back button. Give each filter a row under the header: a label, then pills on one line that scrolls sideways. Don't embed a deck in a page, except as a strip under its own list (rule 11).

**5. An embedded page has no fixed root.** A page another page may embed uses rule 4's frame on `min-h-dvh`, with a sticky header, or an `h-dvh` root for a list over a strip (rule 11). In an iOS iframe a fixed root loses its right column. Headless Chromium does not show the loss. Width queries measure the frame, not the window. With a sticky header, save and restore document scroll when a detail view replaces a long list. Drop `viewport-fit=cover` unless the page is edge-to-edge.

**6. Do not shrink type to fit.** Fix the layout instead. Decks and documents run `text-xl` or larger with `leading-8`; dense working surfaces run smaller, one size for content (rule 7).

**7. Content has one size.** Keep `text-xs` and monospace for labels, counters, and timestamps.

**8. Content starts at the top.** Do not center a slide vertically: across a deck it moves the first line on every card.

**9. Use color to communicate.** Assign color by semantic role. In a comparison, keep each side's color the same in every view. Leave ordinary items neutral, so the ones that differ stand out.

**10. Build tooltips from the kits.** Prefer text on the page. Do not use a `title`: touch screens and screenshots omit it. One line the page implies is a **title-tip** ([`kits/title-tip.js`](https://github.com/mehrlander/web-tools/blob/main/lib/kits/title-tip.js)); anything tapped, scrolled, or sourced is a **panel-tip** ([`kits/panel-tip.js`](https://github.com/mehrlander/web-tools/blob/main/lib/kits/panel-tip.js)). A panel-tip about one figure opens from an icon beside that figure. Pass the control that opens a panel-tip, a drop-down menu included, to `PanelTip.place` as the anchor. Do not use daisyUI's `tooltip`, `data-tip`, or `cursor-help`. See [`references/mechanics.md`](https://github.com/mehrlander/web-tools/blob/main/skills/html-style/references/mechanics.md#title-tips-and-panel-tips); `npm run stranded-titles` lists facts parked in a `title`.

**11. Keep the list visible while browsing details.** Pair the list with swipeable cards that follow its selection, using the Linked Swiper in the table above. Closing the takeover (rule 4) returns to the last item viewed.

**12. No modal dialogs or accordions.** Use a panel-tip, a strip under the list (rule 11), or the Swipe Deck takeover (rule 4) instead.

**13. Show the source.** Present the publisher's own document, not a conversion. Quote text exactly, adding only highlighting. Show a change inline in the document it changes.

**14. Keep the reader's context.** A link to a row scrolls to it and keeps the rows around it in view.

**15. Keep the layout stable.** Reserve space for scrollbars and content of varying lengths. For counters, use `tabular-nums` and reserve room for extra digits. Keep repeated card controls in one place: the header, or a footer on the card's bottom edge.

**16. Highlight an item and its counterparts together.** Where one item appears in two or more places on a page, hovering or tapping any of them marks the others.

**17. No boilerplate.** Shape each value to its content. Use a label only where structure and context can't make the meaning of the value clear. Leave out an id that will not help the reader, and show an icon or a short summary in its place. Use placement, proximity, icons and ingenuity to offer dense clusters of information that the reader can see as an entity and its kind at once.

**18. Find graphical representations.** Reduce information to small marks that bring out its groupings. Use icons to emphasize categories, and symbols for relations, such as `~500` for about 500 and `2018 → 2024` for 2018 through 2024.

**19. Themes.** Pages may use daisyUI themes, most often `winter`. Do not provide dark mode.

**20. Make icon behavior consistent and predictable.** An icon on a list row, alone or paired with a count or a word, should look like what clicking it does. Give a control the icon that [`docs/action-icons.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/action-icons.csv) lists for its action.

- If clicking opens, navigates, or toggles something, make the icon a button or link with `cursor-pointer`, since Tailwind 4 gives plain buttons the arrow. On hover, use `hover:text-primary`, or `hover:opacity-75` for an emoji or brand mark.
- If the icon opens a panel-tip on hover, the panel-tip is its only popup. Name the icon with `aria-label`.
- If the icon only labels, choose one that `docs/action-icons.csv` does not list, and keep the default cursor and a steady color. A title-tip can name it.

## Handing a page over

In a web-tools checkout, run `npm run showing`. Elsewhere, pick by what the
reader can open
([`docs/showing-mechanisms.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/showing-mechanisms.csv)
lists what each mechanism reaches):

- **Uncommitted:**
  `https://mehrlander.github.io/web-tools/pages/toss-render.html#gz=<payload>`,
  the payload computed in code:
  `base64.urlsafe_b64encode(gzip.compress(html.encode())).decode().rstrip("=")`.
- **Committed:** the same renderer with `#gh=<owner>/<repo>@<ref>:<path>`; the
  reader needs a GitHub token saved there.
- **Visual change, or no link reaches the reader:** a headless screenshot.

## What this does not cover

- **Themes beyond rule 19:** a palette and font repair none of the failures above.
- **Checking a rendered page:** the `screenshot-review` skill, whose Style
  reader judges a shot against this file.
- **Mechanics:** [`references/mechanics.md`](references/mechanics.md) for the
  stack, the CDN pattern, and the class-level traps that compile to nothing;
  `references/daisyui.md` and `references/alpine-v3.md` for syntax.
