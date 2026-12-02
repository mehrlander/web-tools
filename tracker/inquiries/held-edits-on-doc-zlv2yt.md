---
id: held-edits-on-doc-zlv2yt
title: Show a document's held edits on the document itself in the app
status: open
lead: session_01Ug8CX8EkCAFrqStmn38YoP
program: content
opened: 2026-12-02
---
# Show a document's held edits on the document itself in the app

Goal: a document opened in the Web Tools app shows, on its own text, the edits that a documentation staging branch holds for it, built from the variants machinery where that fits, with a decision on how a reader moves from a held edit to its user call.

The owner raised the question in the Content standing session on 2026-12-02. A held edit is an edit to a document that sits on a documentation staging branch, such as `claude/docs/docs`, waiting on the owner's documentation call ([doc-staging-9v46bw](doc-staging-9v46bw.md) set up the branches). Today a reader finds held edits from the Calls view's Docs list or the session page, not from the document.

## Where things stand (2026-12-02, at main)

- **Variants on the reading.** [`lib/kits/md-variants.js`](https://github.com/mehrlander/web-tools/blob/main/lib/kits/md-variants.js) puts a margin marker beside each paragraph of a markdown document that the shared Text collection (mehrlander/home, `projects/text/`) holds a variant of. A tap opens the variant in place, through [`lib/kits/md-diff.js`](https://github.com/mehrlander/web-tools/blob/main/lib/kits/md-diff.js)'s swipeable change containers. The viewer runs it on every markdown reading since 2026-10-31 ([`lib/alpineComponents/viewer.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/viewer.js)), and the FAB's Text tab holds the switch and a "Retained variants" list.
- **Variants in use.** The owner's word is that variants have "not really" been used much. The collection is keyed on a paragraph's exact source text, so a variant stops matching once its paragraph changes.
- **Other change views.** The viewer's history mode ([`lib/kits/md-history.js`](https://github.com/mehrlander/web-tools/blob/main/lib/kits/md-history.js)) shows the commits that touched the file on its ref with md-diff. The FAB sidebar's ref bar lists branches holding another version of the page and can compare against one.

## Questions

1. **The source of held edits.** How the viewer learns that a document has held edits:
   (A) the documentation calls, each naming `file` as `owner/repo@branch:path` and its `base`;
   (B) the staging branches themselves, by comparing the document on each against main;
   (C) the docs-held index the Calls view's Docs list reads ([`lib/alpineComponents/docs-held.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/docs-held.js)).
2. **Reuse of variants.** Whether a held edit becomes one more kind of variant in md-variants, marked in the same margin and opened through md-diff, or a separate layer. A held edit is a block pair like a variant, but it is keyed on a branch, not on the paragraph's text.
3. **The reader's actions.** What a reader can do from a held edit on the document: open its user call on the session page, answer the call in place, or only see it.
4. **The default.** Whether held edits show on every reading, as variants do, or behind a control, and how the document says it has held edits when none of them is on screen.
5. **The variants' future.** Whether this work keeps, reshapes or retires the variants marker, given its little use.

## Prior discussion

- The owner, in the Content standing session, 2026-12-02 18:42Z: "Another topic and this may be its own inquiry or included with others but it's the idea that when you look at a doc in the app and it has pending holding branch changes that would be visible on the doc. We might have moved toward some ideas that way for variants concepts which we have not really made much use of. So maybe it would start from what has been done with variants and be tailored from there. I expect it to take some focus so I think it deserves an inquiry (but we'd want to look at inquiry alignment in creating it)."

## Related

- [calls-docs-list-2cdqyz](calls-docs-list-2cdqyz.md): open; the Calls view's list of held documents, the other way a reader reaches a held edit (question 1, option C).
- [page-changes-abbayb](page-changes-abbayb.md): open; a page's recent and prior versions in the FAB sidebar, the merged counterpart of a held edit.
- [doc-staging-9v46bw](doc-staging-9v46bw.md): closed; set up the staging branches that hold the edits.

## Progress log

- 2026-12-02: Opened by the Content standing session at the owner's request; Content leads. Alignment checked with `inquiry_check.py related`: no open record contains this question. It overlaps calls-docs-list-2cdqyz and page-changes-abbayb, which are linked both ways. Next: the Content standing session counts the variants retained against documents in this repository and the held edits on staging branches today, and records its position on questions 1 and 2.
