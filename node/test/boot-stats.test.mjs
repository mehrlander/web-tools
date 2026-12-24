// node/render/boot-stats.mjs: the median, spread and report table behind the
// boot-time section of the page-measures workflow. The browser half,
// node/render/boot-timing.mjs, runs only in that workflow; this pins the half
// that decides what the report says, so it can run under the browser-free suite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { median, spread, summarize, fmtMs, bootTable, frameStats } from '../render/boot-stats.mjs';

test('median takes the middle value, or the mean of the two middle values', () => {
  assert.equal(median([300, 100, 200]), 200);
  assert.equal(median([400, 100, 300, 200]), 250);
  assert.equal(median([7]), 7);
});

test('median and spread skip loads that gave no figure', () => {
  assert.equal(median([null, 120, undefined, 80, NaN]), 100);
  assert.equal(median([null, null]), null);
  assert.equal(spread([null, 120, 80, 95]), 40);
  assert.equal(spread([]), null);
});

test('summarize gives a median and spread per mark, null where no load had the mark', () => {
  const s = summarize([
    { dcl: 100, load: 200, alpine: null, settled: 900 },
    { dcl: 140, load: 260, alpine: null, settled: 1100 },
    { dcl: 120, load: 220, alpine: null, settled: 1000 },
  ]);
  assert.equal(s.runs, 3);
  assert.equal(s.capped, 0);
  assert.equal(s.dcl, 120);
  assert.equal(s.load, 220);
  assert.equal(s.alpine, null);
  assert.equal(s.settled, 1000);
  assert.equal(s.settledSpread, 200);
});

test('fmtMs shows milliseconds under a second, seconds above, a dash for none', () => {
  assert.equal(fmtMs(839.6), '840 ms');
  assert.equal(fmtMs(1240), '1.24 s');
  assert.equal(fmtMs(null), '–');
});

test('bootTable names the runner and the reference, and writes a row per page', () => {
  const md = bootTable([
    { page: 'app/index.html', summary: summarize([{ dcl: 900, load: 1500, alpine: 1600, settled: 2400, longFrames: 3, blockingMs: 210, worstFrame: 140 }]) },
    { page: 'pages/broken.html', error: 'timeout | twice' },
    { page: 'pages/chain.html', summary: summarize([{ dcl: 1, load: 2, alpine: null, settled: 15000, capped: true }, { dcl: 1, load: 2, alpine: null, settled: 900 }]) },
  ], { runner: 'test box', reference: 'app/index.html' });
  assert.match(md, /^### Boot time/);
  assert.match(md, /on test box\./);
  assert.match(md, /`app\/index\.html` is measured on every run/);
  assert.match(md, /\| `app\/index\.html` \| 1 \| 900 ms \| 1\.50 s \| 1\.60 s \| 2\.40 s \| 0 ms \| 3 \| 210 ms \| 140 ms \|/);
  assert.match(md, /\| `pages\/chain\.html` \| .* \| – \| – \| – \|$/m);
  assert.match(md, /\| `pages\/chain\.html` \| 2 \| .* \| 7\.95 s \(1 never went quiet\) \| 14\.10 s \|/);
  assert.match(md, /\| `pages\/broken\.html` \| \| failed: timeout \\\| twice \|/);
});

test('frameStats counts frames past 50 ms that start before settled, and sums their time past 50 ms', () => {
  const frames = [
    { start: 10, duration: 120 },   // 70 ms blocking
    { start: 300, duration: 50 },   // exactly 50: not long, but counts toward the worst
    { start: 400, duration: 80 },   // 30 ms blocking
    { start: 900, duration: 400 },  // starts after settled: left out
  ];
  assert.deepEqual(frameStats(frames, 800), { longFrames: 2, blockingMs: 100, worstFrame: 120 });
  assert.deepEqual(frameStats(frames), { longFrames: 3, blockingMs: 450, worstFrame: 400 });
});

test('frameStats gives zero blocking and no worst frame when nothing was reported', () => {
  assert.deepEqual(frameStats([], 1000), { longFrames: 0, blockingMs: 0, worstFrame: null });
  assert.deepEqual(frameStats(null), { longFrames: 0, blockingMs: 0, worstFrame: null });
  assert.deepEqual(frameStats([{ start: NaN, duration: 90 }, { start: 5 }]), { longFrames: 0, blockingMs: 0, worstFrame: null });
});

test('summarize takes the median of the frame figures, null where the browser reported none', () => {
  const s = summarize([
    { settled: 900, longFrames: 2, blockingMs: 100, worstFrame: 120 },
    { settled: 950, longFrames: 4, blockingMs: 300, worstFrame: 200 },
    { settled: 1000, longFrames: 3, blockingMs: 200, worstFrame: 160 },
  ]);
  assert.equal(s.longFrames, 3);
  assert.equal(s.blockingMs, 200);
  assert.equal(s.worstFrame, 160);
  assert.equal(summarize([{ settled: 1, longFrames: null, blockingMs: null, worstFrame: null }]).blockingMs, null);
});
