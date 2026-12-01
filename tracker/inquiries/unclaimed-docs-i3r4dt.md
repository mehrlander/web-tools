---
id: unclaimed-docs-i3r4dt
title: Give every governed document a governing program
status: open
lead: session_01Ug8CX9xPk1ZyngCSXmxb2a
initiative: process-structures
opened: 2026-11-30
---
# Give every governed document a governing program

A program declares the files it governs in `.web-tools.json`, `programs[].governs`, and [`skills/hooks/governing-docs.py`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/governing-docs.py) decides which files are documentation, the files whose wording needs the owner's approval. Some documentation falls under no program's list, so no standing session answers for it. Known examples: `docs/APP.md`, `docs/fab.md`. The question is whether each such document is assigned to a program or to a catch-all.

## Positions
- The Sessions standing session raised the gap, 2026-11-30, with `desktop/README.md` as a third example. `governing-docs.py` does not count `desktop/README.md` as documentation (desktop/ is not a declared project), so it is outside this count.

## Decisions

## Landing

## Related
- [doc-staging](doc-staging-9v46bw.md): its consolidation found Alignment's, Discovery's and ungoverned documents unclaimed.
- [`python/doc-catalog.py`](https://github.com/mehrlander/web-tools/blob/main/python/doc-catalog.py): computes each document's `approval` (by `governing-docs.py`) and `program` (by the governs lists); the count below filters its output.

## Open questions
- Assign each document to a program, or declare a catch-all.
- Whether a program governs its own folder by implication. Thirteen of the unclaimed paths are under `programs/`, among them every program's README.md and manager.md, which no governs list names.

## Progress log
- 2026-11-30: Opened by a Sessions worker at the Sessions standing session's request. Counted at `main` [`a0e2a2d7`](https://github.com/mehrlander/web-tools/commit/a0e2a2d7): 172 Markdown files in web-tools are documentation, and 115 of them are under no program; one JSON list, `lists/peeves.json`, is documentation and under no program. 116 in all, 103 if each program is taken to govern its own folder. By top folder: `skills/` 59, `docs/` 35, `programs/` 13, `archive/` 3, `node/` 2, `outside/` 1, and the root `README.md` and `CLAUDE.md`. The list and the commands that produce it: [`materials/unclaimed-docs-i3r4dt/unclaimed.txt`](materials/unclaimed-docs-i3r4dt/unclaimed.txt). Other repositories were not counted.
