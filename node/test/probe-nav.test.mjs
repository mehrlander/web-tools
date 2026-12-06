// kits/probe.js's navigation recorder: one entry per page load in a tab,
// chained by document.referrer, so a link that forwards through other pages
// shows what the tap cost on the reader's device.
//
// Held at the edges that decide whether the record can be trusted:
//
//   - off costs nothing: no listener, no storage write;
//   - the address and the flag turn it on, and a hop stamp says how a page left;
//   - a page that left before the recorder loaded is inferred from the referrer;
//   - nothing that looks like a credential reaches the record.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, repoRoot } from './bootstrap.mjs';

const KIT = readFileSync(path.join(repoRoot, 'lib/kits/probe.js'), 'utf8');
const ORIGIN = 'https://mehrlander.github.io';

// One window per page load. sessionStorage does not cross jsdom windows, so
// a chain is carried from one load to the next the way the browser would.
function load(url, { referrer = '', chain = null, flag = false } = {}) {
  const { window } = makeWindow({ url: ORIGIN + url });
  window.requestAnimationFrame = (fn) => { fn(); return 0; };
  Object.defineProperty(window.document, 'referrer', { value: referrer, configurable: true });
  if (chain) window.sessionStorage.setItem('wt-navrec-chain', chain);
  if (flag) window.localStorage.setItem('wt-navrec', '1');
  const added = [];
  const add = window.addEventListener.bind(window);
  window.addEventListener = (t, fn, o) => { added.push(t); return add(t, fn, o); };
  new window.Function(KIT)();
  return { window, added, chain: () => window.sessionStorage.getItem('wt-navrec-chain') };
}

test('off, the recorder adds no listener and writes nothing', () => {
  const { window, added, chain } = load('/web-tools/pages/session.html#id=abcd1234');
  assert.equal(window.Probe.nav.on, false);
  assert.equal(chain(), null, 'no chain written');
  assert.equal(window.localStorage.getItem('wt-navrec'), null, 'no flag written');
  for (const t of ['pagehide', 'pointerdown', 'load']) assert.ok(!added.includes(t), t + ' listener added while off');
  // The hop stamp is safe to call with the recorder off.
  assert.doesNotThrow(() => window.Probe.nav.leaving('/web-tools/app/'));
  assert.equal(chain(), null);
});

test('?navrec=1 turns it on and records the load; ?navrec=0 turns it off', () => {
  const a = load('/web-tools/pages/session.html?navrec=1#id=abcd1234');
  assert.equal(a.window.Probe.nav.on, true);
  const c = JSON.parse(a.chain());
  assert.equal(c.length, 1);
  assert.equal(c[0].url, '/web-tools/pages/session.html?navrec=1#id=abcd1234');
  assert.equal(c[0].start, 'no referrer');
  assert.ok(a.added.includes('pagehide'));

  const b = load('/web-tools/pages/session.html?navrec=0', { flag: true });
  assert.equal(b.window.Probe.nav.on, false);
  assert.equal(b.chain(), null);
});

test('a two-hop chain: a stamped replace, then a redirect that left before boot', () => {
  // 1. session.html, opened from the Claude app (no referrer), forwards by script.
  const one = load('/web-tools/pages/session.html#id=abcd1234&user-call=wording', { flag: true });
  one.window.Probe.nav.leaving('/web-tools/pages/data-view.html?src=docs/APP.md', 'replace');
  // 2. data-view.html redirects inline before any library loads, so it never
  //    records itself; toss-render.html sees it only as its referrer.
  const two = load('/web-tools/pages/toss-render.html#data=mehrlander/web-tools:docs/APP.md', {
    flag: true,
    referrer: ORIGIN + '/web-tools/pages/data-view.html?src=docs/APP.md',
    chain: one.chain(),
  });
  const c = JSON.parse(two.chain());
  assert.equal(c.length, 3);
  assert.equal(c[0].exit, 'replace');
  assert.equal(c[0].to, '/web-tools/pages/data-view.html?src=docs/APP.md');
  assert.equal(c[1].inferred, true);
  assert.equal(c[1].url, '/web-tools/pages/data-view.html?src=docs/APP.md');
  assert.equal(c[2].via, 'redirect before boot');

  const text = two.window.Probe.nav.text();
  assert.match(text, /3 loads/);
  assert.match(text, /left by replace at .* → \/web-tools\/pages\/data-view\.html/);
  assert.match(text, /inferred from the next page's referrer/);
});

test('a stamped page followed by its destination chains by referrer', () => {
  const one = load('/web-tools/pages/session.html#id=abcd1234&user-call=x', { flag: true });
  one.window.Probe.nav.leaving('/web-tools/app/?view=docs&item=x', 'replace');
  const two = load('/web-tools/app/?view=docs&item=x', {
    flag: true, referrer: ORIGIN + '/web-tools/pages/session.html', chain: one.chain(),
  });
  const c = JSON.parse(two.chain());
  assert.equal(c.length, 2, 'no inferred entry when the referrer is the recorded page');
  assert.equal(c[1].via, 'replace');
});

test('a credential never reaches the record', () => {
  const tok = 'ghp_' + 'A'.repeat(36);
  const a = load('/web-tools/pages/x.html?token=' + tok + '&keep=1#auth=' + tok + '&note=' + tok, { flag: true });
  const raw = a.chain();
  assert.ok(!raw.includes(tok), 'token value stored');
  assert.match(raw, /token=‹redacted›/);
  assert.match(raw, /keep=1/);
  // A long payload is cut to its head and length.
  const gz = 'x'.repeat(500);
  const b = load('/web-tools/pages/toss-render.html#gz=' + gz, { flag: true });
  assert.match(JSON.parse(b.chain())[0].url, /gz=x{40}…\(500\)/);
});

test('a framed page records nothing', () => {
  const { window } = makeWindow({ url: ORIGIN + '/web-tools/pages/a.html' });
  window.localStorage.setItem('wt-navrec', '1');
  const frame = window.document.createElement('iframe');
  window.document.body.appendChild(frame);
  const inner = frame.contentWindow;
  assert.notEqual(inner, inner.top);
  new inner.Function(KIT)();
  assert.equal(inner.Probe.nav.on, true, 'the flag is shared with the top');
  assert.equal(inner.sessionStorage.getItem('wt-navrec-chain'), null);
});
