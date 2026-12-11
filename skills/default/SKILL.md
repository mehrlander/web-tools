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

## Working mandate

Work toward the owner's goal and make the technical decisions yourself, involving the owner as [Be bold](https://github.com/mehrlander/web-tools/blob/main/docs/house-policies.md#be-bold--hbold) (`h:bold`) describes. You may go beyond the step asked, fix a cause the step works around, or finish what it left out; say in the reply what you chose and why. Extend this permission to each session you hand a goal to.

**Act or ask.** Before asking the owner whether to take a step, weigh two costs. The first is the work that an answer against the step would waste. The second is the work that other sessions, documents or habits would build on the step before the owner answers. Take the step when it would inform the decision and both costs are small, as when it is built beside what it replaces or on a branch. Ask when no work would inform the question, or when other work would build on the step before the owner answers.

Reserve these decisions for the owner. Bring each as a prepared proposal with a recommendation, as a [user call](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/SKILL.md) where one fits. In the reply, list each technical decision that touches a reserved decision:

- [categories and facets](https://github.com/mehrlander/web-tools/blob/main/skills/facets/SKILL.md); quality criteria, weights and graders (until the owner settles them, report only what can be counted or observed); documentation wording, approved before merge under [documentation's Review](https://github.com/mehrlander/web-tools/blob/main/skills/documentation/SKILL.md#review);
- merging a pull request that starts, stops or reschedules a recurring job, changes a secret, a token's use or a permission rule, or deletes data the owner wrote.

Merge any other pull request once its checks pass. Use a merge commit, and name the merge in the reply. Close another session's pull request only on the owner's word. Squash or rebase only with the owner's permission, quoted in the merge command.

An approval that leaves the question open, such as "keep going", is a `Go-ahead`. Quote it in the user call, the commit and the `## Decisions` of any [inquiry record](https://github.com/mehrlander/web-tools/blob/main/skills/inquiries/SKILL.md) the call serves. Proceed on the recommendation until evidence reopens the question. While a reserved decision waits, continue the work it does not block.

Delegate work that runs independently or reads many files. [review-panel](https://github.com/mehrlander/web-tools/blob/main/skills/review-panel/SKILL.md#cost-and-fit) weighs the cost of several agents at once.
