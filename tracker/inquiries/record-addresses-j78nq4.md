---
id: record-addresses-j78nq4
title: Address an open record, its tab and a place inside it, the same way in every app view
status: open
lead: session_01Ug8CX8EkCAFrqStmn38YoP
program: content
opened: 2026-12-02
---
# Address an open record, its tab and a place inside it, the same way in every app view

Goal: one convention for the second keys that name the record open in a view, the tab open on that record, and a place inside it, adopted first by the Sessions view so that a session's turn has an app address, and recorded in [`docs/APP.md`](https://github.com/mehrlander/web-tools/blob/main/docs/APP.md#addresses).

The owner raised the question in the Content standing session on 2026-12-02, after dropping a turn link onto the app. [web-tools#1705](https://github.com/mehrlander/web-tools/pull/1705) opened it as `pages/turn.html` in a frame, because the Sessions view has no address for a turn. The session panel's Turns tab shows the same turn inside the app.

## Where things stand (2026-12-02, at main)

- **The convention.** `docs/APP.md`, "Addresses", lists the second keys: `&tab=` for a view's tabs, `&item=` for State and Compactions, `&detail=` for Branches, and others. It says a view leaves its default out of the URL. The app's `VIEWS` table in `app/index.html` stamps and reads each view's keys.
- **The keys each view stamps for its open record**, read from `VIEWS`:
  - `item`: Inquiries, State, Compactions, Tending, Here, a repo's landing, Project;
  - `detail`: Branches;
  - `session`: Sessions;
  - `call`: Calls (which also stamps `session`).
- **A record's own tab.** Project alone stamps one, as `&itemtab=`, for a PowerShell outpost file's tab.
- **Sessions.** `?view=sessions&session=<short id>` opens the session panel. Its `&tab=` names the view's tab (List, Table, Repos, Counts, Areas), and `&item=` the repo open in the Repos tab. The panel's own tabs (Calls, Overview, Turns, Views, Files, Record) and the turn on screen are not in the address.
- **The turn page.** `pages/turn.html#id=<short id>&at=<timestamp>` names a turn by the time of the owner's message that started it. The session detail caption links each reply's count to it.

## Questions

1. **The record key.** Whether every view names its open record with `&item=`, so Sessions, Branches and Calls move from `session`, `detail` and `call` with the old keys still read on arrival, or whether a view keeps a key named for its record.
2. **The record's tab.** Whether `&itemtab=`, Project's key, becomes the general key for the tab open on a record, so that `&itemtab=turns` opens the session panel on Turns.
3. **The place inside a record.** How a turn, or a file in a branch, is named:
   (A) `&at=<timestamp>`, the turn page's key, reused;
   (B) a general key such as `&pos=`, read by each record kind;
   (C) the place folded into `itemtab`, such as `itemtab=turns:<timestamp>`.
4. **Pages and views.** When a page such as `pages/turn.html` or `pages/session.html` shows what an app view also shows, whether a link or a drop of the page's address opens the view, and whether the caption links to the view's address instead ([app-link-drop-jur75f](app-link-drop-jur75f.md), question 5).
5. **Checks.** Which test holds the convention, for example a check in `node/test/shell-routing.test.mjs` that every `VIEWS` row naming an open record uses the shared keys.

## Prior discussion

- The owner, in the Content standing session, 2026-12-02 18:59Z: "if I look at the page in the second image, I see that it doesn't actually reflect that turn by routing. It just shows the session ID. So maybe there's something to that issue of whether our routing should be adjusted so that that turn detail page sort of has the more integrated behavior, but is also accessible by routing."
- The owner, 2026-12-02 19:07Z: "It does feel like our routing for sessions should have that kind of parameterization for session and turn. But we want to make sure we operate within our conventions for routing. We want our routing to be elegant and aligned overall. So I suspect this should be an inquiry focused on routing."

## Positions

- The Content standing session, 2026-12-02:
  1. `&item=` for every open record, with `session`, `detail` and `call` still read on arrival. One key means a link builder and a drop handler need no table of record keys per view.
  2. `&itemtab=` for the record's tab, as Project already does.
  3. (A), `&at=<timestamp>`, kept as the turn page names it, so a turn page link and an app link carry the same value. A timestamp also survives new turns, where an index would shift.
  4. Yes for both pages, once questions 1 to 3 are settled; `pages/turn.html` stays as the standalone page outside the app.
  5. The `shell-routing.test.mjs` check named in question 5, beside an edit to `docs/APP.md`'s second-key list.

## Related

- [app-link-drop-jur75f](app-link-drop-jur75f.md): open; a dropped turn or session link should open the address this record defines.
- [caption-turn-links-f3li7v](caption-turn-links-f3li7v.md): closed; built the turn page and the caption's link to it.
- [sessions-list-table-0pgckp](sessions-list-table-0pgckp.md): open; changes the Sessions view's tabs, which share `&tab=` with the keys here.
- [one-turn-view-mr3l9p](one-turn-view-mr3l9p.md): open; one rendering of a turn for the turn page and the session deck. Its address keys depend on this record; its rendering does not.
- [full-app-address-q2zvuy](full-app-address-q2zvuy.md): open; its question 2 carries a full app's own route in the app address's fragment.

## Progress log

- 2026-12-02: Opened by the Content standing session at the owner's request, with the lead's position; Content leads, since the question spans views that several programs govern. Next: the owner answers questions 1 to 3, or tells the Content standing session to build the position on a branch.
- 2026-12-02: The Content standing session linked [one-turn-view-mr3l9p](one-turn-view-mr3l9p.md). web-tools#1685, open draft, stamps `turn=` (an index) and `card=` on the turn page and drops `at=`, which bears on question 3 here; this record's position (`at=`) and that PR's keys must be reconciled before either lands. Next: unchanged.
- 2026-12-02: A second fact for question 5: views seed their second keys from the address only when the page loads (`deckSpec`, `detailSpec`, `sessionSpec` in `app/index.html`), so routing a new address into a loaded app drops them ([app-link-drop-jur75f](app-link-drop-jur75f.md), today's entry). The convention should say each `VIEWS` row reads its keys from the parsed address in `open(u)`. Next: unchanged, the owner answers questions 1 to 3.
- 2026-12-02: Correction to the second fact for question 5: `sessionSpec` is read from the parsed address in the Sessions row's `open(u)`; only the Branches row seeded its keys at boot, and [web-tools#1708](https://github.com/mehrlander/web-tools/pull/1708) moves those into `open(u)`. The convention proposed there stands. Next: unchanged, the owner answers questions 1 to 3.
- 2026-12-03: Linked [full-app-address-q2zvuy](full-app-address-q2zvuy.md), opened the same day. Next: the owner answers questions 1 to 3.
