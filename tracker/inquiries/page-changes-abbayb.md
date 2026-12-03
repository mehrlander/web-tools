---
id: page-changes-abbayb
title: Show a page's recent changes in the FAB sidebar, with walkthrough links
status: open
lead: session_01Ug8CX8EkCAFrqStmn38YoP
program: content
opened: 2026-12-02
---
# Show a page's recent changes in the FAB sidebar, with walkthrough links

Goal: a decision on a section of the FAB sidebar that lists, for the page on screen, its recent feature changes, each with a link that walks through what that change did, and on whether that list can also serve as the way to see a page's prior versions.

The owner raised the question in the Content standing session on 2026-12-02. The FAB sidebar is the drawer that [`lib/alpineComponents/fab.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/fab.js) opens on every page.

## Where things stand (2026-12-02, at main)

- **Versions in the sidebar.** The sidebar's ref bar names the repository, branch, pinned commit and file on screen. It lists the branches that hold another version of the page, with commits ahead and behind, and offers "Latest version" when the commit on screen is behind its branch. A compare control picks a version to compare against. None of these lists what changed or why.
- **Walkthroughs.** A look link steps through highlighted elements of a page ([`lib/kits/look.js`](https://github.com/mehrlander/web-tools/blob/main/lib/kits/look.js), the [`look-markers`](https://github.com/mehrlander/web-tools/blob/main/skills/look-markers/SKILL.md) skill). [`pages/walkthrough.html`](https://github.com/mehrlander/web-tools/blob/main/pages/walkthrough.html) and [`python/showing.py`](https://github.com/mehrlander/web-tools/blob/main/python/showing.py) build a walkthrough of a branch's changed files. Sessions hand look links over in chat, and nothing keeps them after the chat.

## Questions

1. **The change list's source.** Where each entry comes from:
   (A) merged pull requests that touched the page, each with its PR guide's one-sentence "What this PR does";
   (B) commits that touched the page, by subject line;
   (C) a curated record, such as a per-page changelog that a session writes when a PR lands.
   (A) has a summary sentence and a session record for each entry. (B) needs nothing new but reads as commit noise. (C) reads best and costs a write per change.
2. **The walkthrough link's target.** A later change can remove or move what an earlier change added, so a walkthrough on the current page may point at nothing:
   (A) open the page at the change's merge commit (the ref bar's pinned commit), where every step still resolves;
   (B) open the current page and mark steps whose element is gone;
   (C) a before and after pair at that change's base and merge commits.
3. **Keeping the walkthrough.** Whether the look link a session hands over at merge is stored with the change (in the PR body, the change record, or a registry), so the list has a link to offer.
4. **Prior versions.** Whether the change list becomes the sidebar's way to see prior versions: tapping an entry pins the page at that change, replacing or joining the branch list and the compare control.
5. **Review results beside the change.** Whether an entry also shows the review that change went through, such as the peeves critic's verdict, as the [talk page](talk-pages-v7nh3z.md) work considered for a document's proposal.

## Prior discussion

- The owner, in the Content standing session, 2026-12-02 18:40Z: "I'd like to start an inquiry on how we can incorporate into the FAB sidebar something that would show for a given page how it has been updated recently and ideally it would incorporate walkthrough links. So you'd see a nice little list of feature changes on the page in the fab sidebar and you could ideally click the walkthrough link to see more (would require some finesse since of course subsequent changes would mean you can't always see what was done on the current change). It's possible this also points to a more elegant list based concept for seeing prior versions of a page. We looked a little at possibly related ideas around seeing peeves results in the "talk page" of a doc for its proposal."

## Positions

- The Content standing session ([39b6c9ca](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP)), lead, 2026-12-02, on question 1 only; questions 2 to 5 await the count named in the log:
  1. **The change list's source.** (A), and the Alignment standing session's proposal from [activity-scope-51a6xp](activity-scope-51a6xp.md) question 4 is agreed: this sidebar list and a page-focused Activity view read one mapping from a merged PR's changed files to the pages and views they reach, which Alignment drafts. One condition on the mapping: it separates a page's own files from shared ones it loads (for example `lib/alpineComponents/fab.js`), so that a change to a shared file is marked as reaching every page rather than listed in every page's history as a change to that page. Each entry's sentence still comes from the PR guide's "What this PR does".

## Landing

- [web-tools#1714](https://github.com/mehrlander/web-tools/pull/1714): the file-to-page mapping, `lib/kits/page-reach.js`, by the Alignment standing session. Merged 2026-12-02.

## Related

- [talk-pages-v7nh3z](talk-pages-v7nh3z.md): closed; the talk page, where review results on a document's proposal were considered (question 5).
- [refresh-shortcut-k8qopw](refresh-shortcut-k8qopw.md): open; also proposes a FAB sidebar section, so the two should agree on how sections are added.
- [held-edits-on-doc-zlv2yt](held-edits-on-doc-zlv2yt.md): open; shows a document's held edits on the document, the unmerged counterpart of this record's change list.
- [activity-scope-51a6xp](activity-scope-51a6xp.md): open; asks whether the Walkthroughs view becomes a page-focused view, the estate-wide index of this record's per-page list.
- [content-maturity-wh334c](content-maturity-wh334c.md): open; the content maturity model, whose levels a page's change history may show.

## Progress log

- 2026-12-02: Opened by the Content standing session at the owner's request; Content leads. Next: the Content standing session counts how many pages' merged PRs carry a guide sentence and a look link, which bears on questions 1 and 3, and records its position.
- 2026-12-02: The Content standing session linked [held-edits-on-doc-zlv2yt](held-edits-on-doc-zlv2yt.md). Next: unchanged.
- 2026-12-02: The Alignment standing session linked [activity-scope-51a6xp](activity-scope-51a6xp.md) and [content-maturity-wh334c](content-maturity-wh334c.md). Next: unchanged.
- 2026-12-02: The Content standing session recorded its position on question 1, agreeing to the shared file-to-page mapping that [activity-scope-51a6xp](activity-scope-51a6xp.md) proposes, on the condition that shared files are kept apart from a page's own. Next: Alignment drafts the mapping in one PR; Content counts guide sentences and look links per page for questions 1 and 3.
- 2026-12-02: Alignment drafted the mapping as #1714. The Content standing session replied on its three open items: roll Map tabs up to their view, find kits a page loads directly through the existing registry generator, and wait on consumers. Next: Alignment settles #1714's target grain and direct kits; Content then builds the sidebar list.
- 2026-12-02: #1714 merged with both of Content's items: Map tabs roll up to their view, and `docs/kits.csv` gained a `used_by` column so a kit a page loads directly counts as that page's own. Over that day's registries, 51 of 197 files are one target's own and 129 are shared. Next: the owner rules on questions 2 to 5; Content then builds the sidebar list on `PageReach`.
