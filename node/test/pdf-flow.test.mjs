// The reading column of a PDF (window.pdf.flow and zoomControl, lib/kits/pdf.js), over
// ten pages and a layout computed from the heights the kit sets: which pages are drawn
// and named as the reader scrolls or jumps, the zoom by menu, keys and fingers, and the
// marks of a search. What pdf.js draws, and the glide of a jump, are browser checks
// (node/test/viewer-pdf.mjs, node/test/viewer-find.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, runLib, until } from './bootstrap.mjs';
import { fakeLayout } from './fake-browser.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const { document } = window;
fakeLayout(window, { width: 600, height: 800 });
const px = (v) => parseFloat(v) || 0;
const P = window.HTMLElement.prototype, scrolled = new WeakMap();
const define = (k, get, set) => Object.defineProperty(P, k, { configurable: true, get, set });
define('offsetHeight', function () { return px(this.style.height); });
define('offsetTop', function () { let y = 0; for (let e = this.previousElementSibling; e; e = e.previousElementSibling) y += px(e.style.height) + px(e.style.marginBottom); return y; });
define('scrollHeight', function () { const l = this.lastElementChild; return l ? l.offsetTop + l.offsetHeight : 0; });
define('scrollTop', function () { return scrolled.get(this) || 0; }, function (v) { scrolled.set(this, v); this.dispatchEvent(new window.Event('scroll')); });
P.scrollTo = function ({ top }) { this.scrollTop = Math.min(top, this.scrollHeight - 800); };
window.ResizeObserver = class { observe() {} disconnect() {} };
const noted = [];
window.__note = (e, at) => noted.push(at.why);
runLib(window, 'lib/kits/pdf.js');

// A page is 450 points wide, so 600 px of pane show it at 100%.
const open = async (t, { pages = 10, refuse = () => false } = {}) => {
  const host = document.body.appendChild(document.createElement('div')), on = { pages: [], drawn: [] };
  const look = {
    pages,
    size: async () => ({ width: 450, height: 600, ratio: 4 / 3 }),
    draw: async (n, canvas, { width }) => { on.drawn.push(n); if (refuse(n)) throw new Error('bad page'); return width; },
    viewport: async (n, scale) => ({ convertToViewportPoint: (x, y) => [x * scale, (600 - y) * scale] }),
  };
  const flow = await window.pdf.flow(look, host, { onPage: (i) => on.pages.push(i + 1) });
  host.append(window.pdf.zoomControl(flow));
  t.after(() => { flow.destroy(); host.remove(); });
  const held = () => [...host.querySelectorAll('.viewer-pdf-slot')].filter((s) => s.firstChild).map((s) => +s.dataset.page);
  return { flow, host, on, held, slot: (n) => host.querySelector(`.viewer-pdf-slot[data-page="${n}"]`), one: (s) => host.querySelector(s) };
};
const send = (el, type, init = {}) => {
  const e = Object.assign(new window.Event(type, { bubbles: true, cancelable: true }), init);
  el.dispatchEvent(e);
  return e;
};

test('only the pages near the reader are drawn, and a scroll or a jump names the page it reaches', async (t) => {
  const { flow, on, held } = await open(t);
  assert.deepEqual(held(), [1, 2]);
  flow.scroller.scrollTop = 808 * 5;
  await until(() => on.pages.at(-1) === 6, 'the page scrolled to');
  assert.ok(held().includes(6));
  assert.ok(!held().includes(1), 'a page left far behind is let go');
  flow.go(8);
  assert.equal(on.pages.at(-1), 9);
  await until(() => held().includes(9), 'the page jumped to');
  flow.go(99);
  assert.equal(on.pages.at(-1), 10, 'no jump goes past the last page');
});

test('a page that does not draw is tried again, then says so in its place', async (t) => {
  noted.length = 0;
  const { slot, flow, on } = await open(t, { refuse: (n) => n === 2 });
  await until(() => noted.length === 1, 'the first failure');
  assert.equal(slot(2).textContent, '', 'the first failure is not the answer');
  flow.repaint(1);
  await until(() => slot(2).textContent === 'Page 2 did not draw.', 'the page to say so');
  assert.equal(on.drawn.filter((n) => n === 2).length, 2);
  assert.equal(slot(1).firstChild.tagName, 'CANVAS');
});

test('the zoom is picked, typed, or made with the wheel or two fingers, and Fit takes it back', async (t) => {
  const { flow, one, slot } = await open(t);
  const label = () => one('[data-zoom="label"]').textContent, wide = () => px(slot(1).style.width);
  assert.deepEqual([label(), wide()], ['Fit 100%', 600]);
  one('[data-pct="150"]').click();
  assert.deepEqual([label(), wide()], ['150%', 900]);
  assert.ok(one('[data-pct="150"]').classList.contains('menu-active'));
  assert.ok(flow.scroller.classList.contains('overflow-x-auto'), 'a page wider than the pane scrolls sideways');
  const typed = one('[data-zoom="input"]');
  typed.value = '80'; send(typed, 'keydown', { key: 'Enter' });
  assert.deepEqual([label(), wide(), typed.value], ['80%', 480, '']);
  const wheel = (ctrlKey) => send(flow.scroller, 'wheel', { ctrlKey, deltaY: -20, deltaMode: 0, clientX: 300, clientY: 400 });
  assert.equal(wheel(false).defaultPrevented, false);
  assert.equal(label(), '80%', 'the wheel alone scrolls');
  assert.equal(wheel(true).defaultPrevented, true);
  assert.equal(label(), '98%');
  one('[data-pct="fit"]').click();
  assert.deepEqual([label(), wide()], ['Fit 100%', 600]);
  const finger = (type, pointerId, clientX) => send(flow.scroller, type, { pointerType: 'touch', pointerId, clientX, clientY: 400 });
  finger('pointerdown', 1, 200); finger('pointerdown', 2, 300); finger('pointermove', 2, 400);
  assert.equal(label(), '200%');
  finger('pointerup', 2); finger('pointermove', 1, 100);
  assert.equal(label(), '200%', 'one finger scrolls');
});

test('what a search found is marked where it stands, one of it as the current, and goes when the search does', async (t) => {
  const { flow, on, slot, host } = await open(t);
  const hits = [{ ordinal: 0, page: 1, rects: [{ x: 30, y: 540, w: 60, h: 15 }] }, { ordinal: 1, page: 7, rects: [{ x: 0, y: 300, w: 30, h: 15 }] }];
  flow.find(hits, 0);
  await until(() => slot(1).querySelector('.viewer-pdf-find'), 'the mark');
  const mark = slot(1).querySelector('.viewer-pdf-find');
  assert.deepEqual([mark.style.left, mark.style.top, mark.style.width, mark.dataset.findActive], ['39px', '59px', '82px', '1']);
  assert.equal(flow.findGo(1).page, 7);
  assert.equal(on.pages.at(-1), 7);
  await until(() => slot(7).querySelector('[data-find-active]'), 'the next one, on a page drawn for it');
  assert.equal(host.querySelectorAll('[data-find-active]').length, 1);
  assert.equal(flow.findGo(2).page, 1, 'past the last is the first');
  flow.findClear();
  assert.equal(host.querySelectorAll('.viewer-pdf-find').length, 0);
  assert.equal(flow.findGo(0), null);
});
