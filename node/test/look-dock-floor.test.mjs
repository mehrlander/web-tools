// The walkthrough's card (the look kit's dock, lib/kits/look.js) stands above
// the FAB's floor panel while the panel is open (the owner, 2026-12-08: "We
// need to adjust so the walkthrough panel sits above the floor panel.
// Currently it's getting blocked by it."). The panel lives in the top
// document; a walkthrough in a toss frame or a page the app hosts runs inside
// an iframe, where no z-index can lift it over the panel, so the dock's foot
// rises above the panel's top edge instead. The contract has two halves:
//   1. the dock's bottom, as drawn and as restored after the console raised
//      it, honours --look-dock-floor (DOCK_BOTTOM);
//   2. the FAB writes --look-dock-floor on every same-origin document holding
//      a dock, from the panel's drawn box, whenever the panel opens or closes.
// jsdom has no layout, so the boxes below are given and frames are stepped by
// hand. The render is checked by hand in the PR.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeWindow, startAlpine, tick, until, repoRoot } from './bootstrap.mjs';


const FLOOR = '--look-dock-floor';

test('the dock\'s foot honours --look-dock-floor wherever it is set', async () => {
  const { window } = makeWindow({ html: '<!doctype html><html><body><p data-at="x">Hello</p></body></html>', url: 'https://localhost/test/' });
  window.Element.prototype.getClientRects = () => [{}];
  window.Element.prototype.animate = () => ({ cancel() {} });
  window.scrollTo = () => {};
  try {
    let started = 0;
    window.addEventListener('look:start', () => { started++; });
    new window.Function(fs.readFileSync(path.join(repoRoot, 'lib/kits/look.js'), 'utf8'))();
    window.Look.start([{ at: 'x', say: 'One' }, { at: 'x', say: 'Two' }], { wait: 0, search: 0 });
    assert.equal(started, 1, 'the kit announces a walkthrough');
    const dock = window.document.querySelector('[data-look="dock"]');
    const foot = dock.style.bottom;
    assert.match(foot, /^max\(12px,.*var\(--look-dock-floor, 0px\)\)$/, 'the dock is drawn with it');
    dock.insertAdjacentHTML('beforeend', '<button data-console>Console</button>');
    dock.querySelector('[data-console]').click();
    assert.equal(dock.style.bottom, 'auto', 'the console sends the dock to the top');
    const next = () => dock.querySelector('[data-go="1"]');
    await until(next, 'the step drew its buttons');
    next().click();
    await until(() => dock.textContent.includes('Two'), 'the second step drew');
    assert.equal(dock.style.bottom, foot, 'and it comes back down to the same foot');
  } finally { window.Look?.stop(); window.close(); }
});

test('the FAB lifts the dock in every same-origin document while the floor panel is open', async () => {
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>', url: 'https://localhost/web-tools/app/' });
  let Alpine;
  try {
    Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpineComponents/fab.js']);
    const doc = window.document;
    const host = doc.createElement('div');
    host.innerHTML = '<div x-data="fab()" data-repo="me/tools" data-path="pages/index.html"></div>';
    doc.body.append(host);
    const frame = doc.createElement('iframe');
    doc.body.append(frame);
    Alpine.initTree(host);
    await tick(3);
    const d = Alpine.$data(host.firstElementChild);
    // The page's own first frames run before the case takes them over: one still to come would start a second loop.
    for (let i = 0; i < 2; i++) await new Promise((r) => window.requestAnimationFrame(() => setTimeout(r)));
    // Frames are stepped by hand, and the panel stands 368 px tall in a 768 px window.
    let queue = new Map(), id = 0;
    window.requestAnimationFrame = (fn) => { queue.set(++id, fn); return id; };
    window.cancelAnimationFrame = (n) => queue.delete(n);
    const frames = (n) => { for (let i = 0; i < n; i++) { const run = queue; queue = new Map(); for (const fn of run.values()) fn(i * 16); } };
    host.querySelector('[data-fab-bottom]').getBoundingClientRect = () => ({ top: d.bottom ? 400 : 768 });
    const docs = [doc, frame.contentDocument];
    const floors = () => docs.map((x) => x.documentElement.style.getPropertyValue(FLOOR));

    d.openFloor('new'); await tick(2); frames(3);
    assert.equal(queue.size, 0, 'with no dock anywhere the loop stops');
    for (const x of docs) x.body.insertAdjacentHTML('beforeend', '<div data-look="dock"></div>');
    window.dispatchEvent(new window.CustomEvent('look:start'));
    frames(2);
    assert.deepEqual(floors(), ['376px', '376px'], 'each dock clears the panel\'s top by 8 px');
    d.bottom = ''; await tick(2); frames(2);
    assert.deepEqual(floors(), ['', ''], 'closing the panel clears it');
    frames(40);
    assert.equal(queue.size, d.footerOn ? 1 : 0, 'the loop ends after the close, unless the standing footer keeps it');
  } finally { Alpine?.destroyTree(window.document.body); window.close(); }
});
