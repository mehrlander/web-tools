---
name: find-session
description: >-
  Find earlier Claude Code sessions by topic, phrase, date, repository, file or
  pull request, and answer with a link to each. Use when the owner asks for a
  session ("the one where…", "which session did X", "link me to the session
  about Y").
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
2. **Search** with [`sessions/tools/search.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/search.py), starting from the most distinctive phrase the request offers. Its `--help` lists the filters, which combine with AND. Avoid a raw `grep` over the record files: a record written since 2026-11-29 can hold its rows in separate files under `sessions/shards/`, and such a grep misses those rows. To read one record whole, run [`sessions/tools/shards.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/shards.py) `assemble <path>`.
   - For a pull request, the session is named by the `Claude-Session` line in its head commit's message.
3. **Answer** in the shape above, the clause drawn from the prompt that matched.
4. **Log the find.** A find is one ask of the owner's with the sessions that answered it. The [Finds list](https://mehrlander.github.io/web-tools/app/?view=lists&tab=finds) keeps each find. Run [`finds.py`](finds.py) from this skill's folder, with one `--hit` per session in the answer:

   ```
   finds.py add "<the find in a few words>" --ask "<the owner's words>" --hit session <link> "<title>"
   ```

   For an ask the list already holds, run `finds.py again <id>` instead, with the id of that find's entry. Paste the script's output into the reply.

From a working session, hand the request to the [`session-finder`](../agents/session-finder.md) agent. The search output then stays out of that session's context.
