# Section verdicts for docs/environment/

A proposal for the inquiry [environment-in-harness](../../environment-in-harness-swztcn.md), questions 3 and 4. Each row is one `##` or `###` section of a file in [`docs/environment/`](../../../../docs/environment/) as it stood at `b01227f` on 2026-12-01. Nothing here edits those files; the wording of any change waits on the owner.

**Verdicts.** *Keep* means the section stays as prose. *Move* means its facts become rows in the draft feature registry ([`features-draft.csv`](features-draft.csv)) or in a registry that exists; a *residue* is the part a row cannot hold, and it stays as prose, shortened, unless the row names another home. *Cut* means a view, a registry, a skill or the platform's own documentation already says what the section says.

**Programs.** The program column follows `.web-tools.json` `programs[].governs`. Sessions governs `extending.md`; Testing governs `testing.md`; no program governs the other files ([unclaimed-docs](../../unclaimed-docs-i3r4dt.md)).

**Lifetimes constraint.** [`lifetimes.json`](../../../../docs/environment/lifetimes.json), the data behind the Map view's Lifetimes tab, cites eight `container.md` headings by anchor, and `node/test/lifetimes.test.mjs` holds each citation to a real heading. A container.md section the tab cites is kept here even where its facts could be rows, unless the citation moves with it.

## README.md (no program)

| Section | Lines | Verdict | Covered by, or residue | What a cut or move loses |
| --- | --- | --- | --- | --- |
| Claude Code Cloud Environment | 6-23 | Keep, rewritten | Becomes the pointer to the Map view's Events, Tools and Lifetimes tabs and the surviving files | Nothing; it is an index |
| Antigravity Local Host Environment | 24-31 | Keep, rewritten | Index entry for `antigravity-local.md` | Nothing |
| Harness Comparison | 32-39 | Cut | Goes with `harness-comparison.md` (below) | Nothing beyond that file |
| Updating these docs | 40-51 | Keep, amended | The dating rule stays for prose; a dated observation becomes a row with `arrived` and `evidence`; the probe preference stays. Absorbs container.md's Evidence limits | The claim that these files are the "single source of truth", which the rows would end |

## harness-comparison.md (no program)

| Section | Lines | Verdict | Covered by, or residue | What a cut or move loses |
| --- | --- | --- | --- | --- |
| 1. What Is "The Harness"? | 9-21 | Move | A row in `docs/glossary/terms.csv` for *harness* (senses, hands, boundaries, memory, interface) | The five-facet definition, unless the glossary row takes it |
| 2. Side-by-Side Matrix | 22-36 | Cut | Host and reach: [`docs/machines.csv`](../../../../docs/machines.csv) (Map view); hooks and tools: the Events tab and the draft registry; session capture: the Sessions view; attribution: `AGENTS.md` | The host name `T14MAY23`, which machines.csv does not hold, and the one-glance contrast; dated 2026-10-01 |
| 3. Cross-Harness Continuity | 37-51 | Cut | `AGENTS.md` and `docs/machines.md` state the shared conventions; the import path is in web-tools-private | The pointer to `sessions/tools/import_antigravity.py` |

## antigravity-local.md (no program)

| Section | Lines | Verdict | Covered by, or residue | What a cut or move loses |
| --- | --- | --- | --- | --- |
| 1. The Local Host | 9-23 | Cut | The `lenovo` row of `docs/machines.csv` | The checkout folder on that machine, which harness-comparison §3 also names |
| 2. Process Architecture | 24-49 | Keep | Mechanism the import and automation scripts depend on: `language_server.exe`, the `hub` and `cli` subclient modes, OAuth token location | A decision: run automation with `--subclient_type=cli` so it stays off the phone feed |
| 3. Storage Topology | 50-79 | Keep | The paths `import_antigravity.py` reads; could relocate beside that script | The only map of `~/.gemini/antigravity/` |
| 4. Session Records & The Tombstone Protocol | 80-101 | Keep | Procedure learned from an incident | The workaround: `killed = 1` and blank title, since a deleted row survives in Cloud Hub |
| 5. Headless Worker Profiles | 102-109 | Keep | Procedure | The distinct `installation_uuid` rule |

## capabilities.md (no program)

The opening probing discipline (lines 10-21) sits before the first heading and is kept: it is the method every limit row's `basis: observed` relies on.

| Section | Lines | Verdict | Covered by, or residue | What a cut or move loses |
| --- | --- | --- | --- | --- |
| Runtime basics | 23-31 | Cut | Node version: `check-tools`; Chromium: the Browsers section | A 2026-05-30 Node version. The line "GitHub actions go through the GitHub MCP tools, not `gh`" is stale: the platform prompt of 2026-12-01 says `gh api` REST works and GraphQL is refused |
| SessionStart hooks: a per-hook size ceiling | 32-67 | Move | Row `hook-output-preview`. Residue: how to detect a cut (the transcript's `hook_success` pair, read by `record.py` into `startup_delivery`), which extending.md's Adding a plugin hook links | The measurements (1,997-byte preview, 29.4 KB bound, `OUTPUT_BUDGET` 28,000), dated 2026-08-30, go to the row |
| Git transport: a per-push size ceiling | 68-88 | Move | Row `push-body-ceiling`. Workaround: the `sandbox-traps` skill already gives it | The 90 to 130 MB batches that cleared, which the row's summary keeps |
| Git transport: a fetched ref can be stale | 89-116 | Move | Row `stale-fetched-ref`. Residue: the three-step corrected move (read `base.sha` from the API, fetch that SHA, merge), which no skill holds; add it to `sandbox-traps` or keep it here | The incident (405 on merge, 422 on update-branch) and the rule to re-read the base before every merge attempt |
| Toolchain: `check-tools`, and what it omits | 117-159 | Move | Row `check-tools-omits`. Residue: the `cryptography` panic workaround stays as prose | The installed-but-unlisted inventory (Ruby, PHP, PostgreSQL, Redis, bun) as of 2026-05-30, likely stale; the spaCy note that `click` must be installed first, which nothing else holds |
| Network access: two gates | 160-210 | Move | Rows `browser-egress-retries`, `github-proxy-branch-delete`, `github-proxy-sibling-repo`, `deny-header`. Residue: the interception rationale belongs to `testing.md` and `docs/headless-vendoring.md`, which already hold it. One inbound link (`skills/wayback`) | The three origin behaviours misread as denials (api.github.com 403, GCS bucket 403, docs.github.com 503). Conflict to settle: this section says a push to `main` lands, while container.md quotes the platform docs that pushes are restricted to the current branch |
| GraphQL: cannot be sent, can be typechecked | 211-233 | Move | Row `graphql-refused`. Residue: the offline typecheck is owned by `npm run graphql-schema` and its test | The general move (a static schema turns acceptance into a typecheck), one sentence |
| Browsers / headless rendering | 234-292 | Move | Rows `chromium-build`, `chromium-image-ahead-of-pin`, `chromium-no-h264`, `webkit-absent`. Residue: the symlink folder for a pinned Playwright and the WebKit install recipe stay as procedure (or move to `testing.md`) | The smoke-test commands; the observation that WebKit refuses synthetic `Touch` events |
| Surfacing files to the user: the file card | 293-312 | Move | Into the `SendUserFile` tool row's summary; when to send one is in `docs/CONVERSATION.md` (A file card) | The observed type-to-rendering map (images inline; HTML, ZIP, MP3 as a download chip) and the note that the agent cannot see it |
| WebSearch is metered per session | 313-335 | Move | Row `websearch-budget` | The fan-out incident (45 of 541 refused across 19 agents) and the observation that WebFetch is not metered, which the row keeps in one clause |
| Subagents share the container | 336-379 | Move | Rows `subagent-cap`, `workflow-cap`. Residue: the fan-out operating rules (reconcile against `ListAgents`, output on disk is not a finished agent, a validator named in the prompt) fit the `scour` or `gold-set` skill better than an environment file | The 124-agent cost figures. Stale: "The Agent tool has no effort parameter"; this session's Agent tool takes `effort` |
| Subagent transcripts are durable | 380-397 | Keep | Short, linked once (from the session archive work), and procedural: distil while the environment lives | The WebFetch summarizer contaminant, which could also go in the `WebFetch` row |
| `web.archive.org` is gated per container | 398-437 | Move | Row `wayback-per-container`; the `wayback` skill already carries the probe and the reach rule. Residue: "a reachability note without a container boot time is not evidence" joins the probing discipline | The diagnosis narrative (container swap shown by `/proc/uptime`) |

## container.md (no program)

| Section | Lines | Verdict | Covered by, or residue | What a cut or move loses |
| --- | --- | --- | --- | --- |
| Environment | 7-16 | Keep, shortened | Cited by Lifetimes. The resource limits move to row `resource-limits` | Nothing; the facts are the platform's documentation |
| Persistent state | 17-28 | Keep | Cited by Lifetimes | Nothing |
| What `~/.claude` carries | 29-53 | Keep | Cited by Lifetimes; holds the finding that account skills sync every container while plugins pin at the snapshot | Nothing |
| A session's own files outlive its VM | 54-130 | Keep, split | Cited by Lifetimes. Lines 85-129 are about refreshing the plugin and the `node_modules` pin, not about a session's files; they read better under their own heading or in extending.md | A decision (the refresher matches `startup\|resume`) and a measured disagreement with the docs on mid-session plugin updates (CLI 2.1.220, 2026-07-30) |
| What the account's setup script must do | 131-176 | Keep | Cited by Lifetimes and linked from extending.md; procedure with its reasons | Nothing |
| The session transcript | 177-209 | Keep, corrected | Cited by Lifetimes | Stale: "no MCP tool that enumerates them"; `claude-code-remote` `list_sessions` and `list_events` do, first used 2026-08-09 and 2026-10-02 in the session records |
| The prompt cache | 210-221 | Move | Row `prompt-cache-ttl`. Residue: the terms *prompt-cache TTL*, *cache cliff* and *idle re-load* stay, since `lib/kits/session-usage.js` and Lifetimes use them; linked once | The 58-to-62-minute measurement and the web-tools#1283 incident go to the row's evidence |
| Repository observations | 222-246 | Cut | The shallow-clone rule is in the `sandbox-traps` skill; the GitHub proxy is the platform's documentation | The 2026-05-30 observations (loopback origin URL, stale local `main`) and their probe commands. The proxy sentence conflicts with capabilities.md (above) |
| Concurrent sessions | 247-254 | Keep | Cited by Lifetimes | Nothing |
| Added repositories | 255-270 | Move | Row `added-repo-no-ui` (on the `add_repo` tool). Residue: the pointer to `docs/github/github-surfacing.md`; linked once | The report's caveat that it was not reproduced |
| Evidence limits | 271-282 | Keep, relocated | Into README's Updating these docs, where it governs every observation | Nothing |

## extending.md (Sessions program)

| Section | Lines | Verdict | Covered by, or residue | What a cut or move loses |
| --- | --- | --- | --- | --- |
| Hooks (the table) | 5-40 | Cut | Events tab (each `hooks.json` registration under its event), `docs/harness.csv` (each file's role), the Tests registry (its test). Residue: the opening paragraph naming the three sources of hooks | The one-table view across git hooks, dispatched scripts and plugin hooks; the git hooks appear in the Events tab only as harness.csv routes |
| SessionStart checkout delegates | 41-79 | Keep | Linked twice; the reason for two halves (no race under parallel dispatch). Three links in `python/swarm/runs/prebuild-bold/ledger.json` name `#what-no-hook-covers`, a heading that does not exist; giving that paragraph a heading would fix them | Nothing |
| Stop: the session recorder | 80-92 | Keep | Behaviour the Events tab cannot state: Stop fires on idle, not per message | Nothing |
| SessionStart: the session-logging directive | 93-99 | Cut | The header of `invoke-session-logging.sh`, which the section already defers to; the Context tab's `hook-invoke-session-logging` row | One sentence on the default store name |
| SessionStart: the environment report | 100-107 | Cut | The Context tab's `hook-environment-report` row and the script header | The sample output line |
| Adding a plugin hook | 108-136 | Keep | Procedure, each item a trap | Nothing |
| The session dispatcher | 137-179 | Keep | Linked three times; the reason a dispatcher exists | Nothing |
| Settings | 180-201 | Cut | The scope table is the platform's documentation; this setup's two settings files are Context tab rows (`wt-settings`, `env-setup`) | The note that `.claude/settings.json` is unread when the root sits above the checkouts, already in The session dispatcher |
| Components | 202-209 | Cut | The platform's documentation; the draft registry's `family` column names the same families | Nothing local |
| Context cost | 210-216 | Move | A `limit` row (`plugin-always-on-cost`) or a Context tab column. Residue: the `claude plugin details` command; linked once | The 2026-09-27 measurement (about 10,400 always-on tokens) goes to the row |

## testing.md (Testing program)

The Testing program decides these; the verdicts are this worker's reading only. The file is procedure, so most of it stays.

| Section | Lines | Verdict | Covered by, or residue | What a cut or move loses |
| --- | --- | --- | --- | --- |
| Choose which tests to rerun | 20-41 | Keep | Linked once | Nothing |
| npm run shot | 42-93 | Keep | Procedure | Nothing |
| What renders: three page categories | 94-111 | Keep | Procedure | Nothing |
| Limits | 112-133 | Keep | Repo-specific workarounds (typography alias, Pages serves `main`) | Nothing |
| Measuring horizontal overflow | 134-146 | Keep, shortened | `npm run shot -- --measure` implements the measurement | The carousel exclusion rule |
| Measuring the rendered ink | 147-191 | Keep | Technique no tool implements | Nothing |
| npm run preview | 192-212 | Keep | Procedure | Nothing |
| npm test: unit suites | 213-256 | Keep | Lessons the suite does not enforce | Nothing |
| Rolling jsdom + Alpine by hand | 257-276 | Cut | `node/test/bootstrap.mjs` encodes every item | The recipe for a script outside `bootstrap.mjs` |
| Gotchas | 277-292 | Keep | Traps | Nothing |
| x-show hides on a tick | 293-319 | Keep | A misdiagnosis it prevents | Nothing |
| Fallback: driving Chromium directly | 320-341 | Keep | The `--ignore-certificate-errors` reason; could absorb capabilities.md's browser residue | Nothing |
| Parsing / testing HTML without a browser | 342-351 | Cut | General knowledge an assistant has | The happy-dom note |
| Tailwind generates a toggled utility lazily | 352-393 | Keep | A correction with a design consequence (assembled class names) | Nothing |

## Counts

| File | Keep | Move | Cut |
| --- | --- | --- | --- |
| README.md | 3 | 0 | 1 |
| harness-comparison.md | 0 | 1 | 2 |
| antigravity-local.md | 4 | 0 | 1 |
| capabilities.md | 1 | 11 | 1 |
| container.md | 8 | 2 | 1 |
| extending.md | 4 | 1 | 5 |
| testing.md | 12 | 0 | 2 |
| **All 60** | **32** | **15** | **13** |

Outside testing.md the split is 20 keep, 15 move, 11 cut. Every move in capabilities.md but two leaves some residue in prose; the file-card and WebSearch sections leave none outside a row.

## Stale or conflicting text found while reading

1. capabilities.md Runtime basics: "not `gh`" no longer holds; `gh api` REST works.
2. capabilities.md Subagents: the Agent tool now takes `effort`.
3. container.md The session transcript: `list_sessions` and `list_events` enumerate sessions.
4. capabilities.md Network access and container.md Repository observations disagree on whether a push can reach a branch other than the session's.
5. `#what-no-hook-covers` is linked but has no heading.

## Proposed shape

| File | Fate | Holds |
| --- | --- | --- |
| `README.md` | Kept, rewritten | Points first at the Map view: Events (when things run), the proposed Tools tab (what an assistant can call, and each observed limit, from the feature registry), Lifetimes (what survives what), and Machines. Then lists the files below, then Updating these docs with Evidence limits folded in. |
| `capabilities.md` | Kept, about a third its size | The probing discipline, then only the residues: hook-cut detection, the stale-ref procedure, the `cryptography` workaround, the Chromium pin workaround and WebKit recipe, subagent transcripts. Each row in the registry links its residue by anchor. A rename to `probes.md` or `workarounds.md` would say what is left, though it would break inbound links. |
| `container.md` | Kept, trimmed | The Lifetimes sources, the setup-script procedure, the transcript, and the cache terms. The plugin-refresh half moves under its own heading. |
| `extending.md` | Kept, trimmed | Delegates, Stop, Adding a plugin hook, the dispatcher. The hooks table, Settings and Components go. |
| `testing.md` | Kept | The Testing program's call. |
| `antigravity-local.md` | Kept, without §1 | Engine, storage, tombstones, worker profiles. |
| `harness-comparison.md` | Removed | Its matrix is the Machines and Tools views; its definition goes to the glossary. |
| `lifetimes.json` | Kept | Its citations still resolve, since every cited heading stays. |

By line count, the cuts and moves would take the folder's 1,539 prose lines to roughly 1,050, most of what remains being testing.md (393 lines) and the Lifetimes sources in container.md.
