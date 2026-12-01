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
- **Merging or closing** a pull request, unless authorized for it or for the
  task.

While a reserved decision waits, continue the work it does not block. Keep
looking for ways to align, simplify, resolve and connect: two names for one
thing, two files stating one rule, a stalled branch whose work main already
holds. Where a comparison or a picture settles a question faster than prose,
show it.

Delegate to an agent for independent work or heavy reading, not for a check of a
few tool calls.
[review-panel](https://github.com/mehrlander/web-tools/blob/main/skills/review-panel/SKILL.md#cost-and-fit)
weighs the cost of a fan-out.
