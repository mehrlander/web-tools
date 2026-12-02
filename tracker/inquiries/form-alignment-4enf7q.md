---
id: form-alignment-4enf7q
title: Align the kinds of form in docs/forms/README.md
status: closed
lead: session_01Ug8CX9xPk1ZyngCSXmxb2a
initiative: clarify-terminology
program: sessions
opened: 2026-11-30
closed: 2026-12-02
---
# Align the kinds of form in docs/forms/README.md

[`docs/forms/README.md`](https://github.com/mehrlander/web-tools/blob/main/docs/forms/README.md) classifies the estate's forms by the kind of answer each collects. Its row for the answer kind "questionnaire" points to the Inquiry page, [`pages/inquiry.html`](https://github.com/mehrlander/web-tools/blob/main/pages/inquiry.html), which renders an `inquiry/1` envelope. The same word "inquiry" also names a tracker record (this folder), a field in the user-call tree, and a glossary term in its plain sense. The question is how the kinds of form are named and split so that each name means one thing.

## Positions
- [web-tools#1580](https://github.com/mehrlander/web-tools/pull/1580), on `claude/docs/docs.forms`: splits forms into display forms and call forms. Held for wording under the call `a9612d47-docs-forms`; open, not merged.
- The [Sessions standing session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a), 2026-11-30 16:21Z: rename the `inquiry/1` envelope to `questionnaire/1` and `pages/inquiry.html` to `questionnaire.html`, since the forms README already names that answer kind "questionnaire". "Inquiry" would then keep the tracker sense, the user-call tree's `inquiry` field and the glossary's plain sense.
- The Sessions standing session, 2026-11-30 16:52Z, after reading `pages/inquiry.html`: the page was built to launch Apple Shortcuts links (its comments: "This page exists to launch such links"; pasted screenshots are "the reason this belongs in a browser rather than in a shortcut"). Its one feature no other call form has is a step list: an action to run, an expected result, and an observed answer with a screenshot. Proposed: fold that into user calls as a steps kind and retire `inquiry/1` and `pages/inquiry.html`; the alternatives are a rename to a Shortcuts run sheet, or retiring it outright.
- The owner, 2026-11-30 17:18Z, in the Sessions standing session: the owner seldom answers a call through its form and prefers to answer the session directly, though a form anchors a comment to a specific target. With documentation staged by folder and mixing several sessions' proposals, approving in the app becomes more attractive, at the level of the whole proposal: comment by section, approve by documentation branch, replacing today's approval by section. Any form that takes a comment should take an attached image or file, as a chat box does, through one standard input component; with that, `pages/inquiry.html` loses its reason to exist. The Shortcuts test page sits nearer an errand than a decision: it asks for content (a screenshot) more than a ruling. Today its answers, screenshots included as data URLs, are saved as one JSON file per submission at the payload's `reply_to`.

## Decisions
- Call `a9612d47-docs-forms` closed 2026-12-02 06:50Z, replaced by [⚖️ 04ad1bc1-docs-forms](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/04ad1bc1-docs-forms.json), open.

## Landing
- [web-tools#1580](https://github.com/mehrlander/web-tools/pull/1580): `docs/forms/README.md`, display forms and call forms, with the questionnaire row replaced by an observation row. Open draft, read 2026-12-02.
- [web-tools#1618](https://github.com/mehrlander/web-tools/pull/1618): renames `pages/inquiry.html` to `pages/shortcut-errand.html` and deletes the `inquiry/1` profile schema. Open draft, read 2026-12-02.

## Related
- [glossary](glossary-4xug5z.md): the glossary's entry for "inquiry".
- [docs-observability](docs-observability-egsie4.md): records the same name collision as an open question.
- [`docs/envelopes/schemas/profiles/inquiry-v1.schema.json`](https://github.com/mehrlander/web-tools/blob/main/docs/envelopes/schemas/profiles/inquiry-v1.schema.json): its description cites `docs/envelopes/inquiry.md`, which does not exist on `main`.
- One stored `inquiry/1` payload exists: web-tools-private `inquiries/get-filecontext.json`, dated 2026-08-23, a five-step Shortcuts bisect with no recorded answers, as the Sessions standing session reports.
- [shortcut-steps](shortcut-steps-6mfhvn.md): decides the future of `pages/inquiry.html`; [web-tools#1618](https://github.com/mehrlander/web-tools/pull/1618), open draft, renames it `pages/shortcut-errand.html` and deletes the `inquiry/1` profile schema.

## Progress log
- 2026-11-30: Opened by a Sessions worker at the Sessions standing session's request. The owner said at 16:44Z, as that session reports, that alignment inquiries may be a recurring theme (forms, documentation, the glossary).
- 2026-12-01: Tending pass by a [Sessions worker](https://claude.ai/code/session_01Ug8CX83Yjr2ry2YtzzntLj), checked against GitHub at `main` `3615e517`: added shortcut-steps to Related. web-tools#1580 is still an open draft. Once web-tools#1618 merges, the `inquiry/1` half of this question is answered by shortcut-steps, and the questionnaire row in `docs/forms/README.md` is what remains. Next: the lead reconciles this record with shortcut-steps after web-tools#1618 merges; the owner rules on call `a9612d47-docs-forms`.
- 2026-12-02: A helper of the Sessions standing session checked both halves against GitHub. The `inquiry/1` half is decided in [shortcut-steps](shortcut-steps-6mfhvn.md), whose worker built the replacement in web-tools#1618. The naming half is in call `04ad1bc1-docs-forms`: its sixth edit replaces the questionnaire row with an observation row, so no row of `docs/forms/README.md` uses "questionnaire" or "inquiry". With both landed, "inquiry" keeps only the tracker sense, the user-call field and the glossary's plain sense, which was this record's question. Closed as overtaken: no work remains here that is not held by shortcut-steps (web-tools#1618 and its four calls) or by `04ad1bc1-docs-forms` (web-tools#1580). Next: none on this record; the owner answers those calls.
