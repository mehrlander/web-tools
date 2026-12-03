---
id: working-mandate-dc3kp8
title: State a working mandate every session loads
status: open
program: sessions
opened: 2026-11-30
branch: claude/docs/skills.default
---
# State a working mandate every session loads

Goal: a Working mandate section in [`skills/default/SKILL.md`](https://github.com/mehrlander/web-tools/blob/claude/working-mandate/skills/default/SKILL.md#working-mandate), which `/portable:default` loads into every session, saying when a session carries work forward on its own and which decisions it reserves for the owner as prepared proposals.

The sessions below are named as [Sessions program](https://github.com/mehrlander/web-tools/blob/main/programs/sessions/README.md) records name them: a standing session runs one program over many days, and a worker is a session a standing session starts for one job.

## Positions
- The owner asked for the mandate through the Alignment standing session, as [web-tools#1562](https://github.com/mehrlander/web-tools/pull/1562) records.
- The [Sessions standing session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a): drafted the section in web-tools#1562. It reserves four decisions for the owner: categories and facets, quality criteria, documentation wording, and merging or closing a PR without authorization.
- The [Alignment standing session](https://claude.ai/code/session_01Ug8CX9c2PcM1454jNwGA5H): proposed five edits in [web-tools#1563](https://github.com/mehrlander/web-tools/pull/1563) that shorten the section from 260 words to 215 and restore the owner's verbs.

## Decisions
- Open: [⚖️ Apply the pending edits to skills/default/SKILL.md?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/04ad1bc1-skills-default.json), filed 2026-12-02 05:14Z on web-tools#1576. It carries the Working mandate section as compacted and the merge-method rule on its Merging bullet, recommending both.
- Closed 2026-11-30 09:40Z, superseded by `a9612d47-skills-default`, which `04ad1bc1-skills-default` replaced on 2026-12-02: [Apply the Working mandate section to skills/default/SKILL.md?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/28cc5a0f-working-mandate.json) and [Apply 5 edits to the drafted Working mandate on PR #1562?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/c145e062-working-mandate-compact.json).
- Left out by web-tools#1562, and undecided: whether a mandate relayed by one session binds the session that receives it.

## Landing
- [web-tools#1562](https://github.com/mehrlander/web-tools/pull/1562): the section. Closed unmerged 2026-11-30 09:41Z, emptied by the Sessions consolidation; the section now waits on `claude/docs/skills.default`, [web-tools#1576](https://github.com/mehrlander/web-tools/pull/1576), open draft as of 2026-12-02.
- [web-tools#1563](https://github.com/mehrlander/web-tools/pull/1563): the compacting edits, based on web-tools#1562's branch. Open draft, 2026-12-02. Its edits are already on `claude/docs/skills.default`: the section there matches web-tools#1563's text except for line wrapping, absolute links in place of relative ones, "You may" for "The model may", and the added merge-method rule. Nothing on it remains to land, so it can be closed unmerged.

## Related
- [compaction-conventions](compaction-conventions-11foo9.md): stages its edit to the same `skills/default/SKILL.md` on the same branch, web-tools#1576.
- [program-design-2640hf](program-design-2640hf.md): the inquiry opened 2026-12-03 on program design: concerns, areas, standing questions and the manager role.

## Progress log
- 2026-11-30: Opened by a [Sessions worker](https://claude.ai/code/session_01Ug8CXA7m4Nx7b8BRygkWEB) at the owner's request to write up the week's unfinished initiatives.
- 2026-11-30: No key in [`docs/aims-initiatives.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/aims-initiatives.csv) fits; the owner is asked for a new row, `decision-rights`, in [⚖️ Add infrastructure-health and decision-rights to aims-initiatives.csv?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/1d2b60e1-initiative-rows.json)
- 2026-11-30: Next: the owner rules on both calls, best together, since web-tools#1563 edits web-tools#1562's text.
- 2026-12-01: Tending pass by a [Sessions worker](https://claude.ai/code/session_01Ug8CX83Yjr2ry2YtzzntLj), checked against GitHub at `main` `3615e517`: web-tools#1562's state corrected (closed; the section is on web-tools#1576); compaction-conventions added to Related. Next: unchanged, the owner rules on both calls, best together.
- 2026-12-02: Checked by a worker for the Sessions standing session ([session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a)) against GitHub and web-tools-private `main`. Both calls the last entry awaited were closed as superseded on 2026-11-30; one call, `04ad1bc1-skills-default`, now asks for the section as compacted. Compared the section on `claude/docs/skills.default` with web-tools#1563's: the compaction is in, so web-tools#1563 holds nothing more. The initiative call `1d2b60e1-initiative-rows` is still open. Close conditions: the owner answers `04ad1bc1-skills-default` and web-tools#1576 merges; web-tools#1563 is closed unmerged; the relayed-mandate question is answered or dropped. Next: the owner answers `04ad1bc1-skills-default`; the Sessions standing session closes web-tools#1563 once the owner allows it.
- 2026-12-03: The Testing standing session linked [program-design-2640hf](program-design-2640hf.md); its question 1 bears on what a standing session is for. Next: unchanged.
