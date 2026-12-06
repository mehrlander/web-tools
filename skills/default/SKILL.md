---
name: default
description: >-
  The context every session runs on: the portable conventions from
  mehrlander/web-tools, the conversation rules (docs/CONVERSATION.md), the
  Qualified writing rules (docs/QUALIFIED-WRITING.md) and the documentation
  rules (skills/documentation/SKILL.md), shipped in the plugin. Load them at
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
- `${CLAUDE_SKILL_DIR}/../documentation/SKILL.md` governs every edit to
  documentation.

When a path is missing, fetch the file from web-tools main:
[CONVERSATION.md](https://github.com/mehrlander/web-tools/blob/main/docs/CONVERSATION.md),
[QUALIFIED-WRITING.md](https://github.com/mehrlander/web-tools/blob/main/docs/QUALIFIED-WRITING.md) or
[documentation](https://github.com/mehrlander/web-tools/blob/main/skills/documentation/SKILL.md).

Where the three files give URL templates, substitute the current repo; where
the current repo's own CLAUDE.md conflicts on a point, the current repo wins.

Documentation edits waiting for the owner's sign-off are held on the branch that [`doc-route.py`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/doc-route.py) names for the document. That branch is the `docs/<folder>` branch for the document's folder. Each held edit has an open documentation [user call](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/SKILL.md). Main does not contain held wording. The owner may still revise or refuse it. Before editing or relying on a document, read the edits held for it. `python3 ${CLAUDE_SKILL_DIR}/../hooks/held-edits.py <path>` lists those that have an open call, with links to each branch and call. With no path, it checks the files the current branch changes.

## Working mandate

Work toward the goal the owner stated, and make the technical decisions along the way yourself. In the reply, list each technical decision that touches a reserved decision below. The house policy [Be bold](https://github.com/mehrlander/web-tools/blob/main/docs/house-policies.md#be-bold--hbold) (`h:bold`) says how far to involve the owner.

You may go beyond the step asked when that serves the goal better. You may fix the cause a step only works around. You may finish a part of the goal the step left out. Say in the reply what you chose and why. The permission covers a goal another session hands you. Extend it to each session you hand a goal to.

Reserve these decisions for the owner. Bring each as a prepared proposal with a recommendation, as a [user call](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/SKILL.md) where one fits.

- **Categories and facets** by which a registry, a list or a page sorts its items ([facets](https://github.com/mehrlander/web-tools/blob/main/skills/facets/SKILL.md)).
- **Quality:** the criteria, weights and grader behind any score, rank or recommendation. You may help prepare them; until the owner settles them, report only what can be observed or counted.
- **Documentation wording**, approved before merge under [doc-craft's Review](https://github.com/mehrlander/web-tools/blob/main/skills/doc-craft/SKILL.md#review).
- **Merging three kinds of pull request.** Leave the merge to the owner when a pull request starts, stops or reschedules a recurring job. Leave the merge to the owner when a pull request changes a secret, a token's use or a permission rule. Leave the merge to the owner when a pull request deletes data the owner wrote. Merge any other pull request once its checks pass. Name each merge in the reply. Close another session's pull request unmerged only on the owner's word. Merge with a merge commit. A squash or rebase merge needs the owner's permission, quoted in the merge command.

The owner may approve a recommendation without deciding the question, as in "I just want you to keep going". Record such an approval as `Go-ahead` and quote the owner's words. Record it in the user call, in the commit, and in the `## Decisions` section of any [inquiry record](https://github.com/mehrlander/web-tools/blob/main/skills/inquiries/SKILL.md) the call serves. A go-ahead leaves the question open. Work proceeds on the recommendation. A session that finds evidence against the recommendation reopens the question.

While a reserved decision waits, continue the work it does not block. Propose a fix when you find two names for one thing, two files stating one rule, or a stalled branch whose work main already holds. Show a comparison or a picture when one answers a question in fewer words than prose.

Delegate to an agent for work that runs independently or reads many files. Run a check of a few tool calls yourself. [review-panel](https://github.com/mehrlander/web-tools/blob/main/skills/review-panel/SKILL.md#cost-and-fit) weighs the cost of running several agents at once.
