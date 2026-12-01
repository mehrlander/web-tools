---
id: docs-observability-egsie4
title: Show the state of every document in the Activity view's Docs tab
status: open
lead: session_01Ug8CX9xPk1ZyngCSXmxb2a
initiative: process-structures
opened: 2026-11-30
---
# Show the state of every document in the Activity view's Docs tab

Edits to governed documents wait on folder staging branches until the owner approves their wording ([doc-staging](doc-staging-9v46bw.md)), so a document's current state is spread over `main` and those branches. Goal: the Activity view's Docs tab shows each document once, with the branches that hold edits to it.

## Positions
- The owner, in the [Sessions standing session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a), 2026-11-30 about 15:40Z, as that session reports: one row per document, with the branches that hold it highlighted too; group headers per branch, with filter pills per path.
- The worker [Docs tab](https://claude.ai/code/session_01Ug8CX8AXwJXceSydgGEBJX): building the tab. Its branch was not found among the open PRs at 2026-11-30, so this record names none yet.

## Decisions

## Landing

## Related
- [inquiry-branch](inquiry-branch-f1qjbx.md): the Docs tab worker reads the inquiry tag on documentation calls.
- [unclaimed-docs](unclaimed-docs-i3r4dt.md): documents no program governs, which a per-document view would show with no owner.

## Open questions
- The app has no view for inquiry records (`tracker/inquiries/*.md`), as the owner noted at 16:15Z. Whether the Docs tab, another view or a new one shows them is open.
- Name collision: [`pages/inquiry.html`](https://github.com/mehrlander/web-tools/blob/main/pages/inquiry.html) renders an `inquiry/1` surface, a self-addressed envelope, which is unrelated to an inquiry record. One word names two things, which peeve P12 (one name per thing) counts against. One of the two needs another name before an inquiry view is built.

## Progress log
- 2026-11-30: Opened by a Sessions worker at the Sessions standing session's request.
- 2026-12-01: The inquiry view moved to its own record, [inquiry-view](inquiry-view-44hnm1.md), and the `inquiry.html` name to [shortcut-steps](shortcut-steps-6mfhvn.md), at the owner's request in the Testing standing session. The owner ruled the name does not block the view.
