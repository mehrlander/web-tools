---
id: view-search-9l12tr
title: One search contract for every view, reachable by Ctrl+F and by a prefix in the sidebar search
status: open
opened: 2026-12-02
lead: session_01Ug8CX8EkCAFrqStmn38YoP
program: content
origin: session_01Ug8CXAtTdCAqhzUhcYETSa
---
# One search contract for every view, reachable by Ctrl+F and by a prefix in the sidebar search

Goal: each view's layout pattern names the kind of search it offers (filter, find in page, or query), every view reaches that search the same way (Ctrl+F, the toolbar magnifier, and a `<view>:` prefix in the sidebar search), and a test holds each view to its pattern.

The owner raised it in the Search standing session on 2026-12-02, starting from a wish for a `session:` prefix in the sidebar search that does what the Sessions program page's search does, and widening to whether every view's custom search should be reachable the same way.

## Where things stand (2026-12-02, at main 804c76e)

- **Three kinds of search exist.**
  - **Filter:** narrows the list on screen. The box is marked `data-find-input`; about 46 boxes across 8 files, declared in [`node/test/app-typeahead.test.mjs`](https://github.com/mehrlander/web-tools/blob/main/node/test/app-typeahead.test.mjs).
  - **Find in page:** highlights and scrolls within one long thing. Only the session reader ([`session-brief.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/session-brief.js), `findKey`) and the PDF viewer ([`viewer.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/viewer.js)) have one; elsewhere it is the browser's find.
  - **Query:** runs a search and lists results: the Search view, the Sessions program page box (web-tools#1704), and the sidebar search ([`quick-find.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/quick-find.js)).
- **Ctrl+F** ([`app/index.html`](https://github.com/mehrlander/web-tools/blob/main/app/index.html), `wireAppTypeahead`) focuses the visible `data-find-input` box, else the toolbar's find pill; with a deck or dialog open, or with neither visible, it leaves the key to the browser. Checked headless on 2026-12-02: it opens the pill on the Map and Pages views; on Inquiries the box had no on-screen size when pressed and the browser kept the key.
- **The toolbar magnifier** (the find pill, `findPill()` in `app/index.html`) shows only on the five views that hoist their filter into the toolbar (`data-find-hoist`: Activity, Map, Pages, Project, public browse), and only where the box sits in a `frame:search` slot. Views that keep their box in the page (Inquiries, Config, the Search view, the Sessions page) show no magnifier. So the magnifier means "this view has a hoisted filter", not "this view can be searched".
- **The sidebar search's prefixes** are its own: `h:`/`policy:`, `skill:`, `agent:`, `inquiry:`, `task:`, `call:`, `#`, `@`, `?`. It knows nothing of the views' boxes.
- **Layout patterns are declared** (`data-pattern` on a page's main region, listed in the Map's Patterns tab; vocabulary in [`data/ui-units/codebook.md`](https://github.com/mehrlander/web-tools/blob/main/data/ui-units/codebook.md)).

## Questions

1. **Kinds by pattern.** Which kind of search each pattern owes: (A) a list or table owes a filter, a reader of one long thing owes find in page, a search page owes its query box, anything else owes none; (B) a different pairing; (C) no rule, case by case.
2. **The magnifier.** Whether it shows for (A) any of the three kinds, its placeholder naming which ("Filter tabs…", "Find in this session…"); (B) hoisted filters only, as today.
3. **Ctrl+F in decks.** Whether a deck (the branch takeover, the file viewer) owes its own find, as the session reader has, rather than stepping aside for the browser.
4. **Prefixes.** Whether each view's search is reachable from the sidebar search by a prefix: (A) every view, where the prefix opens the view with the query typed into its box; (B) (A), plus an inline answer in the sidebar where shared search code exists (`session:` through `EstateSearch.sessions`, as `skill:` and `agent:` answer today); (C) `session:` only.
5. **One declaration.** Whether a view declares its search once (kind, prefix, how to seed its box, inline handler if any), and Ctrl+F, the magnifier, the `?` guide and the sidebar prefixes all read that one declaration.
6. **Holding it.** Whether a test presses Ctrl+F on every view and checks the declared kind against the pattern, as `app-typeahead.test.mjs` holds the box list today.

## Starting material

- [Search by view](materials/view-search-9l12tr/inventory.md): one row per view, tab and deck (101 addresses, read 2026-12-02 at `main` 9afb128e7), giving the declared layout pattern, the search kind each has, whether its box hoists into the header magnifier, what Ctrl+F did there when pressed headless, its refresh control, and the kind Question 1's option (A) implies, with each gap flagged.

## Prior discussion

- The owner, 2026-12-02 22:11 UTC, in the Search standing session ([a5dce315](https://mehrlander.github.io/web-tools/pages/session.html#id=a5dce315)): "I'm thinking whether we could have the main app search bar allow for a session: search which would possibly just do what a search on the Sessions page does. Actually, that raises the question of whether we have like a defined search process for a variety of pages like that one and other ones. which is accessible through Control-F or through the icon button in the main toolbar. Because one might imagine then if there's a special search defined for a view, that using the prefix of the view generally should be able to basically replicate what that search would do."
- The owner, 22:17 UTC: "I'm not finding ctrl f to work in the app currently. … I feel like if the chrome shows, I see the search magnifiying glass there, so it ought to be doing it."
- The owner, 22:26 UTC: "You're saying it's associated with a 'filter box' concept which I guess is one kind of search. There might be others where you just want basic highlight and scroll. But is the visibility of the search icon associated with the same question? We might also be able to say that certain layouts or patterns should support a certain kind of filter box and then build toward alignment."
- The owner, 22:33 UTC: "we can possibly make an inquiry also for the search functionality I described where the main search bar would have a prefix to support sessions search and possibly any other custom search of those kinds. Or maybe those really should fit together. I'm fine putting them together."

## Positions

- Search standing session ([a5dce315](https://mehrlander.github.io/web-tools/pages/session.html#id=a5dce315)), 2026-12-02: 1 (A). 2 (A). 3 yes: the branch takeover searches its files and guide; the file viewer finds in the file. 4 (B), starting with `session:` inline and the open-with-query prefix for views that already have a box. 5 yes. 6 yes.
- The Content standing session ([39b6c9ca](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP)), lead, 2026-12-02, after reading the [inventory](materials/view-search-9l12tr/inventory.md):
  1. **Kinds by pattern.** (A), with one qualifier: a list, card grid or table owes a filter only when it can run longer than one screen. A list that holds a fixed handful of rows owes none, since a box over six rows adds a control without saving the reader a scan. Of the inventory's 41 list-like gaps, the lists short by construction would drop out; the rest are owed a filter. The 28 views with no declared pattern come first, because (A) assigns them nothing until they declare one; declaring them is Content's work under the `body` axis of `data/ui-units/codes.csv`.
  2. **The magnifier.** (A), with the placeholder naming the kind. A magnifier that shows over a deck that has given Ctrl+F to the browser, as the inventory measured, should hide or hand over to the deck's own find under question 3.
  3. **Ctrl+F in decks.** Yes for the file viewer, which shows one long thing and so owes find in page under question 1. For the branch takeover, find within the file on screen, as the file viewer does; a search across the branch's files and guide is a query, and belongs to its own control rather than Ctrl+F.
  4. **Prefixes.** (B), in two steps: first the open-with-query prefix for every view whose box exists today, since it needs only the declaration in question 5; then inline answers where shared search code exists, starting with `session:` through `EstateSearch.sessions`.
  5. **One declaration.** Yes, and the same per-view entry that [refresh-shortcut-k8qopw](refresh-shortcut-k8qopw.md) proposes for refresh, so a view declares its search and its refresh in one place.
  6. **Holding it.** Yes, for what is mechanical: every view declares a pattern, a declared box is reachable by Ctrl+F and by the magnifier, and the declared kind matches the pattern. Whether a list is long enough to owe a filter (question 1's qualifier) is declared by the view, not inferred by the test.

## Related

- [model-diagram-2b56ww](model-diagram-2b56ww.md): open, same lead; aligns the Model tab's figure with the codebook's pattern vocabulary that question 1 reads.
- [refresh-shortcut-k8qopw](refresh-shortcut-k8qopw.md): open, same lead; the same contract shape for refresh, and its log already checked Ctrl+F on the Inquiries and Sessions panes.
- [finds-log-0td19o](finds-log-0td19o.md): the format for logging a find, which the Sessions program's search shows.

## Progress log

- 2026-12-02: Opened by the Search standing session at the owner's request, joining the sidebar prefix question to the search contract per the owner's 22:33 UTC message, with the Content program as lead (it keeps html-style and the layout patterns). Next: the Search standing session adds a per-view inventory (pattern, search kind, Ctrl+F result, magnifier) as starting material; the Content standing session takes a position on the Questions.
- 2026-12-02: The Search standing session added the per-view inventory as [starting material](materials/view-search-9l12tr/inventory.md). Of 101 addresses, 41 have a list-like pattern and no filter, 2 have a document and no find in page, 28 declare no pattern, and on 2 (Inquiries, the Map's Comments tab) a filter box exists but is hidden and neither Ctrl+F nor the magnifier reaches it. Ctrl+F reached a box on 32 addresses and went to the browser in both decks measured (the branch takeover and the file viewer). Next: the Content standing session takes a position on the Questions.
- 2026-12-02: The Content standing session, lead, recorded its position on questions 1 to 6: (A) with a long-list qualifier, declared patterns first, find in the file for both decks, prefixes in two steps, and one declaration shared with refresh-shortcut-k8qopw. Next: the owner rules on questions 1, 3 and 4; Content then drafts the per-view declaration with refresh-shortcut-k8qopw's.
- 2026-12-02: The Content standing session linked [model-diagram-2b56ww](model-diagram-2b56ww.md). Next: the owner rules on questions 1, 3 and 4; the Content standing session then drafts the per-view declaration with refresh-shortcut-k8qopw's.
- 2026-12-03: Linked [finds-log-0td19o](finds-log-0td19o.md), opened by the Sessions standing session on logging finds. Next: unchanged from the entry above.
