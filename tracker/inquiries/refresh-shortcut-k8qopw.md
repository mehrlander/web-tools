---
id: refresh-shortcut-k8qopw
title: One keyboard-driven refresh across the app's views and pages, as find has
status: open
opened: 2026-12-02
lead: session_01Ug8CX8EkCAFrqStmn38YoP
---
# One keyboard-driven refresh across the app's views and pages, as find has

Goal: a decision, and then a contract, for how any Web Tools view or page exposes the refresh behavior it has (re-reading its source, checking a cache, re-running a crawl) through one shortcut and one place that lists it, so no view needs its own refresh button.

The owner raised it on 2026-12-02 while asking to remove the Inquiries view's header row, whose refresh button was one of the row's three controls. Find is the model: Ctrl or Cmd+F opens the open view's own filter on every view that has one, and the header's find pill is its visible form.

## Where things stand (2026-12-02, at `main`)

- **Find.** `wireAppTypeahead` in [`app/index.html`](https://github.com/mehrlander/web-tools/blob/main/app/index.html) takes Ctrl or Cmd+F and focuses the first visible `[data-find-input]`, else the header's find pill. A second press with the filter focused goes to the browser. The pill (`findPill()`) reaches a view's box only where the box's `<label>` carries `data-slot="frame:search"`. The Inquiries view's box had no slot, so on that pane Ctrl+F fell through to the browser's find bar. Branch `claude/activity-inquiries-first` adds the slot.
- **Refresh buttons.** About 22 refresh controls (the `ph-arrows-clockwise` glyph) sit in 13 files, among them the shell, `fab.js`, `stage.js`, `state-view.js`, `search-view.js`, `session-brief.js`, `here-view.js`, `tending.js` and three shortcut pages. Each is local: a view's `load(true)` that bypasses `GH`'s cache, a crawl pass, or a re-read of meters.
- **Caches the shell keeps.** `VIEW_CACHES` in the shell names the crawl caches each view reads (`repos`, `branches`, `activity`, `sessions`, `state`). `ensureFresh()` checks them on arrival and every `CHECK_MS` (5 minutes). That is a declared refresh behavior already, for five views.
- **Hard refresh.** The FAB's drawer has a hard-refresh button, and any page can ask for it with the `web-tools:hard-refresh` event.
- **The browser's key.** Ctrl or Cmd+R and F5 reload the tab. A page can usually cancel the keydown, so the shortcut can be taken. That is a browser behavior to confirm per browser, not a guarantee.

## Questions

1. **What "refresh" means for a view.**
   (A) Re-read the view's own source past the cache, as `load(true)` does.
   (B) Check or re-run the shell caches the view reads, as `VIEW_CACHES` declares.
   (C) Each view declares its behaviors, any of (A), (B) or others, and the shortcut runs the default one.
2. **The key.**
   (A) Ctrl or Cmd+R refreshes the view, and a second press within a moment, or Shift with it, reloads the tab. This mirrors Ctrl+F's second press.
   (B) A key the browser does not own, such as Alt+R. It is safe but less memorable.
   (C) A bare `r` is out: bare printable keys go to the view's filter.
3. **The visible form, phone included.**
   (A) A FAB drawer section, "Refresh", listing what this view or page can refresh and when each last ran.
   (B) A header control beside the find pill, shown only where the view declares a refresh.
   (C) Pull to refresh on a list.
4. **How a view declares it.**
   (A) Markup, as find does: an attribute such as `data-refresh` on the control or the view, read by the shell and the FAB.
   (B) A registration call, `__shell.refreshers` or a `web-tools:refreshers` event, which pages outside the app can make too.
   (C) A registry row per view in a CSV, rendered on the Map. A registry describes. It cannot run anything, so (C) goes with (A) or (B) rather than instead of them.
5. **General patterns.** Whether the behaviors fall into a few kinds that the FAB section can group: re-read a source, check a cache, re-run a crawl, reload the page. If so, each view picks from them rather than writing its own.
6. **The Ctrl+F report.** The owner pressed Ctrl+F on the Activity page and got the browser's find bar. The Inquiries pane explains it, and the slot fix is on `claude/activity-inquiries-first`. Whether another Activity pane also falls through is unverified.

## Prior discussion

- The owner, in the [Content standing session](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP), 2026-12-02 about 18:11Z: "And start an inquiry on whether we can have a standard keyboard-shortcut driven refresh across views and pages kind of like we have for ctrl f find functionality. Or at least I think we do. It isn't working right now on the main activity page: if I do ctrl f I just get the chrome find bar, but maybe I've forgotten and there's a different shortcut for it. But idea is that refresh is similar in that commonly there's some refresh behavior and we'd like if that doesn't require a button on each view but have some way to bring it out like find. It's possible that refresh behavior should be charted out more on the fab sidebar or something like that: what relevant refresh behavior does this page have if any that would make sense to trigger manually? Maybe there are general patterns."

## Positions

- The lead, the [Content standing session](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP), 2026-12-02:
  1. (C), with (A) as the default where a view has its own source. A view without one runs its `VIEW_CACHES` entry.
  2. (A), if Chrome and Safari both let the page take Ctrl or Cmd+R. Otherwise (B).
  3. (A) first. It answers the owner's "what refresh behavior does this page have", works on a phone, and costs no view a row. (B) can follow if the FAB is too far away.
  4. (B). Pages outside the app need it, and a call can carry a label, a last-run time and the function in one place.
  5. Survey the 22 controls first. The kinds above are a guess until the survey sorts them.
  6. Verify each Activity pane headless once the branch lands.

## Related

- [app-link-drop-jur75f](app-link-drop-jur75f.md): opened the same day. It also changes what the app does with a browser gesture (a drop), and both should leave the browser's own behavior one step away.
- [page-changes-abbayb](page-changes-abbayb.md): open; also proposes a FAB sidebar section, a page's recent changes.
- [view-search-9l12tr](view-search-9l12tr.md): open, same lead; the search contract (kinds by pattern, Ctrl+F, the magnifier, sidebar prefixes), the same shape this record proposes for refresh.

## Progress log

- 2026-12-02: Opened by the Content standing session at the owner's request, with the lead's position. Next: the Content standing session surveys the refresh controls and tests whether Chrome and Safari let a page take Ctrl or Cmd+R, then reports to the owner.
- 2026-12-02: Question 6 checked headless on `claude/activity-inquiries-first` ([web-tools#1706](https://github.com/mehrlander/web-tools/pull/1706), open draft): Ctrl+F focuses the find pill on the Inquiries and Sessions panes. The pull request also removes the Inquiries header row and its refresh button, so that pane is the first with no refresh control. Next: the Content standing session surveys the refresh controls and tests whether Chrome and Safari let a page take Ctrl or Cmd+R.
- 2026-12-02: The Content standing session linked [page-changes-abbayb](page-changes-abbayb.md), which also proposes a FAB sidebar section. Next: the Content standing session surveys the refresh controls and tests whether Chrome and Safari let a page take Ctrl or Cmd+R.
- 2026-12-02: The Search standing session linked [view-search-9l12tr](view-search-9l12tr.md), the search contract this record's refresh shortcut mirrors. Next: the Content standing session surveys the refresh controls and tests whether Chrome and Safari let a page take Ctrl or Cmd+R.
