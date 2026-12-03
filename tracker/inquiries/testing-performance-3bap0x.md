---
id: testing-performance-3bap0x
title: Use the test suite to measure the app's own performance
status: open
opened: 2026-12-02
lead: session_01Ug8CX8pNWnUqVDjwo1PrRi
program: testing
---
# Use the test suite to measure the app's own performance

Goal: the Testing program decides which measures of the Web Tools app's speed and size (page boot, kit load, bundle bytes) the test runs record, and the suite's own startup cost is cut where a shared helper loads more than a test needs. The owner raised the question when closing [test-selection-by-reach-p2xtc5](../tasks/test-selection-by-reach-p2xtc5.md): testing "also serving performance broadly".

## Where things stand (2026-12-02, at main c09ab6270)

- **What runs record:** each `main` run record holds elapsed time per test file (measure M1). No record holds a measure of the app itself.
- **Page checks:** [`.github/workflows/page-measures.yml`](../../.github/workflows/page-measures.yml) renders each page a pull request touches in headless Chromium and reports layout and render health, advisory only. It reports no timing.
- **Bundle sizes in the tree:** `dist/web-tools.js` 10,304,689 bytes, `dist/app.js` 9,111,225 bytes, `dist/dictate.js` 1,845,461 bytes. No record tracks them over time.
- **jsdom startup:** [`node/test/bootstrap.mjs`](../../node/test/bootstrap.mjs) imports jsdom when it loads, and 261 of 507 test files import `bootstrap.mjs`. A warm `import('jsdom')` took about 340 ms in the sandbox (three readings, 338 to 344 ms; the first, cold, took 4.8 s). 27 of the 261 files use no simulated window (they call `loadKit`, `repoRoot` or the base64 helpers). Loading jsdom only inside `makeWindow` would save those 27 files about 9 s of process time per full run, about 1% of the roughly 1,000 s total. 30 test files import jsdom directly.

## Questions

1. **App measures:** which measures should a run record? (A) Page boot time in headless Chromium for the app and a fixed set of pages. (B) Bytes of each `dist/*.js` bundle. (C) Load time of each kit under jsdom. (D) None yet; first find which of these has regressed unnoticed.
2. **Where measured:** `test.yml` is browser-free by construction, so (A) would run in `page-measures.yml` or a new workflow. Should app measures join the run record on `background`, or a record of their own?
3. **Threshold or trend:** should a regression fail a check, or only show in a trend?
4. **Suite startup:** beyond lazy jsdom, which shared costs does every test file pay? `bootstrap.mjs` also imports `lib/gh-api.js` as a data module at load.

## Prior discussion

- The owner, in the Testing standing session (`session_01Ug8CX8pNWnUqVDjwo1PrRi`), 2026-12-02 07:53Z: "And then I had thought of testing also serving performance broadly. And we could ask if that raises any good ideas."
- The owner, same session, 2026-12-02 08:49Z: "Please proceed boldly using your judgment. Push the work ahead as much as you can. I will check back in the am." The Testing standing session took this message as assent to open this record and [testing-observability-qo80qk](testing-observability-qo80qk.md).

## Positions

- The [Testing standing session](https://claude.ai/code/session_01Ug8CX8pNWnUqVDjwo1PrRi), 2026-12-02:
  1. (B) first: bundle bytes are deterministic, need no browser, and cost nothing to read. (A) next, in `page-measures.yml` or a scheduled workflow, since `test.yml` stays browser-free.
  2. Bundle bytes join the existing run record, since each record already names its commit; browser timings take a record of their own.
  3. Trend only. Timings in shared CI runners vary too much for a fixed threshold, and a red check is work a session must come back for.
  4. Lazy jsdom has landed (below). Importing `bootstrap.mjs` now takes about 9 ms, so no shared startup cost of note remains in that file; the next candidates are the slowest single files the run records name.

## Landing

- [web-tools#1695](https://github.com/mehrlander/web-tools/pull/1695): `bootstrap.mjs` loads jsdom on the first `makeWindow()` call. Merged 2026-12-02. In the sandbox the 27 windowless files ran serially in 11.3 s and 12.7 s against 20.5 s and 22.4 s on `main`.

## Related

- [testing-observability-qo80qk](testing-observability-qo80qk.md): the companion inquiry on what a reader sees of test runs; app measures would appear wherever its answer to question 3 puts run history.
- [test-selection-70dgil](test-selection-70dgil.md): the closed inquiry whose task left the jsdom startup experiment unfiled.

## Progress log

- 2026-12-02: Opened by the Testing standing session with the jsdom measurement above. Next: the Testing standing session opens a pull request that loads jsdom inside `makeWindow` and records the measured saving here.
- 2026-12-02: [web-tools#1695](https://github.com/mehrlander/web-tools/pull/1695) merged; positions added. Three `main` runs after the merge were cancelled by newer pushes, so no CI record shows the saving yet. Next: the Testing standing session reads the first `main` record after 3c855d57e and logs the change in accumulated process time.
- 2026-12-02: Read the 12 `main` run records written after [web-tools#1695](https://github.com/mehrlander/web-tools/pull/1695) merged, through run [`46986358825`](https://github.com/mehrlander/web-tools/actions/runs/46986358825) at `9afb128e7`, against the last 15 records before it. The 27 windowless test files' accumulated process time fell from a median 27.5 s to 11.3 s. Accumulated process time for the whole suite moved from a median 983 s to 1,024 s, and the median time of a single test file rose from 971 ms to 1,045 ms, so runner variance between runs exceeds the 16 s saved and the whole-suite figure cannot show the change. Next: the Testing standing session takes up question 1 (B), bundle bytes in the run record, once the owner has read the positions.
