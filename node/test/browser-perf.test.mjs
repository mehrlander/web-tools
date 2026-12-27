// The Traffic page's Browser pill reads kits/browser-perf.js: slow input
// events, long animation frames and long tasks, summed into a verdict. The
// observers need a browser; the arithmetic below runs against a window stub.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { loadKit } from '../build/kit-shim.mjs';
import { repoRoot } from '../repo-root.mjs';

const B = loadKit(repoRoot, 'lib/kits/browser-perf.js').BrowserPerf;
const MIN = 60e3, NOW = 1_800_000_000_000;

test('element counts include hidden nested documents, distinguish blocked frames and refresh on removal', () => {
  const doc = (length, frames = []) => ({
    getElementsByTagName: () => ({ length }), querySelectorAll: () => frames,
  });
  const frame = (contentDocument, visible = true) => ({
    contentDocument, title: 'App', getAttribute: () => '', checkVisibility: () => visible,
  });
  const blocked = { ...frame(null), get contentDocument() { throw Error('blocked'); } };
  const nested = { ...frame(doc(70)), getAttribute: key => key === 'data-title-tip' ? 'Explorer' : '' };
  const app = { ...frame({ ...doc(20, [nested]), title: 'Budget Lens' }, false), title: '' };
  const frames = [app, frame(null), blocked];
  const root = doc(10, frames);
  assert.deepEqual(B.elementCounts(root), {
    elements: 10, elementsInFrames: 90, total: 100, unreadable: 2,
    frames: [
      { path: '1', label: 'Budget Lens', hidden: true, elements: 20 },
      { path: '1.1', label: 'Explorer', hidden: true, elements: 70 },
      { path: '2', label: 'App', hidden: false, elements: null },
      { path: '3', label: 'App', hidden: false, elements: null },
    ],
  });
  frames.length = 0;
  assert.deepEqual(B.elementCounts(root), { elements: 10, elementsInFrames: 0, total: 10, unreadable: 0, frames: [] });
});

test('pct takes the nearest rank, and nothing from nothing', () => {
  assert.equal(B.pct([], 75), null);
  assert.equal(B.pct([10, 20, 30, 40], 75), 30);
  assert.equal(B.pct([40, 10, 30, 20], 100), 40);
  assert.equal(B.pct([50], 75), 50);
});

test('fileOf names a script as the repository does', () => {
  assert.equal(B.fileOf('https://raw.githubusercontent.com/o/web-tools/main/lib/kits/traffic.js?x=1'), 'kits/traffic.js');
  assert.equal(B.fileOf('https://mehrlander.github.io/web-tools/dist/app.js'), 'dist/app.js');
  assert.equal(B.fileOf('https://mehrlander.github.io/web-tools/app/index.html'), 'app/index.html');
  assert.equal(B.fileOf('https://unpkg.com/alpinejs@3.17.6/dist/cdn.min.js'), 'unpkg.com');
  for (const f of readdirSync(path.join(repoRoot, 'dist')).filter(f => f.endsWith('.js'))) assert.equal(B.fileOf('https://mehrlander.github.io/web-tools/dist/' + f + '?v=1'), 'dist/' + f);
  assert.equal(B.fileOf('https://cdn.example.com/x/dist/app.js'), 'cdn.example.com', 'another site\'s build is its host');
  assert.equal(B.fileOf(''), '');
});

test('jobAt names the newest job whose span holds the time', () => {
  const jobs = [{ name: 'Crawl', t: 100, end: 900 }, { name: 'Poll', t: 400, end: 500 }, { name: 'Running', t: 800 }];
  assert.equal(B.jobAt(jobs, 450), 'Poll');
  assert.equal(B.jobAt(jobs, 600), 'Crawl');
  assert.equal(B.jobAt(jobs, 850), 'Running');
  assert.equal(B.jobAt(jobs, 50), '');
});

test('summary is responsive under the thresholds and names the busiest script', () => {
  const s = {
    supported: true,
    events: [{ t: NOW - MIN, name: 'pointerdown', dur: 48 }, { t: NOW - 2 * MIN, name: 'keydown', dur: 64 }],
    frames: [{ t: NOW - 3 * MIN, dur: 120, scripts: [{ url: 'https://x/lib/kits/a.js', fn: 'draw', dur: 90 }] },
             { t: NOW - 4 * MIN, dur: 140, scripts: [{ url: 'https://x/lib/kits/a.js', fn: 'draw', dur: 100 }, { url: '', fn: '', invoker: 'TimerHandler:setInterval', dur: 20 }] }],
    tasks: [],
  };
  const r = B.summary(s, NOW);
  assert.equal(r.verdict.tone, 'ok');
  assert.equal(r.input.n, 2);
  assert.equal(r.input.worst, 64);
  assert.equal(r.input.worstName, 'keydown');
  assert.equal(r.framesKind, 'frames');
  assert.deepEqual(r.frames.map(f => f.dur), [120, 140], 'newest first');
  assert.equal(r.scripts[0].who, 'kits/a.js · draw');
  assert.equal(r.scripts[0].ms, 190);
  assert.equal(B.frameLabel(s.frames[0]), 'kits/a.js · draw');
});

test('summary turns amber on slow input or a long frame in the last minute, and drops what is older', () => {
  const slowInput = { events: [250, 260, 270, 20].map((d, i) => ({ t: NOW - i * 1000, name: 'pointerup', dur: d })), frames: [], tasks: [] };
  const a = B.summary(slowInput, NOW);
  assert.equal(a.verdict.tone, 'warn');
  assert.match(a.verdict.text, /input delay p75 260 ms/);
  const longFrame = { events: [], frames: [{ t: NOW - 20e3, dur: 640, scripts: [] }], tasks: [] };
  assert.match(B.summary(longFrame, NOW).verdict.text, /a 640 ms frame in the last minute/);
  const old = { events: [], frames: [{ t: NOW - 2 * MIN, dur: 640, scripts: [] }], tasks: [] };
  assert.equal(B.summary({ ...old, supported: true }, NOW).verdict.tone, 'ok', 'a long frame two minutes ago is history, not now');
  const stale = { events: [{ t: NOW - 10 * MIN, name: 'keydown', dur: 900 }], frames: [], tasks: [] };
  assert.equal(B.summary(stale, NOW).input.n, 0, 'past the window');
});

test('summary falls back to long tasks where long frames are not reported', () => {
  const r = B.summary({ supported: true, events: [], frames: [], tasks: [{ t: NOW - 5e3, dur: 700, scripts: [] }] }, NOW);
  assert.equal(r.framesKind, 'tasks');
  assert.equal(r.worstMin, 700);
  assert.equal(r.verdict.tone, 'warn');
  assert.equal(B.summary({ events: [], frames: [], tasks: [] }, NOW).verdict.text, 'Nothing measured yet');
});

test('a script with no function name is named by its invoker', () => {
  assert.equal(B.scriptLabel({ url: 'https://unpkg.com/alpinejs@3/dist/cdn.min.js', fn: '', invoker: 'TimerHandler:setInterval' }), 'unpkg.com · TimerHandler:setInterval');
  assert.equal(B.scriptLabel(null), '');
});
