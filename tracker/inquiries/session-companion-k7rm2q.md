---
id: session-companion-k7rm2q
title: Design a session companion page for split screen beside a session
status: open
lead: session_01Ug8CXB2X4D93vPynFL1XZJ
initiative: support-daily-work
program: sessions
opened: 2026-11-30
---
# Design a session companion page for split screen beside a session

Goal: a page, `pages/sidecar.html`, that sits beside a Claude Code session in split screen, follows the session in focus, keeps its context in view and helps the owner speak to it.

The owner works with a Claude Code session in one half of a Chrome window. The question is what page belongs in the other half: one that picks the session in focus, keeps its context in view, and speaks to that session.

## Positions
- The owner, 2026-11-24 17:48Z, in [session 134a70ce](https://claude.ai/code/session_01Ug8CXBDGyHtotJZWdRvWPZ): a page meant to sit beside a session in split view, easy to point at the session in focus, giving context on it. First use: show the most recent prompt, which gets lost, and possibly a Gemini-cleaned version of a dictated prompt.
- Session 134a70ce, 2026-11-24 17:50Z: build `pages/sidecar.html`, a standalone page rather than an app view. It would list recent sessions from the live turn signals (web-tools-private `background` branch, `sessions/activity/YYYY-MM-DD/<short>.json`, written by [`session-activity.py`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/session-activity.py)), pin one by `#id=<short>`, show the latest prompt large, and add Gemini's per-turn summaries. The owner accepted the name "sidecar" and asked first for a trial of the prompt cleanup.
- The owner, 2026-11-30 18:32Z, in the Sessions standing session: build out the companion page, a page for split screen in Chrome beside a session that is generally useful and speaks to that session; make it an inquiry and push the design forward.
- The lead session, [2026-11-30 18:55Z](https://claude.ai/code/session_01Ug8CXB2X4D93vPynFL1XZJ): "speak to" cannot mean a direct send. A static page cannot call claude.ai or the Anthropic session API: neither answers a CORS preflight from mehrlander.github.io with an allowed origin, and both authenticate with credentials a GitHub token is not. Three routes remain: copy text for the owner to paste into the adjacent chat pane (always works in split screen), a `go:` comment on a pull request the session subscribes to (push, about 2 s warm per [docs/inbound.md](../../docs/inbound.md); not every session has one), and a file the session polls (pull only). The page's data comes from the live turn signal (latest prompt, but it includes injected wakes, so the owner's own prompt must come from the session record), the session record, the Gemini topics file, and `user-calls/`. Three forms sketched in [`docs/prototypes/session-companion-options.html`](https://github.com/mehrlander/web-tools/blob/claude/session-companion/docs/prototypes/session-companion-options.html): Prompt pin, Whose move, Turn rail.

## Decisions
- Open, filed 2026-12-02: [⚖️ Build the session companion page as Prompt pin?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/28cc5a0f-companion-form.json), a decision call recommending Prompt pin, the form that serves the first use the owner named, the latest prompt that gets lost.

## Landing
Read 2026-12-02 08:55Z.
- [web-tools#1591](https://github.com/mehrlander/web-tools/pull/1591): the three sketches in `docs/prototypes/session-companion-options.html`, on `claude/session-companion`. Open draft.

## Related
- [home#1009](https://github.com/mehrlander/home/pull/1009): the prompt-cleanup trial, 15 versions of five prompts on the inspection form; the owner's verdicts are still owed.
- [web-tools#1462](https://github.com/mehrlander/web-tools/pull/1462): the inspection form's versions layout, merged for that trial.
- [`pages/session.html`](https://github.com/mehrlander/web-tools/blob/main/pages/session.html) and [`pages/turn.html`](https://github.com/mehrlander/web-tools/blob/main/pages/turn.html): the existing pages for reading one session and one turn.
- [topics-view](topics-view-b7jhda.md): session topics, one source a companion page could show for the session in focus.
- [session-survey](session-survey-i2lak7.md): each open session's open items, the other per-session summary.
- [observable-summary](observable-summary-bcozwv.md): a format for summarizing session work to an unfamiliar reader, which a companion page could show.

## Progress log
- 2026-11-30: Opened by the Sessions standing session at the owner's request. Lead assigned: session_01Ug8CXB2X4D93vPynFL1XZJ, briefed to run a design sprint and report sketches before building.
- 2026-11-30: Lead took up the inquiry: substance inventory, the "speak to" feasibility finding, and three populated sketches reported to the Sessions standing session; the owner's pick of a form is awaited before any build.
- 2026-12-01: Tending pass by a [Sessions worker](https://claude.ai/code/session_01Ug8CX83Yjr2ry2YtzzntLj), checked against GitHub at `main` `3615e517`: added topics-view and session-survey to Related; no state to correct. Next: the owner picks one of the three sketched forms (Prompt pin, Whose move, Turn rail) before anything is built.
- 2026-12-01: observable-summary opened and added to Related by a [Sessions worker](https://claude.ai/code/session_01Ug8CX83Yjr2ry2YtzzntLj). Next: unchanged, the owner picks one of the three sketched forms.
- 2026-12-02: A Sessions worker added the Goal and filed the pick of a form as a decision call, so the owner can answer it on its page rather than in a chat turn. The prompt-cleanup trial, [home#1009](https://github.com/mehrlander/home/pull/1009), is still open with the owner's verdicts owed. Next: the owner answers the call; the lead then builds the picked form as `pages/sidecar.html` on web-tools#1591.
