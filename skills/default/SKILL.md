---
name: default
description: >-
  The context every session runs on: the portable conventions from
  mehrlander/web-tools, the conversation rules (docs/CONVERSATION.md), the
  Qualified writing rules (docs/QUALIFIED-WRITING.md), the documentation
  rules (skills/documentation/SKILL.md) and the working mandate
  (docs/WORKING-MANDATE.md), shipped in the plugin. Load them at
  the start of any session that did not receive them, and in any repo when
  the user
  mentions "my conventions", "house rules", surfacing/per-file link
  format, show-pixels/screenshot-it, "hand over the artifact"/SendUserFile,
  branch anchor, wrap-up, PR body shape, qualified writing, or the no-em-dash
  rule, or when invoked explicitly as /portable:default.
---

# The default session context

Read these four files whole with the Read tool now, before any other step,
even when a summary or an earlier read seems to cover them.

- `${CLAUDE_SKILL_DIR}/CONVERSATION.md` governs how a reply reaches the reader.
- `${CLAUDE_SKILL_DIR}/QUALIFIED-WRITING.md` governs the prose of every
  document, commit message, PR body and reply the session writes.
- `${CLAUDE_SKILL_DIR}/../documentation/SKILL.md` governs every edit to
  documentation.
- `${CLAUDE_SKILL_DIR}/WORKING-MANDATE.md` governs what a session decides itself
  and what it brings to the owner.

When a path is missing, fetch the file from web-tools main:
[CONVERSATION.md](https://github.com/mehrlander/web-tools/blob/main/docs/CONVERSATION.md),
[QUALIFIED-WRITING.md](https://github.com/mehrlander/web-tools/blob/main/docs/QUALIFIED-WRITING.md),
[documentation](https://github.com/mehrlander/web-tools/blob/main/skills/documentation/SKILL.md) or
[WORKING-MANDATE.md](https://github.com/mehrlander/web-tools/blob/main/docs/WORKING-MANDATE.md).

Where the four files give URL templates, substitute the current repo; where
the current repo's own CLAUDE.md conflicts on a point, the current repo wins.
