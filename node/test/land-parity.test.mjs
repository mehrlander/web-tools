// The landing has one owner, and the copy is held to it.
//
// kits/land.js owns where a landing sits and what colour it is. kits/pdf.js
// draws the same landing over a rendered page and CANNOT call it: pdf.js has no
// kit dependencies, one of its consumers loads it straight from jsDelivr, and
// pages/pdf-inspect.html loads nothing beside it. So it carries literals, and
// this is what stops them drifting, the same bargain deck-entry-parity.test.mjs
// makes for the deck door.
//
// WHAT DRIFTED BEFORE THIS EXISTED is the reason it is worth the file. On
// 2026-09-04 the estate had six landings across five files and two repos, and
// they disagreed on both axes: a find hit centred while a markdown bullet sat
// 28% down, and the marks were three different yellows, two of them a hardcoded
// orange the theme does not carry. Nothing reported either, because each one
// looked right on its own surface.
//
// The column runs here over a document of blank pages, and the marks and the
// scroll it makes are read off the page. jsdom drops a colour it cannot parse,
// so each mark's style is kept as the text the kit wrote.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, repoRoot, runLib, fakeLayout, until } from './bootstrap.mjs';

const { window } = makeWindow();
fakeLayout(window, { width: 400 });
window.ResizeObserver = class { observe() {} };
const { Land, pdf } = runLib(window, 'lib/kits/land.js', 'lib/kits/pdf.js');

const styles = new WeakMap();
const cssText = Object.getOwnPropertyDescriptor(window.CSSStyleDeclaration.prototype, 'cssText');
Object.defineProperty(window.CSSStyleDeclaration.prototype, 'cssText', { ...cssText, set(v) { styles.set(this, v); cssText.set.call(this, v); } });

const flow = await pdf.flow({
  pages: 1,
  size: async () => ({ width: 400, ratio: 1 }),
  draw: async () => 400,
  viewport: async () => ({ convertToViewportPoint: (x, y) => [x, y] }),
}, window.document.body);
const landings = [];
flow.scroller.scrollTo = ({ top }) => landings.push(top);
flow.find([200, 250].map((y, ordinal) => ({ page: 1, ordinal, rects: [{ x: 10, y, w: 30, h: 0 }] })));
flow.findGo(0);
const marks = await until(() => landings.length && [...flow.scroller.querySelectorAll('.viewer-pdf-find')], 'the marks');
const [current, other] = marks.map((m) => styles.get(m.style));

test('a find hit lands at the same height as a bullet', () => {
  assert.equal(landings[0], 200 - 300 * Land.LAND_AT, 'the hit is 200px down the document, the pane 300px tall');
});

test('and wears the same yellow, from the theme rather than a hex', () => {
  // The percentages are the OVERLAY pair, not the flow pair: a mark over a
  // rendered page multiplies against white and needs the stronger one.
  assert.equal(marks.length, 2);
  assert.ok(current.includes(`background:${Land.tint(Land.PAGE.current)};`), current);
  assert.ok(other.includes(`background:${Land.tint(Land.PAGE.rest)};`), other);
  assert.doesNotMatch(readFileSync(path.join(repoRoot, 'lib/kits/pdf.js'), 'utf8'), /rgba\(2[0-9]{2},/,
    'a hardcoded rgba is back in pdf.js; the palette has one owner');
});

test('an overlay mark multiplies, so it sits under the glyphs it covers', () => {
  // A highlighter, not a selection. It is the one property a mark in the flow
  // does not need and a mark over print cannot do without.
  for (const css of [Land.OVERLAY, current, other]) assert.match(css, /mix-blend-mode:\s*multiply/);
});

test('the current hit keeps a ring, which the fill alone cannot replace', () => {
  // At the size of a word on a page, an outline separates "this one" from "one
  // of these" more reliably than a stronger fill; that is why dropping the
  // orange hue did not drop the ring with it.
  assert.match(current, /box-shadow:0 0 0 1px color-mix\(/);
  assert.doesNotMatch(other, /box-shadow/);
});
