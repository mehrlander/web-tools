# Domain manager

The session holding the Domain manager role, taken on with `/portable:programs domain` ([programs skill](../../skills/programs/SKILL.md)), answers the processes [the README](README.md) lists as below.

First read the owner's rulings, the [notes](../../skills/notes/SKILL.md) addressed to `mehrlander/web-tools:programs/domain/README.md`. Name any source you could not read.

Attach a member repository with `add_repo` (read access). Read its files through `gh api repos/mehrlander/<repo>/contents/<path>`. Clone a satellite only by the partial-clone steps in its README. Edit a member's files only when the owner asks, on a branch and draft pull request in that repository.

## Membership

Inputs: a repository. Read its `.web-tools.json` (the fields `estate`, `scope` and `satellites`, defined in [`manifest-fields.csv`](../../docs/manifest-fields.csv)) and README on main. Where its name is a member's name followed by `-` and a suffix, also read that member's `satellites`. Apply the test in the README's [Members](README.md#members) section.

Return one line:

```
<repo> · member | satellite of <member> | out · <the scope or README phrase that decides>
```

A change to the Members table is a proposed change to the README, through its reviewers.

## Repository health

Inputs: a member, or all of them. Read four sources in each:

- **CLAUDE.md:** every file and command it names exists on main.
- **`.claude/settings.json`:** it enables the `portable` plugin.
- **README:** its map of folders matches the folders on main.
- **Verification:** the command CLAUDE.md or README names, such as [budget-drs](https://github.com/mehrlander/budget-drs)'s [`tools/verify-artifacts.sh`](https://github.com/mehrlander/budget-drs/blob/main/tools/verify-artifacts.sh), exists, and the sibling checkouts it reads are named.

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

Inputs: a member and the step that failed or was skipped. Read the step's script for each repository it reads. For each, note the environment variable or sibling folder the script checks to locate it. For example, [budget-wa](https://github.com/mehrlander/budget-wa)'s steps over the Office of the State Actuary's reports check `$BUDGET_WA_OSA` for [budget-wa-osa](https://github.com/mehrlander/budget-wa-osa). Where the repository read is a satellite, also read its README's section "Where the tools are".

Return one line for each read the step makes:

```
<step> · <repo:path it reads> · found | missing | skipped · <variable or sibling folder it looks for>
```
