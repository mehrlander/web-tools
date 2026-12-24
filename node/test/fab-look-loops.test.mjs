// While a walkthrough is open, the fab follows the look kit's dock and the
// launcher's slot every frame (_liftDocks, _lookWatch's follow in
// lib/alpineComponents/fab.js). Those loops keep the elements they read per
// document (_lookEl) and search the document again only once a kept element
// has left it: a search of the whole document every frame was most of an
// open walkthrough's idle cost (web-tools-private inquiry app-loading-gs1bxg,
// 2026-12-22).

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick } from './bootstrap.mjs';

test('the walkthrough loops search for the slot and the dock once, and again only when one is replaced', async () => {
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>', url: 'https://localhost/web-tools/app/' });
  const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js']);
  const host = window.document.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const d = Alpine.$data(host.firstElementChild);
  const doc = window.document;
  const slot = doc.createElement('span'); slot.setAttribute('data-look-fab-slot', '');
  const dock = doc.createElement('div'); dock.setAttribute('data-look', 'dock');
  doc.body.append(slot, dock);

  let searches = 0;
  const real = doc.querySelector.bind(doc);
  doc.querySelector = (sel) => { if (/data-look/.test(sel)) searches++; return real(sel); };
  for (let i = 0; i < 10; i++) { assert.ok(d._slotRect(doc)); assert.ok(d._dockRect(doc)); }
  assert.equal(searches, 2, 'ten frames searched ' + searches + ' times');

  // A dock the look kit draws anew is found on the next frame.
  dock.remove();
  const again = doc.createElement('div'); again.setAttribute('data-look', 'dock');
  doc.body.append(again);
  d._dockRect(doc);
  assert.equal(searches, 3, 'a removed dock is searched for again');
  assert.equal(d._lookEl(doc, '[data-look="dock"]'), again);
  again.remove();
  assert.equal(d._dockRect(doc), null, 'with no dock in the page there is no rect');
  doc.querySelector = real;
});

test('the open panel\'s own loop keeps the dock it found, and searches again when that dock is replaced', async () => {
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>', url: 'https://localhost/web-tools/app/' });
  const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js']);
  const host = window.document.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const d = Alpine.$data(host.firstElementChild);
  const doc = window.document;
  const draw = () => { const e = doc.createElement('div'); e.setAttribute('data-look', 'dock'); doc.body.append(e); return e; };
  const dock = draw();
  let searches = 0;
  const real = doc.querySelector;
  doc.querySelector = function (sel) { if (/data-look="dock"/.test(sel)) searches++; return real.call(this, sel); };
  // Frames run by hand, one at a time, so the count is of frames and not of
  // however many the timer fitted in.
  const holders = [globalThis, window].map((o) => [o, o.requestAnimationFrame]);
  let next = null, now = 1000;
  for (const [o] of holders) o.requestAnimationFrame = (fn) => { next = fn; return 1; };
  const frame = () => { const fn = next; next = null; assert.ok(fn, 'the loop asked for another frame'); fn(now += 16); };
  try {
    d._liftDocks(true);
    for (let i = 0; i < 10; i++) frame();
    assert.equal(searches, 1, 'ten frames searched ' + searches + ' times');
    dock.remove();
    draw();
    frame();
    assert.equal(searches, 2, 'a dock drawn anew is searched for on the next frame');
    assert.ok(next, 'and the loop goes on, with the new dock in hand');
    now += 6000;
    frame();
    assert.equal(searches, 3, 'five seconds on, it looks again for a dock that came some other way');
  } finally {
    for (const [o, f] of holders) o.requestAnimationFrame = f;
    doc.querySelector = real;
    host.remove();
  }
});
