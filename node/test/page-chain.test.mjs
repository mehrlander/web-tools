// The page chain (lib/gh-boot.js, pageChain) and the snapshot that carries it
// (lib/kits/probe.js, Probe.snapshot): which loads a tap cost on the reader's
// device, and one payload a reader or a link-driven run can file.
//
// Held at the edges that decide whether the record can be trusted:
//
//   - one bounded sessionStorage write per top-level load, and nothing for a
//     framed page;
//   - a stamped script exit and a redirect that left before boot both appear;
//   - nothing that looks like a credential reaches the record;
//   - the snapshot carries the note, an errand id, the chain and this page's
//     Traffic figures, taken from the Traffic kit rather than counted again,
//     and works with the probe idle.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, repoRoot } from './bootstrap.mjs';

const SRC = readFileSync(path.join(repoRoot, 'lib/gh-boot.js'), 'utf8');
const decl = SRC.match(/const PAGE_CHAIN = \{[^}]*\};/);
assert.ok(decl, 'PAGE_CHAIN is declared in gh-boot.js');
const start = SRC.indexOf('function pageChain(');
let depth = 0, end = -1;
for (let j = SRC.indexOf('{', SRC.indexOf(')', start)); j < SRC.length; j++) {
  if (SRC[j] === '{') depth++;
  else if (SRC[j] === '}' && --depth === 0) { end = j + 1; break; }
}
const BODY = `${decl[0]}\n${SRC.slice(start, end)}\nreturn pageChain;`;
const KIT = readFileSync(path.join(repoRoot, 'lib/kits/probe.js'), 'utf8');
const TRAFFIC = readFileSync(path.join(repoRoot, 'lib/kits/traffic.js'), 'utf8');
const ORIGIN = 'https://mehrlander.github.io';
const KEY = 'wt-page-chain';

// One window per page load. sessionStorage does not cross jsdom windows, so
// the chain is carried from one load to the next the way the browser would.
function load(url, { referrer = '', chain = null } = {}) {
  const { window } = makeWindow({ url: ORIGIN + url });
  window.requestAnimationFrame = (fn) => { fn(); return 0; };
  Object.defineProperty(window.document, 'referrer', { value: referrer, configurable: true });
  if (chain) window.sessionStorage.setItem(KEY, chain);
  const added = [];
  const add = window.addEventListener.bind(window);
  window.addEventListener = (t, fn, o) => { added.push(t); return add(t, fn, o); };
  window.__pageChain = new window.Function(BODY)()(window);
  return { window, added, raw: () => window.sessionStorage.getItem(KEY), list: () => JSON.parse(window.sessionStorage.getItem(KEY)) };
}

test('each top-level load writes one entry, with no listener', () => {
  const a = load('/web-tools/pages/session.html#id=abcd1234');
  const c = a.list();
  assert.equal(c.length, 1);
  assert.equal(c[0].url, '/web-tools/pages/session.html#id=abcd1234');
  assert.equal(c[0].start, 'no referrer');
  assert.deepEqual(a.added, [], 'the chain adds no listener');
});

test('the chain keeps the last 20 loads', () => {
  let raw = null;
  for (let i = 0; i < 25; i++) {
    const p = load('/web-tools/pages/p' + i + '.html', { referrer: i ? ORIGIN + '/web-tools/pages/p' + (i - 1) + '.html' : '', chain: raw });
    raw = p.raw();
  }
  const c = JSON.parse(raw);
  assert.equal(c.length, 20);
  assert.equal(c[19].url, '/web-tools/pages/p24.html');
  assert.equal(c[19].via, 'navigation');
});

test('a two-hop chain: a stamped replace, then a redirect that left before boot', () => {
  // 1. session.html, opened from the Claude app (no referrer), forwards by script.
  const one = load('/web-tools/pages/session.html#id=abcd1234&user-call=wording');
  one.window.__pageChain.leaving('/web-tools/pages/data-view.html?src=docs/APP.md', 'replace');
  // 2. data-view.html redirects inline before any library loads, so it never
  //    writes itself; toss-render.html sees it only as its referrer.
  const two = load('/web-tools/pages/toss-render.html#data=mehrlander/web-tools:docs/APP.md', {
    referrer: ORIGIN + '/web-tools/pages/data-view.html?src=docs/APP.md', chain: one.raw(),
  });
  const c = two.list();
  assert.equal(c.length, 3);
  assert.equal(c[0].exit, 'replace');
  assert.equal(c[0].to, '/web-tools/pages/data-view.html?src=docs/APP.md');
  assert.equal(c[1].inferred, true);
  assert.equal(c[1].url, '/web-tools/pages/data-view.html?src=docs/APP.md');
  assert.equal(c[2].via, 'redirect before boot');
});

test('a stamped page followed by its destination chains by referrer', () => {
  const one = load('/web-tools/pages/session.html#id=abcd1234&user-call=x');
  one.window.__pageChain.leaving('/web-tools/app/?view=docs&item=x', 'replace');
  const two = load('/web-tools/app/?view=docs&item=x', { referrer: ORIGIN + '/web-tools/pages/session.html', chain: one.raw() });
  const c = two.list();
  assert.equal(c.length, 2, 'no inferred entry when the referrer is the recorded page');
  assert.equal(c[1].via, 'replace');
});

test('a credential never reaches the record', () => {
  const tok = 'ghp_' + 'A'.repeat(36);
  const a = load('/web-tools/pages/x.html?token=' + tok + '&keep=1#auth=' + tok + '&note=' + tok);
  const raw = a.raw();
  assert.ok(!raw.includes(tok), 'token value stored');
  assert.match(raw, /token=‹redacted›/);
  assert.match(raw, /keep=1/);
  // A long payload is cut to its head and length.
  const b = load('/web-tools/pages/toss-render.html#gz=' + 'x'.repeat(500));
  assert.match(b.list()[0].url, /gz=x{40}…\(500\)/);
});

test('a framed page writes nothing', () => {
  const { window } = makeWindow({ url: ORIGIN + '/web-tools/pages/a.html' });
  const frame = window.document.createElement('iframe');
  window.document.body.appendChild(frame);
  const inner = frame.contentWindow;
  new inner.Function(BODY)()(inner);
  assert.equal(inner.sessionStorage.getItem(KEY), null);
});

test('a snapshot carries the note, the errand, the chain and the Traffic figures, with the probe idle', () => {
  const p = load('/web-tools/pages/toss-render.html#data=x', {
    referrer: ORIGIN + '/web-tools/pages/data-view.html?src=x',
    chain: JSON.stringify([{ id: 'a1', at: '2026-12-06T00:00:00Z', url: '/web-tools/pages/session.html#id=1', start: 'no referrer', exit: 'replace', to: '/web-tools/pages/data-view.html?src=x' }]),
  });
  const w = p.window;
  new w.Function(TRAFFIC)();
  // The ledger gh-boot.js keeps; the snapshot reads it and counts nothing itself.
  w.__traffic = [
    { url: 'https://api.github.com/repos/o/r/contents/a.md', method: 'GET', status: 200, wire: 900, ms: 40 },
    { url: 'https://api.github.com/repos/o/r/commits?sha=main', method: 'GET', status: 200, wire: 300, ms: 30 },
  ];
  w.__trafficTotals = { calls: 7, wire: 4000, unknown: 0, errors: 0, ms: 300, trimmed: 5, writes: 0 };
  w.__trafficRate = 4321;
  new w.Function(KIT)();
  assert.equal(w.Probe.on, false, 'idle');
  const s = w.Probe.snapshot({ note: 'the docs link took three loads', errand: 'e-42' });
  assert.equal(s.doc.note, 'the docs link took three loads');
  assert.equal(s.doc.errand, 'e-42');
  assert.equal(s.doc.chain.length, 3);
  assert.equal(s.doc.traffic.api.calls, 7, 'the ledger totals, which do not trim');
  assert.equal(s.doc.traffic.rate.remaining, 4321);
  assert.deepEqual(Array.from(s.doc.traffic.api.endpoints, (g) => g.label).sort(), ['commits', 'file contents']);
  assert.ok(s.doc.probeId, 'the probe state rides along');
  assert.equal(typeof s.file, 'function');
  assert.match(s.text, /note: the docs link took three loads/);
  assert.match(s.text, /errand e-42/);
  assert.match(s.text, /4\.3k left/);
  assert.match(s.text, /left by replace/);
  assert.match(s.text, /inferred from the next page's referrer/);
});

test('the note typed in the Probe tab is the default, and filing sends the snapshot', async () => {
  const p = load('/web-tools/pages/a.html');
  const w = p.window;
  new w.Function(KIT)();
  w.Probe.memo('why I am leaving');
  let sent = null;
  w.PageReport = { watch() {}, send: async (doc) => { sent = doc; return { ok: true, path: 'logs/page/x.json' }; } };
  const res = await w.Probe.snapshot({ errand: 'e-7' }).file('probe:test');
  assert.equal(res.ok, true);
  assert.equal(sent.note, 'why I am leaving');
  assert.equal(sent.errand, 'e-7');
  assert.equal(sent.reason, 'probe:test');
  assert.ok(Array.isArray(sent.chain) && sent.chain.length === 1);
});
