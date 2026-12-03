---
id: calls-docs-list-2cdqyz
title: What the Calls view's Docs list shows for each held document
status: open
opened: 2026-12-02
lead: session_01Ug8CX8EkCAFrqStmn38YoP
program: content
---
# What the Calls view's Docs list shows for each held document

Goal: a decision on what a row and a group head in the Calls view's Docs tab show, so the list reads more like the Inquiries list: the responsible program by its mark, the change's size drawn rather than counted, and none of the facts the owner does not use when choosing what to review.

The owner raised it on 2026-12-02, comparing the Docs tab with the Inquiries view after the Inquiries list was reworked.

## Where things stand (2026-12-02, at `main`)

The tab is [`lib/alpineComponents/docs-held.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/docs-held.js). It groups the open documentation calls by folder. A group is one folder of one repo, and each folder has its staging branch, `claude/docs/<folder>`.

- **A group head shows** the folder path, the repo, the row count, the staging branch's pull request number, its checks once read, commits ahead and behind, its age and a 🌿 link.
- **A row shows** the document's name; flags (not on its folder branch, on two branches, links ahead of main, stale, no program); the peeves critic's last verdict as an icon, with ×N runs; the size as `−removed +added /words on main`, the last in gray; and how long ago the call was filed.
- **The pull request numbers.** Each number is the one open pull request of that folder's staging branch, so it belongs to the branch that holds the document and not to the document. On 2026-12-02, 23 such pull requests were open. 17 carry a PR guide, and six do not: #1700, #1609, #1572, #1571, #1570 and #1569. No rule says what a staging branch's guide holds.
- **The program.** It is discernible already. The tab reads each repo's `programs[].governs` to raise its "No program" flag, so the governing program can be shown as the Inquiries list shows it, by the program's mark.

## Questions

1. **Program mark.** Show each row's governing program by its icon, as the Inquiries rows do, and the "No program" flag as the empty mark. (A) Yes, on the row. (B) On the group head, when one program governs the whole folder, else on the row.
2. **The pull request number.**
   (A) Drop it from the head. The 🌿 link and the call's card reach the branch.
   (B) Keep a mark without the number, toned by the pull request's state.
   (C) Keep it as it is.
   The answer depends on question 3.
3. **What a staging branch's pull request is for.** It is a merge vehicle for many calls over days, not one reviewable change.
   (A) It carries no guide, and the calls are the review surface.
   (B) It carries a generated guide that lists its open calls.
   (C) Each session writes a guide, as for any pull request, which today's six exceptions show is not happening.
4. **Facts to remove from the row.** The critic's run count and the filing age. (A) Remove both, keeping both in the card. (B) Keep the age only when it passes a threshold, for example a week.
5. **Size drawn.** Replace `−a +b /n` with a small bar. (A) A bar whose length is the share of the document changed, split into removed and added. (B) Two bars, removed and added, on one scale across the list. (C) The numbers stay, but the gray `/n` goes into the tip.
6. **How the list groups.** Folder is the only grouping. Program, the branch's state or the size are other candidates, which is the general question of [list-grouping-crz1pn](list-grouping-crz1pn.md).

## Prior discussion

- The owner, in the [Content standing session](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP), 2026-12-02 about 18:24Z: "I wonder also if the calls view for docs at least should be a little more like the inquiries view. The list could show the program responsible for a doc if that is discernable. It has a fair amount of icon flair now in the list, maybe too much. It lists the pr number, and are those PRs specifically for the doc holding branch? I'm not sure those pr numbers are helpful ultimately. Does each of those prs have its own pr guide and such? I don't know if I've really thought about that in terms of doc holding. The critic run count likely doesn't neeed to be in the list. Nor the time held if that's what I'm seeing. If I see that we have the word count in gray I think we should instead show that more visually. I think we need an inquiry focused on the call view and specifically doc calls."

## Positions

- The lead, the [Content standing session](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP), 2026-12-02:
  1. (A). A row is one document, and its program is a property of the document.
  2. (A). The number names a vehicle the owner does not act on from the list.
  3. (B). A generated guide keeps the pull request readable without asking sessions to maintain it.
  4. (A).
  5. (A). The share of the document changed is the one size that says how much reading a call asks for.
  6. Defer to list-grouping-crz1pn.

## Related

- [docs-observability-egsie4](docs-observability-egsie4.md): closed; built the Docs tab this record reworks.
- [unclaimed-docs-i3r4dt](unclaimed-docs-i3r4dt.md): open; gives every governed document a program, which question 1 would show.
- [list-grouping-crz1pn](list-grouping-crz1pn.md): open; the general grouping question that question 6 defers to.
- [held-edits-on-doc-zlv2yt](held-edits-on-doc-zlv2yt.md): open; shows a document's held edits on the document itself, the other way a reader reaches them.

## Progress log

- 2026-12-02: Opened by the Content standing session at the owner's request, with the lead's position. Next: the owner answers questions 1 to 5, or the Content standing session briefs a worker to prototype the lead's position on a branch for the owner to look at.
- 2026-12-02: The Content standing session linked [held-edits-on-doc-zlv2yt](held-edits-on-doc-zlv2yt.md). Next: the owner answers questions 1 to 5, or the Content standing session briefs a worker to prototype the lead's position on a branch for the owner to look at.
