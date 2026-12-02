# Domain manager

The session holding the Domain manager role, taken on with `/portable:programs domain` ([programs skill](../../skills/programs/SKILL.md)), answers the processes [the README](README.md) lists as below.

First read the owner's rulings, the [notes](../../skills/notes/SKILL.md) addressed to `mehrlander/web-tools:programs/domain/README.md`. Name any source you could not read.

Reach a member repository by attaching it with `add_repo` (read access) and reading its files through `gh api repos/mehrlander/<repo>/contents/<path>`; clone a satellite only by the partial-clone steps in its README. Edit a member's files only when the owner asks, on a branch and draft pull request in that repository.

## Membership

Inputs: a repository. Read its `.web-tools.json` (`estate`, `scope`, `satellites`) and README on main, and the `satellites` of any member whose name it extends. Apply the README's test.

Return one line:

```
<repo> · member | satellite of <member> | out · <the scope or README phrase that decides>
```

A change to the Members table is a proposed change to the README, through its reviewers.

## Repository health

Inputs: a member, or all of them. Read four sources in each:

- **CLAUDE.md:** every file and command it names exists on main.
- **`.claude/settings.json`:** it enables the `portable` plugin, the route by which the estate's conventions reach the member's sessions.
- **README:** its map of folders matches the folders on main.
- **Verification:** the command CLAUDE.md or README names, such as budget-drs's `tools/verify-artifacts.sh`, exists, and the sibling checkouts it reads are named.

Return one line for each member:

```
<repo> · current | stale · <first stale item, as path and what it says>
```

## Worker oversight

Inputs: a member, or all of them. List recent sessions with `list_sessions` and keep those whose sources include a member; for each, read how its last turn ended with `list_events` (kinds `result`). For older sessions, search the session archive with the [find-session](../../skills/find-session/SKILL.md) skill.

Return one line for each session:

```
<session title> · <repo> · working | blocked | idle | failed · <last action> · <what it waits on, and on whom>
```

## Cross-repository reads

Inputs: a member and the step that failed or was skipped. Read the step's script for the variable or sibling folder it looks for, such as `$BUDGET_WA_OSA` or a `budget-wa-osa` folder beside the budget-wa checkout, and the satellite's README section "Where the tools are".

Return one line for each read the step makes:

```
<step> · <repo:path it reads> · found | missing | skipped · <variable or sibling folder it looks for>
```
