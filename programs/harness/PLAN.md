# Plan: a Harness program

As of 2026-11-28. This plan proposes a sixth program, provisionally named Harness, with the draft charter [README.md](README.md).

The program would govern a question the owner has raised in sessions since October: what a session may do without the owner, how it reads the owner's intention, and when and how it asks.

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
- **`harness.csv`:** the registry [`docs/harness.csv`](../../docs/harness.csv). The charter's second paragraph says how its sense of "harness" differs from the program's.

## Sources

- The five charters and their `manager.md` files under [`programs/`](../), such as [`alignment/manager.md`](../alignment/manager.md).
- `programs` in [`.web-tools.json`](../../.web-tools.json) on `main` at `8d4841f3`, and [`registries.csv`](../../docs/registries.csv).
- The open pull requests in web-tools and web-tools-private.
- The open user calls, listed by [`user-call.py`](../../skills/user-calls/user-call.py) `list`.
- The notes addressed to each charter, and the recent turns of the six standing sessions.

Counts of governed files come from matching each `governs` entry against `git ls-files` by the [programs skill](../../skills/programs/SKILL.md)'s rule.

## Assessment

### 1. No program governs the hooks, setup and agent definitions

Of the files that equip, gate or instruct a session, two have a governing program, both Sessions: [`reply-check.py`](../../skills/hooks/reply-check.py) and [`user-call.md`](../../docs/envelopes/user-call.md). No program governs these:

| Path | Files | What it does for a session |
| --- | --- | --- |
| [`skills/hooks/`](../../skills/hooks/) except `reply-check.py` | 30 | every Claude Code hook the portable plugin runs |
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

On 11/28 at 05:28, Discovery's standing session ([`8873f981`](../../pages/session.html#id=8873f981)) named the `warn-governing-docs.sh` message as one cause of a habit. The habit is quoting a document in chat instead of committing the edit. No program reviews a change to any of these four hooks.

### 2. Sessions names these areas but governs few of their files

The [Sessions charter](../sessions/README.md) opens with "what equips and runs a session". It lists two areas that cover these files: Resources (skills, agents, instructions and settings, from [`context-sources.csv`](../../docs/context-sources.csv)) and Automation (the hooks indexed in [`harness.csv`](../../docs/harness.csv)). Its `governs` list names none of those registries and one hook. The Map view's harness tab is declared as a Sessions view.

Pending [web-tools#1506](https://github.com/mehrlander/web-tools/pull/1506) would split Resources into Skills, Agents and Context areas, inside Sessions. Most of Harness's proposed paths would come out of these two Sessions areas. Settle [web-tools#1506](https://github.com/mehrlander/web-tools/pull/1506) first.

### 3. The proposed Sessions boundary conflicts with Alignment's charter

On 11/28, Content's standing session ([`39b6c9ca`](../../pages/session.html#id=39b6c9ca)) proposed to the owner that Sessions keep "the record of a session (records, captions, continuity)". The [Alignment charter](../alignment/README.md) already lists "Session records and chats" as an Alignment area. Alignment's standing session ([`c145e062`](../../pages/session.html#id=c145e062)) has put a related split to the owner in chat: Alignment owns container growth, and Sessions owns the record format. One answer has to settle all three before either charter is edited.

### 4. [`harness.csv`](../../docs/harness.csv) does not list Harness's files

The registry's row in [`registries.csv`](../../docs/registries.csv) covers all of [`node/`](../../node/) and [`python/`](../../python/) except [`node/test/`](../../node/test/), plus [`.githooks/`](../../.githooks/), [`.claude/`](../../.claude/), [`skills/hooks/`](../../skills/hooks/) and [`.github/workflows/`](../../.github/workflows/). It has 386 rows:

| Rows | Kind |
| --- | --- |
| 230 | [`node/render/scenarios/`](../../node/render/scenarios/) drivers |
| 32 | [`node/build/`](../../node/build/) generators |
| 13 | already governed: Testing 8, Sessions 3, Discovery 2, such as [`python/showing.py`](../../python/showing.py) and [`python/probes.py`](../../python/probes.py) |
| 111 | the rest: 49 in `python/`, 21 in `node/`, 29 in `skills/hooks/`, 6 workflows, 3 in `.claude/`, 3 in `.githooks/` |

Taking the registry's rows as Harness's governed paths would claim build tooling and other programs' scripts.

### 5. The working autonomy policy is in notes and chat

On 11/21 the owner put the question this way: "How should a session be? And what should it run with? And what should it wait on? And when should it ask for input?" ([`c35df1c1`](../../pages/session.html#id=c35df1c1)). No file states it. The rules that are written sit in five files, governed by Sessions or by no program:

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

On 11/28 the Sessions standing session relayed the owner's merge mandate to its workers and to Testing. Those sessions acted on it. Content's standing session declined to act on the same relay until the owner confirmed it.

### 6. Other overlaps, gaps and conflicts

No file is claimed by two programs on `main`. Of 2,601 tracked files, 1,929 are claimed by none; most are pages, kits and data outside any program's concern.

Registries that the program pages read have no governing program:

| Registry | Read by |
| --- | --- |
| [`agents.csv`](../../docs/agents.csv), [`context-sources.csv`](../../docs/context-sources.csv), [`harness.csv`](../../docs/harness.csv), [`skills/manifest.csv`](../../skills/manifest.csv) | Sessions |
| [`machines.csv`](../../docs/machines.csv) | Testing |
| [`docs.csv`](../../docs/docs.csv), [`pages.csv`](../../pages/pages.csv) | Content |
| [`peeves.csv`](../../skills/peeves/peeves.csv) | Content, whose claim on `skills/peeves/` waits on the owner |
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

Harness's `governs` list would hold every path in finding 1's first table except [`house-policies.json`](../../lists/house-policies.json) and [`house-policies.md`](../../docs/house-policies.md) (Decision 5). Each path exists on `main`.

The entry [`skills/hooks/`](../../skills/hooks/) takes [`reply-check.py`](../../skills/hooks/reply-check.py) from Sessions. A prefix entry cannot exclude one file. The Sessions charter would then name `reply-check.py` as the check of its closing-state rule.

[`harness.csv`](../../docs/harness.csv) is governed as a registry file. The build generators and render drivers its rows list stay without a program (Decision 4).

The errands folder is in web-tools-private, whose [`.web-tools.json`](../../.web-tools.json) declares no programs. The charter names that folder and does not govern it.

## Boundary edits per program

Each edit below is a proposal for that program's reviewers and the owner.

- **Sessions:** remove the Resources and Automation areas, and the opening's "what equips and runs a session". Remove [`skills/hooks/reply-check.py`](../../skills/hooks/reply-check.py) from `governs` and name it in the charter. Move the Map tabs `harness`, `agents`, `context` and `skills` to Harness. Add one line under "Not this program's" naming Harness for session conduct, hooks, setup and agent definitions. If the owner accepts Decision 3's recommendation, add a Records area.
- **Alignment:** if the owner accepts Decision 3's recommendation, move the "Session records and chats" area to Sessions and keep container growth.
- **Content:** name Harness as the program that answers for the doc-hold rule. Content keeps governing the [doc-craft](../../skills/doc-craft/SKILL.md) file.
- **Testing:** name Harness as the program that governs [`harness.csv`](../../docs/harness.csv), whose `tested` column Testing reads.
- **Discovery:** none.
- **[`.web-tools.json`](../../.web-tools.json):** add a Harness entry with `"status": "proposed"`, which the Program view and the [programs skill](../../skills/programs/SKILL.md) already support. Remove the status on adoption. Alignment governs this file.

## Dispositions of unlanded work

Each item gets one of four dispositions:

- **Land:** merge under the program that governs it now, after its own sign-off.
- **Move to Harness:** the item goes to Harness's reviewers once Harness is declared, then lands.
- **Close:** close the pull request or delete the branch unmerged.
- **Ask:** the item waits on one of the owner's decisions below.

| Item | What it changes | Disposition |
| --- | --- | --- |
| [web-tools#1506](https://github.com/mehrlander/web-tools/pull/1506) | splits Sessions' Resources area into Skills, Agents and Context | Ask (Decision 2); hold its sign-off until then |
| [web-tools#1509](https://github.com/mehrlander/web-tools/pull/1509) | the doc-hold rule in [doc-craft](../../skills/doc-craft/SKILL.md), and `held` in the [user-calls skill](../../skills/user-calls/SKILL.md) | Land under Content; Harness's Autonomy area cites it |
| [web-tools#1485](https://github.com/mehrlander/web-tools/pull/1485) | which closing state a reply ends on when two apply, and an `Unblocks:` line | Land in [CONVERSATION.md](../../docs/CONVERSATION.md) under Sessions; Harness names the rule |
| [web-tools#1512](https://github.com/mehrlander/web-tools/pull/1512) | give a link at the place it is to be opened | Land under Sessions |
| [web-tools#1499](https://github.com/mehrlander/web-tools/pull/1499) | the [check-in hook](../../skills/hooks/check-in.py)'s recap links each waiting question | Move to Harness; first file in the instruction format (Decision 6) |
| [web-tools#1511](https://github.com/mehrlander/web-tools/pull/1511) | the messages of [`commit-consent.py`](../../skills/hooks/commit-consent.py) and [`warn-governing-docs.sh`](../../skills/hooks/warn-governing-docs.sh) name the user call | Move to Harness; file the user call it lacks |
| [web-tools#1533](https://github.com/mehrlander/web-tools/pull/1533) | the session detail caption's turn markers, and removal of its program emoji | Land under Sessions' code mandate |
| [web-tools#1532](https://github.com/mehrlander/web-tools/pull/1532), [web-tools-private#235](https://github.com/mehrlander/web-tools-private/pull/235) | two ways to measure container growth | Ask (Decision 3); merge one and close the other |
| [web-tools#1524](https://github.com/mehrlander/web-tools/pull/1524), [web-tools-private#231](https://github.com/mehrlander/web-tools-private/pull/231) | tickets, and the errands README | Move to Harness (Delegation) |
| [web-tools#1507](https://github.com/mehrlander/web-tools/pull/1507), [web-tools#1503](https://github.com/mehrlander/web-tools/pull/1503) | the docent and session-finder skills and agents, new on those branches | Land the skills under Sessions; move the agent files to Harness |
| [web-tools#1493](https://github.com/mehrlander/web-tools/pull/1493) | the [owner-proxy](../../skills/agents/owner-proxy.md) agent's "Fit first" step | Move to Harness |
| [web-tools#1474](https://github.com/mehrlander/web-tools/pull/1474) | Content's Pending sign-off process | Land under Content; its list overlaps [`user-call.py`](../../skills/user-calls/user-call.py) `held` |
| [web-tools#1534](https://github.com/mehrlander/web-tools/pull/1534) (Codex) | Alignment's process-improvement guide, new on that branch, including its case on how work passes between Claude, Codex and Gemini | Land under Alignment; Delegation reads that case |
| [web-tools#1505](https://github.com/mehrlander/web-tools/pull/1505) | the Sessions processes Find a session and Session cost | Land under Sessions, rebased after Decision 2 |
| [web-tools#1520](https://github.com/mehrlander/web-tools/pull/1520) | the boundaries map; edits three charters | Land under Alignment, rebased after the Harness boundary edits |
| Alignment's question on one instruction-file format | `kind: instructions` front matter for all text a script hands a model | Ask (Decision 6) |
| Alignment's proposed definition of a "run" | defines a run in the [programs skill](../../skills/programs/SKILL.md) | Ask (Decision 7) |
| user call [`b2664d00-topic-context-hook-row`](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/b2664d00-topic-context-hook-row.json) | a row in the hook table of [`extending.md`](../../docs/environment/extending.md), left out when [web-tools#1420](https://github.com/mehrlander/web-tools/pull/1420) merged | Move to Harness; reapply the row |
| [`codex/antigravity-worker-auth`](https://github.com/mehrlander/web-tools-private/tree/codex/antigravity-worker-auth), [`codex/gemini-summary-reliability`](https://github.com/mehrlander/web-tools-private/tree/codex/gemini-summary-reliability) (web-tools-private) | commits to the errand scripts in [`errands/`](https://github.com/mehrlander/web-tools-private/tree/main/errands) made after their pull requests merged | Move to Harness; its first report lands or closes each |
| [`codex/usage-history`](https://github.com/mehrlander/web-tools/tree/codex/usage-history) (web-tools) | worker usage history and a [`harness.csv`](../../docs/harness.csv) row; [web-tools#1238](https://github.com/mehrlander/web-tools/pull/1238) closed unmerged | Close, unless a Harness measure needs it |
| the session finder's question on earlier compaction | a start-up hook or `/autocompact` setting for standing sessions | Move to Harness (Setup) |
| Testing's `REGISTRY_WRITE_TOKEN`, and the owner's question on Codex holding credentials | how agents obtain credentials | Move to Harness (Delegation); creating the secret stays the owner's task |

## Decisions for the owner

Each decision is one question, then a recommendation and its reason.

1. **Is the program named Harness?** Recommended: yes. The owner's reading of the word fits the opening sentence of [the charter](README.md). A name is costly to change once registries and notes use it.
2. **Does Harness take Sessions' Resources and Automation areas?** Recommended: yes, with [web-tools#1506](https://github.com/mehrlander/web-tools/pull/1506) withdrawn or retargeted. See finding 2.
3. **Which program keeps the record of a session?** Recommended: Sessions keeps the record format; Alignment keeps container growth and the chat archive. See finding 3.
4. **Does Harness govern every row of [`harness.csv`](../../docs/harness.csv), or only the agent-facing paths?** Recommended: only the paths under [Proposed governed paths](#proposed-governed-paths), plus the registry file. See finding 4.
5. **Which program governs [`house-policies.json`](../../lists/house-policies.json), which holds `h:bold`?** Recommended: Content governs the file, and Harness names `h:bold` in its charter. The list's other policies are writing and placement rules.
6. **Should all text a script hands a model share one instruction-file format, under Harness?** That text includes a hook's message, a prompt file a script sends, and the brief a session gives each parallel subagent. Recommended: yes, as Alignment proposed. The first file would be a new `skills/hooks/check-in.md` on [web-tools#1499](https://github.com/mehrlander/web-tools/pull/1499).
7. **Which program governs the [programs skill](../../skills/programs/SKILL.md)?** Recommended: Alignment. The skill defines how the programs are declared and reported on.
8. **Does a mandate relayed by a peer session bind the session that receives it?** Recommended: it binds when it quotes the owner with a date and a source session, and when its scope covers the act. See finding 5.

Not blocking: no program governs recurring questions that cross programs, such as how work reaches the owner or when a name is settled. Recommended: write the autonomy question first, as a new file beside this plan, `autonomy.md`. Choose where such questions are kept when a second one needs a place.

## Sequence

1. The owner answers Decisions 1 to 3. Sessions holds [web-tools#1506](https://github.com/mehrlander/web-tools/pull/1506)'s sign-off until then.
2. Land this branch's [README](README.md) and PLAN as the proposal. Add the `"status": "proposed"` entry to [`.web-tools.json`](../../.web-tools.json) through Alignment's reviewers.
3. Write the new `autonomy.md` beside this plan: the 11/21 question, the standing mandates with their dates and scope, and the answer to Decision 8, through [doc-craft](../../skills/doc-craft/SKILL.md) review.
4. Make the per-program boundary edits, one pull request per charter, each through that program's reviewers. Rebase [web-tools#1505](https://github.com/mehrlander/web-tools/pull/1505) and [web-tools#1520](https://github.com/mehrlander/web-tools/pull/1520) after them.
5. Adopt: set `governs`, remove `status`, and assign a standing session.
6. Send the items marked Move to Harness to Harness's reviewers, and file the user calls they lack.
7. Write the instruction-file format and convert `check-in.md` first.
8. Read the two Codex errand branches named in finding 6 and land or close each. Settle [web-tools#1532](https://github.com/mehrlander/web-tools/pull/1532) against [web-tools-private#235](https://github.com/mehrlander/web-tools-private/pull/235).
9. Choose a first measure from the [README](README.md#measures)'s candidates once a source for it exists.
