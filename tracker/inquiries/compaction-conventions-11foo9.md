---
id: compaction-conventions-11foo9
title: Keep the conventions in context after compaction
status: closed
lead: session_01Ug8CX9xPk1ZyngCSXmxb2a
program: sessions
origin: session_01Ug8CX9xPk1ZyngCSXmxb2a
opened: 2026-12-01
closed: 2026-12-02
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
- Sessions standing session, 2026-12-02, through a helper, after four compactions under option A:
  1. **Delivery.** A, as merged in web-tools#1654. B fails in a plugin skill (progress log, 2026-12-01) and C exceeds the hook output cap.
  2. **Verification.** The session's own transcript shows it: after a compaction, a `Read` of each file, or the three files among the attachments the harness restores after the summary. Both appeared in the four compactions read below.
  3. **Scope.** No change. Only the default skill is re-invoked by a hook after compaction. Every other skill is invoked when a task needs it, and that invocation is when its files are read.

## Decisions

- Owner, Sessions standing session, 2026-12-02 01:11Z: "we should just implement the best idea for now and then if it raises problems we go from there." Taken as approval of option A; [user call fb0a43c1-default-read-after-compaction](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/fb0a43c1-default-read-after-compaction.json) closed "Keep all" at 01:25Z.
- Owner, same message: "switch standing sessions to maybe 400 or 500 for compaction".

## Landing

- [web-tools#1654](https://github.com/mehrlander/web-tools/pull/1654): option A in `skills/default/SKILL.md`. Merged 2026-12-02.
- [web-tools#1658](https://github.com/mehrlander/web-tools/pull/1658): a SessionStart hook that sets a standing session's autocompact window to 400,000. Merged 2026-12-02. Its open thread "Measure the window" is unmet; see the log.
- 2026-12-01: Option A, staged on `claude/docs/skills.default` and awaiting the owner's wording sign-off in [user call fb0a43c1-default-read-after-compaction](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/fb0a43c1-default-read-after-compaction.json). The skill body names each file by its absolute path through `${CLAUDE_SKILL_DIR}` and directs a Read of all three before any other step. Split out of the holding branch into web-tools#1654 on 2026-12-02; the call closed "Keep all".

## Related

- [doc-staging](doc-staging-9v46bw.md): the skill's wording change is held documentation and goes through a holding branch.
- [working-mandate](working-mandate-dc3kp8.md): stages its Working mandate section in the same `skills/default/SKILL.md` on the same holding branch, `claude/docs/skills.default` ([web-tools#1576](https://github.com/mehrlander/web-tools/pull/1576)), so the two edits reach the owner together.

## Progress log

- 2026-12-01: Opened by the Sessions standing session at the owner's request.
- 2026-12-01: The lead read the current Claude Code docs ([skills](https://code.claude.com/docs/en/skills.md), [hooks](https://code.claude.com/docs/en/hooks.md)). A skill's `!` command output replaces its placeholder at invocation, for plugin skills too by implication (`disableSkillShellExecution` names plugin sources); output past the Bash tool's inline ceiling arrives as a file path and preview. After auto-compaction the latest invocation of each skill is re-attached, truncated to its first 5,000 tokens within 25,000 for all skills; older skills can drop out. A hook's `additionalContext` or stdout is capped at 10,000 characters, which rules out option C for the three files (about 17,000 bytes). The docs describe no `@` import for SKILL.md. The three files with the skill body come to roughly 4,700 tokens, near the 5,000-token re-attach limit. Next: a probe skill on branch `claude/bang-probe`, run by a fresh session, checks that injection delivers CONVERSATION.md whole.
- 2026-12-01: The owner raised a hook that reminds a lead of its inquiries; held for more experience. A line in the prompt hook's topic list naming inquiries this session leads, with the age of each one's last entry, would serve without a new mechanism.
- 2026-12-01: The probe passed. In a fresh session on `claude/bang-probe`, a project skill's `!` placeholders were replaced by output, and CONVERSATION.md (9,909 bytes) arrived inline in full, not as a preview. Untested: the same in a plugin skill, where the command must address the file through `$CLAUDE_PLUGIN_ROOT`. Next: stage the default skill's edit on its holding branch and file it for the owner's wording sign-off.
- 2026-12-01: A worker tested option B in a plugin skill, with headless `claude -p` runs and a copy of the plugin under `--plugin-dir`. `${CLAUDE_SKILL_DIR}` is substituted, but a `!` command that reads a file outside the session's working directories fails the permission check, and the plugin cache sits outside them. In the default permission mode the whole skill fails to load; an `allowed-tools` grant (Bash or Read) does not lift the block. In auto mode the skill loads with placeholders and a note telling the model to run the commands. The project-skill probe passed only because its files sat in the working directory. Option A passed the same plugin-path test: the model read all three files by absolute path. Token count, measured as the API's input-token difference: the three files come to about 6,200 tokens on the current model, above the 5,000-token re-attach limit, so B would have been truncated even where it ran; A's body is far below it. Still untested: whether a session re-reads the files after a real compaction. Next: after merge, compact a scratch session and check that it opens all three.
- 2026-12-01: The owner asked how compaction is going on the standing sessions and whether to raise the window to 500,000. Measured on the Sessions standing session's transcript: 22 auto-compactions from 2026-11-26 to 2026-12-01, each at 223,000 to 233,000 tokens, under `modelSettings.claude-opus-5-5.autoCompactWindow: 300000` in the container's user settings and `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=80`. The trigger sits near 75% of the window, not 100%. Neither value is written by web-tools or web-tools-private. Next: the owner's decision on the window; if it rises, compare the compaction rate over a like span.
- 2026-12-01: Tending pass by a [Sessions worker](https://claude.ai/code/session_01Ug8CX83Yjr2ry2YtzzntLj), checked against GitHub at `main` `3615e517`: added working-mandate to Related. Next: unchanged, the owner's decision on the compaction window.
- 2026-12-02: The owner asked to implement the best idea now and adjust if it raises problems, and to raise the standing sessions' window to "maybe 400 or 500". Option A's wording, split from `claude/docs/skills.default`, goes to main in [web-tools#1654](https://github.com/mehrlander/web-tools/pull/1654) with the owner's words as approval; the Working mandate stays held. The Sessions standing session's container moved to `autoCompactWindow: 400000` by hand, and a [worker](https://claude.ai/code/session_01Ug8CXA1iAiH3EetkqatUNn) builds a SessionStart hook that sets 400,000 for every standing session. Next: after the next compaction, check that the session read all three files, and compare the compaction rate against the 22 compactions of 2026-11-26 to 12-01.
- 2026-12-02: A helper of the Sessions standing session read that session's transcript for the compactions after web-tools#1654 merged at 01:25Z. There were four, at 02:00, 03:36, 07:19 and 08:48Z. After 02:00 and 07:19 the session invoked `/portable:default` and read CONVERSATION.md, QUALIFIED-WRITING.md and doc-craft's SKILL.md by absolute path within five seconds. After 03:36 and 08:48 it did not invoke the skill, but the harness had restored all three files as attachments after the summary, so the full text was in context each time. The Goal is met, and Positions answer the three questions. All four compactions came at 224,000 to 229,000 tokens, the same as under the 300,000 window. `~/.claude/settings.json` has held `autoCompactWindow: 400000` since 01:14Z, but the running process read its settings at startup, as web-tools#1658's guide says, so the new window waits on the session's next start. Closed: the conventions survive compaction. The window measurement stays with web-tools#1658's open thread, which the Sessions program reads after the standing session next restarts. Next: none on this record.
