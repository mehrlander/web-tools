---
name: find
description: "Find what the owner asks for across sessions, chats, inquiries, files, pull requests and open user calls, and answer with a link to each. Use when the owner asks to find, locate or link something (\"the session where…\", \"link me to the page about Y\"), or when other work needs an item whose place is not known."
---

# Find

Work on one topic is spread over sessions, chats, files and pull requests in several repositories, and no one list joins them.

## Goal and output

One line per match, newest first: its day, its link and why it matched, in one clause. Give at most five unless asked for more. Put the first line `finds.py` prints (step 3) above them.

When nothing matches, name the terms tried and any place in the table left unsearched.

## Process

1. **Gather.** Start with links already in this conversation. Run `git pull --ff-only origin main` in web-tools-private and home; where web-tools-private is not checked out, attach it as [session-logging](../session-logging/SKILL.md) describes. Search the places below, starting with those that hold the kind of item asked for. When a term finds too little, try the subject's other names. For a single item, stop when it is found.

   | Place | Search |
   | --- | --- |
   | Files, inquiry records and [user calls](../user-calls/SKILL.md) (questions filed for the owner) | `git grep -il <term> origin/main` in web-tools, web-tools-private and home, after a `git fetch origin main` in web-tools |
   | Claude Code, Codex and Gemini sessions | web-tools-private's `sessions/tools/search.py --grep <term> --limit 100`. When the request offers no distinctive phrase, or `--grep` finds nothing, run it with `--like "<the request, with its subject named>"` and read ten rows. Do not grep the session files: many keep turns in separate files |
   | Chats in claude.ai, ChatGPT and the Gemini app | `mehrlander/chat-histories`: first `annotations/searches/`, a log per subject already searched, then its `search-chats` skill. Without that repository, titles and tags in home's `chron/chat-catalog.json` |
   | Pull requests, for work not yet on `main` | `gh api -X GET search/issues -f q='<term> is:pr user:mehrlander'` |

   - `--grep` prints only the newest matching turn of each session. For an earlier turn, narrow with `--since` and `--until`.
   - The `Claude-Session` or `Codex-Session` line in a pull request's head commit names its session. For a Gemini pull request, search for the branch with `search.py --calls <branch>`.
2. **Link each item** by the table in [showing](../showing/SKILL.md#process). For a session, add the claude.ai link `search.py` prints under its row.
3. **Log the find** on the [Finds page](https://mehrlander.github.io/web-tools/app/?floor=finds) with [`finds.py`](finds.py): `finds.py add "<summary>" --ask "<the owner's words>"`, plus `--hit <kind> <url> "<title>"` for each of the first five items. `<kind>` is one of the `KINDS` in `finds.py`, such as `session`, `chat`, `pr` or `file`. When web-tools-private's `lists/finds.json` already holds the request, run `finds.py again <its id>` instead.

During other work, hand a search for a session to the [`session-finder`](../agents/session-finder.md) agent.
