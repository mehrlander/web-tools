---
id: shortcut-steps-6mfhvn
title: Decide what replaces the inquiry page's step list and screenshots
status: closed
origin: session_01Ug8CX8pNWnUqVDjwo1PrRi
opened: 2026-12-01
closed: 2026-12-02
lead: session_01Ug8CX9xPk1ZyngCSXmxb2a
program: sessions
initiative: process-structures
---
# Decide what replaces the inquiry page's step list and screenshots

Goal: a decision on [`pages/inquiry.html`](https://github.com/mehrlander/web-tools/blob/main/pages/inquiry.html) and its `inquiry/1` envelope: retire them, rename them, or fold what they do into an existing mechanism, and if folded, where.

The page was built to test Apple Shortcuts: its comments say it "exists to launch such links". It shows a list of steps, each an action to run, an expected result, and a box for the observed answer with a pasted screenshot. Each submission is saved as one JSON file at the payload's `reply_to`, with screenshots inside as data URLs. One payload is stored: web-tools-private `inquiries/get-filecontext.json`, dated 2026-08-23, a five-step bisect with no recorded answers. The schema cites `docs/envelopes/inquiry.md`, which does not exist on `main`.

The [Sessions standing session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a) leads it, since it leads [form-alignment](form-alignment-4enf7q.md), where the page's future was first raised. Its `origin` is the Testing standing session, where the owner asked for it; [Discovery](https://github.com/mehrlander/web-tools/blob/main/programs/discovery/README.md) set the lead.

## Questions

1. **Call or errand.** First, what the errand process is today: who files an errand, who takes it, what it can ask of the person, and where the result goes. The page asks the owner for content (an observation, a screenshot), not a ruling. An [errand](https://github.com/mehrlander/web-tools/blob/main/docs/manifest.md#errands-errandsrequests--errandsresults) is "work a session needs this browser, or the person using it, to do", and a `computer-use` errand already has the person paste a report onto it. Is a step list with screenshots an errand, a kind of user call, or neither?
2. **Attachments.** The Docs tab worker's approval-by-branch proposal (Sessions standing session, 2026-11-30 17:28Z) gives every comment text plus attached images or files through one shared input component, which "would also replace the inquiry page's screenshot field", stored in an assets folder keyed by call id. Does that component cover screenshots for errands too?
3. **Sequence.** Does a sequential, orchestrated run (do step 1, report, then step 2) need support of its own, or is a list of steps in one errand enough?
4. **The Shortcuts pages.** `pages/shortcut-run.html`, `shortcut-log.html`, `shortcut-edit.html` and `shortcuts.html` exist. Does one of them already do part of this? Discovery read their header comments on 2026-12-01: `shortcut-run.html` only redirects a `shortcuts://` link to the log; [`shortcut-log.html`](https://github.com/mehrlander/web-tools/blob/main/pages/shortcut-log.html) shows what the phone reported for each run, read by the session from git and by the person on the page; `shortcut-edit.html` shows a proposed hand edit where it goes in a shortcut; `shortcuts.html` lists the maintained workflows. None of the four files contains the word "screenshot" or "step". The log is the nearest in purpose: it already shows a run's result, as the shortcut reported it.
5. **Retirement.** What a retirement removes: the page, the envelope schema, the stored payload, the forms README's questionnaire row, and the references in generated catalogs.

## Prior discussion

In the [Sessions standing session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a), 2026-11-30, recorded on [form-alignment](form-alignment-4enf7q.md):
- 16:21Z, the session found four senses of "inquiry" and proposed renaming the envelope `questionnaire/1`, the answer kind the [forms README](https://github.com/mehrlander/web-tools/blob/main/docs/forms/README.md) already gives it. The owner has since rejected that name (Positions).
- 16:52Z, after reading the page, it proposed folding the step list into user calls as a steps kind and retiring `inquiry/1` and the page.
- 17:18Z, the owner: "it seems closely connected to the concept of an errand almost… the ideal way for testing an apple shortcut and providing feedback is a little different maybe from what we do generally. Providing a screenshot is an interesting thing." The session answered that a form asking for content sits nearer an errand than a call.

## Positions

- The owner, in the Testing standing session, 2026-12-01: the page was not doing much; it is essentially a sequential, orchestrated errand for Shortcuts that takes screenshots. Rename it or, quite possibly, drop it; consider building screenshot support into errands.
- The owner, in the Testing standing session, 2026-12-01: "questionnaire" was not a good name at all for what the page gave, and the discussion went further than the rename. The premise of the page is in question: likely retire it and carry any functionality still needed some other way, possibly through the errands process, which first needs a clear statement of what it is.
- The lead (Sessions standing session), 2026-12-01, from [docs/manifest.md's Errands section](https://github.com/mehrlander/web-tools/blob/main/docs/manifest.md#errands-errandsrequests--errandsresults): today a session files `errands/requests/<id>.json` on web-tools-private's `background` branch and hands the person `?view=stage&errand=<id>`; the person acts at the Stage, and the result lands at `errands/results/<id>.json` with `answered`, `message`, `verdict` and `data`. (1) The step list is an errand, not a call: it asks for observations, and a call asks for a ruling. (2) Screenshots belong in the errand result, through the same attachment input the approval-by-branch proposal gives calls. (3) A `steps` list on one errand, each step with an expected result, an observed field and an optional screenshot, covers the sequence; the `device-link` method already takes a `steps=` list, so no separate orchestration is needed until a run must branch on an answer. (4) A Shortcuts errand's result can link the run in `shortcut-log.html`, which already shows what the phone reported. (5) Retire the page, the envelope schema, the stored payload, the forms README row and the catalog references now, since the one payload has gone unanswered since 2026-08-23, and build errand steps with screenshots when a Shortcuts test first needs them.

## Decisions

- Owner, 2026-12-01: open this inquiry; it does not block the [inquiry view](inquiry-view-44hnm1.md).
- Owner, 2026-12-01: rename the page and make it the form for an errand (recorded under Landing). This settles questions 1 to 3: the step list is an errand, run by the `step-form` method, with screenshots as files in the errand's output; and question 5: the `inquiry/1` envelope, its schema and the stored payload are retired.

## Landing

- 2026-12-01: The owner chose to rename the page and make it the form for an errand. [web-tools#1618](https://github.com/mehrlander/web-tools/pull/1618) adds the `step-form` run method (`docs/run-methods.csv`, `lib/kits/errands.js`) and renames `pages/inquiry.html` to `pages/shortcut-errand.html`, which reads `errands/requests/<id>.json` from web-tools-private's `background` branch and writes `errands/results/<id>.json`, with screenshots as image files under `errands/output/<id>/`. The Stage's errand card links the form. The `inquiry/1` profile schema is deleted. The stored payload became the errand `steps-2026-08-23-get-filecontext` on `background`, and `inquiries/` left web-tools-private's main. Merged 2026-12-02 (`31bb2047`), after the base was merged in and the suite passed in CI. The demo errand opens from [`?view=stage&errand=steps-2026-12-01-demo`](https://mehrlander.github.io/web-tools/app/?view=stage&errand=steps-2026-12-01-demo).
- Documentation for the rename, each waiting on the owner: [`b0cf0b21-envelopes-surface-inquiry`](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/b0cf0b21-envelopes-surface-inquiry.json) and [`b0cf0b21-envelopes-approval-inquiry`](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/b0cf0b21-envelopes-approval-inquiry.json) on `claude/docs/docs.envelopes`, open; the forms README call was folded into [`04ad1bc1-docs-forms`](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/04ad1bc1-docs-forms.json) on web-tools#1580, open; web-tools-private's README row was accepted and merged in web-tools-private#252 on 2026-12-01.

## Related

- [form-alignment](form-alignment-4enf7q.md): naming the kinds of form; its positions above.
- [inquiry-view](inquiry-view-44hnm1.md): the view of inquiry records.

## Progress log

- 2026-12-01: Drafted by the Testing standing session at the owner's request. Next: Discovery revises it, sets `lead:` and `program:`, and tells the lead.
- 2026-12-01: Discovery set `lead:` to the Sessions standing session, `program: sessions` and `initiative: process-structures`, read the four Shortcuts pages' header comments for question 4, and told the lead. Next: the lead takes up the questions.
- 2026-12-01: The Testing standing session added the owner's rejection of the questionnaire name to Positions.
- 2026-12-01: The Testing standing session restated the owner's position (the page's premise is in question, retirement likely) and added to question 1 a statement of what the errand process is today. Next: the lead takes up the questions; no work on them had started as of 04:40Z.
- 2026-12-01: The lead stated its position on all five questions. Next: the owner chooses between retiring the page now and retiring it once errands carry steps and screenshots.
- 2026-12-01: A worker for the lead built the step-form errand and its form page in web-tools#1618, filed the demo errand and the converted Get-FileContext errand on `background`, and filed four documentation user calls for the wording in `docs/forms/README.md`, `docs/envelopes/surface.md`, `docs/envelopes/approval.md` and web-tools-private's `README.md`. Next: the owner tries the demo errand on the phone and answers the calls; `docs/manifest.md` gains a `step-form` entry once the owner names which of the three branches holding it to keep.
- 2026-12-02: A worker for the lead ([session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a)) merged `main` into web-tools#1618 (335 commits behind; only generated files conflicted, regenerated by `npm run artifacts:refresh`), ran `npm test` (one timing failure under load in `estate-open-branches.test.mjs`, which passed twice alone), and merged it once CI passed. Closed: the owner's choice answers the question the Goal names, folding the page into errands as the `step-form` method, and it is on `main`. What remains is documentation wording, held in the three open user calls above, and a `step-form` entry in `docs/manifest.md`'s Errands section once the owner settles which branch's text of that file to keep. Next: none on this record; the owner answers the calls.
