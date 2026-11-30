---
id: talk-pages-v7nh3z
title: Give programs, and later documents, a talk page
status: open
lead: session_01Ug8CX9xPk1ZyngCSXmxb2a
initiative: process-structures
opened: 2026-11-30
---
# Give programs, and later documents, a talk page

A talk page, in the Wikipedia sense, is a standing conversation kept beside the thing it is about: notes on its scope, its direction and its problems, open to the owner and to any model invited to read and answer. The question is what that is for a program page in the Web Tools app, and later for a document, and how a conversation of that kind gets engagement when no session is obliged to answer.

## Positions
- The owner, 2026-11-30 17:52Z, in the Testing standing session ([537f7a2a](https://claude.ai/code/session_01Ug8CX8pNWnUqVDjwo1PrRi)): a "talk page" for a program, maybe later for other documents, holding small notes on things such as the program's overall scope; the notes mechanism might store it; it must work for different kinds of pages, a Markdown document or a program page.
- Testing, 2026-11-30 17:53Z: the parts exist and only the display is missing. Notes are signed, dated, never edited and addressed to a subject; a program's charter notes are addressed to its README, so they already amount to its talk page. A "Talk" toggle on the program view and the document view would read notes by subject, and one path filter serves both.
- The owner, 2026-11-30 22:30Z, in the Sessions standing session: the program page's Notes panel prompts the question whether it is already a talk page in the making.
- Sessions, 2026-11-30 22:32Z: the panel reads web-tools-private `notes/notes.jsonl` and keeps the notes addressed to the charter or a section of it ([`program.js` `loadNotes`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/program.js)). What fills it is the run note each standing session leaves under the programs skill, so it is a run log, not a conversation. Missing for a talk page: posting a note or reply from the page (the panel is read-only and shows only a reply count), separating talk from run notes, and some way that talk gets read.
- The owner, 2026-11-30 22:42Z: no obligation to answer. More likely a manual process in which the owner invites a model to read the talk pages and comment, perhaps later a scheduled one. Standing conversation as an output is a new idea, to be explored creatively.

## Open questions
1. **Talk and log.** Do run notes leave the talk list (a `kind` on the note, or a different subject such as the program's session), or stay folded beneath it?
2. **Posting.** The owner writes a note or reply from the page. The store is one JSONL file on web-tools-private main; the page needs an append that survives a concurrent write.
3. **Invitation.** What the owner says to invite a model, and what that model does: a skill that visits talk pages with notes no one has answered since the last visit, reads each subject, and replies in place. The same skill could later run on a schedule.
4. **Voices.** Who may speak: the owner, the program's standing session, a review-panel seat asked for its view (peeves-critic, radical-editor), Gemini as a summarizer of a long thread. Each reply is signed, so the page can show who said what.
5. **Subjects beyond programs.** A document by its path, an inquiry, a page of the app. Where the Talk toggle sits on each.
6. **What talk becomes.** When a thread settles something, it becomes a charter edit, a task or an inquiry. Whether the page offers that step or only links to it.

## Decisions

## Landing

## Related
- [`skills/notes/SKILL.md`](https://github.com/mehrlander/web-tools/blob/main/skills/notes/SKILL.md): the notes format, locators and replies.
- [`lib/alpineComponents/program.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/program.js): the program view's Notes panel and tab.
- The Lists view's Note tab: every note, all subjects together.

## Progress log
- 2026-11-30: Opened by the Sessions standing session at the owner's request; Sessions leads. Next: sketch the talk tab and the invitation skill, and report options to the owner before building.
