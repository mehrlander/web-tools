---
id: list-grouping-crz1pn
title: Grouping in the app's lists, from the filter pill rows to nested, pivot-style grouping
status: open
opened: 2026-12-02
lead: session_01Ug8CX8EkCAFrqStmn38YoP
---
# Grouping in the app's lists, from the filter pill rows to nested, pivot-style grouping

Goal: one grouping control the app's lists share, built on the filter pill rows they already carry, so a reader can group a list by any of its facets, nested where that helps, instead of each view fixing one grouping in code.

The owner raised it on 2026-12-02 while looking at the Inquiries and Calls lists. A list fixes its grouping today, and its other facets appear only as filter pills.

## Where things stand (2026-12-02, at `main`)

- **Inquiries** ([`lib/alpineComponents/inquiries.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/inquiries.js)) groups by status, with sticky headings. Two filter pill rows, Program and Lead, narrow it. Each pill counts the rows the other row leaves. After [web-tools#1706](https://github.com/mehrlander/web-tools/pull/1706) the rows sort by latest action inside a status.
- **The Calls view's Docs tab** ([`lib/alpineComponents/docs-held.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/docs-held.js)) groups by folder, with no pill rows.
- **The pill rows' markup.** A pill row carries the unit slot `frame:filters` in `inquiries.js` and `map.js` (the UI-units codebook, `data/ui-units/codebook.md`), so the rows are already a named unit a shared control could find.
- **Pivot work.** [`pages/pivot-concepts.html`](https://github.com/mehrlander/web-tools/blob/main/pages/pivot-concepts.html), last changed 2026-11-20, explores drag-to-pivot interactions, and [`pages/pivot-table.html`](https://github.com/mehrlander/web-tools/blob/main/pages/pivot-table.html) is a pivot table. The owner recalls more recent exploration; this record has not yet found it.
- **The facets skill** ([`skills/facets/SKILL.md`](https://github.com/mehrlander/web-tools/blob/main/skills/facets/SKILL.md)) covers how to find the regular dimensions of a set, which is the step before choosing what a list can group by.

## Questions

1. **The gesture.**
   (A) Drag a pill row's label (Program, Lead) into the list, and the list groups by that facet. Dragging it back out ungroups.
   (B) A tap on the label toggles "group by this row".
   (C) Both, (B) being the phone's form of (A).
2. **Nesting.**
   (A) One level only.
   (B) Two levels, the order being the order the labels were dropped, like the row fields of a pivot table.
   (C) Any depth, with the pivot vocabulary (rows, filters, and later values).
3. **The default grouping.** Each list keeps its current grouping as its default (status for Inquiries, folder for Docs), shown as a label already in the list that can be dragged out. (A) Yes. (B) Lists start flat.
4. **Where the code lives.** (A) A kit that any list declaring its facets can use. The pill rows are drawn from the same declaration, so filter and group are two uses of one facet list. (B) Per view.
5. **Inquiries about a view or a page.** Many inquiries are about one view or page (calls-docs-list-2cdqyz, app-link-drop-jur75f). (A) A front-matter key, such as `subject: view:calls` or `subject: page:pages/turn.html`, shown as row flair and usable as a facet. (B) Infer it from the paths the record names. (C) Leave it to the text.
6. **Address.** Whether the grouping is stamped in the view's address (`&group=program,lead`), as filters and the selected item are.

## Prior discussion

- The owner, in the [Content standing session](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP), 2026-12-02 about 18:24Z: "That also highlights that an inquiry on a view or a page may be a common enough idea and the Inquiries view might want to delineate those in the list through icon flair. I do suspect we want some ingenious way generally to group in our lists more effectively. That could be an inquiry of its own, ingenious grouping for lists possibly involving the same filter pill rows we often have. If you dragged the row header for the pills into the list itself would that make sense it would then group by them? We have Program and Lead as filter pills now for Inquiries but it also is grouped by Open and Closed. You could also have nested grouping which gets to the whole pivot tables kind of drag functionality and we have explored that recently as well. We should tie together those ideas generally and see where it goes, for lists in general."

## Positions

- The lead, the [Content standing session](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP), 2026-12-02:
  1. (C). Drag is the owner's picture. A phone needs the tap.
  2. (B). Two levels cover status within program and program within status. Deeper nesting is a pivot table, which belongs to the pivot pages.
  3. (A). Status as a removable label makes today's grouping visible as a choice.
  4. (A). One facet declaration drawing both the pill rows and the grouping is the alignment that makes it worth building.
  5. (A). An explicit key is cheap, and inference from paths would misfire on records that name many files.
  6. Yes, as filters are.

## Related

- [calls-docs-list-2cdqyz](calls-docs-list-2cdqyz.md): open; its question 6, how the Docs list groups, defers here.
- [inquiry-view-44hnm1](inquiry-view-44hnm1.md): closed; built the Inquiries view whose pill rows and status grouping are the starting case.
- [finds-log-0td19o](finds-log-0td19o.md): how the Finds list's row is drawn, which this record's grouping bears on.

## Progress log

- 2026-12-02: Opened by the Content standing session at the owner's request, with the lead's position. Next: the Content standing session finds the recent pivot exploration the owner recalls, adds it under Where things stand, and asks the owner whether to prototype questions 1 to 3 on the Inquiries view.
- 2026-12-02: The Content standing session searched the session archive for the pivot exploration the owner recalls. It is the October work: [web-tools#1095](https://github.com/mehrlander/web-tools/pull/1095) (session [62a5ecde](https://claude.ai/code/session_01Ez3JXRTC1DuLsbFiz3iDnu), merged 2026-10-29) built `pages/pivot-concepts.html`, a drag-to-pivot board for placing fields, running on the shared pivot engine from [web-tools#1093](https://github.com/mehrlander/web-tools/pull/1093) (merged 2026-10-29). No later session built grouping on the Inquiries, Tasks, Lists or Board views. Next: the owner says whether to prototype questions 1 to 3 on the Inquiries view, starting from the pivot-concepts board's field placement.
- 2026-12-03: Linked [finds-log-0td19o](finds-log-0td19o.md), opened by the Sessions standing session on logging finds. Next: unchanged from the entry above.
