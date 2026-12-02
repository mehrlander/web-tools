---
id: inquiry-branch-f1qjbx
title: Dedicate a branch to each inquiry
status: closed
closed: 2026-12-02
lead: session_01Ug8CX9xPk1ZyngCSXmxb2a
initiative: process-structures
program: sessions
opened: 2026-11-30
---
# Dedicate a branch to each inquiry

Goal: a stated rule for how a branch corresponds to an inquiry, and a way for a tool to find the correspondence without reading branch names.

No document says what a branch may hold. The nearest guidance is [h:align](https://github.com/mehrlander/web-tools/blob/main/docs/house-policies.md#align-on-sight--halign), which asks for a fix when a conflict is noticed and says nothing about where the fix goes. The inquiry records on main each land across several branches: [program-processes](program-processes-xs5vkz.md) lists seven PRs over four programs. The question is how a branch corresponds to an inquiry, and how a tool finds the correspondence.

## Positions
- The owner, in the [Sessions standing session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a), 2026-11-30 15:45Z: use branches more intentionally, to align with the other structures; fixing what is found stays a priority. At 15:55Z: "the concept of an inquiry branch", a branch dedicated to an inquiry.
- The Sessions standing session, 15:56Z: one to one cannot hold, since folder staging puts an inquiry's documentation on one branch per folder. Proposed: a branch serves at most one inquiry. An inquiry names its dedicated branch in a `branch:` frontmatter field, which designates an existing branch without renaming it. Documentation calls carry the inquiry's id, so a tool joins a call to its inquiry without reading branch names. A fix found on sight takes its own branch, or rides the current branch when it touches the same files.

## Decisions
- Owner, 2026-11-30 15:57Z: open this inquiry and try it on the existing records ("a way to use the new system and dogfood it").

## Landing
Read 2026-12-02 08:55Z.
- [web-tools#1639](https://github.com/mehrlander/web-tools/pull/1639): the inquiries skill, with the `branch` key ("one branch holds all the remaining work") and the Tend check for a stale `branch:`. Merged 2026-12-01.
- [web-tools#1656](https://github.com/mehrlander/web-tools/pull/1656): the Inquiries view's "call waiting" badge, which joins a record to its user calls through the call links the record already holds. Merged 2026-12-02.

## Related
- [doc-staging](doc-staging-9v46bw.md): folder staging, the reason one to one fails.
- [docs/TRACKER.md](https://github.com/mehrlander/web-tools/blob/main/docs/TRACKER.md): a task's `session:` field already names its owning branch.
- The Docs tab worker ([session](https://claude.ai/code/session_01Ug8CX8AXwJXceSydgGEBJX)): a reader of the inquiry tag on calls.
- [inquiry-view](inquiry-view-44hnm1.md): the Inquiries view, which reads `branch:` among the front matter.
- [inquiry-process](inquiry-process-0pwst1.md): the inquiry process from opening to close, of which a dedicated branch is one part.

## Progress log
- 2026-11-30: Opened by the Sessions standing session at the owner's request. Next: add `branch:` to the existing records where one branch fits, report which records fit and which do not, then draft the field and the call tag as documentation calls.
- 2026-11-30: Tried the field on the eleven other records, reading each record's open PRs on GitHub at `main` [`a0e2a2d7`](https://github.com/mehrlander/web-tools/commit/a0e2a2d7). The test `tracker-inquiries.test.mjs` accepts an unknown frontmatter key, so it was not changed. Two records fit:
  - [glossary](glossary-4xug5z.md): `branch: claude/docs-glossary`. The one open branch, web-tools#1526, holds everything left: the glossary README and the Alignment row it needs.
  - [working-mandate](working-mandate-dc3kp8.md): `branch: claude/docs/skills.default`, web-tools#1576, which now holds the section after web-tools#1562 closed as emptied. Two cautions. The branch is a folder staging branch, so it stops serving one inquiry when another edit to `skills/default/` lands on it. And web-tools#1563 remains open on `claude/working-mandate-compact`, with a base branch whose PR is closed, so its edits need rebasing onto the folder branch.

  Nine records do not fit:
  - [doc-staging](doc-staging-9v46bw.md): code on two branches (`claude/doc-route`, web-tools#1564; `claude/held-docs-paths`, web-tools#1559) and documents on many folder branches.
  - [program-processes](program-processes-xs5vkz.md): one folder branch per program, four programs.
  - [caption-turn-links](caption-turn-links-f3li7v.md): the code merged over five PRs; the remaining edit to `docs/CONVERSATION.md` sits on `claude/docs/docs` (web-tools#1572), a folder branch that holds other inquiries' edits to the same file.
  - [session-survey](session-survey-i2lak7.md): the form on `claude/sessions-survey` (web-tools#1554), the page on `claude/survey-page` (web-tools#1573), and the trial's data in web-tools-private#246.
  - [probe-lifecycle](probe-lifecycle-w5ty1b.md): three repositories (web-tools#1468, web-tools-private#226, home#1012). `claude/probe-lifecycle` carries only the web-tools part.
  - [workspace-families](workspace-families-bcoers.md): the web-tools PRs merged; the open work, web-tools-private#247, is in another repository, and the field names no repository.
  - [harness-realignment](harness-realignment-p9qrku.md): the goal is met by a merged PR; what remains is closing web-tools#1538 and web-tools-private#241, not carrying work.
  - [sharded-records](sharded-records-yhyiwg.md): every PR merged; the remaining step is a check on 2026-12-07.
  - [test-selection](test-selection-70dgil.md): `codex/test-cost-and-selection` exists, but the owner has not said which session holds the task, so naming its branch would settle that question here.

  Observation: of eleven records, the two that fit are the two whose remaining work is one documentation change. Work spread over programs, repositories or merged PRs does not map to one branch. Next: draft the field and the call tag as documentation calls.
- 2026-11-30: Naming note: commit [`8df0c1b3`](https://github.com/mehrlander/web-tools/commit/8df0c1b3) called the ten records it added "initiative records". They are inquiry records, each keyed to an aims initiative by its `initiative:` field.
- 2026-12-01: Tending pass by a [Sessions worker](https://claude.ai/code/session_01Ug8CX83Yjr2ry2YtzzntLj), checked against GitHub at `main` `3615e517`: added inquiry-view to Related. Of the two records that fit, glossary's branch moved to `claude/docs/docs.glossary` (web-tools#1526 closed), and working-mandate's still fits. The draft inquiries skill on `claude/docs/skills.inquiries` defines `branch:`. Next: unchanged from 2026-11-30, the lead drafts the field and the call tag as documentation calls, which that skill draft may carry.
- 2026-12-01: Added [inquiry-process](inquiry-process-0pwst1.md) to Related, by the Discovery standing session. Next: unchanged.
- 2026-12-02: Closed by a Sessions worker for the lead; the question is answered on `main`. Correspondence: the skill's `branch` key names the one branch that holds a record's remaining work, and Tend flags it once that branch merges or closes (web-tools#1639). Two records carry it: glossary (`claude/docs/docs.glossary`, web-tools#1609, open) and working-mandate (`claude/docs/skills.default`, web-tools#1576, open). The trial's finding stands: a branch fits a record only when the remaining work is one change in one place, so the key is optional rather than one branch per inquiry. Finding: the inquiry tag proposed for documentation calls is not needed. The Inquiries view already joins a record to its calls by reading the call links in the record (web-tools#1656), so the join runs from the record and no call format change is wanted. Next: none; a new question about branches opens a new record.
