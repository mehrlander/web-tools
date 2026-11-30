# Content manager

The session holding the Content manager role, taken on with `/portable:programs content` ([programs skill](../../skills/programs/SKILL.md)), answers the processes [the README](README.md) lists as below.

First read the owner's rulings, the [notes](../../skills/notes/SKILL.md) addressed to `mehrlander/web-tools:programs/content/README.md`. Name any source you could not read.

## Rule placement

A session brings this process before adding prose to a living file, as the house policy [What earns space (`h:critical`)](https://mehrlander.github.io/web-tools/app/?view=map&tab=policy&h=critical) requires. Inputs: the candidate statement or page path. This process locates existing owners and duplicates; wording edits and page reviews go to the reviewers [the README](README.md#reviewers) names. Read three sources:

- **Rule owners:** [`house-policies.json`](../../lists/house-policies.json), [`QUALIFIED-WRITING.md`](../../docs/QUALIFIED-WRITING.md), [`peeves.json`](../../lists/peeves.json) and [`html-style`](../../skills/html-style/SKILL.md).
- **Overlap and growth records:** [`themes.csv`](../../docs/themes.csv), [`matches.csv`](../../data/doc-overlap/matches.csv) and [`data/doc-growth/`](../../data/doc-growth/) record passages repeated across Markdown files and word-count growth over time.
- **UI codebook:** [`codebook.md`](../../data/ui-units/codebook.md), [`coded.csv`](../../data/ui-units/coded.csv) and [`instances.csv`](../../data/ui-units/instances.csv) (plus `data/ui-units/` in [`home`](https://github.com/mehrlander/home) for surfaces outside web-tools) record each unit's layout, parts and kits ([`kits.csv`](../../docs/kits.csv)).

Return one line for each existing owner, duplicate passage, or codebook entry that bears on the candidate:

```
<owner | duplicate | coded unit | uncoded> · <repo:path> · <policy id, peeve id, or unit code> · <what that entry already states or checks>
```

Send a question about which document owns a topic to the [Ownership process](../alignment/manager.md#ownership) in Alignment's manager brief.

## Pending sign-off

Inputs: a file, or nothing to list every open documentation [user call](../../skills/user-calls/SKILL.md), the record of wording that waits on the owner's approval.

- **One file:** run [`doc-route.py`](../../skills/hooks/doc-route.py) on its path. It names the branches and open user calls that hold the file.
- **Every open user call:** run [`user-call.py`](../../skills/user-calls/user-call.py) `held`, which lists them by branch.

Report a user call as stale when its branch no longer exists or its pull request has merged or closed. The session that filed it, or the owner, closes it.
