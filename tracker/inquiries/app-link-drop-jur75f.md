---
id: app-link-drop-jur75f
title: Dropping a link to a Web Tools address onto the app navigates there
status: open
opened: 2026-12-02
lead: session_01Ug8CX8EkCAFrqStmn38YoP
---
# Dropping a link to a Web Tools address onto the app navigates there

Goal: a link dragged onto an open Web Tools app window, when it points at a Web Tools address, opens that address in the same window instead of landing on the Stage, and the drop cue says so before release where the browser allows it.

Today every text drop onto the app lands on the Stage. The owner raised the case of the turn link in the session detail caption: tapping it opens a new tab, and dragging it into an app window already open would be the better route if the app took it as an address.

## Where things stand (2026-12-02, at `main`)

- `wireAppDrop` in [`app/index.html`](https://github.com/mehrlander/web-tools/blob/main/app/index.html) listens on `window` for the drag events. On a drop it tries, in order, a correspondence file, correspondence text, then `StageIntake.takeDrop` and `goStage()`. A view's own element handler (the Stage's drop zone in [`lib/alpineComponents/stage.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/stage.js)) runs first and can mark the event taken.
- The cue reads "Drop to stage" (or "Drop to compare" with a correspondence selected), with a second line from `dragNote()`. For any text drag that line is "Text, landing on the Stage".
- During a drag the browser exposes only `dataTransfer.types`, not the data, so the URL itself cannot be read before the drop. A link dragged from a page or a chat reply carries `text/uri-list` in `types`; selected plain text does not.
- The app already has one dispatch from an address: `routeFromUrl(url)` after `parseUrl()`, shared by boot and the `popstate` restore (`restoreFromUrl`).
- The caption's turn link points at `pages/turn.html#id=…&at=…`, a page, not an app view. App addresses are `…/web-tools/app/?view=…`.

## Questions

1. **Which links count as Web Tools addresses.**
   (A) App addresses only: same origin, path `/web-tools/app/`. The query and fragment are handed to the app's router.
   (B) (A), plus the repo's pages (`/web-tools/pages/*.html`), each opened inside the app: by an app route where one exists (a session page maps to the Sessions view's deck), else in a takeover or here-view frame.
   (C) (A), plus pages navigated as the whole tab. This leaves the app, which is the loss the owner is avoiding.
2. **What the drop does to history.** (A) Push a history entry, so Back returns to where the drop happened, as a tap on an in-app link does. (B) Replace the entry.
3. **What the cue says mid-drag.** The URL is unreadable until release. (A) When `types` holds `text/uri-list`, say "Drop to open or stage" with a note that a Web Tools link opens and any other link stages. (B) Keep "Drop to stage" and correct after the drop with a toast. (C) Say nothing different.
4. **How a Web Tools link still reaches the Stage.** Staging a link to the app is rare but real (a stage link carries a fileset). (A) A link whose fragment is `#stage=` keeps staging, since that address already means "stage these". (B) A modifier key or dropping onto the Stage view's own zone stages. (C) Both.
5. **Whether the caption's turn link should name an app address.** (A) Leave it on `pages/turn.html`, and let question 1 (B) route it. (B) Point the caption at an app address that opens the turn, so the link means the same tapped or dropped.

## Prior discussion

- The owner, in the [Content standing session](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP), 2026-12-02 about 17:55Z: "Let's add an inquiry for this request and push it forward as best you can. If I drag a link over the app I get a "Drop to Stage" hover. Now, if it's a link to somewhere in the app, I think we should just have it take you to that location in the app. Maybe there would be some associated things to sort out. I'm thinking in particular then I could drop the turn link from the session detail caption into the app and it would go there, same as clicking it in theory except clicking it creates a new tab and I could drag it into an app window then that I already have open, would be nice I think."

## Positions

- The lead, the [Content standing session](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP), 2026-12-02:
  1. (B), built in two steps: app addresses first, then the pages that have a matching app route. The turn page is the motivating case, so it belongs in the first prototype if a route for it is cheap.
  2. (A). A drop is a navigation the owner chose, and Back should undo it.
  3. (A). It is the only cue that is true before release.
  4. (A) first. It needs no new gesture, and the `#stage=` fragment already names the intent.
  5. (A) for now. Revisit once the drop works and the owner has used it.

## Landing

- [web-tools#1705](https://github.com/mehrlander/web-tools/pull/1705), questions 1 (B) to 4 (A) in `wireAppDrop`, app addresses and repo pages: Merged 2026-12-02.
- [web-tools#1708](https://github.com/mehrlander/web-tools/pull/1708), a dropped or restored Branches address reopens the deck or branch it names: Merged 2026-12-02.
- [web-tools#1711](https://github.com/mehrlander/web-tools/pull/1711), a link dropped on a page the app view hosts opens in the app: Merged 2026-12-02.

## Related

- [caption-turn-links-f3li7v](caption-turn-links-f3li7v.md): closed; built the caption's turn link that motivates this question.
- [web-tools#1685](https://github.com/mehrlander/web-tools/pull/1685): the turn page as a Swipe Deck takeover, open draft, read 2026-12-02. Question 1 (B) would open that page from a drop.
- [refresh-shortcut-k8qopw](refresh-shortcut-k8qopw.md): opened the same day; a second browser gesture (a refresh key) the app may take over, under the same rule that the browser's own behavior stays one step away.
- [record-addresses-j78nq4](record-addresses-j78nq4.md): open; defines the app address a dropped turn or session link should open (question 5 here).
- [one-turn-view-mr3l9p](one-turn-view-mr3l9p.md): open; consolidates the turn page that a dropped turn link opens.
- [full-app-address-q2zvuy](full-app-address-q2zvuy.md): open; its question 5 extends the drop to toss-render links, which today frame a full app inside the Web Tools shell.

## Progress log

- 2026-12-02: Opened by the Content standing session at the owner's request, with the lead's position. Next: the Content standing session briefs a worker to prototype questions 1 (A) to 4 (A) in `wireAppDrop` on a branch with a draft pull request, and reports it to the owner.
- 2026-12-02: Linked [refresh-shortcut-k8qopw](refresh-shortcut-k8qopw.md). Next: unchanged, the worker reports its draft pull request to the Content standing session.
- 2026-12-02: A [worker](https://claude.ai/code/session_01Ug8CXBTGqT1xXMixWRj53y) opened [web-tools#1705](https://github.com/mehrlander/web-tools/pull/1705) on `claude/app-link-drop`. A dropped `text/uri-list` link to the app's own directory pushes that address and routes through `restoreFromUrl()`. A link to `pages/*.html` beside the app opens as the view `?app=mehrlander/web-tools:pages/<file>`, with the page's query and fragment as the view's fragment, so the caption's turn link opens in the app's frame. A `#stage=` app link, a foreign link and plain text still stage; a link with a different `?use=` loads the whole tab. The cue reads "Drop to open or stage" for a link drag. `npm test` passes, and the browser check `npm run test:link-drop` passes against a synthetic drop. Not done: mapping `pages/session.html` to the Sessions view's deck rather than a frame. Next: the Content standing session reports the draft to the owner, who tries the drop by hand and answers question 5.
- 2026-12-02: web-tools#1705 merged at the owner's request, so the owner can try the drop on main (the address inside a toss is a blob's, where every drop stages). Before merging, main was merged into the branch; the suite passed (7223 of 7229, none failed) and the browser drop check passed. Next: the owner drags an app link, a page link and a staging link onto an open app window on main and reports each cue and result; the Sessions-deck question waits on the owner.
- 2026-12-02: The Content standing session linked [record-addresses-j78nq4](record-addresses-j78nq4.md). Next: unchanged.
- 2026-12-02: The Content standing session linked [one-turn-view-mr3l9p](one-turn-view-mr3l9p.md). Next: unchanged.
- 2026-12-02: The owner dropped a Branches deck link (`?view=branches&branches=…`) and landed on the plain Branches list; pasting the same link into the address bar opened the deck. Read in `app/index.html` on main: the shell seeds `deckSpec` and `detailSpec` from the address only when the page loads, and the Branches row's `open()` calls `goBranches()`, whose `syncUrl()` stamps those stale values and so drops `branches=`. The estate's `openDeckFromUrl()` also opens once per load. A drop, or Back and Forward, routes through `restoreFromUrl()` without reseeding them; `sessionSpec` is seeded the same way. The fault is in routing, not in the drop handler, and [record-addresses-j78nq4](record-addresses-j78nq4.md) takes it up. Next: the Content standing session fixes the reseeding on a branch, with a test that routes a second address into a loaded shell.
- 2026-12-02: Correction to the earlier entry on the Branches drop: `sessionSpec` is not seeded only at boot. The Sessions row's `open(u)` reads `u.session`, so a dropped Sessions address keeps its session; only `detail=` and `branches=` were lost. [web-tools#1708](https://github.com/mehrlander/web-tools/pull/1708) reads both in `parseUrl`, seeds them in the Branches row, and on a restore has the estate reopen the named branches; its test routes a second address into a loaded shell. Next: the Content standing session looks at drops over a framed page (the app view's iframe), which do not reach the app's window.
- 2026-12-02: The owner asked that link drops work generally and that pages with their own drop handling be observable. [web-tools#1711](https://github.com/mehrlander/web-tools/pull/1711) has the app listen inside each same-origin frame it hosts (the app view nests a page two frames down) and take link drops there. A page keeps a drop it prevented, one over a field, or one inside `data-own-drop`, and the console names the page when it does; pages/dictate.html and pages/repo-atlas.html handle drops today. Next: the owner tests a link drop on turn.html inside the app on main, and reports any page that should keep its drops.
- 2026-12-02: [web-tools#1711](https://github.com/mehrlander/web-tools/pull/1711) merged 2026-12-02, with [web-tools#1705](https://github.com/mehrlander/web-tools/pull/1705) and [web-tools#1708](https://github.com/mehrlander/web-tools/pull/1708) before it; the Goal is met on main for the app window, the Branches deck and pages the app view hosts. Close conditions: nothing remains with a session. The owner's test of a drop on turn.html inside the app, and any page the owner names as one that should keep its drops, would be new work under a new record. Next: the owner closes this record.
- 2026-12-03: Linked [full-app-address-q2zvuy](full-app-address-q2zvuy.md), opened the same day. Next: the owner closes this record; the toss-render drop goes under the new record.
