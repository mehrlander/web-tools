---
id: testing-observability-qo80qk
title: Show what the checks on main and on pull requests found, cost and missed
status: open
opened: 2026-12-02
lead: session_01Ug8CX8pNWnUqVDjwo1PrRi
program: testing
---
# Show what the checks on main and on pull requests found, cost and missed

Goal: a reader can see, for any test run on `main` or on a pull request, which test files failed and why, what the run cost, which files a proposed selection would have skipped, and which runs left no record, without opening a CI log. The question arose when the owner closed the tracker task [test-selection-by-reach-p2xtc5](../tasks/test-selection-by-reach-p2xtc5.md) and named testing observability as a possible inquiry.

## Where things stand (2026-12-02, at main c09ab6270)

The CI workflow [`.github/workflows/test.yml`](../../.github/workflows/test.yml) writes one run record per push to `main` under `data/tests/runs/` on web-tools-private's `background` branch. The Testing standing session read all 96 records, from 2026-11-24 07:56Z to 2026-12-02 08:07Z:

- **Events recorded:** all 96 are `push` runs on `main`. Pull request runs write no record.
- **Proposed selection (measure M2):** from 2026-11-30 20:34Z, when the first record proposed a subset, 58 runs ran in full. In 47 of them the record proposes a subset; in 11 it proposes a full run: 5 for a change to `docs/tests-authored.csv` (all before [web-tools#1637](https://github.com/mehrlander/web-tools/pull/1637) narrowed that rule), 3 for a dependency fingerprint mismatch, and 3 for a change to `test.yml` or `node/testing/select.mjs`.
- **Size of a proposed subset:** median 34% of test files (range 29% to 51%) and median 34% of accumulated process time (range 24% to 59%).
- **Omitted failures:** one run in the 58 failed (`dcce1014a`, `node/test/tracker-inquiries.test.mjs`), and its proposed subset included the failing file. No proposed subset omitted a failing file. One failure is too few to rate the selection.
- **Earlier fallbacks:** before 2026-11-30, 23 records could not read a baseline (`git rev-parse` failed) and 11 had a dependency fingerprint mismatch.
- **Fingerprint mismatches:** `dependencyFingerprint()` in [`node/testing/records.mjs`](../../node/testing/records.mjs) hashes `package.json` and `package-lock.json`. `package-lock.json` is gitignored, so CI writes a fresh one on each install. Of the 4 merges since 2026-11-30 whose record reports a mismatch, 3 changed no `package.json`. The Testing standing session reads those 3 as a dependency release between two runs, which changes the fresh lock file; no run compared the two lock files.
- **What a reader sees today:** the Map view's Tests tab links each dated record. No view lists runs over time, and a failing CI run shows the log's tail, which can sit below the assertion that failed (snag `ci-failure-above-the-log-tail`).
- **Cancelled runs:** `test.yml` sets `cancel-in-progress: true` for the group `tests-${{ github.ref }}`, so a push to `main` cancels the run of the push before it. Of 237 `push` runs of `test.yml` on `main` created from 2026-11-24 to 2026-12-02 09:08Z, 114 were cancelled, 121 succeeded, 1 failed and 1 was still running. A cancelled run writes no record, so about half of `main`'s pushes have none, and a failure introduced by a cancelled push is first reported against a later one.
- **Full runs inside sessions (measure M3):** recorded only in each checkout's local history.

## Questions

1. **Pull request records:** should `test.yml` write a record for `pull_request` runs too, so selection and failures are visible before a merge? (A) Yes, under a separate path keyed by pull request number. (B) No; `main` alone suffices for M2.
2. **Failure display:** where should a failing file and its assertion show? (A) The CI job summary, written by the runner. (B) The Map view's Tests tab, from the record. (C) Both.
3. **Run history:** should the Map view's Tests tab list runs over time (wall time, failures, proposed subset share), or do the linked records suffice?
4. **Dependency fingerprint:** should the fingerprint cover only the dependencies the observed tests read, or should CI pin a dependency tree, or should the mismatch stay as a full-run fallback?
5. **Evidence for M2:** how many observed failures should the record hold before the Testing program proposes running the selection in place of the full suite? Replaying known bug-introducing patches (question 4 of [test-selection-70dgil](test-selection-70dgil.md)) is one source.
6. **Session runs (M3):** should full runs inside sessions publish a record, and where?
7. **Cancelled runs on `main`:** should `test.yml` stop cancelling runs on `main` (keeping cancellation on other branches), so every push to `main` leaves a record? The cost is CI minutes for runs that a later push would have superseded.

## Prior discussion

- The owner, in the Testing standing session (`session_01Ug8CX8pNWnUqVDjwo1PrRi`), 2026-12-02 07:53Z: "I'd close the task and if there is more to do we could reopen the inquiry. But we can just keep trying to improve the testing process without it also. But maybe inquiries are useful. One might be for testing observability. And then I had thought of testing also serving performance broadly. And we could ask if that raises any good ideas."
- The owner, same session, 2026-12-02 08:49Z: "Please proceed boldly using your judgment. Push the work ahead as much as you can. I will check back in the am." The Testing standing session took this message as assent to open this record and [testing-performance-3bap0x](testing-performance-3bap0x.md).

## Positions

- The [Testing standing session](https://claude.ai/code/session_01Ug8CX8pNWnUqVDjwo1PrRi), 2026-12-02:
  1. (B) for now. A `main` record for every push (question 7) gives M2 more evidence than pull request records would, at less cost.
  2. (A) first. A job summary naming each failing file and its first assertion message answers snag `ci-failure-above-the-log-tail` where the reader already is; (B) can follow from the same data.
  3. Yes, after question 7: a table of runs by date with wall time, failing files and proposed subset share. Until most pushes have a record, a history view shows gaps that read as quiet days.
  4. Keep the full-run fallback and count it. It cost 3 of 58 proposals; narrowing the fingerprint is not worth its risk yet.
  5. At least 20 observed or replayed failures with none omitted, before proposing that a selection replace the full suite anywhere. Replaying known bug-introducing patches is the faster source.
  6. Not yet. M3 stays local until questions 1 to 3 settle where records are read.
  7. Yes, for `main` only. A workflow change needs the owner's word, so the Testing standing session holds it until the owner answers.

## Decisions

- Question 7 is filed for the owner as [⚖️ Stop test.yml from cancelling its runs on main?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/537f7a2a-main-test-runs-uncancelled.json), open.

## Related

- [test-selection-70dgil](test-selection-70dgil.md): the closed inquiry on reach-based selection; its questions 3 and 4 bear on questions 1 and 5 here.
- [testing-performance-3bap0x](testing-performance-3bap0x.md): the companion inquiry on what the suite measures about the app's own speed.
- [Testing program](../../programs/testing/README.md): defines measures M1, M2 and M3.
- [program-design-2640hf](program-design-2640hf.md): the inquiry opened 2026-12-03 on program design: concerns, areas, standing questions and the manager role.

## Progress log

- 2026-12-02: Opened by the Testing standing session with the M2 tabulation above. Next: the Testing standing session takes a position on each question.
- 2026-12-02: Added the count of cancelled `main` runs, question 7, and the Testing standing session's positions. Next: the owner answers question 7, which gates questions 1 and 3.
- 2026-12-02: Filed question 7 as a user call (under Decisions), at the Sessions standing session's prompt. Next: the owner answers the user call; on a yes, the Testing standing session changes `test.yml`'s concurrency block for `main`.
- 2026-12-03: The Testing standing session linked [program-design-2640hf](program-design-2640hf.md); its question 5 asks whether this record's goals belong in the Testing charter. Next: unchanged.
