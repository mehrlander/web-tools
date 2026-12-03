# Domain

The Domain program covers the owner's content repositories, the owner's term for the repositories that pass the test under [Members](#members). The [Content](../content/README.md) program is a different concern: writing rules, documents and pages.

Most of that subject matter is Washington pension and budget material. For each repository, the program maintains its row in the Members table, its README and CLAUDE.md, and the command that verifies it. It also watches the sessions that work in those repositories.

The files the Domain program governs in web-tools are declared under `programs` in [`.web-tools.json`](../../.web-tools.json) and listed in the Map view's [Programs tab](https://mehrlander.github.io/web-tools/app/?view=map&tab=programs). A program is defined in [CONSTELLATION.md](../../docs/CONSTELLATION.md#projects-and-research).

## Members

A repository is a member when it meets two conditions. First, its `.web-tools.json` sets `estate: true`, which lists it in the Web Tools app's [Repos view](https://mehrlander.github.io/web-tools/app/?view=repos). Second, its declared `scope`, or else its README, names a body of subject matter as what it holds or studies. A repository of tools, conventions, coordination or session records fails the second condition.

A satellite is a repository of fetched files that a member's scripts read by path, defined under `satellites` in [`manifest-fields.csv`](../../docs/manifest-fields.csv). The program covers a satellite through its member and does not list it as a member.

| Repository | Holds | Satellites |
| --- | --- | --- |
| [budget-drs](https://github.com/mehrlander/budget-drs) | the Department of Retirement Systems (DRS, agency 124) budget, with its database, app and the budget office's working folders | [budget-drs-acfr](https://github.com/mehrlander/budget-drs-acfr) |
| [budget-wa](https://github.com/mehrlander/budget-wa) | the Washington State budget record, organized by publishing source, including the State Actuary's pension valuations | [budget-wa-osa](https://github.com/mehrlander/budget-wa-osa), [budget-wa-abr](https://github.com/mehrlander/budget-wa-abr), [budget-wa-lbn](https://github.com/mehrlander/budget-wa-lbn), [page-captures](https://github.com/mehrlander/page-captures) |
| [spend-wa](https://github.com/mehrlander/spend-wa) | state payments, contracts and vendor identity, with a pension corpus | |
| [fn-data](https://github.com/mehrlander/fn-data) | Washington fiscal notes, the DRS-scored notes first | |
| [wa-bills](https://github.com/mehrlander/wa-bills) | Washington legislation: bill texts, legislature metadata, fiscal-note pulls and the Revised Code of Washington | |
| [legal-data](https://github.com/mehrlander/legal-data) | legal documents by publisher, first the appellate decisions on whether pension benefits are contractual rights | |
| [art-of-memory](https://github.com/mehrlander/art-of-memory) | mnemonic systems, their datasets and the pages built on them | |

[home](https://github.com/mehrlander/home) is not a member. Four of its project folders hold pension and budget work that members cite: [`projects/bills/`](https://github.com/mehrlander/home/tree/main/projects/bills), [`projects/pension-landscape/`](https://github.com/mehrlander/home/tree/main/projects/pension-landscape), [`projects/wa-budget-landscape/`](https://github.com/mehrlander/home/tree/main/projects/wa-budget-landscape) and [`projects/wa-compensation/`](https://github.com/mehrlander/home/tree/main/projects/wa-compensation).

## Concerns

- **Membership:** which repositories the program covers.
- **Instructions:** each member's README and CLAUDE.md match its tree.
- **Verification:** each member's verification command exists and names what it reads.
- **Data flow:** what members read from one another and from satellites.
- **Pension pages:** the web-tools pages and kits that classify pension bills.

## Areas

| Area | Covers |
| --- | --- |
| Data between members | what members read from one another and from satellites. For example, [budget-drs's verification](https://github.com/mehrlander/budget-drs/blob/main/tools/verify-artifacts.sh) reads checkouts of [budget-wa](https://github.com/mehrlander/budget-wa), [spend-wa](https://github.com/mehrlander/spend-wa), [fn-data](https://github.com/mehrlander/fn-data), [legal-data](https://github.com/mehrlander/legal-data) and [budget-drs-acfr](https://github.com/mehrlander/budget-drs-acfr). |
| Pension bill pages | the web-tools pages under [`pages/wsl-sync/`](../../pages/wsl-sync/README.md), which display [wa-bills](https://github.com/mehrlander/wa-bills) data, and the kits that classify bills as pension-related, [`wsl-core.js`](../../lib/kits/wsl-core.js) and [`wsl.js`](../../lib/kits/wsl.js) |

## Processes

A process is a recurring question or duty the program answers for. The program's standing session, which takes the program up with `/portable:programs domain` ([programs skill](../../skills/programs/SKILL.md)), answers each one as its subsection below says.

Before any process, the standing session reads the owner's rulings, the [notes](../../skills/notes/SKILL.md) addressed to `mehrlander/web-tools:programs/domain/README.md`, and names any source it could not read.

Attach a member repository with `add_repo` (read access). Read its files through `gh api repos/mehrlander/<repo>/contents/<path>`. Clone a satellite only by the partial-clone steps in its README. Edit a member's files only when the owner asks, on a branch and draft pull request in that repository.

| Process | Starts when |
| --- | --- |
| Membership | a repository is created, renamed, archived or changes its declared scope, or the owner or a session asks whether a repository is a member |
| Repository health | the owner or a session asks whether a member's README, CLAUDE.md or verification command is current, or a session starts substantial work in a member |
| Session oversight | the owner asks what sessions are doing in member repositories, or a session working in one stalls or fails |
| Cross-repository reads | a member's build or verification step fails, or is skipped, because it could not find another member or a satellite |

### Membership

Inputs: a repository. Read its `.web-tools.json`, the manifest each repository keeps at its root (the fields `estate`, `scope` and `satellites`, defined in [`manifest-fields.csv`](../../docs/manifest-fields.csv)) and README on main. Where its name is a member's name followed by `-` and a suffix, also read that member's `satellites`. Apply the test under [Members](#members).

Return one line:

```
<repo> · member | satellite of <member> | out · <the scope or README phrase that decides>
```

A change to the Members table is a proposed change to this charter, through its reviewers.

### Repository health

Inputs: a member, or all of them. Read four sources in each:

- **CLAUDE.md:** every file and command it names exists on main.
- **`.claude/settings.json`:** it enables the `portable` plugin.
- **README:** its map of folders matches the folders on main.
- **Verification:** the command CLAUDE.md or README names exists, and the sibling checkouts it reads are named.

Return one line for each member:

```
<repo> · current | stale · <first stale item, as path and what it says>
```

### Session oversight

Inputs: a member, or all of them. List recent sessions with `list_sessions`, and keep those whose sources include a member. For each, read how its last turn ended: `list_events` with `kinds` set to `result` returns the turn's closing event. For older sessions, search the session archive with the [find-session](../../skills/find-session/SKILL.md) skill.

Return one line for each session:

```
<session title> · <repo> · working | blocked | idle | failed · <last action> · <what it waits on, and on whom>
```

### Cross-repository reads

Inputs: a member and the step that failed or was skipped. Read the step's script for each repository it reads. For each, note the environment variable or sibling folder the script checks to locate it. The [Areas](#areas) table names the reads known today. Where the repository read is a satellite, also read its README's section "Where the tools are".

Return one line for each read the step makes:

```
<step> · <repo:path it reads> · found | missing | skipped · <variable or sibling folder it looks for>
```

## Measures

None yet. The standing session proposes the first measure once a Repository health run shows what is worth counting.

## Other programs

| Program | Its part in member repositories |
| --- | --- |
| [Content](../content/README.md) | its writing and house-style rules apply to member documents and pages |
| [Testing](../testing/README.md) | its [Coverage process](../testing/README.md#coverage) answers which checks guard a path in a member |
| [Sessions](../sessions/README.md) | it governs replies, session records, the plugin and its hooks, in members as everywhere |
| [Alignment](../alignment/README.md) | it governs the `estate` and `satellites` fields of [`manifest-fields.csv`](../../docs/manifest-fields.csv) |

## Reviewers

A proposed change to a governed file goes to [owner-proxy](../../skills/agents/owner-proxy.md) and [peeves-critic](../../skills/agents/peeves-critic.md) before the owner sees it.
