// lib/kits/swipe-deck.js — which taps an immersive deck reads as a request for
// the screen.
//
// A tap on a document toggles the header and the footer. Two kinds of slide
// opt out, and they differ in one respect that is the reason both exist:
// `data-sd-surface` (the Stage's image editor) is exempt from the tap AND the
// scroll-hide, since its lists scroll while the bands hold its tools;
// `data-sd-taps` (the formatted sheet, which selects a cell on a tap) is
// exempt from the tap only, since a sheet is still scrolled down like a page.
// The scroll half is the stage-sheet-reader scenario's, since jsdom has no
// scrolling to measure. The file viewer marks its own root `data-sd-taps`, so
// no reading it hosts toggles the chrome on a tap.

import test from 'node:test';
import assert from 'node:assert/strict';
import { deckGeometry, makeWindow, runLib, until } from './bootstrap.mjs';

const { window } = makeWindow();
const { swipeDeck: sd } = runLib(deckGeometry(window), 'lib/kits/swipe-deck.js');

const openWith = async (attr, count = 2) => {
  const h = sd.open({
    count, immersive: true,
    render: (i, slide) => {
      const doc = window.document.createElement('div');
      if (attr) doc.setAttribute(attr, '');
      const cell = window.document.createElement('span');
      cell.className = 'cell';
      cell.textContent = 'text ' + i;
      doc.append(cell);
      slide.append(doc);
    },
  });
  await until(() => h.el.querySelector('.cell'), 'the first slide');
  const panel = h.el.querySelector('.sd-subheader').parentElement;
  const header = panel.children[0];
  const footer = panel.children[3];
  const tap = () => h.el.querySelector('.cell').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  return { h, header, footer, tap };
};

test('a tap on a plain document toggles the chrome', async () => {
  const { h, header, footer, tap } = await openWith(null);
  const hidden = () => [header, footer].map((el) => el.classList.contains('hidden'));
  assert.deepEqual(hidden(), [false, false]);
  tap();
  assert.deepEqual(hidden(), [true, true], 'the tap took the header and the footer away');
  tap();
  assert.deepEqual(hidden(), [false, false], 'and the next one brought them back');
  h.drop();
});

const holds = async (attr) => {
  const { h, header, tap } = await openWith(attr);
  tap();
  assert.equal(header.classList.contains('hidden'), false, 'the slide owns its taps');
  h.drop();
};

test('a tap inside a working surface leaves the chrome where it is', () => holds('data-sd-surface'));
test('a tap inside a slide that selects on a tap leaves the chrome where it is', () => holds('data-sd-taps'));

// A deck of one hides its footer, since there is nothing to page; the chrome
// coming back must not bring it with it. It did until 2026-10-23.
test('a deck of one keeps its footer away when the chrome comes back', async () => {
  const { h, header, footer, tap } = await openWith(null, 1);
  assert.equal(footer.classList.contains('hidden'), true, 'no pager for one document');
  tap();
  tap();
  assert.equal(header.classList.contains('hidden'), false, 'the header is back');
  assert.equal(footer.classList.contains('hidden'), true, 'and the footer is not');
  h.drop();
});
