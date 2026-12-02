---
id: activity-scope-51a6xp
title: Decide which views belong under Activity, and whether Walkthroughs becomes a page-focused view
status: open
opened: 2026-12-02
lead: session_01Ug8CX9c2PcM1454jNwGA5H
origin: session_01Ug8CX9c2PcM1454jNwGA5H
---
# Decide which views belong under Activity, and whether Walkthroughs becomes a page-focused view

Goal: a decision on Activity's membership (which views it groups, which move elsewhere) and on whether the Walkthroughs view becomes a view of activity by page, the output side of the work.

The owner raised two related questions in the Alignment standing session on 2026-12-02. One is whether Usage, State and Traffic belong in Activity. The other is whether the Walkthroughs view could be reconceived as a view of pages, so that activity can be read from what was produced rather than from who worked.

## Where things stand (2026-12-02, at 9015fed11)

- **Membership.** [`docs/app-routes.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/app-routes.csv) places twelve views at the Activity stop: Branches, Sessions, Writes, Chats, State, Traffic, Compactions, Inquiries, Tending, Local work, Usage and Walkthroughs (`?view=looks`).
- **The set-apart group.** In [`estate.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/estate.js) (about L2085 to L2125) Usage, State and Traffic sit in their own tablist after the pane pills. Its comment says the other pills are kinds of work and State "is a reading of the caches they are drawn from", so the search query does not reach it. Usage reads where token spending goes. Traffic reads the open page's calls and this browser's calls over 24 hours to 30 days. Traffic is also a tab of the FAB sidebar ([`fab.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/fab.js): about, render, inspect, traffic, text), and the State view's own map lists it ([`state-view.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/state-view.js)).
- **Walkthroughs.** The Walkthroughs view lists saved look links. Each is a sequence of steps on one page or across pages; [`python/look-link.py`](https://github.com/mehrlander/web-tools/blob/main/python/look-link.py) `save` commits one to a registry and prints a short `#look=` link. The view is organized by walkthrough, not by the page a walkthrough shows.
- **Documents.** Changes to documentation already reach the owner through the Calls view, where wording is signed off. The owner's view on 2026-12-02 was that Calls may serve documents better than an Activity tab would.

## Questions

1. **Usage, State and Traffic.** (A) stay in Activity as the set-apart group, since each reads the same estate; (B) move to a stop of their own for instruments over the app's caches and calls, beside This browser (`?view=here`), which already shows what this origin stores; (C) split: Usage stays with the sessions it measures, State and Traffic move beside This browser and the FAB's Traffic tab.
2. **A page-focused view.** Whether Walkthroughs becomes a view with one row per page or view, listing the walkthroughs, merged changes and sessions that touched it, so a walkthrough is one kind of entry under the page it shows.
3. **Its name.** "Pages", "Views", "Rendered", "Outputs" or "Results". "Rendered" names what the app shows; "Outputs" and "Results" name the work's side; "Pages" and "Views" each exclude the other kind of rendered target.
4. **Overlap with the FAB sidebar.** [page-changes-abbayb](page-changes-abbayb.md) proposes a page's recent changes, with walkthrough links, in the FAB sidebar. Whether the page-focused view is the estate-wide index of the same records, so both read one source.
5. **Documents.** Whether documents appear in the page-focused view as rendered targets, or stay with Calls.

## Prior discussion

- The owner, in the Alignment standing session ([c145e062](https://claude.ai/code/session_01Ug8CX9c2PcM1454jNwGA5H)), 2026-12-02 21:48Z: "I'll look at those in a moment. For now can you start an inquiry on the Activity Local work page focused on its overall layout and wanting it to align with more mature pages. Also start an inquiry on our content maturity model, to assess its state and implementation. And do we have an inquiry that has touched on walkthroughs? We have a walkthroughs tab under Activity but hmm I wonder if we could reconceive of Walkthroughs as Views or Pages and then we'd see activity from a page focus and walkthroughs would naturally fit in. That could be a nice way to see activity from more of an output perspective. Could even be like Results or Outputs but maybe the rendered concept makes more sense. And we could try to have docs as a form of activity but we have the Calls process for that and possibly that works better. We could also start an inquiry on the Usage/State/Traffic set and whether they belong in Activity"

## Positions

- Alignment, the lead ([c145e062](https://claude.ai/code/session_01Ug8CX9c2PcM1454jNwGA5H)), 2026-12-02, at `aa6f22b32`. Counts: the registry in web-tools-private holds four saved walkthroughs, three opening `app/?view=map` and one `app/?view=calls`. A GitHub search finds 40 of 1,594 merged pull requests whose body says "walkthrough", 15 of them since 2026-11-01.
  1. **Usage, State and Traffic.** (C), held loosely. State and Traffic read this browser's caches and calls, which is what This browser (`?view=here`) is about, and the FAB already carries Traffic per page. Usage reads token spending across sessions, which is a reading of the work, so it stays in Activity. The set-apart group in `estate.js` already concedes that State is not a kind of work.
  2. **A page-focused view.** Yes, but walkthroughs cannot fill it: four saved walkthroughs cover two views. Its rows need merged pull requests by the page or view their changed files reach, with a walkthrough attached where one exists. That makes it the estate-wide index of [page-changes-abbayb](page-changes-abbayb.md)'s per-page list.
  3. **Name.** "Rendered", tentatively: it covers pages and app views alike and names what the reader sees. "Outputs" and "Results" would also admit data files and documents, which question 5 keeps out.
  4. **Overlap.** One source for both: a mapping from a merged PR's changed files to the pages and views they reach. abbayb's sidebar list reads one page's rows; this view reads all of them.
  5. **Documents.** Stay with Calls, as the owner leaned. A document appears here only if it renders as a page.

## Landing

- [#1714](https://github.com/mehrlander/web-tools/pull/1714): `PageReach`, the shared file-to-page mapping, own files apart from shared ones, units rolled up to views, and `kits.csv` naming each kit's users. Merged 2026-12-02, read 2026-12-02.

- [#1718](https://github.com/mehrlander/web-tools/pull/1718): a By page pane in the Walkthroughs tab, the first sketch of question 2, with `PageReach.targets`. Merged 2026-12-02, read 2026-12-02.

## Related

- [page-changes-abbayb](page-changes-abbayb.md): open; the per-page change list with walkthrough links, the FAB sidebar's counterpart of question 2.
- [local-work-layout-egsu2t](local-work-layout-egsu2t.md): open; the layout of one Activity view, whose place this record settles.
- [sessions-list-table-0pgckp](sessions-list-table-0pgckp.md): open; another change to Activity's views.

## Progress log

- 2026-12-02: Opened by the Alignment standing session at the owner's request; no lead set. `inquiry_check.py related` found page-changes-abbayb, the one open record on walkthroughs, which is linked both ways. Next: the owner names a lead, or Alignment takes it and counts the saved walkthroughs by the page each opens, which bears on question 2.
- 2026-12-02: The owner asked Alignment to choose leads and push ahead; Alignment took the lead, counted the saved walkthroughs and recorded its position. Next: Alignment sends the shared-source point (question 4) to the Content session, abbayb's lead, and on agreement drafts the file-to-page mapping in one PR; the owner rules on question 1.
- 2026-12-02: The Content standing session agreed to one file-to-page mapping on condition that own and shared files stay apart (recorded in page-changes-abbayb at c4212a261). Alignment drafted it as [#1714](https://github.com/mehrlander/web-tools/pull/1714): over today's registry, 30 of 142 files are one target's own and 105 shared. Next: the owner rules on question 1 and on #1714's target grain (Map tabs as targets, or rolled up to views); Alignment then builds the first consumer.
- 2026-12-02: The Content session took positions on #1714's open items: roll units up to views, and name each kit's users in `kits.csv` rather than in a second registry. Alignment built both and merged #1714 with CI green. Over today's registries, 51 of 197 files are one target's own, 129 are shared and 17 reach nothing. Next: the owner rules on question 1 (Usage, State and Traffic); Alignment sketches the page-focused view over PageReach and merged PRs; Content builds the sidebar list under page-changes-abbayb.
- 2026-12-02: At the Sessions standing session's prompt, Alignment filed user call [c145e062-activity-usage-state-traffic](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/c145e062-activity-usage-state-traffic.json) for question 1, recommending (C), and sketched question 2 as [#1718](https://github.com/mehrlander/web-tools/pull/1718): a By page pane inside Walkthroughs, so no tab is renamed before question 3. Over the last 60 merged pull requests, 14 changed shared files only. Next: Alignment merges #1718 once CI passes; the owner answers the user call and question 3.
- 2026-12-02: Alignment merged [#1718](https://github.com/mehrlander/web-tools/pull/1718) with CI green, after a merge of main and a fix routing pull request links through RepoAddress. Next: the owner answers the user call (question 1) and names the view (question 3); Content builds the FAB sidebar list, which can reuse `PageReach.targets`.
