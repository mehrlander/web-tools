// While a walkthrough is open, the fab follows the look kit's dock and the
// launcher's slot every frame (_liftDocks, _lookWatch's follow in
// lib/kits/fab-dock.js). Those loops keep the elements they read per
// document (_lookEl) and search the document again only once a kept element
// has left it: a search of the whole document every frame was most of an
// open walkthrough's idle cost (web-tools-private inquiry app-loading-gs1bxg,
// 2026-12-22).

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, mount } from './bootstrap.mjs';

// A launcher in a window of its own, whose frames are run by hand, one at a
// time, so a count is of frames and not of however many a timer fitted in.
// `searches` is how often the document was asked for a selector with `text`.
async function mountFab(t, text) {
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>', url: 'https://localhost/web-tools/app/' });
  await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js']);
  const { data: d, done } = await mount(window, '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>');
  const doc = window.document, real = doc.querySelector;
  const holders = [globalThis, window].map((o) => [o, o.requestAnimationFrame]);
  t.after(() => { for (const [o, f] of holders) o.requestAnimationFrame = f; doc.querySelector = real; done(); });
  const f = { d, doc, searches: 0, next: null, now: 1000,
    draw(attr, value) { const e = doc.createElement('div'); e.setAttribute(attr, value); doc.body.append(e); return e; },
    frame() { const fn = f.next; f.next = null; assert.ok(fn, 'the loop asked for another frame'); fn(f.now += 16); },
    // Turned on once the launcher is drawn: its own drawing asks for frames too.
    byHand() {
      doc.querySelector = function (sel) { if (sel.includes(text)) f.searches++; return real.call(this, sel); };
      for (const [o] of holders) o.requestAnimationFrame = (fn) => { f.next = fn; return 1; };
    } };
  return f;
}

test('the walkthrough loops search for the slot and the dock once, and again only when one is replaced', async (t) => {
  const f = await mountFab(t, 'data-look'), { d, doc } = f;
  f.draw('data-look-fab-slot', '');
  const dock = f.draw('data-look', 'dock');
  f.byHand();
  // The way in is a drawing of its own; here the launcher is in the slot at once.
  d._dockInto = () => { d.lookSlot = d._slotRect(doc); };
  d._lookWatch(doc);
  for (let i = 0; i < 10; i++) f.frame();
  assert.equal(f.searches, 2, 'ten frames searched ' + f.searches + ' times');

  // A dock the look kit draws anew is found on the next frame.
  dock.remove();
  const again = f.draw('data-look', 'dock');
  f.frame();
  assert.equal(f.searches, 3, 'a removed dock is searched for again');
  assert.equal(d._lookEl(doc, '[data-look="dock"]'), again);
  again.remove();
  assert.equal(d._dockRect(doc), null, 'with no dock in the page there is no rect');
});

test('the open panel\'s own loop keeps the dock it found, and searches again when that dock is replaced', async (t) => {
  const f = await mountFab(t, 'data-look="dock"'), { d } = f;
  const dock = f.draw('data-look', 'dock');
  f.byHand();
  d._liftDocks(true);
  for (let i = 0; i < 10; i++) f.frame();
  assert.equal(f.searches, 1, 'ten frames searched ' + f.searches + ' times');
  dock.remove();
  f.draw('data-look', 'dock');
  f.frame();
  assert.equal(f.searches, 2, 'a dock drawn anew is searched for on the next frame');
  assert.ok(f.next, 'and the loop goes on, with the new dock in hand');
  f.now += 6000;
  f.frame();
  assert.equal(f.searches, 3, 'five seconds on, it looks again for a dock that came some other way');
});

// A walkthrough that restarts has the launcher leave the card and join the next one
// while its colours are still fading back (Toss, on the owner's iPhone, 2026-12-26).
test('the card is handed the launcher\'s colours whole, never one caught fading', async (t) => {
  const { d, doc } = await mountFab(t, 'data-look');
  const disc = doc.querySelector('[data-fab-wrap] > [role=button]');
  const wearing = (color) => { disc.style.backgroundColor = color; return d._skin = d._readSkin(); };
  assert.equal(wearing('rgba(0, 0, 0, 0)'), null, 'with none seen whole yet, the card keeps its own');
  assert.equal(wearing('rgb(255, 255, 0)').face, 'rgb(255, 255, 0)');
  assert.equal(wearing('rgba(255, 255, 0, 0.4)').face, 'rgb(255, 255, 0)');
  assert.equal(wearing('rgba(0, 0, 0, 0)').face, 'rgb(255, 255, 0)');
  assert.equal(wearing('rgb(9, 9, 9)').face, 'rgb(9, 9, 9)', 'a colour changed at rest is taken up');
});
