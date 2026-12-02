# Constellation architecture

The work this hub serves spans several GitHub repositories. This file says what the hub holds, what each repository holds, and how they connect.

| Repository | Visibility | Holds |
| --- | --- | --- |
| [web-tools](https://github.com/mehrlander/web-tools) | public | the hub: the shared conventions, the skills, and the Web Tools app |
| [web-tools-private](https://github.com/mehrlander/web-tools-private) | private | records the hub's tools write, such as session records |
| [home](https://github.com/mehrlander/home) | private | a running log and standalone writing |
| [budget-drs](https://github.com/mehrlander/budget-drs) and the other budget repositories | private | the work of one domain each |

The app's [Map view](https://mehrlander.github.io/web-tools/app/?view=map) shows each repository's own statement of its scope.

## The hub and each repository

Shared rules live once, in the hub, and reach each repository as a Claude Code plugin, `portable`. The plugin loads the hub's rules and skills into every session ([MARKETPLACE.md](MARKETPLACE.md)). A repository subscribes with one block in its `.claude/settings.json`. The same block keeps it current. [`portable.csv`](portable.csv) indexes what the plugin contains.

Each repository holds its own work and a `CLAUDE.md` for rules that apply only there. Its `.web-tools.json` file declares its scope, projects, programs and research; [manifest.md](manifest.md) defines each field. Each repository writes its own; the hub reads and combines them. [estate-span.md](estate-span.md) lists which records reach across repositories.

## Why: the fresh clone

A session starts from a fresh clone, holding only that repository's credential. A mechanism that needs per-clone setup, a second credential, or a manual update step breaks under that condition without an error.

## When to add a repository

Add one only where visibility differs: public against private, a separate set of collaborators, or a part meant for later publication. A new topic starts as a folder. It may move to its own repository once it is easier to work with apart, as [budget-drs](https://github.com/mehrlander/budget-drs) did from [home](https://github.com/mehrlander/home).

## Where a document goes

A workspace is a repository or a project folder in one. A markdown file belongs in one of four slots:

- `docs/`, at a workspace root;
- a folder's `README.md`;
- beside the files it describes;
- `CLAUDE.md` or `AGENTS.md`, at a repository root.

A file in none of the slots is a residual. As a document about one folder, it becomes that folder's `README.md`; as a document about the workspace, it moves to `docs/`. `npm run doc-placement` ([doc-placement.py](../python/doc-placement.py)) lists residuals.

## Projects and research

A project or a program is a folder that gathers related work. Its `README.md` states what belongs there. Research lives outside `docs/`: in web-tools-private's [`research/`](https://github.com/mehrlander/web-tools-private/tree/main/research) folder, or inside the project it serves.
