// A Map list is built once for a drawing. A row that asks a question of the whole
// list, such as whether it is the picked one, answers it from its own key: when
// each row built the list again, Dimensions took four times as long to open.

import test from 'node:test';
import assert from 'node:assert/strict';
import { until } from './bootstrap.mjs';
import { committed, mapPage } from './map-page.mjs';

const { window, Alpine, open } = await mapPage();
const UI = committed(...['dimensions', 'codes', 'units', 'coded', 'parts', 'instances'].map((n) => 'data/ui-units/' + n + '.csv'));

// Counts the calls to one of a part's functions.
const counted = (part, name) => {
  const own = Alpine.raw(part.$root._x_dataStack[0]), was = own[name], at = { calls: 0 };
  own[name] = function (...a) { at.calls++; return was.apply(this, a); };
  return at;
};

test('Dimensions marks the picked code, and a pick does not build the blocks again for each row', async () => {
  const m = await open('dimensions', { host: '', files: UI });
  try {
    const rows = () => [...m.el.querySelectorAll('[data-at^="dim-"][aria-pressed]')], pressed = () => rows().filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.at);
    await until(() => rows().length > 20 && pressed().length, 'the codes');
    assert.deepEqual(pressed(), [rows()[0].dataset.at], 'the first is shown until one is picked');
    const built = counted(m.part, 'patGroupsOf'), last = rows().at(-1);
    last.click();
    await until(() => pressed().join() === last.dataset.at, 'the pick');
    await until(() => m.el.querySelector('[data-at="dim-detail"]')?.textContent.includes(last.querySelector('[data-part="title"]').textContent), 'its detail');
    const blocks = m.part.patDims.length;
    assert.ok(built.calls <= 4 * blocks, `${built.calls} builds for ${blocks} blocks and ${rows().length} rows`);
  } finally { m.done(); }
});

test('the Map lays the page out for its pinned strip only where the strip is pinned', async () => {
  window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  const m = await open('dimensions', { host: '', files: UI });
  const proto = window.Element.prototype, was = { rect: proto.getBoundingClientRect, rects: proto.getClientRects };
  try {
    const nav = await until(() => m.el.querySelector('[data-map-sticky="nav"]'), 'the strip');
    await until(() => m.el.querySelector('[data-map-sticky="group"]'), 'a heading');
    const layout = m.el.querySelector('[data-map-layout]'), seen = [], frame = () => new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(() => setTimeout(r))));
    const note = (el) => { if (el.dataset.mapSticky) seen.push(el.dataset.mapSticky); };
    proto.getBoundingClientRect = function () { note(this); return { height: this.dataset.mapSticky === 'nav' ? 80 : 30, top: 0, left: 0, right: 0, bottom: 0, width: 0 }; };
    proto.getClientRects = function () { note(this); return [{}]; };
    window.dispatchEvent(new window.Event('resize'));
    await frame();
    assert.deepEqual(seen, [], 'on a wide window nothing is measured');
    assert.equal(layout.style.getPropertyValue('--map-stack-h'), '0px');
    nav.style.position = 'sticky';
    await until(() => layout.style.getPropertyValue('--map-stack-h') === '80px', 'the pinned strip\'s height');
    assert.equal(m.el.closest('[data-pane]').style.scrollPaddingTop, '118px', 'a jump clears the strip and a heading');
  } finally { Object.assign(proto, { getBoundingClientRect: was.rect, getClientRects: was.rects }); m.done(); }
});
