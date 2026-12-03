---
id: environment-in-harness-swztcn
title: Chart the environment in the Map view's Harness tabs and reduce docs/environment to what a view cannot say
status: open
lead: session_01Ug8CX9xPk1ZyngCSXmxb2a
program: sessions
origin: session_01Ug8CX9xPk1ZyngCSXmxb2a
opened: 2026-12-01
---
# Chart the environment in the Map view's Harness tabs and reduce docs/environment to what a view cannot say

Goal: the features of each assistant's environment (its events, its tools, and its observed limits) are rows in registries that the Map view's Harness tabs render, each with the date it arrived and the evidence for that date. [`docs/environment/`](https://github.com/mehrlander/web-tools/tree/main/docs/environment) keeps only the reasoning and procedure a row cannot hold, restructured around those views.

## Where things stand (2026-12-01, at main)

- **Events tab.** It combines the environment build, git hooks, GitHub Actions events, and Claude Code hook events. Only the Claude Code rows are dated: [`docs/hook-events.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/hook-events.csv) gives the release that added each of 33 events, its npm publish date, and a `basis` column (changelog, or the first package whose code names the event). Added by commit `545cb856e` on 2026-10-24.
- **Automation tab.** It lists the repo's own runnable files from [`docs/harness.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/harness.csv), grouped by trigger. It covers scripts we wrote, not what a platform offers.
- **No tab lists tools.** Nothing records the tools an assistant can call: built-ins such as Bash and Read, MCP servers such as `claude-code-remote`, connectors, or skills. Connectors are one undated row in the private [`environment/context-sources.csv`](https://github.com/mehrlander/web-tools-private/blob/main/environment/context-sources.csv).
- **Evidence on hand for tool dates.** Each session record in web-tools-private `sessions/` has a `tools` field counting calls per tool, so the earliest record using a tool gives a first-use date. First use bounds when we noticed a tool, not when it shipped. `get_session` also returns a session's offered tool list (`external_metadata.turn_handoff.tools`), which would show availability if recorded; no record keeps it yet.
- **The documents.** `docs/environment/` holds about 1,600 lines in seven files. Read at the heading level only, they fall into three groups:
  - overlapping a registry the app already renders: `extending.md` Hooks, Settings, Components and Context cost; `harness-comparison.md` and parts of `antigravity-local.md`;
  - dated observations of limits and behavior: most of `capabilities.md` (push size ceiling, stale fetch, WebSearch metering, subagents sharing the container) and much of `container.md`;
  - procedure: `testing.md`, governed by the Testing program.

  The Sessions program governs `extending.md`, `docs/harness.csv` and `docs/context-sources.csv`; the other environment files fall under no program's governs list (see [unclaimed-docs](unclaimed-docs-i3r4dt.md)).

## Questions

1. **Scope of a feature.** Is there one registry of environment features (events, tools, limits) with a `kind` column, or a registry per kind beside `hook-events.csv`? What are the shared columns: harness, feature, kind, arrived, basis, evidence link?
2. **Tools across harnesses.** What does a Tools tab hold for Claude Code, Gemini CLI and Antigravity, and Codex or ChatGPT: which families each has (built-in, MCP, connector, skill or extension), and where each vendor publishes the date a tool arrived. Where no release date exists, first use in our records stands, marked as such.
3. **Observed limits.** Which sections of `capabilities.md` and `container.md` become rows, and what a row cannot carry (the reasoning, a workaround, the incident that revealed the limit) that must stay in prose or a linked note.
4. **The documents' new shape.** Section by section, each section of `docs/environment/` is marked keep, move to a row, or cut, with what a cut would lose. Then the folder is restructured around the Harness tabs, with the README pointing at the views.
5. **Currency.** How rows stay current: a check against the Claude Code changelog for events and tools, and a periodic first-use pass over the session records.

## Prior discussion

In the [Sessions standing session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a):
- 2026-12-01 ~16:51Z, the owner asked whether the app tracks when tools were introduced. The session found the dated hook events and no tool counterpart.
- ~18:04Z, the owner: dating environment features "has broader interest than just for hooks"; perhaps "another tab beside automation that would speak to tools", not limited to Claude; and the environment documentation might be "reorganized or even chopped down in light of all we've done to organize in the app itself."
- ~18:11Z, the owner: "we don't want to have that big unruly MD file, and that really the view sort of speaks for itself. That's been the goal, the long-term goal all along for some of that kind of documentation. But there's some intricacy in all of that." Asked for this inquiry.

## Positions

- Sessions standing session: one feature registry with a `kind` column, so a single schema and a single Map tab cover events, tools and limits, keeping `hook-events.csv` as its events slice until it migrates. First step is a worker's section-by-section verdict on `docs/environment/` together with a draft Tools schema and rows, neither landing until the owner signs off on the documents' wording.

## Decisions

On 2026-12-01 the owner told the Sessions standing session to "proceed using your judgment" on the three open choices in the [materials README](materials/environment-in-harness/README.md). The standing session decided:

1. **One registry per kind, with a shared core** (`harness`, `name`, `arrived`, `basis`, `evidence`): [`docs/harness-tools.csv`](../../docs/harness-tools.csv) for tools and [`docs/harness-limits.csv`](../../docs/harness-limits.csv) for limits.
2. **[`docs/hook-events.csv`](../../docs/hook-events.csv) stays the events registry**, unchanged.
3. **A limit row carries `checked` and `retired` dates**; a limit no longer observed is retired, not deleted. With limits in their own registry, the invented `environment` family is dropped.

## Landing
- [web-tools#1640](https://github.com/mehrlander/web-tools/pull/1640): `docs/harness-tools.csv` (215 rows across four harnesses), `docs/harness-limits.csv` (22 rows) and the Map view's Harness › Tools tab. Merged 2026-12-01.
- [web-tools#1641](https://github.com/mehrlander/web-tools/pull/1641): the trims of `docs/environment/` README, `capabilities.md`, `container.md` and `extending.md`, approved by the owner about 20:45Z (calls `93df0f09-env-*-trim`, closed "Keep all"). Merged 2026-12-01.
- [web-tools#1700](https://github.com/mehrlander/web-tools/pull/1700), the cuts to `antigravity-local.md` §1, `container.md` Repository observations and `extending.md` SessionStart: the environment report and Settings: Open draft, held for user calls [28cc5a0f-env-antigravity-host](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/28cc5a0f-env-antigravity-host.json), [28cc5a0f-env-container-cuts](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/28cc5a0f-env-container-cuts.json) and [28cc5a0f-env-extending-cuts](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/28cc5a0f-env-extending-cuts.json); read 2026-12-02.

## Related
- [harness-realignment](harness-realignment-p9qrku.md): the owner ruled on 2026-11-29 that the files equipping a session stay in the Sessions program.
- [unclaimed-docs](unclaimed-docs-i3r4dt.md): most of `docs/environment/` is under no program.
- [docs-observability](docs-observability-egsie4.md): the per-document view where the folder's restructure will show.

## Progress log
- 2026-12-01: Opened by the Sessions standing session at the owner's request.
- 2026-12-01: Tending pass by a [Sessions worker](https://claude.ai/code/session_01Ug8CX83Yjr2ry2YtzzntLj), checked against GitHub at `main` `3615e517`: no state to correct; the record's one entry had no `Next:`. Next: the Sessions standing session starts the worker its position names, for a section-by-section verdict on `docs/environment/` and a draft Tools schema.
- 2026-12-01: A worker built the two registries and the Map view's Harness › Tools tab on `claude/harness-tools-tab`, recorded the decisions above, and re-probed four limits: Chromium build 1194 is retired (the image now holds only 1243), and WebKit's absence, build 1243 and the 4-CPU Workflow cap hold.
- 2026-12-02: A helper of the Sessions standing session read main against the [section verdicts](materials/environment-in-harness/section-verdicts.md). Questions 1 to 3 are answered by the Decisions and web-tools#1640, and question 4 mostly by web-tools#1641: `capabilities.md` fell from 437 lines to 211, `extending.md` lost its hooks table and Components section, and the README now opens on the Tools, Events and Lifetimes tabs. Verdicts not yet applied: removing `harness-comparison.md` and the README's Harness Comparison section (its definition of a harness to the glossary); cutting §1 of `antigravity-local.md` (the `lenovo` row of `docs/machines.csv` holds it); in `container.md`, moving The prompt cache and Added repositories to limit rows and cutting Repository observations; in `extending.md`, cutting Settings and SessionStart: the environment report, and moving Context cost to a row. Question 5 has no answer yet. The helper's position on it: the `checked` column of `harness-limits.csv` is the currency signal, and the cheapest check is the one `hook-events.csv` already uses, the Claude Code changelog, read on a tending pass rather than by a new hook. Close conditions: the unapplied verdicts are staged in one documentation call or dropped by the owner, and question 5 is settled. Next: the Sessions standing session stages the remaining cuts on a `claude/docs/docs.environment` folder branch with one documentation call.
- 2026-12-02: Sessions staged the verdicts that stand alone on `claude/docs/docs.environment` ([#1700](https://github.com/mehrlander/web-tools/pull/1700)), one user call per document: §1 of `antigravity-local.md` (the intro now names the `lenovo` row), Repository observations in `container.md` (Evidence limits now names the lagging `main` itself, and the environment report is linked by its script), and Settings and SessionStart: the environment report in `extending.md`. Left out, each for a stated reason: the three moves (The prompt cache, Added repositories, Context cost) have inbound links from `skills/tend/SKILL.md`, `docs/MARKETPLACE.md`, `docs/github/github-surfacing.md` and the rows' own `prose` and `evidence` columns, so each needs its row to take the anchor first; removing `harness-comparison.md` waits on the glossary taking its definition of a harness, which [glossary](glossary-4xug5z.md) holds on call c145e062-glossary-format; Evidence limits' relocation into the README is a further edit. Question 5 stays with the helper's position. Next: the owner answers the three calls; Sessions then repoints the rows and their inbound links and stages the moves.
- 2026-12-02: Sessions merged `main` into `claude/docs/docs.environment` ([#1700](https://github.com/mehrlander/web-tools/pull/1700)), which had a conflict in the generated `docs/themes.csv`; regenerated, `npm test` passes, pushed. Next: unchanged, the owner answers the three calls.
