// A walkthrough step whose target something is drawn over (lib/kits/look.js,
// coverOf). The owner, 2026-12-22, on a step that rings the FAB's own button
// while the FAB stands in the walkthrough's dock: no mark showed, since the
// kit drew it in its layer under the dock, and nothing was reported, since the
// kit reported only a target it could not find. jsdom has no layout, so each
// test sets the boxes and answers the hit test at the target's centre; the
// pixels were checked by hand (npm run shot, app/?view=inquiries, a step at
// `css:[data-fab-wrap] [role=button]`).

import test from 'node:test';
import assert from 'node:assert/strict';
import { lookPage, card, wait } from './look-realm.mjs';

const box = (left, top, width, height) => () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top });

// A page with a target button and a strip that can be drawn over it; `hit`
// says what the hit test at the target's centre finds.
function realm(hit) {
  const w = lookPage('<p data-at="intro">Intro</p><button data-at="go">Go</button><div id="strip" aria-label="Sticky strip"></div>');
  w.document.querySelector('[data-at="intro"]').getBoundingClientRect = box(20, 300, 300, 40);
  w.document.querySelector('[data-at="go"]').getBoundingClientRect = box(360, 650, 40, 40);
  w.document.elementFromPoint = () => hit(w.document);
  return w;
}
const q = (w, sel) => w.document.querySelector(sel);
const covered = (w) => q(w, '[data-look-covered]');

test('a target drawn over the dock has its mark lifted above the dock', async () => {
  const w = realm((d) => d.querySelector('[data-at="go"]'));
  w.Look.start([{ at: 'go', tap: true, say: 'Tap Go' }]);
  await wait(30);
  card(w).getBoundingClientRect = box(12, 640, 448, 126);
  await wait(1900);
  assert.equal(q(w, '[data-look="halo"]').style.zIndex, '2', 'the ring is drawn above the dock');
  assert.equal(q(w, '[data-look="num"]').style.zIndex, '2', 'the step number is drawn above the dock');
  assert.equal(q(w, '[data-mark]').dataset.away, '', 'the target counts as in view, not as under the dock');
  assert.equal(covered(w).style.display, 'none', 'nothing is reported: the target can be tapped');
});

test('a tap target covered by something else is reported in the dock', async () => {
  const w = realm((d) => d.getElementById('strip'));
  w.Look.start([{ at: 'go', tap: true, say: 'Tap Go' }]);
  await wait(30);
  card(w).getBoundingClientRect = box(12, 20, 300, 100);
  await wait(1900);
  assert.equal(q(w, '[data-look="halo"]').style.zIndex, '', 'the ring stays in its layer');
  assert.notEqual(covered(w).style.display, 'none', 'the dock says the target is covered');
  assert.match(covered(w).textContent, /covered by “Sticky strip”/);
});

test('a tap target under the dock says the dock can be moved', async () => {
  const w = realm((d) => d.querySelector('[data-look="dock"]'));
  w.Look.start([{ at: 'go', tap: true, say: 'Tap Go' }]);
  await wait(30);
  card(w).getBoundingClientRect = box(12, 640, 448, 126);
  await wait(1900);
  assert.match(covered(w).textContent, /behind this panel\. Drag the panel aside/);
});

test('an uncovered target, and a look step, report nothing', async () => {
  const w = realm((d) => d.getElementById('strip'));
  w.Look.start([{ at: 'intro', say: 'Look here' }]);
  await wait(1900);
  assert.equal(covered(w).style.display, 'none', 'a look step is not reported as covered');
  const v = realm((d) => d.querySelector('[data-at="go"]'));
  v.Look.start([{ at: 'go', tap: true, say: 'Tap Go' }]);
  await wait(1900);
  assert.equal(covered(v).style.display, 'none');
  assert.equal(q(v, '[data-look="halo"]').style.zIndex, '');
});
