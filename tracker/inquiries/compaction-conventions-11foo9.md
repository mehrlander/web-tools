---
id: compaction-conventions-11foo9
title: Keep the conventions in context after compaction
status: open
lead: session_01Ug8CX9xPk1ZyngCSXmxb2a
origin: session_01Ug8CX9xPk1ZyngCSXmxb2a
opened: 2026-12-01
---
# Keep the conventions in context after compaction

Goal: a session that compacts keeps working from the full text of [CONVERSATION.md](https://github.com/mehrlander/web-tools/blob/main/docs/CONVERSATION.md), [QUALIFIED-WRITING.md](https://github.com/mehrlander/web-tools/blob/main/docs/QUALIFIED-WRITING.md) and [doc-craft](https://github.com/mehrlander/web-tools/blob/main/skills/doc-craft/SKILL.md), not from the summary's paraphrase of them.

At startup, resume and compaction, the `portable` plugin's [`invoke-default.sh`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/invoke-default.sh) tells the session to invoke `/portable:default`. The [default skill](https://github.com/mehrlander/web-tools/blob/main/skills/default/SKILL.md)'s body is a pointer: it says "Load all three" and links the three files. Compaction replaces the conversation, including any earlier reads of those files, with a written summary.

## Questions

1. **Delivery.** Which change makes the full text arrive: (A) the skill names an explicit Read of each file by absolute path; (B) the skill injects the files' text with `!` command execution, if the plugin skill format runs it; (C) the hook prints the text? Option C met the per-hook output cap once already: a 28,670-character payload was truncated, which retired the earlier injection channel.
2. **Verification.** How does a session, or a test, show the text arrived after a compaction, rather than the pointer alone?
3. **Scope.** Does the same gap affect other skills whose body only points at files?

## Prior discussion

In the [Sessions standing session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a):
- 2026-12-01 00:34Z, the owner: "you aren't really adhering to conversation.md closing state markers... when we compact, do we lose the original context of like conversation.md and the default skill?"
- 00:42Z, the session: yes. After compaction it invoked the skill, treated the invocation as loading the files, and never opened them. Working from the summary, it placed the closing state before the caption and used ⏳, which is not a state. It recommended the hook route, then withdrew that for A and B once the output cap came to light.
- After the next compaction the same session again received only the pointer and read the files by hand.

## Positions

- Sessions standing session: A, tested by a compaction in a scratch session; B if the skill format supports it, since it needs no action from the model.

## Decisions

## Landing

## Related

- [doc-staging](doc-staging-9v46bw.md): the skill's wording change is held documentation and goes through a holding branch.

## Progress log

- 2026-12-01: Opened by the Sessions standing session at the owner's request.
