---
id: unclaimed-docs-i3r4dt
title: Give every governed document a governing program
status: open
lead: session_01Ug8CX9xPk1ZyngCSXmxb2a
initiative: process-structures
program: alignment
opened: 2026-11-30
---
# Give every governed document a governing program

Goal: every documentation file in web-tools answers to a program's `governs` list, and a check keeps new ones from landing unclaimed.

A program declares the files it governs in `.web-tools.json`, `programs[].governs`, and [`skills/hooks/governing-docs.py`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/governing-docs.py) decides which files are documentation, the files whose wording needs the owner's approval. Some documentation falls under no program's list, so no standing session answers for it. Known examples: `docs/APP.md`, `docs/fab.md`. The question is whether each such document is assigned to a program or to a catch-all.

## Questions
1. **Program or catch-all.** Assign each document to a program, or declare a catch-all.
2. **Own folder.** Whether a program governs its own folder by implication. Thirteen of the unclaimed paths are under `programs/`, among them every program's README.md and manager.md, which no governs list names.

## Positions
- The Sessions standing session raised the gap, 2026-11-30, with `desktop/README.md` as a third example. `governing-docs.py` does not count `desktop/README.md` as documentation (desktop/ is not a declared project), so it is outside this count.
- A worker for the Sessions standing session ([session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a)), 2026-12-02: assign by folder, explicitly, with no catch-all rule. (1) Each program governs its own folder, `programs/<name>/` (13 files). (2) The rest go by folder to the program whose charter covers them: Sessions 31, Alignment 27, Content 42, Discovery 6, Testing 3, counting the 13. (3) Eight skills for other environments (Excel, Power Query, PowerShell, userscripts, Apple Shortcuts) fit no charter; name them in Alignment's list, so the gap shows in the data rather than in a rule. (4) A test in `npm test` then fails on a documentation file under no program. Every path and its reason: [proposal](https://github.com/mehrlander/web-tools-private/blob/main/user-calls/materials/28cc5a0f-unclaimed-docs/proposal.md).

## Decisions
- Open: [⚖️ Assign each unclaimed document to a program by folder, as proposed?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/28cc5a0f-unclaimed-docs.json), filed 2026-12-02.

## Related
- [doc-staging](doc-staging-9v46bw.md): its consolidation found Alignment's, Discovery's and ungoverned documents unclaimed.
- [`python/doc-catalog.py`](https://github.com/mehrlander/web-tools/blob/main/python/doc-catalog.py): computes each document's `approval` (by `governing-docs.py`) and `program` (by the governs lists); the count below filters its output.
- [environment-in-harness](environment-in-harness-swztcn.md): most of `docs/environment/` is under no program.
- [docs-observability](docs-observability-egsie4.md): the Docs tab, where an unclaimed document shows with no program.
- [calls-docs-list-2cdqyz](calls-docs-list-2cdqyz.md): would show each held document's program by its mark in the Docs tab.

- [domain-program-9jf7lx](domain-program-9jf7lx.md): would give subject-matter repositories outside web-tools a governing program.
- [program-design-2640hf](program-design-2640hf.md): the inquiry opened 2026-12-03 on program design: concerns, areas, standing questions and the manager role.

## Progress log
- 2026-11-30: Opened by a Sessions worker at the Sessions standing session's request. Counted at `main` [`a0e2a2d7`](https://github.com/mehrlander/web-tools/commit/a0e2a2d7): 172 Markdown files in web-tools are documentation, and 115 of them are under no program; one JSON list, `lists/peeves.json`, is documentation and under no program. 116 in all, 103 if each program is taken to govern its own folder. By top folder: `skills/` 59, `docs/` 35, `programs/` 13, `archive/` 3, `node/` 2, `outside/` 1, and the root `README.md` and `CLAUDE.md`. The list and the commands that produce it: [`materials/unclaimed-docs-i3r4dt/unclaimed.txt`](materials/unclaimed-docs-i3r4dt/unclaimed.txt). Other repositories were not counted.
- 2026-12-01: Tending pass by a [Sessions worker](https://claude.ai/code/session_01Ug8CX83Yjr2ry2YtzzntLj), checked against GitHub at `main` `3615e517`: added environment-in-harness and docs-observability to Related; the count is as of `a0e2a2d7` and was not rerun. Next: the owner answers the first open question, a program per document or a catch-all.
- 2026-12-02: Recounted at `main` `e681ece9` by a worker for the Sessions standing session ([session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a)), with the same commands: 116 Markdown files and `lists/peeves.json`, 117 in all. One was added since 2026-11-30, `skills/inquiries/SKILL.md`, and none left. By top folder: `skills/` 60, `docs/` 35, `programs/` 13, `archive/` 3, root 2, `node/` 2, `outside/` 1. Recorded a position answering both questions and filed a decision user call with the proposal. Added a `Goal:` line and moved Questions ahead of Positions. Next: the owner answers the call; on Take, a session extends the `governs` lists in `.web-tools.json` and adds the test in one PR, then closes this record.
- 2026-12-02: The Content standing session linked [calls-docs-list-2cdqyz](calls-docs-list-2cdqyz.md). Next: unchanged from the previous entry.
- 2026-12-02: Linked [domain-program-9jf7lx](domain-program-9jf7lx.md), opened by the Sessions standing session. Next: unchanged from the previous entry.
- 2026-12-03: The Testing standing session linked [program-design-2640hf](program-design-2640hf.md); its question 3 takes up the management of documentation. Next: unchanged.
