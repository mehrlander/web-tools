---
id: caption-turn-links-f3li7v
title: Show what started each turn in the session detail caption, and link the turn
status: closed
closed: 2026-12-02
initiative: process-structures
program: sessions
opened: 2026-11-30
---
# Show what started each turn in the session detail caption, and link the turn

The session detail caption is the line a hook prints for the closing of each reply ([`docs/CONVERSATION.md`](https://github.com/mehrlander/web-tools/blob/main/docs/CONVERSATION.md#every-reply), "Session detail caption"). Goal: the caption shows by a glyph what started a turn the owner did not start, and its message count opens the turn page for that turn, with the documentation matching what the hook prints.

The sessions below are named as [Sessions program](https://github.com/mehrlander/web-tools/blob/main/programs/sessions/README.md) records name them: a standing session runs one program over many days, and a worker is a session a standing session starts for one job.

## Positions
- The [Sessions standing session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a): built the turn-source glyphs, which the owner chose on a phone (◷ time, ↯ outside event, ⚑ something the session left running, 🧑‍🔧 the session's helper agent, 🧑‍💼 another session).
- The worker [turn detail page](https://claude.ai/code/session_01Ug8CX9FAmkm7uZTuXmLxwG): built the turn page and the turn card, and the caption's link to the turn.
- The earlier session [Session detail caption](https://claude.ai/code/session_01Ug8CXBhoDLGTdc1ZHC2tFe): the ⚪ and ⚫ closing states in [web-tools#1467](https://github.com/mehrlander/web-tools/pull/1467), merged 2026-11-25.

## Decisions
- Owner's choice of the five glyphs, recorded in the guide of [web-tools#1533](https://github.com/mehrlander/web-tools/pull/1533).
- Closed 2026-11-30, superseded: [⚖️ Apply 1 edit to docs/CONVERSATION.md's caption bullet?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/7e7e9db7-caption-turn-link.json), the turn link. Folded into `a9612d47-docs-conversation`, which was replaced on 2026-12-02 05:08Z.
- Open: [⚖️ Apply the pending edits to docs/CONVERSATION.md?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/04ad1bc1-docs-conversation.json). Its fourth edit carries both the turn link and the glyph inside the count.

## Landing
- [web-tools#1496](https://github.com/mehrlander/web-tools/pull/1496), [#1510](https://github.com/mehrlander/web-tools/pull/1510), [#1513](https://github.com/mehrlander/web-tools/pull/1513), [#1515](https://github.com/mehrlander/web-tools/pull/1515): the turn page and turn card. Merged 2026-11-28.
- [web-tools#1533](https://github.com/mehrlander/web-tools/pull/1533): the glyphs in the caption hook. Merged 2026-11-29.
- [web-tools#1500](https://github.com/mehrlander/web-tools/pull/1500): the caption bullet's turn link, held for wording. Closed unmerged 2026-11-30 09:43Z, emptied by the Sessions consolidation; `docs/CONVERSATION.md` is now held on `claude/docs/docs`, [web-tools#1572](https://github.com/mehrlander/web-tools/pull/1572), open draft.
- Waiting on the owner, read 2026-12-02: the caption bullet in `docs/CONVERSATION.md`, on `claude/docs/docs`, [web-tools#1572](https://github.com/mehrlander/web-tools/pull/1572), open draft, the fourth edit of documentation call [⚖️ Apply the pending edits to docs/CONVERSATION.md?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/04ad1bc1-docs-conversation.json), open.

## Related
- [app-link-drop-jur75f](app-link-drop-jur75f.md): open; asks whether dropping this turn link onto an open app window should navigate there.
- [record-addresses-j78nq4](record-addresses-j78nq4.md): open; gives the turn an app address, which the caption could link to.
- [one-turn-view-mr3l9p](one-turn-view-mr3l9p.md): open; consolidates the turn page and the session deck into one turn view.

## Progress log
- 2026-11-30: Opened by a [Sessions worker](https://claude.ai/code/session_01Ug8CXA7m4Nx7b8BRygkWEB) at the owner's request to write up the week's unfinished initiatives.
- 2026-11-30: The code is merged. The caption bullet in `docs/CONVERSATION.md` still describes the worded form of a non-owner turn ("PR event"), as web-tools#1533's guide notes, and no edit for the glyphs is drafted. `docs/CONVERSATION.md` is held on several branches; the [documentation-staging inquiry](doc-staging-9v46bw.md) tracks their consolidation.
- 2026-11-30: Next: the Sessions standing session drafts the glyph edit on the branch that holds `docs/CONVERSATION.md`, beside the turn-link edit, so the owner reviews the caption bullet once.
- 2026-12-01: Tending pass by a [Sessions worker](https://claude.ai/code/session_01Ug8CX83Yjr2ry2YtzzntLj), checked against GitHub at `main` `3615e517`: web-tools#1500's state corrected (closed, not open). Next: unchanged, the Sessions standing session drafts the glyph edit on `claude/docs/docs` beside the turn-link edit.
- 2026-12-02: A helper of the Sessions standing session checked the held wording against the hook. The caption bullet on `claude/docs/docs` ([web-tools#1572](https://github.com/mehrlander/web-tools/pull/1572), open draft) now links the count to `pages/turn.html` and shows a non-owner turn as `💬[22 ↯](…)`. That matches what `skills/hooks/session-detail-caption.py` prints on main, where emoji follow the number directly and text glyphs follow one space. The glyph edit the 2026-11-30 entry asked for is drafted, so nothing remains but the owner's ruling. Close conditions: the owner answers the fourth edit of call `04ad1bc1-docs-conversation`, and #1572 lands the bullet on main. Next: the owner answers that call; then the Sessions standing session closes this record.
- 2026-12-02: Closed by the Sessions standing session under the owner's word of 2026-12-02, "things don't get blocked by document calls", which the close rule staged on [web-tools#1693](https://github.com/mehrlander/web-tools/pull/1693) states. The record has no open question: the owner chose the five glyphs, and the turn page, the turn card and the glyphs in the caption hook are merged. What remains is the caption bullet's wording in `docs/CONVERSATION.md`, the fourth edit of the open documentation call 04ad1bc1-docs-conversation on web-tools#1572, listed under Landing. Next: the owner answers that call.
- 2026-12-02: The Content standing session linked [app-link-drop-jur75f](app-link-drop-jur75f.md), which takes up dropping the turn link onto an open app window. Next: unchanged, the owner answers call 04ad1bc1-docs-conversation.
- 2026-12-02: The Content standing session linked [record-addresses-j78nq4](record-addresses-j78nq4.md). Next: unchanged.
- 2026-12-02: The Content standing session linked [one-turn-view-mr3l9p](one-turn-view-mr3l9p.md). Next: unchanged.
