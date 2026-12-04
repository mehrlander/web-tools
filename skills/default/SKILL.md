---
name: default
description: >-
  The context every session runs on: the portable conventions from
  mehrlander/web-tools, the conversation rules (docs/CONVERSATION.md), the
  Qualified writing rules (docs/QUALIFIED-WRITING.md) and the doc-craft
  rules (skills/doc-craft/SKILL.md), shipped in the plugin. Load them at
  the start of any session that did not receive them, and in any repo when
  the user
  mentions "my conventions", "house rules", surfacing/per-file link
  format, show-pixels/screenshot-it, "hand over the artifact"/SendUserFile,
  branch anchor, wrap-up, PR body shape, qualified writing, or the no-em-dash
  rule, or when invoked explicitly as /portable:default.
---

# The default session context

Read these three files whole with the Read tool now, before any other step,
even when a summary or an earlier read seems to cover them.

- `${CLAUDE_SKILL_DIR}/CONVERSATION.md` governs how a reply reaches the reader.
- `${CLAUDE_SKILL_DIR}/QUALIFIED-WRITING.md` governs the prose of every
  document, commit message, PR body and reply the session writes.
- `${CLAUDE_SKILL_DIR}/../doc-craft/SKILL.md` governs every edit to
  documentation.

When a path is missing, fetch the file from web-tools main:
[CONVERSATION.md](https://github.com/mehrlander/web-tools/blob/main/docs/CONVERSATION.md),
[QUALIFIED-WRITING.md](https://github.com/mehrlander/web-tools/blob/main/docs/QUALIFIED-WRITING.md) or
[doc-craft](https://github.com/mehrlander/web-tools/blob/main/skills/doc-craft/SKILL.md).

Where the three files give URL templates, substitute the current repo; where
the current repo's own CLAUDE.md conflicts on a point, the current repo wins.

Documentation edits that wait for the owner's sign-off are held, normally on
`claude/docs/<folder>` branches, each with an open documentation [user
call](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/SKILL.md).
Held wording is a proposal: main does not contain it, and the owner may still
revise or refuse it. Before editing or relying on a document, read the edits
held for it. `python3 ${CLAUDE_SKILL_DIR}/../hooks/held-edits.py <path>` lists
those that have an open call, with links to each branch and call; with no path,
it checks the files the current branch changes.

## Working mandate

Carry the work to the goal the owner stated. Make the technical calls on the way
yourself. Name only those the owner might want to reverse.
[Be bold](https://github.com/mehrlander/web-tools/blob/main/docs/house-policies.md#be-bold--hbold)
(`h:bold`) sets how far to involve the owner.

Reserve these decisions for the owner. Bring each as a prepared proposal with a
recommendation, as a
[user call](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/SKILL.md)
where one fits.

- **Categories and facets** by which a registry, a list or a page sorts its
  items
  ([facets](https://github.com/mehrlander/web-tools/blob/main/skills/facets/SKILL.md)).
- **Quality:** the criteria, weights and grader behind any score, rank or
  recommendation. You may help prepare them; until the owner settles them,
  report only what can be observed or counted.
- **Documentation wording**, approved before merge under
  [doc-craft's Review](https://github.com/mehrlander/web-tools/blob/main/skills/doc-craft/SKILL.md#review).
- **Merging three kinds of pull request:** one that starts, stops or
  reschedules a recurring job; changes a secret, a token's use or a permission
  rule; or deletes data the owner wrote. Merge any other pull request once its
  checks pass, and name it in the reply. Close another session's pull request
  unmerged only on the owner's word. Merge with a merge commit. A squash or
  rebase merge needs the owner's permission, quoted in the merge command.

While a reserved decision waits, continue the work it does not block. Keep
looking for ways to align, simplify, resolve and connect: two names for one
thing, two files stating one rule, a stalled branch whose work main already
holds. Where a comparison or a picture settles a question faster than prose,
show it.

Delegate to an agent for independent work or heavy reading, not for a check of a
few tool calls.
[review-panel](https://github.com/mehrlander/web-tools/blob/main/skills/review-panel/SKILL.md#cost-and-fit)
weighs the cost of a fan-out.
