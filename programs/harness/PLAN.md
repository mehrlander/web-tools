# Plan: a Harness program

As of 2026-11-28. This plan proposes a sixth program, provisionally named Harness, with the draft charter [README.md](README.md).

The program would govern how agents' capacity is put to use, including what a session may do without the owner, how it reads the owner's intention, and when and how it asks. The owner asked for creation and realignment together in [Content's 11/28 turn](../../pages/turn.html#id=39b6c9ca&at=2026-11-28T22:16:12.170Z).

The plan assesses the five existing programs: [Alignment](../alignment/README.md), [Content](../content/README.md), [Discovery](../discovery/README.md), [Sessions](../sessions/README.md) and [Testing](../testing/README.md). It then proposes the paths Harness would govern and gives a disposition for each piece of unlanded work the change touches. The owner's decisions are under [Decisions for the owner](#decisions-for-the-owner), and the order of work under [Sequence](#sequence).

## Terms

- **Program:** a declared concern with a charter at `programs/<name>/README.md` and a list of governed paths under `programs` in [`.web-tools.json`](../../.web-tools.json), defined in [CONSTELLATION.md](../../docs/CONSTELLATION.md#projects-and-research).
- **Governed path:** an entry in a program's `governs` list. An entry ending in `/` covers every file under it. A file belongs to one program ([programs skill](../../skills/programs/SKILL.md)).
- **Standing session:** the long-running Claude Code session that holds a program's manager role, named by `programs[].session`. Each session's record is on its [session page](../../pages/session.html), cited below by the first eight characters of its id.
- **User call:** one question for the owner, kept as a JSON file in web-tools-private's [`user-calls/`](https://github.com/mehrlander/web-tools-private/tree/main/user-calls) folder and answered on its page in the Web Tools app ([user-calls skill](../../skills/user-calls/SKILL.md)).
- **Unlanded work:** a pull request, branch or user call whose change has not reached `main`.
- **Closing state:** the marker that ends each reply, such as 🟢 Ready to continue, listed in [CONVERSATION.md](../../docs/CONVERSATION.md#every-reply).
- **Doc-hold rule:** the rule proposed in [web-tools#1509](https://github.com/mehrlander/web-tools/pull/1509) that documentation edits wait on `claude/docs-*` branches for the owner's sign-off while other work merges.
- **Errand:** a task one assistant leaves for another (Claude, Codex or Gemini), kept in web-tools-private's [`errands/`](https://github.com/mehrlander/web-tools-private/tree/main/errands).
- **Container growth:** the disk a cloud session's container accumulates, which Alignment's standing session proposes to measure.
- **`harness.csv`:** the registry [`docs/harness.csv`](../../docs/harness.csv). The [charter](README.md) distinguishes the registry's scope from the program's.

## Sources

- The five charters and their `manager.md` files under [`programs/`](../), such as [`alignment/manager.md`](../alignment/manager.md).
- `programs` in [`.web-tools.json`](../../.web-tools.json) on `main` at `8d4841f3`, and [`registries.csv`](../../docs/registries.csv).
- The open pull requests in web-tools and web-tools-private.
- The open user calls, listed by [`user-call.py`](../../skills/user-calls/user-call.py) `list`.
- The notes addressed to each charter, and the recent turns of the five declared program sessions.

Counts of governed files come from matching each `governs` entry against `git ls-files` by the [programs skill](../../skills/programs/SKILL.md)'s rule.

## Assessment

### 1. No program governs the hooks, setup and agent definitions

Of the files that equip, gate or instruct a session, two have a governing program, both Sessions: [`reply-check.py`](../../skills/hooks/reply-check.py) and [`user-call.md`](../../docs/envelopes/user-call.md). No program governs these:

| Path | Files | What it does for a session |
| --- | --- | --- |
| [`skills/hooks/`](../../skills/hooks/) except [`reply-check.py`](../../skills/hooks/reply-check.py) | 30 | every Claude Code hook the portable plugin runs |
| [`.claude/`](../../.claude/), [`.claude-plugin/`](../../.claude-plugin/) | 5 | environment setup, session-start scripts, the plugin package |
| [`.githooks/`](../../.githooks/) | 3 | the commit and merge gates |
| [`plugins/`](../../plugins/) | 15 | the `h` plugin's house-policy skills |
| [`skills/agents/`](../../skills/agents/) | 18 | the review-panel and critic agent definitions |
| [`skills/tend/`](../../skills/tend/), [`skills/user-calls/`](../../skills/user-calls/), [`skills/claude-errands/`](../../skills/claude-errands/) | 6 | preparing decisions for the owner, filing user calls, taking errands |
| [`harness.csv`](../../docs/harness.csv), [`context-sources.csv`](../../docs/context-sources.csv), [`agents.csv`](../../docs/agents.csv), [`skills/manifest.csv`](../../skills/manifest.csv) | 4 | the inventories of hooks, context sources, agents and skills |
| [`docs/environment/extending.md`](../../docs/environment/extending.md), [`docs/MARKETPLACE.md`](../../docs/MARKETPLACE.md) | 2 | the hooks this repo runs, and how the plugin is distributed |
| [`house-policies.json`](../../lists/house-policies.json) and its generated [`house-policies.md`](../../docs/house-policies.md) | 2 | `h:bold`, the one written rule on owner involvement |

Four of the ungoverned hooks enforce autonomy rules in code:

- [`commit-consent.py`](../../skills/hooks/commit-consent.py) refuses a commit that files a task or rewrites a governing document without consent.
- [`ask-question-guard.sh`](../../skills/hooks/ask-question-guard.sh) refuses the `AskUserQuestion` tool.
- [`send-later-guard.sh`](../../skills/hooks/send-later-guard.sh) refuses any scheduled check-in other than the one the check-in hook ([`check-in.py`](../../skills/hooks/check-in.py)) schedules.
- [`warn-governing-docs.sh`](../../skills/hooks/warn-governing-docs.sh) tells the model that a documentation edit needs "the user's specific permission".

On 11/28 at 05:28, Discovery's standing session ([`8873f981`](../../pages/session.html#id=8873f981)) named the [`warn-governing-docs.sh`](../../skills/hooks/warn-governing-docs.sh) message as one cause of a habit. The habit is quoting a document in chat instead of committing the edit. No program reviews a change to any of these four hooks.

### 2. Sessions names these areas but governs few of their files

The [Sessions charter](../sessions/README.md) opens with "what equips and runs a session". It lists two areas that cover these files: Resources (skills, agents, instructions and settings, from [`context-sources.csv`](../../docs/context-sources.csv)) and Automation (the hooks indexed in [`harness.csv`](../../docs/harness.csv)). Its `governs` list names none of those registries and one hook. The Map view's harness tab is declared as a Sessions view.

Pending [web-tools#1506](https://github.com/mehrlander/web-tools/pull/1506) would split Resources into Skills, Agents and Context areas, inside Sessions. Harness would take the shared setup and operation within Resources and Automation. If that split is adopted, absorb or supersede the affected parts of [web-tools#1506](https://github.com/mehrlander/web-tools/pull/1506) in the adoption change.

### 3. The proposed Sessions boundary conflicts with Alignment's charter

On 11/28, Content's standing session ([`39b6c9ca`](../../pages/session.html#id=39b6c9ca)) proposed to the owner that Sessions keep "the record of a session (records, captions, continuity)". The [Alignment charter](../alignment/README.md) already lists "Session records and chats" as an Alignment area. Alignment's standing session ([`c145e062`](../../pages/session.html#id=c145e062)) has put a related split to the owner in chat: Alignment owns container growth, and Sessions owns the record format. The realignment needs to distinguish session records, exported chat archives and container growth before their charter boundaries change.

### 4. [`harness.csv`](../../docs/harness.csv) does not list Harness's files

The registry's row in [`registries.csv`](../../docs/registries.csv) covers all of [`node/`](../../node/) and [`python/`](../../python/) except [`node/test/`](../../node/test/), plus [`.githooks/`](../../.githooks/), [`.claude/`](../../.claude/), [`skills/hooks/`](../../skills/hooks/) and [`.github/workflows/`](../../.github/workflows/). It has 386 rows:

| Rows | Kind |
| --- | --- |
| 230 | [`node/render/scenarios/`](../../node/render/scenarios/) drivers |
| 32 | [`node/build/`](../../node/build/) generators |
| 13 | already governed: Testing 8, Sessions 3, Discovery 2, such as [`python/showing.py`](../../python/showing.py) and [`python/probes.py`](../../python/probes.py) |
| 111 | the rest: 49 in [`python/`](../../python/), 21 in [`node/`](../../node/), 29 in [`skills/hooks/`](../../skills/hooks/), 6 workflows, 3 in [`.claude/`](../../.claude/), 3 in [`.githooks/`](../../.githooks/) |

Taking the registry's rows as Harness's governed paths would claim build tooling and other programs' scripts.

### 5. The working autonomy policy is in notes and chat

On 11/21 the owner put the question this way: "How should a session be? And what should it run with? And what should it wait on? And when should it ask for input?" ([`c35df1c1`](../../pages/session.html#id=c35df1c1)). General guidance already exists in `h:bold` and tend. The rules sit in five files, governed by Sessions or by no program:

| Rule | File | Program |
| --- | --- | --- |
| `h:bold` | [`house-policies.json`](../../lists/house-policies.json) | none |
| "Ripen the open decision" | [tend](../../skills/tend/SKILL.md) | none |
| step 2, on directional commitment | [`check-in.py`](../../skills/hooks/check-in.py) | none |
| the `reversible` field | [`user-call.md`](../../docs/envelopes/user-call.md) | Sessions |
| "directional commitment", "two-way door" | web-tools-private's [`lists/useful.json`](https://github.com/mehrlander/web-tools-private/blob/main/lists/useful.json) | none |

The mandates sessions act on are in charter notes and chat:

- "merge code, hold documentation": a Sessions charter note of 11/27, and the owner on 11/28 at 03:41 ([`28cc5a0f`](../../pages/session.html#id=28cc5a0f));
- "Be bold, push ahead": the owner to Alignment, 11/28 at 20:30 ([`c145e062`](../../pages/session.html#id=c145e062));
- the doc-hold rule in [web-tools#1509](https://github.com/mehrlander/web-tools/pull/1509), which edits Content's [doc-craft](../../skills/doc-craft/SKILL.md) skill.

On 11/28 the Sessions standing session relayed the owner's merge mandate to its workers and to Testing. Those sessions acted on it. Content's standing session declined to act on the same relay until the owner confirmed it. The [original 03:41 instruction](../../pages/turn.html#id=28cc5a0f&at=2026-11-28T03:41:40.778Z) authorizes orchestration and code merges while preserving documentation calls for the owner. The first application below tests how the existing guidance and the particular mandate work together.

### 6. Other overlaps, gaps and conflicts

No file is claimed by two programs on `main`. Of 2,601 tracked files, 1,929 are claimed by none; most are pages, kits and data outside any program's concern.

Registries that the program pages read have no governing program:

| Registry | Read by |
| --- | --- |
| [`agents.csv`](../../docs/agents.csv), [`context-sources.csv`](../../docs/context-sources.csv), [`harness.csv`](../../docs/harness.csv), [`skills/manifest.csv`](../../skills/manifest.csv) | Sessions |
| [`machines.csv`](../../docs/machines.csv) | Testing |
| [`docs.csv`](../../docs/docs.csv), [`pages.csv`](../../pages/pages.csv) | Content |
| [`peeves.csv`](../../skills/peeves/peeves.csv) | Content, whose claim on [`skills/peeves/`](../../skills/peeves/) waits on the owner |
| [`board.csv`](../../tracker/board.csv) | Alignment |

Pending pull requests edit the same charters:

| File | Pull requests |
| --- | --- |
| [`programs/sessions/README.md`](../sessions/README.md) | [web-tools#1505](https://github.com/mehrlander/web-tools/pull/1505), [web-tools#1506](https://github.com/mehrlander/web-tools/pull/1506) |
| [`programs/content/README.md`](../content/README.md) | [web-tools#1474](https://github.com/mehrlander/web-tools/pull/1474), [web-tools#1520](https://github.com/mehrlander/web-tools/pull/1520) |
| [`programs/discovery/README.md`](../discovery/README.md) | [web-tools#1516](https://github.com/mehrlander/web-tools/pull/1516), [web-tools#1520](https://github.com/mehrlander/web-tools/pull/1520) |
| [`.web-tools.json`](../../.web-tools.json) | [web-tools#1481](https://github.com/mehrlander/web-tools/pull/1481), [web-tools#1506](https://github.com/mehrlander/web-tools/pull/1506), [web-tools#1526](https://github.com/mehrlander/web-tools/pull/1526) |

Errands have no program. The [claude-errands skill](../../skills/claude-errands/SKILL.md), the errands README ([web-tools-private#231](https://github.com/mehrlander/web-tools-private/pull/231)) and the tickets work ([web-tools#1524](https://github.com/mehrlander/web-tools/pull/1524)) sit under none. Two Codex branches in web-tools-private, [`codex/antigravity-worker-auth`](https://github.com/mehrlander/web-tools-private/tree/codex/antigravity-worker-auth) and [`codex/gemini-summary-reliability`](https://github.com/mehrlander/web-tools-private/tree/codex/gemini-summary-reliability), hold commits made after their pull requests merged.

No program governs the [programs skill](../../skills/programs/SKILL.md). The skill uses "run" without defining it, and Alignment's standing session has proposed a definition to the owner.

## Proposed governed paths

The proposed initial list covers shared setup, delegation and autonomy machinery:

- [`.claude/`](../../.claude/) and [`.claude-plugin/`](../../.claude-plugin/).
- [`hooks.json`](../../skills/hooks/hooks.json), [`check-in.py`](../../skills/hooks/check-in.py), [`commit-consent.py`](../../skills/hooks/commit-consent.py), [`ask-question-guard.sh`](../../skills/hooks/ask-question-guard.sh), [`send-later-guard.sh`](../../skills/hooks/send-later-guard.sh) and [`warn-governing-docs.sh`](../../skills/hooks/warn-governing-docs.sh).
- [tend](../../skills/tend/), [user-calls](../../skills/user-calls/) and [claude-errands](../../skills/claude-errands/).
- [`harness.csv`](../../docs/harness.csv), [`context-sources.csv`](../../docs/context-sources.csv), [`agents.csv`](../../docs/agents.csv) and [`skills/manifest.csv`](../../skills/manifest.csv).
- [`extending.md`](../../docs/environment/extending.md) and [`MARKETPLACE.md`](../../docs/MARKETPLACE.md).

The listed paths are unclaimed in the manifest used by this assessment. Recheck ownership when preparing the adoption change; other paths in finding 1 remain outside this initial list.

The list does not take all of [`skills/hooks/`](../../skills/hooks/) or [`skills/agents/`](../../skills/agents/) by folder. The [programs skill](../../skills/programs/SKILL.md) gives each file one governing program; a file's location does not settle which concern it serves:

| Example | Proposed responsibility |
| --- | --- |
| [`house-style-critic.md`](../../skills/agents/house-style-critic.md), [`reading-column.py`](../../skills/hooks/reading-column.py) | Content keeps the page-design rules and their subject-specific review; Harness covers installation and invocation |
| [`reply-check.py`](../../skills/hooks/reply-check.py) | Sessions keeps the reply rules and their checker; Harness covers hook delivery |
| [`warn-governing-docs.sh`](../../skills/hooks/warn-governing-docs.sh) | Harness covers delivery and enforcement; a change to the documentation approval rule also needs Content review |
| [`program-files.sh`](../../skills/hooks/program-files.sh) | Harness covers hook delivery; a change to program matching or governance also needs Alignment review |

The registry files' rows do not transfer ownership of the files they describe. Keep subject-specific skill and agent packages together through review and landing.

The [errands folder](https://github.com/mehrlander/web-tools-private/tree/main/errands) is in web-tools-private, whose own manifest declares no programs. The charter names the folder; cross-repository file declarations remain a separate question.

## Boundary edits per program

Each edit below is a proposal for that program's reviewers and the owner.

- **Sessions:** replace Resources and Automation with a reference to Harness for shared agent setup and operation. Keep Reply, Showing, Forms and Skill Lab, and add Records for session capture, schema, readers and continuity. Keep [`reply-check.py`](../../skills/hooks/reply-check.py). Move the Map tabs `harness`, `agents`, `context` and `skills` to Harness with their declarations. Absorb the relevant area changes from [web-tools#1506](https://github.com/mehrlander/web-tools/pull/1506).
- **Alignment:** split "Session records and chats": Sessions takes the Claude Code record format, capture and readers; Alignment keeps exported chat archives, repository and archive placement, clone behavior, container growth and cleanup. Changes that reach both the recorder and its storage use both programs' reviews.
- **Content:** name Harness as the program that answers for the doc-hold rule. Content keeps governing the [doc-craft](../../skills/doc-craft/SKILL.md) file.
- **Testing:** name Harness as the program that governs [`harness.csv`](../../docs/harness.csv), whose `tested` column Testing reads.
- **Discovery:** none.
- **[`.web-tools.json`](../../.web-tools.json):** prepare Harness's scope, areas, governed paths, views and standing session alongside the affected programs' declarations. Alignment governs this file. The [sequence](#sequence) keeps adoption consistent with the charters.

## Dispositions of unlanded work

Each item gets one of three dispositions:

- **Land:** merge under the program that governs it now, after its own sign-off.
- **Harness review:** the item bears on Harness's proposed concern. Until adoption, use the current file and subject reviewers; the proposed transfer does not add a waiting dependency.
- **Ask:** the item waits on one of the owner's decisions below.

| Item | What it changes | Disposition |
| --- | --- | --- |
| [web-tools#1506](https://github.com/mehrlander/web-tools/pull/1506) | splits Sessions' Resources area into Skills, Agents and Context | Ask (Decision 2); absorb or supersede the affected changes in the integrated adoption PR |
| [web-tools#1509](https://github.com/mehrlander/web-tools/pull/1509) | the doc-hold rule in [doc-craft](../../skills/doc-craft/SKILL.md), and `held` in the [user-calls skill](../../skills/user-calls/SKILL.md) | Land under Content; Harness's Autonomy area cites it |
| [web-tools#1485](https://github.com/mehrlander/web-tools/pull/1485) | which closing state a reply ends on when two apply, and an `Unblocks:` line | Land in [CONVERSATION.md](../../docs/CONVERSATION.md) under Sessions; Harness names the rule |
| [web-tools#1512](https://github.com/mehrlander/web-tools/pull/1512) | give a link at the place it is to be opened | Land under Sessions |
| [web-tools#1499](https://github.com/mehrlander/web-tools/pull/1499) | the [check-in hook](../../skills/hooks/check-in.py)'s recap links each waiting question | Harness review; the link correction can land independently of an instruction-format pilot |
| [web-tools#1511](https://github.com/mehrlander/web-tools/pull/1511) | the messages of [`commit-consent.py`](../../skills/hooks/commit-consent.py) and [`warn-governing-docs.sh`](../../skills/hooks/warn-governing-docs.sh) name the user call | Harness review with Content on the approval procedure; file the user call it lacks |
| [web-tools#1533](https://github.com/mehrlander/web-tools/pull/1533) | the session detail caption's turn markers, and removal of its program emoji | Land under Sessions' code mandate |
| [web-tools#1532](https://github.com/mehrlander/web-tools/pull/1532), [web-tools-private#235](https://github.com/mehrlander/web-tools-private/pull/235) | a manual size report; automatic sampled history and publish-clone cleanup | Alignment reconciles duplicate measurement logic while retaining the intended capabilities. Review sampling cost, resumed sample history and cleanup before landing; neither PR is redundant solely because both measure sizes |
| [web-tools#1524](https://github.com/mehrlander/web-tools/pull/1524), [web-tools-private#231](https://github.com/mehrlander/web-tools-private/pull/231) | tickets, and the errands README | Harness review (Delegation); current reviewers can complete the work before adoption |
| [web-tools#1507](https://github.com/mehrlander/web-tools/pull/1507), [web-tools#1503](https://github.com/mehrlander/web-tools/pull/1503) | the docent and session-finder skills and their required agents | Keep each skill, agent and registration package together; Sessions reviews the method, Harness the shared invocation where affected |
| [web-tools#1493](https://github.com/mehrlander/web-tools/pull/1493) | the [owner-proxy](../../skills/agents/owner-proxy.md) agent's "Fit first" step | Content reviews the document-assessment method; Harness reviews shared agent use where affected |
| [web-tools#1474](https://github.com/mehrlander/web-tools/pull/1474) | Content's Pending sign-off process | Land under Content; its list overlaps [`user-call.py`](../../skills/user-calls/user-call.py) `held` |
| [web-tools#1477](https://github.com/mehrlander/web-tools/pull/1477) | Alignment's Ownership process, linked by [web-tools#1474](https://github.com/mehrlander/web-tools/pull/1474) | Land before the Content process or integrate the pair so the linked section exists |
| [web-tools#1534](https://github.com/mehrlander/web-tools/pull/1534) (Codex) | Alignment's process-improvement guide, new on that branch, including its case on how work passes between Claude, Codex and Gemini | Land under Alignment; Delegation reads that case |
| [web-tools#1505](https://github.com/mehrlander/web-tools/pull/1505) | the Sessions processes Find a session and Session cost | Land under Sessions, rebased after Decision 2 |
| [web-tools#1520](https://github.com/mehrlander/web-tools/pull/1520) | the boundaries map; edits three charters | Land under Alignment, rebased after the Harness boundary edits |
| Alignment's question on one instruction-file format | `kind: instructions` front matter for all text a script hands a model | Trial one file after an actual delivery problem calls for it (Decision 6); not an adoption dependency |
| Alignment's proposed definition of a "run" | defines a run in the [programs skill](../../skills/programs/SKILL.md) | Alignment reviews the skill (Decision 7); defining a run is a separate wording decision |
| user call [`b2664d00-topic-context-hook-row`](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/b2664d00-topic-context-hook-row.json) | a row in the hook table of [`extending.md`](../../docs/environment/extending.md), left out when [web-tools#1420](https://github.com/mehrlander/web-tools/pull/1420) merged | Harness review; reapply the row under current review |
| [`codex/antigravity-worker-auth`](https://github.com/mehrlander/web-tools-private/tree/codex/antigravity-worker-auth), [`codex/gemini-summary-reliability`](https://github.com/mehrlander/web-tools-private/tree/codex/gemini-summary-reliability) (web-tools-private) | commits to the errand scripts in [`errands/`](https://github.com/mehrlander/web-tools-private/tree/main/errands) made after their pull requests merged | Harness review; inspect the remaining commits against main before proposing a disposition |
| [`codex/usage-history`](https://github.com/mehrlander/web-tools/tree/codex/usage-history) (web-tools) | worker usage history and a [`harness.csv`](../../docs/harness.csv) row; [web-tools#1238](https://github.com/mehrlander/web-tools/pull/1238) closed unmerged | Compare remaining work with current worker-usage views before recommending a disposition |
| the session finder's question on earlier compaction | a start-up hook or `/autocompact` setting for standing sessions | Harness review (Setup); use evidence from current standing sessions |
| Testing's `REGISTRY_WRITE_TOKEN`, and the owner's question on Codex holding credentials | how agents obtain credentials | Harness review (Delegation); distinguish credential setup from work already possible without it |

## Decisions for the owner

Decisions 1 to 4 and 7 describe one proposed realignment. Assess them together: Harness's purpose and initial file ownership, Sessions' record and delivery work, and Alignment's repository, archive and storage work. The remaining questions can be tried on concrete cases without delaying adoption.

1. **Is the program named Harness?** Recommended: use Harness for the proposed concern, putting agents' capacity to use. Its initial work includes allocation, delegation and completion as well as asking or proceeding.
2. **Does Harness take the shared setup and operation in Sessions' Resources and Automation areas?** Recommended: yes. Absorb or supersede the affected parts of [web-tools#1506](https://github.com/mehrlander/web-tools/pull/1506) in the adoption PR, keeping subject-specific skills and critics with their subject programs. See finding 2.
3. **Which program keeps the record of a session?** Recommended: Sessions keeps capture, record format, readers and continuity; Alignment keeps exported chat archives, storage placement, clone behavior and container growth. Review changes crossing the recorder and storage together. See finding 3.
4. **Does Harness govern every row of [`harness.csv`](../../docs/harness.csv), or an explicit list of shared agent-operation paths?** Recommended: the initial list under [Proposed governed paths](#proposed-governed-paths), including the registry files. Recheck the list against intervening changes in the adoption PR. See finding 4.
5. **Which program governs [`house-policies.json`](../../lists/house-policies.json), which holds `h:bold`?** Recommended: Content governs the file, and Harness names `h:bold` in its charter. The list's other policies are writing and placement rules.
6. **Should text a script hands a model share one instruction-file format?** Recommended: first trial one file against an observed delivery or review problem. Hook messages, prompt files and subagent briefs may need different treatment. The recap-link correction in [web-tools#1499](https://github.com/mehrlander/web-tools/pull/1499) can proceed without that format decision.
7. **Which program governs the [programs skill](../../skills/programs/SKILL.md)?** Recommended: Alignment. The skill defines how the programs are declared and reported on.
8. **How should a receiving session use a relayed owner instruction?** Recommended: treat the relay as evidence of the owner's direction. Check the original source, its scope and any newer instruction against the proposed act; the peer adds no authority. Apply the original instruction when it covers the act, and ask only for an unresolved decision. See finding 5.

Keeping Resources and Automation inside Sessions remains a smaller organizational alternative. A separate Harness gives the recurring capacity and discretion questions an ongoing home; the first application should show whether that attention improves actual work. No further program split follows from the files that remain unclaimed.

## First application

The existing [Be bold policy](../../docs/house-policies.md) and [tend](../../skills/tend/SKILL.md) guidance already bear on three recorded cases. The findings below distinguish the authority and evidence available from checks that remain useful.

| Recorded case | Finding from the available evidence | Remaining check |
| --- | --- | --- |
| Content held [web-tools#1514](https://github.com/mehrlander/web-tools/pull/1514) after Sessions relayed the [03:41 owner instruction](../../pages/turn.html#id=28cc5a0f&at=2026-11-28T03:41:40.778Z) | The original instruction covers orchestration and code merges while preserving documentation calls. The source supports the bounded handoff; the relay adds no authority. The code subsequently merged. | On the next relay, check the original scope and newer instructions before asking the owner to repeat a ruling |
| Discovery initially handed the rewrite-cost question to Alignment, then [ran a synthetic test](../../pages/turn.html#id=8873f981&at=2026-11-28T21:40:53.253Z) | Discovery ran the cheap test and sent its evidence and limits to both implementing sessions. The proposed division of ownership did not prevent answering the question. | Validate real archive performance before selecting a record migration; the synthetic result establishes a mechanism, not its exact production cost |
| Discovery linked its documentation-proposal loop to hook wording; [web-tools#1511](https://github.com/mehrlander/web-tools/pull/1511) proposes a correction | Discovery reported a mismatch between proposing in chat and preparing a documentation call. Hook wording is a reported cause, not an isolated test. | Check the narrow wording correction against an actual documentation handoff before adding a general instruction format |

Use these findings and remaining checks to develop the initial manager procedure. Judge useful completion, necessary owner attention and resulting rework together. Add guidance where a case exposes a gap in the existing policy.

## Sequence

1. Review the combined realignment in Decisions 1 to 4 and 7, including the initial path list. This branch remains a proposal. Existing declarations and owner instructions continue to govern work; a proposed program adds no authority or new wait.
2. Prepare one adoption PR containing the Harness declaration, standing session, affected scopes, areas, governed paths and views, and all matching charter boundaries. Each program reviews its part; the owner approves the documentation. Land those changes together so the manifest and charters agree. Absorb the affected [web-tools#1506](https://github.com/mehrlander/web-tools/pull/1506) work, then refresh [web-tools#1505](https://github.com/mehrlander/web-tools/pull/1505) and [web-tools#1520](https://github.com/mehrlander/web-tools/pull/1520).
3. Develop the initial manager procedure from the first application's findings and remaining checks. Bounded fixes and the Alignment/Sessions container work can continue under current authorization while the proposal is reviewed.
4. Resolve the remaining work by its actual dependencies. Keep coupled skill and agent packages together, reconcile the size collectors, inspect remaining errand commits, and trial instruction formatting only where useful. Select a recurring measure once a source supports it.
