---
id: doc-staging-9v46bw
title: Stage documentation edits by topic, file, or declared scope
status: open
lead: session_01Ug8CXBmQVnVaWGyFNK64DZ
initiative: process-structures
opened: 2026-11-30
---
# Stage documentation edits by topic, file, or declared scope

Doc-craft holds an edit to a governed document until the owner approves its wording, and [`user-call.py held`](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/user-call.py) ([PR 1508](https://github.com/mehrlander/web-tools/pull/1508)) lists what is held. By 11/28 about 18 "Docs held:" PRs were open. Three sessions then proposed different ways to stage the edits. The question is which unit a staging branch covers, and how one approved edit reaches `main` ahead of the rest.

## Positions
- The [Sessions worker "docs held and pruned"](https://claude.ai/code/session_01Ug8CXCFHJ2RhYrR9UbWchF), in [PR 1509](https://github.com/mehrlander/web-tools/pull/1509): one staging branch per topic.
- The [Discovery standing session](https://claude.ai/code/session_01Ug8CX8xBZW2Tc9WYVN3zPH), [11/28 06:12Z](https://mehrlander.github.io/web-tools/pages/turn.html#id=8873f981&at=2026-11-28T06:12:00Z) and [06:40Z](https://mehrlander.github.io/web-tools/pages/turn.html#id=8873f981&at=2026-11-28T06:40:00Z): a standing branch per declared scope collects edits and merges whole on approval. A scope is a file, a folder, or a group of files that CI couples, such as a program's README and manager.md. A `staging` column in the documentation catalog would name each scope. A hot fix takes one approved commit straight to `main` with an `Approved:` trailer, and the scope branch then merges `main`. Piloted as [PR 1516](https://github.com/mehrlander/web-tools/pull/1516) and [PR 1517](https://github.com/mehrlander/web-tools/pull/1517).
- The [Sessions standing session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a), [11/28 17:15Z](https://mehrlander.github.io/web-tools/pages/turn.html#id=28cc5a0f&at=2026-11-28T17:15:00Z): one branch per file. A documentation set, a named group of related files, decides only how the files' user calls are presented together. The [documentation sets survey](https://claude.ai/code/session_01Ug8CX8YYzkDsxZCn9QCvZP) mapped the sets in [web-tools-private PR 232](https://github.com/mehrlander/web-tools-private/pull/232); [233](https://github.com/mehrlander/web-tools-private/pull/233) and [238](https://github.com/mehrlander/web-tools-private/pull/238) are open.

## Decisions
- Pending: [⚖️ Stage each held document on its own branch, with the files it must land with?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/b2cefccc-doc-staging.json), filed 2026-11-30. Recommended: per file, widened to files a test or a shared rule couples; a new document stays on its work's branch; hot fix by trailer; documentation sets group the calls, not the branches. [Evidence and the full rule](https://github.com/mehrlander/web-tools-private/blob/main/user-calls/materials/b2cefccc-doc-staging/evidence.md).

## Landing
- [PR 1559](https://github.com/mehrlander/web-tools/pull/1559): `user-call.py held` lists per-file branches (`claude/docs/<path>`) as well as per-topic ones, so PRs 1516 and 1517 appear in its list. Code only.

## Related
- [`skills/hooks/governing-docs.py`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/governing-docs.py): decides what counts as documentation, and so what a staging branch holds.
- [`skills/hooks/commit-consent.py`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/commit-consent.py): already requires the `Approved:` trailer a hot fix would carry.
- [PR 1516](https://github.com/mehrlander/web-tools/pull/1516), [PR 1517](https://github.com/mehrlander/web-tools/pull/1517): the Discovery pilot. Split by file, each fails CI, because the charter's process rows must match manager.md's headings.

## Progress log
- 2026-11-30: Opened by the [Alignment standing session](https://claude.ai/code/session_01Ug8CX9c2PcM1454jNwGA5H) from the three sessions' records, as the first inquiry. Next: assign a lead and send it this record.
- 2026-11-30: Lead assigned: [Lead: documentation-staging inquiry](https://claude.ai/code/session_01Ug8CXBmQVnVaWGyFNK64DZ), a fresh session, since Discovery and Sessions each hold a position. The owner allows landing PRs while the inquiry is open, and the inquiry stays open after they merge until the owner closes it.
- 2026-11-30: Lead's first pass. Of 19 open "Docs held:" PRs, 16 stage per topic, 2 per file (the pilot), 1 on a feature branch. Four governed documents sit on two held branches each. Found `held` blind to the pilot's branches; fixed in PR 1559. Asked Discovery and the Sessions standing session one clarifying question each. Filed the user call. Next: fold in their replies, then act on the owner's answer.
