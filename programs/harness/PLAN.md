# Plan: a Harness program

As of 2026-11-28. This plan proposes a sixth program, provisionally named
Harness, for the question the owner keeps returning to: what a session may do
without the owner, how it reads the owner's intention, and when and how it
asks. It assesses the five existing programs (Alignment, Content, Discovery,
Sessions, Testing), proposes a charter ([README.md](README.md)) and governed
paths, and gives a disposition for each piece of unlanded work the change would
touch. Nothing here is adopted. The owner's decisions are under
[Decisions for the owner](#decisions-for-the-owner); the order of work is under
[Sequence](#sequence).

Sources: the five charters and `manager.md` files under `programs/`, `programs`
in `.web-tools.json` on main at `8d4841f3`, `docs/registries.csv`,
`docs/harness.csv`, the programs skill, the open pull requests in web-tools and
web-tools-private, the user calls listed by `user-call.py list`, the notes
addressed to each charter, and the recent turns of the six standing sessions.
Counts of governed files come from matching `governs` against `git ls-files` by
the programs skill's rule (an exact path, or a prefix ending in `/`).

## Assessment

### 1. The agent machinery is almost wholly ungoverned

Of the files that equip, gate or instruct a session, a program governs two:
`skills/hooks/reply-check.py` and `docs/envelopes/user-call.md` (both Sessions).
No program governs any of these:

| Path | Files | What it does for a session |
| --- | --- | --- |
| `skills/hooks/` (except `reply-check.py`) | 30 | every Claude Code hook the plugin runs, including the consent gates |
| `.claude/`, `.claude-plugin/` | 5 | environment setup, session-start scripts, the plugin package |
| `.githooks/` | 3 | the commit and merge gates |
| `plugins/` | 15 | the `h` plugin's house-policy skills |
| `skills/agents/` | 18 | the review-panel and critic agent definitions |
| `skills/tend/`, `skills/user-calls/`, `skills/claude-errands/` | 6 | ripening decisions, asking the owner, taking errands |
| `docs/harness.csv`, `docs/context-sources.csv`, `docs/agents.csv`, `skills/manifest.csv` | 4 | the inventories of hooks, context sources, agents and skills |
| `lists/house-policies.json` (source of `docs/house-policies.md`) | 2 | `h:bold`, the one written rule on owner involvement |

Several of the ungoverned hooks enforce autonomy rules in code. `commit-consent.py`
refuses a commit that files a task or rewrites a governing document without
consent. `ask-question-guard.sh` refuses the `AskUserQuestion` tool.
`send-later-guard.sh` refuses any check-in but the check-in hook's.
`warn-governing-docs.sh` tells the model that documentation needs "the user's
specific permission". Discovery's standing session traced part of the habit of
quoting documents in chat, instead of committing them, to that last message's
wording (11/28 05:28). These hooks therefore set session conduct today, and no
program reviews a change to them.

### 2. Sessions claims the territory in its areas but not in its paths

The Sessions charter opens with "what equips and runs a session" and lists the
areas Resources (skills, agents, instructions and settings, from
`context-sources.csv`) and Automation (the hooks indexed in `harness.csv`). Its
`governs` list names none of those registries and one hook. The Map's harness
tab is a Sessions view. Pending PR web-tools#1506 would split Resources into
Skills, Agents and Context areas, which fixes the core of the proposed Harness
territory inside Sessions. A Harness program is therefore mostly a carve-out of
Sessions, and #1506 is the first item to settle.

### 3. The proposed seam with Sessions collides with Alignment's charter

The seam proposed on 11/28 gives Sessions "the record of a session (records,
captions, continuity)". The Alignment charter already lists "Session records
and chats" as an Alignment area. Alignment's open call proposes a related
split: Alignment owns container growth, Sessions owns the record format. These
three statements need one answer before any charter is edited.

### 4. `docs/harness.csv` is not the Harness file list

The registry's row in `registries.csv` defines a member as "every executable
the repo runs on itself": all of `node/` and `python/` except `node/test/`,
plus `.githooks/`, `.claude/`, `skills/hooks/` and `.github/workflows/`. It has
386 rows. 230 are `node/render/scenarios/` drivers and 32 are `node/build/`
generators; 13 rows are already governed by Testing (8), Sessions (3) or
Discovery (2), for example `python/showing.py` and `python/probes.py`. Taking
the registry's rows as Harness's governed paths would claim build tooling and
other programs' scripts. The registry and the proposed program also use
"harness" in different senses: the registry means machinery the repository
runs on itself; the program means the conduct and equipment of agents.

### 5. The working autonomy policy lives in notes and chat

The owner's 11/21 theory ("How should a session be? And what should it run
with? And what should it wait on? And when should it ask for input?") is
written down nowhere. The rules that are written sit in five files governed by
three programs or none: `h:bold` (none), tend's "Ripen the open decision"
(none), the check-in hook's step 2 (none), the user-call envelope's
`reversible` field (Sessions) and `lists/useful.json` in web-tools-private.
The operative mandates are in charter notes and chat: "merge code, hold
documentation" (Sessions note of 11/27; owner, 11/28 03:41), "Be bold, push
ahead" (11/28 20:30), and the doc-hold rule proposed in #1509 under Content's
doc-craft. Peer sessions applied a relayed mandate inconsistently on 11/28:
Sessions' workers acted on the relayed merge mandate; Content declined until
the owner confirmed it.

### 6. Overlaps, gaps and contradictions elsewhere

- **No file is claimed twice** on main. 1,929 of 2,601 tracked files are claimed
  by no program; most are pages, kits and data outside any program's concern.
- **Registries the program pages read are ungoverned:** `docs/agents.csv`,
  `docs/context-sources.csv`, `docs/harness.csv` and `skills/manifest.csv`
  (Sessions' panels), `docs/machines.csv` (Testing's), `docs/docs.csv` and
  `pages/pages.csv` (Content's), `skills/peeves/peeves.csv` (Content's, with
  Content's claim on `skills/peeves/` still waiting on the owner) and
  `tracker/board.csv` (Alignment's).
- **Pending charter edits collide:** `programs/sessions/README.md` is edited by
  both #1505 and #1506; `programs/content/README.md` by #1474 and #1520;
  `programs/discovery/README.md` by #1516 and #1520; `.web-tools.json` by
  #1481, #1506 and #1526.
- **Errands have no program.** The claude-errands skill, the errands README
  (web-tools-private#231) and the tickets work (#1524) sit under none, and two
  Codex branches in web-tools-private (`codex/antigravity-worker-auth`,
  `codex/gemini-summary-reliability`) carry commits made after their PRs merged.
- **The programs skill is ungoverned** and uses "run" without defining it
  (Alignment's open call proposes a definition).

## Proposed charter and paths

The charter is drafted in [README.md](README.md). Its opening:
"Harness governs how agents' capacity is put to use on the owner's behalf, and
how to keep that capacity from being squandered." Its areas are Autonomy, Gates,
Equipment, Instructions and Delegation.

Proposed `governs`, each path checked to exist on main:

```
skills/hooks/
.claude/
.claude-plugin/
.githooks/
plugins/
skills/agents/
skills/tend/
skills/user-calls/
skills/claude-errands/
docs/harness.csv
docs/context-sources.csv
docs/agents.csv
skills/manifest.csv
docs/environment/extending.md
docs/MARKETPLACE.md
```

`skills/hooks/` takes `reply-check.py` from Sessions, because one prefix cannot
exclude a file and a file belongs to one program. The Sessions charter would
name `reply-check.py` as the check of its closing-state rule. `docs/harness.csv`
is governed as a registry; the build generators and render scenarios its rows
list stay unassigned (Decision 4). The errands folder is in web-tools-private,
which declares no programs, so the charter names it rather than governing it.

## Boundary edits per program

Each edit is a proposal for that program's reviewers and the owner; this branch
does not make them.

- **Sessions:** drop the Resources and Automation areas and the opening's
  "what equips and runs a session"; drop `skills/hooks/reply-check.py` from
  `governs` and name it; move `?view=map&tab=harness`, `tab=agents`,
  `tab=context` and `tab=skills` to Harness; add one sentence under "Not this
  program's" pointing to Harness for conduct and machinery. If Decision 3 goes
  as recommended, add a Records area.
- **Alignment:** if Decision 3 goes as recommended, move the "Session records
  and chats" area to Sessions and keep container growth. Add Harness to "Not
  this program's" for the programs skill only if Decision 7 gives it to
  Harness.
- **Content:** name Harness as the program answering for doc-craft's Review
  rule on when documentation waits on the owner, while Content keeps governing
  the file.
- **Testing:** name Harness as the governor of `docs/harness.csv`, whose
  `tested` column Testing reads.
- **Discovery:** none.
- **`.web-tools.json`:** add a Harness entry with `"status": "proposed"`, which
  the Program view and the programs skill already support, then remove it from
  proposed on adoption. The file is Alignment's.

## Dispositions of unlanded work

"Fold" means the item moves under Harness review once Harness is declared.
"Ask" means the item waits on a decision listed below.

| Item | What it changes | Disposition |
| --- | --- | --- |
| web-tools#1506 | splits Sessions' Resources into Skills, Agents and Context | **Ask** (Decision 2); hold sign-off until then |
| web-tools#1509 | the doc-hold rule in doc-craft and `held` in user-calls | **Land** under Content's sign-off; Harness's Autonomy area cites it |
| web-tools#1485 | which closing state wins; an `Unblocks:` line | **Land** in CONVERSATION.md under Sessions; Harness names the ask rule |
| web-tools#1512 | give a link where it is to be opened | **Land** under Sessions; no Harness bearing beyond #1485 |
| web-tools#1499 | check-in recap links each waiting question | **Fold**; also the first file of the instruction format (Decision 6) |
| web-tools#1511 | consent and doc-edit hook messages name the user call | **Fold**; file its missing user call; it addresses finding 1 |
| web-tools#1533 | caption glyphs; drops the program mark | **Land** under Sessions' code mandate; the hook file folds later |
| web-tools#1532, web-tools-private#235 | two ways to measure sandbox disk growth | **Ask** Alignment's open split call; merge one, close the other |
| web-tools#1524, web-tools-private#231 | tickets and the errands README | **Fold** into Delegation; land after sign-off |
| web-tools#1507, #1503 | docent and session-finder agents | **Land** the skills under Sessions; the agent files fold |
| web-tools#1493 | owner-proxy "Fit first" step | **Fold** (the agent file); land after sign-off |
| web-tools#1474 | Content's Pending sign-off process | **Land**; note its overlap with `user-call.py held` |
| web-tools#1534 (Codex) | Alignment process-improvement guide, work channels | **Land** under Alignment; its channel case informs Delegation |
| web-tools#1505 | Sessions processes Find a session and Session cost | **Land**, rebased after Decision 2 |
| web-tools#1520 | boundaries map; edits three charters | **Ask** Alignment to rebase after Harness's charter edits |
| Alignment's call on one instruction-file format | `kind: instructions` frontmatter for all script-to-model text | **Fold** (Decision 6) |
| Alignment's call on a "run" definition | defines a run in the programs skill | **Ask** (Decision 7) |
| user call `b2664d00-topic-context-hook-row` | a hook table row lost when #1420 merged | **Fold**; reapply the row in `extending.md` |
| `codex/antigravity-worker-auth`, `codex/gemini-summary-reliability` (web-tools-private) | errand-runner commits after merge | **Fold**; Harness's first run reads them and lands or closes |
| `codex/usage-history` (web-tools) | worker usage history and a `harness.csv` row; #1238 closed | **Close** unless Harness's measures want it |
| Session finder's question on earlier compaction for standing sessions | a start-up hook or `/autocompact` | **Fold** into Equipment |
| Testing's `REGISTRY_WRITE_TOKEN` and the Codex credentials question | how agents obtain credentials | **Fold** into Delegation; the owner's action stays the owner's |

## Decisions for the owner

1. **Is the program named Harness?** Recommended: yes, because the owner's
   reading (putting capacity to use rather than squandering it) fits the
   charter, and `docs/harness.csv` then sits under the program its name
   suggests. Naming is costly to reverse, so the name is asked rather than
   assumed.
2. **Does Harness take Sessions' Resources and Automation areas?**
   Recommended: yes, and #1506 is withdrawn or retargeted, because those areas
   are the proposed territory and Sessions governs almost none of their files.
3. **Which program keeps the record of a session?** Recommended: Sessions
   keeps the record format and Alignment keeps container growth and the chat
   archive, as Alignment's open split call proposes, because a record is how a
   session's work reaches the owner, which is Sessions' remaining concern.
4. **Does Harness govern every row of `docs/harness.csv` or only the
   agent-facing paths?** Recommended: only the paths listed above, plus the
   registry file, because the remaining rows are build generators, render
   drivers and other programs' scripts.
5. **Who governs `lists/house-policies.json`, which holds `h:bold`?**
   Recommended: Content governs the file and Harness names `h:bold`, because
   the list's other policies are writing and placement rules and a file
   belongs to one program.
6. **Should one instruction-file format cover hook text, pipeline prompts and
   fan-out briefs, under Harness?** Recommended: yes, as Alignment proposed,
   with `skills/hooks/check-in.md` on #1499 as the first file, because the text
   a script hands a model is how a rule reaches the agent.
7. **Who governs the programs skill?** Recommended: Alignment, because it
   defines how the estate's programs are declared and run; Harness names it for
   how a standing session conducts a run.
8. **Does a mandate relayed by a peer session bind the receiver?**
   Recommended: it binds when it quotes the owner with a date and a source
   session and its scope covers the act, because Content and Sessions'
   workers treated the same relay differently on 11/28.

Not blocking: where recurring cross-program questions ("strategic threads")
live. Recommended: write the autonomy thread first, as Harness's
`autonomy.md`, and decide the general home after a second thread recurs.

## Sequence

1. The owner answers Decisions 1 to 3. Sessions holds #1506's sign-off until
   then.
2. Land this branch's README and PLAN as the proposal, and add the
   `"status": "proposed"` entry to `.web-tools.json` through Alignment's
   reviewers.
3. Write `programs/harness/autonomy.md`: the 11/21 theory, the standing
   mandates with their dates and scope, and Decision 8's answer, through
   doc-craft review.
4. Make the per-program boundary edits above, one PR per charter, each through
   that program's reviewers. Rebase #1505 and #1520 after them.
5. Adopt: set `governs`, drop `status`, and assign a standing session.
6. Move the folded PRs (#1499, #1511, #1493, #1524, web-tools-private#231) to
   Harness review and file the user calls they lack.
7. Write the instruction-file format spec (Decision 6) and convert
   `check-in.md` first.
8. Read the Codex errand branches and close or land each; settle #1532 versus
   web-tools-private#235.
9. Choose a first measure from the README's candidates once a source exists.
