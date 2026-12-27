---
name: find-session
description: >-
  Find earlier Claude Code, Codex and Gemini sessions by topic, phrase, date, repository, file or pull request, and answer with a link to each. Use when the owner asks for a session ("the one where…", "which session did X", "link me to the session about Y").
---

# find-session

## Goal and output

One line per matching session, newest first, at most five unless the owner asks for more:

```
- <day> <claude.ai link> [💬](https://mehrlander.github.io/web-tools/pages/session.html#id=<short>) · <why it matched, in one clause>
```

Each session's record in the archive (step 1) holds the claude.ai link in its `agent_session` field and the `<short>` id in its `short` field. Where a record has no `agent_session`, the 💬 link stands alone. When nothing matches, say in one line which filters and terms were searched.

## Process

1. **Reach the archive.** The session archive in [web-tools-private](https://github.com/mehrlander/web-tools-private) records the Claude Code sessions that had it checked out. Work in a web-tools-private checkout. Where none is in or beside the project root, attach and clone one as the [`session-logging`](../session-logging/SKILL.md) skill describes. Run `git pull --ff-only origin main` in it first.
   - The archive also holds the Codex and Gemini (Antigravity) sessions captured on the owner's laptop, the Lenovo.
   - Chats from the Gemini app, ChatGPT and claude.ai are in the `mehrlander/chat-histories` repository. Search those with its `search-chats` skill.
2. **Search** with [`sessions/tools/search.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/search.py), starting from the most distinctive phrase the request offers. Its `--help` lists the filters, which combine with AND. Do not raw-grep session files; many keep their turns in separate files, which the grep would miss.
   - To search one assistant's sessions, add `--assistant claude`, `--assistant codex` or `--assistant gemini`.
   - For a pull request, the session is named by the `Claude-Session` or `Codex-Session` line in its head commit's message. Open a `Codex-Session` id with `--show <id>`. For a Gemini pull request, whose commits name no session, search for its branch with `--calls <branch>`.
3. **Answer** in the shape above, the clause drawn from the prompt that matched.
4. **Log the find** on the floor panel's [Finds page](https://mehrlander.github.io/web-tools/app/?floor=finds) using [`finds.py`](finds.py) (`finds.py add "<summary>" --ask "<owner's words>" --hit session <link> "<title>"`, or `finds.py again <id>` for an existing entry) and paste its output.

From a working session, hand the request to the [`session-finder`](../agents/session-finder.md) agent. The search output then stays out of that session's context.
