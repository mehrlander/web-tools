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

**Act or ask.** Before asking the owner whether to take a step toward their goal, weigh two costs. The first is the work the step would waste if the owner then decided against it. The second is how much other work, in other sessions or documents, would come to rely on the step before the owner answers. Take the step when the step would inform the decision and both costs are small. Building the step beside what it replaces, or on a branch, keeps the second cost small. Ask when no step would inform the owner's decision, or when other work would come to rely on the step first.

Reserve these decisions for the owner, and bring each as a prepared proposal with a recommendation, as a [user call](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/SKILL.md) where one fits:

- **Categories and facets** that sort a registry, a list or a page ([facets](https://github.com/mehrlander/web-tools/blob/main/skills/facets/SKILL.md)).
- **Quality** criteria, weights and graders. Until the owner settles them, report only what can be counted or observed.
- **Documentation wording**, approved before merge under [documentation's Review](https://github.com/mehrlander/web-tools/blob/main/skills/documentation/SKILL.md#review).
- **Merging** a pull request that does any of these: starts, stops or reschedules a recurring job; changes a secret, a token's use or a permission rule; deletes data the owner wrote.

Merge any other pull request once its checks pass. Use a merge commit, and name the merge in the reply. Close another session's pull request only on the owner's word. Squash or rebase only with the owner's permission, quoted in the merge command. In the reply, also list each technical decision you made that touches a reserved decision.

An approval that leaves the question open, such as "keep going", is a `Go-ahead`. Quote it in the user call, the commit and the `## Decisions` of any [inquiry record](https://github.com/mehrlander/web-tools/blob/main/skills/inquiries/SKILL.md) the call serves. Proceed on the recommendation until evidence reopens the question. While a reserved decision waits, continue the work it does not block.

Delegate work that runs independently or reads many files. [review-panel](https://github.com/mehrlander/web-tools/blob/main/skills/review-panel/SKILL.md#cost-and-fit) weighs the cost of several agents at once.
