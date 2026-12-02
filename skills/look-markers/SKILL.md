---
name: look-markers
description: "Hand over a look link: a page link whose fragment scrolls to one element, tints it, shows a one-line reason, and can ring a control to tap or run a walkthrough of such steps. Use unprompted whenever a reply would tell the reader where to look or what to tap on a page, and when asked to point at, highlight, or walk someone through something on a page."
---

# Look markers

A **look link** is a page link whose `#fragment` puts a **look marker** on one
element: the page scrolls there, tints it, and shows a note on what to see or do there. A marker
can also ring a control the reader must tap before going on, and a **walkthrough** is a
sequence of markers. The grammar is in the header of
[`lib/kits/look.js`](https://github.com/mehrlander/web-tools/blob/main/lib/kits/look.js).

Write "look marker", "look link" and "walkthrough" in full; "marker" and "walk"
alone mean other things here.

## When

Whenever a reply would locate something on a page in words, send the link and
let the reply say what to notice. Send a walkthrough, even of one step, and
open it with `intro=<one line>` naming what the reader is reviewing. A step is
`show`, or `tap` when the reader should press it. Where no route below reaches
the page, say it in words.

To step through several documents in one link, address each step on the
[data-view page](https://github.com/mehrlander/web-tools/blob/main/pages/data-view.html)
as `pages/data-view.html?src=<owner>/<repo>@<ref>:<path>!text:<heading>`.
Make the link on the first step's page. To hand over the files a session's
branches changed, send the link
[`session-render-links`](https://github.com/mehrlander/web-tools/blob/main/python/session-render-links.py)
prints, not a walkthrough.

## Making the link

Use `python/look-link.py` (from another repo, `../web-tools/python/look-link.py`):

    look-link.py anchors <page>
    look-link.py make <page> --show <anchor> --say "<why>"
    look-link.py make <page> --tap <anchor> --say "<what to do>"
    look-link.py make <page> --walkthrough <name>
    look-link.py make <page> --steps '[{"at":"…","tap":true,"say":"…"}, …]'
    look-link.py make <page> --intro "<what to look at>" [any of the above]

`make` prints the fragment and exits 1 when a page that declares anchors lacks
the one named; do not send a rejected link. Pass the fragment to `showing` as
`--at "<fragment>"`, beside the page's own keys if it routes on its fragment, and
paste what it prints.

`say` is one sentence the reader can act on: "Recalculate after changing an
amount", not "Click here". Write `say` and `intro` with the
[docent](https://github.com/mehrlander/web-tools/blob/main/skills/docent/SKILL.md)
skill. `tap` is `true`, or the hand's label (`"Tap to open"`).

## Anchors

| `at` | Resolves to | Breaks when |
| --- | --- | --- |
| `<name>` | `data-at="<name>"`, else `id="<name>"` | the attribute goes |
| `text:<words>` | the smallest element whose whole text is those words | the wording changes |
| `css:<selector>` | the first match | the structure changes |
| `component:<name>` | the element whose `x-data` opens with that name. The ring goes on that element, or on its largest descendant by area when the element has no size. `component:viewer#2` names the second such element in page order | the component is renamed |
| `<page>!<at>` | `<at>` on that page, which a walkthrough opens (`pages/branch.html!files`) | the page moves |

Prefer `data-at` names and ids: only they are checked before sending.

## Where it works

- A page that boots the web-tools loader (`lib/entry.js` or `gh-api.js`); it loads
  the kit when a fragment asks.
- Any page through a toss link (🥏); the renderer adds the kit. A walkthrough crosses
  pages only in a top-level toss (`?top`), which `npm run showing` prints when the
  steps name other pages.
- A document through the data route (🥏 `#data=`); name a heading with `text:`.
- A page that loads `lib/kits/look.js`.
- Not inside a frame of the budget-drs app; link the framed page itself.

## Giving a page anchors

- `data-at="<name>"` on each element a link may name; a bound
  `:data-at="'row-' + r.id"` is checked by its prefix.
- `data-at-open="<name>"` on a region that starts hidden, or that is laid out beyond the window's left or right edge, naming the control that shows it, so a link into a closed tab, menu or sidebar opens it first.
- Walkthroughs in `<script type="application/json" id="look-walkthroughs">`, as
  `{ "<name>": [{ "at": …, "say": …, "tap": true }, …] }`.
- Leave `show`, `tap`, `say`, `walkthrough`, `steps`, `intro` and `stop` to the kit; do
  not route on them.

`look-link.py check <page>` fails on a walkthrough step or an opener that names nothing,
and the suite runs it over web-tools. Demo: [`lib/kits/demos/look.html`](https://github.com/mehrlander/web-tools/blob/main/lib/kits/demos/look.html).
