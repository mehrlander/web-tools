# Materials: environment-in-harness

Working files for the inquiry [environment-in-harness](../../environment-in-harness-swztcn.md). Neither file is a registry yet: no row in `docs/registries.csv` declares them, no test gates them, and no view renders them.

- [`section-verdicts.md`](section-verdicts.md): a keep, move or cut verdict for each section of `docs/environment/`, and a proposed shape for the folder.
- [`features-draft.csv`](features-draft.csv): a draft registry of the features each assistant's harness offers, with the date each arrived and the evidence for that date.

## The draft schema

One row is one feature of one harness. The key is `harness` + `kind` + `source` + `name`. `name` is `*` on a row that stands for a whole MCP server, connector or family.

| Column | Holds |
| --- | --- |
| `harness` | `claude-code`, `gemini-cli`, `antigravity`, or `codex` |
| `kind` | `tool` (something the model can call), `event` (a point where a hook can run), or `limit` (an observed ceiling, refusal or behaviour of the environment) |
| `family` | Where the feature comes from: `built-in`, `mcp`, `connector`, `skill`, `extension`, or, for a limit that belongs to no tool, `environment` |
| `source` | The MCP server, connector or extension that provides a tool, as normalized from its prefixes (the session records name `claude-code-remote` three ways: a UUID, `Claude_Code_Remote` and `claude-code-remote`); for a limit, the tool or layer it constrains; blank for a built-in tool |
| `name` | The tool's name as the model calls it, without the MCP prefix; for a limit, a slug |
| `summary` | One line: what the tool does, or what the limit is with its measured value |
| `version` | For Claude Code, the release whose changelog line dates the row, as in `hook-events.csv` |
| `arrived` | The date the feature arrived, `YYYY-MM-DD`; blank where no source gives one |
| `basis` | How `arrived` was found. `changelog`: a Claude Code changelog line announces the feature, dated by that release's npm publish. `changelog-mention`: the earliest changelog line that names or describes the feature without announcing it, often a fix, so the date is an upper bound. `release-notes`: a vendor's release notes or changelog announce it. `repo-history`: the first release of the vendor's repository that contains the feature's source file, an inferred date. `first-use`: the earliest session record that calls it. `observed`: the date a measurement was recorded in `docs/environment/`. `documented`: the platform's documentation states it, undated. `docs-only`: the vendor documents the feature with no date |
| `evidence` | A link that shows the date: the changelog, the release, the session record, or the section that recorded the observation |
| `first_use` | The earliest session record in web-tools-private `sessions/YYYY/MM/*.json` whose `tools` field counts a call to the tool, for every tool row whatever the basis |
| `first_use_session` | That record's `short` field, which opens its session page as `pages/session.html#id=<short>` |
| `prose` | For a limit, the section of `docs/environment/` that keeps the reasoning, workaround or incident a row cannot hold; blank where none is needed |

**First use bounds when we noticed a tool, not when it shipped.** The archive's Claude Code records begin 2026-07-29, its Codex records 2026-06-01 and its Antigravity records 2026-09-12, so a first use on or near those dates means only that the tool existed by then. A tool offered in this session's tool list on 2026-12-01 and never called has a blank `first_use`.

## Open choices for the owner

1. **One registry with `kind`, or one per kind.** The draft is one file, so a single schema and a single Map tab can list events, tools and limits together, filtered by `kind`. The case for separate files is that the three kinds share only half their columns: `source` and `first_use` mean nothing for an event, and `prose` means nothing for most tools. The rule in [`docs/registries.md`](../../../../docs/registries.md) that one property about one target answers to one registry holds either way, since no target appears under two kinds.
2. **How `docs/hook-events.csv` migrates.** Its 33 rows map onto `kind: event`, `harness: claude-code`, `family: built-in` with `version` and `released` becoming `arrived` and the evidence link, `phase` becoming a column the other kinds leave blank, and `basis` values `changelog` and `package` both kept. Three paths: (a) move the rows and retire the file, updating `hook-events.test.mjs` and the Events tab's loader; (b) keep the file as the events slice, with the feature registry declaring `inherits: hook-events` for its events and holding only tools and limits; (c) leave events out of the feature registry entirely and name the two registries as siblings. (b) changes nothing the Events tab reads today.
3. **What a limit row is.** The draft treats a limit as a dated observation that stays true until a later probe says otherwise. A limit can change without notice (the Chromium build moved on 2026-10-28; `web.archive.org` was reachable in one container and refused in the next), so a row may need a `checked` date distinct from `arrived` and a way to retire it. A limit is also often about one session's container, not the harness, and `environment` as a family is this draft's invention, outside the five families the inquiry named.
4. **Where other harnesses' dates come from.** Gemini CLI publishes per-release notes on GitHub; Codex CLI publishes releases and a changelog; Antigravity publishes neither per tool. Rows for those harnesses mostly carry `docs-only` or `first-use`, and the Codex and Antigravity records name tools the vendors do not document (`codex_apps:*`, `manage_task`), so names were taken from the records where the docs are silent.
5. **Currency.** The draft is a one-time scan. Keeping it current needs a check against the Claude Code changelog (the same one `hook-events.csv` used) and a periodic first-use pass over the session records; `get_session`'s `external_metadata.turn_handoff.tools` would give availability per session if records kept it.
