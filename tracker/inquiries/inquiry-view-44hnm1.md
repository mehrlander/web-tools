---
id: inquiry-view-44hnm1
title: Show inquiry records in the Web Tools app
status: closed
closed: 2026-12-01
origin: session_01Ug8CX8pNWnUqVDjwo1PrRi
opened: 2026-12-01
lead: session_01Ug8CX9xPk1ZyngCSXmxb2a
program: sessions
initiative: process-structures
---
# Show inquiry records in the Web Tools app

Goal: a view in the Web Tools app that lists the inquiry records in `tracker/inquiries/` and shows each one's status, lead, program, open questions, landing pull requests and latest progress, so the owner can see what every inquiry is doing without opening its Markdown file.

An **inquiry** is a tracker record, a peer of tasks under `tracker/`: one question that several sessions hold positions on, with an optional lead session that gathers them and puts the decision to the owner. The records began on 2026-11-30 and have no view; the only code that reads them is a test of their format, [`node/test/tracker-inquiries.test.mjs`](https://github.com/mehrlander/web-tools/blob/main/node/test/tracker-inquiries.test.mjs). Their documentation is held for wording on [web-tools#1558](https://github.com/mehrlander/web-tools/pull/1558).

The [Sessions standing session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a) leads it, since it held the question in [docs-observability](docs-observability-egsie4.md). Its `origin` is the Testing standing session, where the owner asked for it; [Discovery](https://github.com/mehrlander/web-tools/blob/main/programs/discovery/README.md) set the lead.

## Questions

1. **Placement.** Is it a tab of an existing view (the Activity view's Docs tab, the Map, the tracker's board) or a view of its own?
2. **Content.** What does a row show, and what does the open record show? The front matter (`status`, `lead`, `program`, `origin`, `initiative`, `branch`) and the sections (Positions, Decisions, Landing, Related, Progress log) are the material.
3. **Grouping.** By initiative, by program, by lead, by status? The session survey page on [web-tools#1573](https://github.com/mehrlander/web-tools/pull/1573) already groups items `by=initiative`.
4. **Live state.** Which parts come from elsewhere at read time: a landing pull request's state, the lead session's last activity, the calls an inquiry's id tags?
5. **The name.** `pages/inquiry.html` and its `inquiry/1` envelope also carry the word. The owner ruled on 2026-12-01 that this does not block the view; the page's future is [its own inquiry](shortcut-steps-6mfhvn.md).

## Prior discussion

In the [Sessions standing session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a), 2026-11-30:
- 16:15Z, the owner: "I'm not yet clear how we are showing inquiries in the web tools app, if we have set up a view for them." The session answered that no view exists, sent a walkthrough of one record in the document renderer, and recorded the missing view as an open question in [docs-observability](docs-observability-egsie4.md), together with the name collision.
- 18:03Z and 18:31Z, the owner asked again whether an inquiry view exists. The session answered at 18:12Z that none does and no session had worked on it.

## Positions

- The owner, in the Testing standing session, 2026-12-01: create the view. Inquiries already exist, so whether they can be shown is settled; the question is how.

## Decisions

- Owner, 2026-12-01: open this inquiry; the `inquiry.html` name is not a blocker.

## Landing

- [web-tools#1616](https://github.com/mehrlander/web-tools/pull/1616): the Inquiries view, `?view=inquiries`, built to the lead's answers; a header stop beside Calls. Merged 2026-12-01 05:38Z.

## Related

- [docs-observability](docs-observability-egsie4.md): held this question until now.
- [form-alignment](form-alignment-4enf7q.md) and [shortcut-steps](shortcut-steps-6mfhvn.md): the other use of the word.
- [topics-view](topics-view-b7jhda.md): a view of session topics, which may link topics to inquiries.
- [inquiry-branch](inquiry-branch-f1qjbx.md): defines the `branch:` field the view shows.
- [closing-link](closing-link-ygrtsa.md): another place a session sent a walkthrough to show a record.
- [list-grouping-crz1pn](list-grouping-crz1pn.md): open; asks for a shared grouping control, starting from this view's pill rows and status grouping.

## Progress log

- 2026-12-01: Drafted by the Testing standing session at the owner's request. Next: Discovery revises it, sets `lead:` and `program:`, and tells the lead.
- 2026-12-01: Discovery set `lead:` to the Sessions standing session, `program: sessions` and `initiative: process-structures`, and told the lead. Next: the lead takes up the questions.
- 2026-12-01: A Sessions worker built the view on [web-tools#1616](https://github.com/mehrlander/web-tools/pull/1616), which reads the files only. Next: the lead files the live-state follow-up (landing PR state, lead activity) and the APP.md Navigation wording for the owner's sign-off.
- 2026-12-01: Tending pass by a [Sessions worker](https://claude.ai/code/session_01Ug8CX83Yjr2ry2YtzzntLj), checked against GitHub at `main` `3615e517`: web-tools#1616's state corrected (merged); the topics-view link now points at `main`, where web-tools#1599 put it; inquiry-branch added to Related. The Goal reads as met by web-tools#1616, in this pass's reading. Next: the lead files the live-state follow-up, or the owner closes this record and the follow-up becomes a task.
- 2026-12-01: Closed by the Sessions standing session on the owner's approval of [⚖️ the six closes](https://mehrlander.github.io/web-tools/pages/session.html#id=5dd73bf0&user-call=inquiry-closes): its goal met by web-tools#1616; live state (a landing PR's state, the lead's last activity) is proposed to the owner as a tracker task.
- 2026-12-02: Tending by a helper of the Sessions standing session: added [closing-link](closing-link-ygrtsa.md) to Related, returning its link. Next: none; the record is closed.
- 2026-12-02: The Content standing session linked [list-grouping-crz1pn](list-grouping-crz1pn.md). Next: none here; this record is closed.
