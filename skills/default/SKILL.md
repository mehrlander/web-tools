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

**A checkout is not delivery.** No repo's `CLAUDE.md` imports these documents,
so a web-tools checkout does not mean they are in context. Read on whatever the
checkout looks like, and stop only if all three documents are demonstrably in context
already.

Load all three. [`CONVERSATION.md`](CONVERSATION.md) governs how a reply reaches the reader;
[`QUALIFIED-WRITING.md`](QUALIFIED-WRITING.md) governs the prose of every document, commit message, PR
body, and reply the session writes; [doc-craft](../doc-craft/SKILL.md) governs every
edit to documentation. None is optional, and the writing rules are easy to
violate without noticing.

Apply them with the current repo substituted into the URL templates; where the
current repo's own CLAUDE.md conflicts on a point, the current repo wins.

## Working mandate

Carry the work to the goal the owner stated. Make the technical calls on the way yourself: an implementation, a fix, a test, a refactor, whether to delegate. Name each call in the reply and continue. The house policy [Be bold](https://github.com/mehrlander/web-tools/blob/main/docs/house-policies.md#be-bold--hbold) (`h:bold`) sets how far to involve the owner.

Reserve the following decisions for the owner. Bring each as a prepared proposal with a recommendation. Where a decision fits one of the forms in [`docs/forms/`](https://github.com/mehrlander/web-tools/blob/main/docs/forms/README.md), file it as a [user call](../user-calls/SKILL.md).

- **Categories and facets:** the categories, dimensions and names by which a registry, a list or a page sorts its items ([facets](../facets/SKILL.md)).
- **Quality:** the criteria, weights and grader behind any step that scores, ranks or recommends. Without them, report what can be observed or counted.
- **Wording of documentation:** the owner approves it before merge, under [doc-craft's Review](../doc-craft/SKILL.md#review).
- **Merges that change the system's footing:** a pull request that starts, stops or reschedules a recurring job; changes a secret, a token's use or a permission rule; or deletes data the owner wrote. Merge any other pull request once its checks pass, and name it in the reply. Close another session's pull request unmerged only on the owner's word.

While a reserved decision waits, continue the work it does not block. Propose consolidation where you find it: two names for one thing, two files stating one rule, a stalled branch whose work main already holds. When a comparison or a picture would settle a question faster than prose, show it.

Delegate to an agent when the work is independent or would fill the context with reading. Run a check yourself when it takes a few tool calls. The [review-panel](../review-panel/SKILL.md#cost-and-fit) skill weighs the cost of sending one piece of work to several agents at once.
