---
id: test-selection-70dgil
title: Run only the tests a change can reach, and measure the time saved
status: closed
closed: 2026-12-01
lead: session_01Ug8CX8pNWnUqVDjwo1PrRi
program: testing
opened: 2026-11-30
---
# Run only the tests a change can reach, and measure the time saved

Goal: between edits, a developer reruns only the test files a change can affect, and the estate records how long checking takes, so the saving is measured rather than assumed. Achieving fast, trustworthy feedback pairs reach-based selection with suite runtime speedups and CI workflow reliability. The plan and its history are in the tracker task [Run the tests affected by a change, and measure their time](https://github.com/mehrlander/web-tools/blob/main/tracker/tasks/test-selection-by-reach-p2xtc5.md); this record tracks the sessions, workstreams, and decisions across the effort.

The sessions below are named as [Sessions program](https://github.com/mehrlander/web-tools/blob/main/programs/sessions/README.md) records name them: a standing session runs one program over many days, and a worker is a session a standing session starts for one job.

## Where things stand (2026-12-01, at main)

Latest observed full `main` run in `web-tools-private@background:data/tests/latest.json` (run [`46713168835`](https://github.com/mehrlander/web-tools/actions/runs/46713168835), commit `f2559123` on `2026-12-01T18:25Z`, Linux Node `22.23.5`, concurrency 3):
- **Suite duration:** **381.27 s** wall time (**1,117.98 s** aggregate process elapsed) across **499** test files, down from 456.97 s wall and 1,344.47 s aggregate process elapsed across 484 files on `2026-11-28` (`46191718844`).
- **Opaque floor:** **116** of 499 files remain opaque due to subprocess invocations (`execFileSync`, `spawnSync`, `spawn`).
- **Shadow selection:** **158/499** candidate files (**377.11 s** candidate aggregate process elapsed, 0 omitted failures).
- **Slowest remaining files in `46713168835-1.json`:** `map-view.test.mjs` (55.82 s), `checkout-setup.test.mjs` (25.78 s, `subprocess:spawnSync`), `estate-list-detail.test.mjs` (22.85 s), `look.test.mjs` (18.86 s), `fab-menu.test.mjs` (18.43 s, down from 131.42 s after fixing the window-listener leak).
- **Windows desktop CI bottleneck:** `.github/workflows/desktop.yml` runs **28 to 33 minutes** on `windows-latest` (`29m18s` on merged [web-tools#1635](https://github.com/mehrlander/web-tools/pull/1635)), with step 30 (`desktop/Checks/workspace-family-migration-checks.py`) alone taking **1,281 s** (~21.4 min in green run `46530562085`).
- **Cross-assistant coordination:** Claude's Testing standing session (`claude/faster-testing`, draft [web-tools#1627](https://github.com/mehrlander/web-tools/pull/1627)) and Gemini (Antigravity) split non-overlapping efficiency workstreams by declared file scope in `### Workstreams` below so parallel branches do not collide.

### Workstreams

Multi-assistant coordination table: each active branch claims an explicit file scope so concurrent Claude, Codex, and Gemini sessions do not collide.

| Workstream | Owner / assistant | Branch / PR | File scope (collision boundary) | State |
| --- | --- | --- | --- | --- |
| Commit-rules speedups and CI sharding | Testing standing session (`session_01Ug8CX8pNWnUqVDjwo1PrRi`) | `claude/faster-testing` ([web-tools#1627](https://github.com/mehrlander/web-tools/pull/1627), draft) | `.github/workflows/test.yml`, `node/build/commit-rules.mjs`, `python/annotate/anchors.py`, `node/testing/suite.mjs` | open draft |
| Windows desktop CI failure-masking hardening | Gemini (Antigravity) | `gemini/desktop-workflow-hardening` ([web-tools#1635](https://github.com/mehrlander/web-tools/pull/1635)) | `.github/workflows/desktop.yml`, `node/test/desktop-workflow.test.mjs`, `docs/tests-authored.csv` | merged |
| Narrow `select.mjs` noise fallbacks | Gemini (Antigravity) | `gemini/select-broadpaths` ([web-tools#1637](https://github.com/mehrlander/web-tools/pull/1637)) | `node/testing/select.mjs`, `node/test/test-selection.test.mjs` | merged |
| Subprocess observation & M2 mutation replay | Unassigned (awaiting Testing alignment) | none yet | `node/testing/observe.cjs`, `node/test/test-observer.test.mjs`, `web-tools-private` audit replay | waiting on questions 2 and 4 |
| Map › Tests run-history trends & M3 session rollup | Unassigned | none yet | `node/testing/publish.mjs`, `lib/alpineComponents/map.js`, `data/design/scheduled-tasks.csv` | backlog |

## Questions

1. **Cross-venue reach reuse:** Should `planSelection()` in `node/testing/select.mjs` decouple structural reach from timing comparability so Claude cloud (`Node 22.22.2`) and Lenovo (`win32`) can reuse GitHub Linux `data/tests/reach.json` (`Node 22.23.5`) for inner-loop selection, or keep exact venue and patch matching?
2. **Shrinking the 116-file opaque floor:** Should the 116 subprocess-opaque files be narrowed mechanically inside `node/testing/observe.cjs` (child Node propagation, disposable `os.tmpdir()` `git` exemption, Python `sitecustomize.py` read hook) or triaged file by file?
3. **CI `push` vs `pull_request` deduplication:** Should `.github/workflows/test.yml` skip duplicate session-branch `push` runs when an open, non-conflicted PR already runs on the merge ref, keeping the `push` fallback only when no open PR exists or `mergeable_state == 'dirty'`?
4. **M2 false-negative evidence:** Should we replay verified bug-introducing patches from `web-tools-private@main:research/2026-11-21-fan-out-pilots/test-audit/` against `planSelection()` to measure omitted failing files without waiting for organic `main` breaks?
5. **Program scope and task ownership:** Which session holds `test-selection-by-reach-p2xtc5.md` (`session:` field), and should Testing's `governs` list widen to `desktop/Checks/`, `.github/workflows/desktop.yml`, and estate-wide repository checks?

## Positions

- The [Testing standing session](https://claude.ai/code/session_01Ug8CX8pNWnUqVDjwo1PrRi): governs the task. It filed the token for automatic private delivery as the errand `registry-write-token-2026-11-30` on web-tools-private's `background` branch ([`5027959`](https://github.com/mehrlander/web-tools-private/commit/5027959)). Three owner decisions remain: a floor for the test suite, a wider scope, and a reset of a web-tools-private checkout.
- Codex sessions on the Lenovo laptop (`7976b095`, `0d126b24`, `01ac931e`): built the selection and the timing records; two of them ended 2026-11-28 with the same closing line, and the [session survey of 2026-11-30](https://github.com/mehrlander/web-tools-private/blob/claude/survey-2026-11-30/surveys/sessions/2026-11-30/survey.md) (row N10) reads them as duplicates.
- Gemini (Antigravity, `2026-11-30` review and `2026-12-01` refresh): after `claude/faster-testing` landed the core suite speedups (`c09b87ee5`, `f7535cb52`, `4490d3e24`, `896697a7e`, `59d6ce3fd`) and Gemini landed `#1635` (`desktop.yml` hardening) and `#1637` (`select.mjs` noise fallbacks), the next high-leverage items are propagating `observe.cjs` into child `node`/`python` processes, replaying `test-audit` mutations for M2 counterexamples, investigating why `desktop/Checks/workspace-family-migration-checks.py` takes 21.4 minutes on Windows runners, and adding Map › Tests trend visibility. Proposes explicit file-scope claims in `### Workstreams` plus a dated baseline header so Claude, Codex, and Gemini sessions can work in parallel without colliding on files or overriding each other's invariants.

## Decisions

- Owner, 2026-11-24: approved the final wording of [web-tools#1443](https://github.com/mehrlander/web-tools/pull/1443), per the task's [Progress log](https://github.com/mehrlander/web-tools/blob/main/tracker/tasks/test-selection-by-reach-p2xtc5.md#progress-log).
- Owner, 2026-11-30: resolved private test-record delivery via `ESTATE_CRAWL_TOKEN` fallback in `.github/workflows/test.yml` (`0905172c5`), choosing one broad token over a second narrow token.
- Waiting on the owner, not yet filed as user calls: the three decisions the Testing standing session names above. Testing reports, 2026-11-30 09:33Z, that it is filing them.

## Landing

- [web-tools#1443](https://github.com/mehrlander/web-tools/pull/1443): test selection and timing. Merged 2026-11-24.
- [web-tools#1529](https://github.com/mehrlander/web-tools/pull/1529): the history and time-limit repair. Merged 2026-11-28.
- `0905172c5` (2026-11-30): `test.yml` crawl-token fallback restores automatic private observation delivery to `web-tools-private@background`.
- `1e685515c` (2026-11-30, Codex): removed wall-clock waits in `node/test/gh-store.test.mjs`.
- `59d6ce3fd`, `c09b87ee5`, `f7535cb52`, `4490d3e24`, `896697a7e` (2026-12-01, Claude Testing standing session): Aho-Corasick commit-rules scans with comment-block caching, once-per-runner runtime probing, `fab` listener leak fix, `jsdom` `MutationObserver` disconnect cleanup, 158 `repoRoot`-only tests moved off `bootstrap.mjs` with a registry guard, and `npm test` concurrency raised to 1.5x cores (capped at 8).
- [web-tools#1635](https://github.com/mehrlander/web-tools/pull/1635): hardened `.github/workflows/desktop.yml` (`pwsh` default, `$ErrorActionPreference = 'Stop'` and `$PSNativeCommandUseErrorActionPreference = $true` on all 5 multi-command blocks, concurrency cancel-in-progress, 45-minute timeout) and added `node/test/desktop-workflow.test.mjs`. Merged 2026-12-01.
- [web-tools#1637](https://github.com/mehrlander/web-tools/pull/1637): narrowed `select.mjs` `broadPaths` and `broadChange()` so `docs/tests-authored.csv`, `.web-tools.json`, and non-`test.yml` `.github/` edits select only their observed readers and current gates. Merged 2026-12-01.

## Related

- [test-selection-by-reach-p2xtc5](../tasks/test-selection-by-reach-p2xtc5.md): primary tracker task holding the plan, M1/M2/M3 history, and pending owner checklist.
- [Testing program](../../programs/testing/README.md) and [Testing manager](../../programs/testing/manager.md): program charter, processes, and measures.
- [inquiry-branch](inquiry-branch-f1qjbx.md): notes why multi-branch, multi-assistant inquiries keep `branch:` unset and track active branches per workstream instead.
- [testing-observability-qo80qk](testing-observability-qo80qk.md) and [testing-performance-3bap0x](testing-performance-3bap0x.md): the inquiries opened 2026-12-02 for the M2 trial, run history and the jsdom startup experiment this record's task left unfiled.
- Draft [web-tools#1627](https://github.com/mehrlander/web-tools/pull/1627): active `claude/faster-testing` branch (commit-rules parallelism, standoff caching, and CI sharding).

## Progress log

- 2026-11-30: Opened by a [Sessions worker](https://claude.ai/code/session_01Ug8CXA7m4Nx7b8BRygkWEB) at the owner's request to write up the week's unfinished initiatives.
- 2026-11-30: No key in [`docs/aims-initiatives.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/aims-initiatives.csv) fits; the owner is asked for a new row, `infrastructure-health`, in [⚖️ Add infrastructure-health and decision-rights to aims-initiatives.csv?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/1d2b60e1-initiative-rows.json)
- 2026-11-30: The task lists what remains: 20 varied revisions, a review of the always-included checks, automatic private delivery, a look at past slow runs, and a separate startup experiment. The task names no session.
- 2026-11-30: Correction from the Testing standing session: the token errand was already filed. Testing reads the task as claimed by Codex on 11-28 (branch `codex/test-cost-and-selection`) and leaves naming a session to the owner; the task file on `main` has no `session:` field.
- 2026-11-30: Next: the owner answers Testing's three calls and says which session holds the task.
- 2026-12-01: Refreshed by Gemini with the 2026-12-01 baseline (381.27 s wall across 499 files), Dec 1 speed landings, five open alignment questions, and a Workstreams table declaring file-scope claims so Gemini's `desktop.yml` and `select.mjs` PRs stay clear of Claude's draft PR `#1627`. Next: land `gemini/desktop-workflow-hardening` and `gemini/select-broadpaths`.
- 2026-12-01: Gemini merged [web-tools#1635](https://github.com/mehrlander/web-tools/pull/1635) (`desktop.yml` failure-masking hardening, passing `Windows desktop / desktop` in 29m18s) and [web-tools#1637](https://github.com/mehrlander/web-tools/pull/1637) (`select.mjs` `broadPaths` narrowing), moved `Workstreams` under `Where things stand` to align with `inquiry_check.py` sections, and recorded the `desktop/Checks/workspace-family-migration-checks.py` 1,281 s Windows CI bottleneck. Next: align with [Testing standing session](https://claude.ai/code/session_01Ug8CX8pNWnUqVDjwo1PrRi) on questions 1 through 5 (cross-venue reach reuse, `observe.cjs` subprocess propagation, `test.yml` push/PR deduplication, M2 mutation replay, and program scope) and speed up `workspace-family-migration-checks.py`.
- 2026-12-01: Closed by the Sessions standing session on the owner's approval of [⚖️ the six closes](https://mehrlander.github.io/web-tools/pages/session.html#id=5dd73bf0&user-call=inquiry-closes): in favor of the task [test-selection-by-reach-p2xtc5](../tasks/test-selection-by-reach-p2xtc5.md), whose `session:` field answers the open question.
- 2026-12-01: Close restored by the Testing standing session. Commit 711e07bd closed this record, and merge 6eb74925 reverted it to open while the other five closes held.
- 2026-12-02: The Testing standing session opened [testing-observability-qo80qk](testing-observability-qo80qk.md) and [testing-performance-3bap0x](testing-performance-3bap0x.md), which carry this record's remaining threads. Next: none here; the record stays closed.
