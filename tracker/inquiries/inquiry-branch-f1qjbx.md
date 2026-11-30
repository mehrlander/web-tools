---
id: inquiry-branch-f1qjbx
title: Dedicate a branch to each inquiry
status: open
lead: session_01Ug8CX9xPk1ZyngCSXmxb2a
initiative: process-structures
opened: 2026-11-30
---
# Dedicate a branch to each inquiry

No document says what a branch may hold. The nearest guidance is [h:align](https://github.com/mehrlander/web-tools/blob/main/docs/house-policies.md#align-on-sight--halign), which asks for a fix when a conflict is noticed and says nothing about where the fix goes. The inquiry records on main each land across several branches: [program-processes](program-processes-xs5vkz.md) lists seven PRs over four programs. The question is how a branch corresponds to an inquiry, and how a tool finds the correspondence.

## Positions
- The owner, in the [Sessions standing session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a), 2026-11-30 15:45Z: use branches more intentionally, to align with the other structures; fixing what is found stays a priority. At 15:55Z: "the concept of an inquiry branch", a branch dedicated to an inquiry.
- The Sessions standing session, 15:56Z: one to one cannot hold, since folder staging puts an inquiry's documentation on one branch per folder. Proposed: a branch serves at most one inquiry. An inquiry names its dedicated branch in a `branch:` frontmatter field, which designates an existing branch without renaming it. Documentation calls carry the inquiry's id, so a tool joins a call to its inquiry without reading branch names. A fix found on sight takes its own branch, or rides the current branch when it touches the same files.

## Decisions
- Owner, 2026-11-30 15:57Z: open this inquiry and try it on the existing records ("a way to use the new system and dogfood it").

## Landing

## Related
- [doc-staging](doc-staging-9v46bw.md): folder staging, the reason one to one fails.
- [docs/TRACKER.md](https://github.com/mehrlander/web-tools/blob/main/docs/TRACKER.md): a task's `session:` field already names its owning branch.
- The Docs tab worker ([session](https://claude.ai/code/session_01Ug8CX8AXwJXceSydgGEBJX)): a reader of the inquiry tag on calls.

## Progress log
- 2026-11-30: Opened by the Sessions standing session at the owner's request. Next: add `branch:` to the existing records where one branch fits, report which records fit and which do not, then draft the field and the call tag as documentation calls.
