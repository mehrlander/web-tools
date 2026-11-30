# Text boundaries

An item is a file or folder of the text work. A project in the [home](https://github.com/mehrlander/home) repository holds the files under its folder, `projects/<name>/`. A web-tools program governs the files its `governs` list in [`.web-tools.json`](../../../.web-tools.json) names. Either can also name an item it does not hold or govern, in its README or an index it keeps.

This map records, for each item, the project that holds it, the program that governs it, and the others that name it.

[`boundaries.html`](boundaries.html) draws the map as a matrix, items by project and program.

## Columns

| Column | How it is set |
| --- | --- |
| `project` | measured from the path |
| `program` | measured from `.web-tools.json` |
| `named_by` | recorded: each project or program that names the item without holding or governing it |
| `proposed` | recorded: the project or program a pending proposal would move the item to |
| `basis` | recorded: where each `named_by` or `proposed` entry is stated |

The map marks an item with neither a project nor a program "no program".

## Scope

A row is an item whose placement a session or the owner has questioned. The items come from home's [Text project](https://github.com/mehrlander/home/blob/main/projects/text/README.md) and the projects and programs next to it. [`boundaries.csv`](boundaries.csv) lists them.
