---
id: session-companion-k7rm2q
title: Design a session companion page for split screen beside a session
status: open
lead: session_01Ug8CXB2X4D93vPynFL1XZJ
initiative: support-daily-work
opened: 2026-11-30
---
# Design a session companion page for split screen beside a session

The owner works with a Claude Code session in one half of a Chrome window. The question is what page belongs in the other half: one that picks the session in focus, keeps its context in view, and speaks to that session.

## Positions
- The owner, 2026-11-24 17:48Z, in [session 134a70ce](https://claude.ai/code/session_01Ug8CXBDGyHtotJZWdRvWPZ): a page meant to sit beside a session in split view, easy to point at the session in focus, giving context on it. First use: show the most recent prompt, which gets lost, and possibly a Gemini-cleaned version of a dictated prompt.
- Session 134a70ce, 2026-11-24 17:50Z: build `pages/sidecar.html`, a standalone page rather than an app view. It would list recent sessions from the live turn signals (web-tools-private `background` branch, `sessions/activity/YYYY-MM-DD/<short>.json`, written by [`session-activity.py`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/session-activity.py)), pin one by `#id=<short>`, show the latest prompt large, and add Gemini's per-turn summaries. The owner accepted the name "sidecar" and asked first for a trial of the prompt cleanup.
- The owner, 2026-11-30 18:32Z, in the Sessions standing session: build out the companion page, a page for split screen in Chrome beside a session that is generally useful and speaks to that session; make it an inquiry and push the design forward.

## Decisions

## Landing

## Related
- [home#1009](https://github.com/mehrlander/home/pull/1009): the prompt-cleanup trial, 15 versions of five prompts on the inspection form; the owner's verdicts are still owed.
- [web-tools#1462](https://github.com/mehrlander/web-tools/pull/1462): the inspection form's versions layout, merged for that trial.
- [`pages/session.html`](https://github.com/mehrlander/web-tools/blob/main/pages/session.html) and [`pages/turn.html`](https://github.com/mehrlander/web-tools/blob/main/pages/turn.html): the existing pages for reading one session and one turn.

## Progress log
- 2026-11-30: Opened by the Sessions standing session at the owner's request. Lead assigned: session_01Ug8CXB2X4D93vPynFL1XZJ, briefed to run a design sprint and report sketches before building.
