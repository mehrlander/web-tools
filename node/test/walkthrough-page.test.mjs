// pages/walkthrough.html, a branch's review as a list over a strip: the deck
// opens the document tapped whatever the list is filtered to, a document in no
// wave and one with no comparison are still shown, and an address that cannot be
// read says why.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';

const { window } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/walkthrough.html' });
const AT = 'me/r@main:x.surface.json';
const doc = (id, facet, outcome, removed) => ({ id, type: 'file', title: id, facet, target: { source: { repository: 'me/other', path: id } }, metadata: { counted: true, words_before: 100, words_after: 100 - removed, ...(outcome && { outcome }) } });
const SURFACE = { manifest: { name: 'Review' }, context: { areas: ['docs', 'guides'], compares: [] },
  items: [doc('docs/a.md', 'docs', 'kept', 1), doc('docs/b.md', 'docs', 'cut', 50), doc('guides/one.md', 'guides', 'cut', 40), doc('guides/two.md', 'guides', '', 0)] };
window.CSS = globalThis.CSS = { escape: (s) => String(s) };   // jsdom has none
let strip, gone;
// The strip and the deck are kits; the page gives them its rows and hears its picks.
Object.assign(window, {
  linkedSwiper: globalThis.linkedSwiper = { attach: (o) => (strip = { ...o, mount() {}, paint() {}, pick: (id, via) => o.onPick(id, via) }), mark() {}, head: () => '<h2></h2>' },
  swipeDeck: globalThis.swipeDeck = { open: (o) => ({ rows: o, deck: { go: (n) => gone.push(n) }, close() { gone.push('closed'); } }) },
});
const loads = Object.fromEntries(['gz-payload', 'swipe-deck', 'drag-splitter', 'linked-swiper', 'subject-channel', 'file-deck', 'cm6-merge'].map((k) => ['kits/' + k + '.js', null]).concat([['alpineComponents/file-review.js', null]]));
const open = async (gh, hash = '#src=' + AT) => { gone = []; strip = null; return openPage(window, 'walkthrough.html', { gh, hash, loads, needs: ['kits/repo-address.js', 'kits/panel-tip.js'] }); };
const store = (v = SURFACE) => fakeGH({ files: { 'me/r:x.surface.json': v } });
const rows = (d) => [...d.rows()].map((r) => r.id);

test('a document tapped in full screen is the one that opens, after the list was filtered', async () => {
  const d = (await open(store())).data();
  await until(() => strip, 'the strip');
  const all = rows(d);
  d.openDeck();
  d.setFilter('outcome', 'cut');
  d.goto('guides/one.md');
  assert.deepEqual(gone, [all.indexOf('guides/one.md')]);
});

test('documents in no wave are a group that can be picked', async () => {
  const d = (await open(store())).data();
  await until(() => strip, 'the strip');
  const name = d.totals.outcomes.find((o) => o.docs === 1 && !o.removed).outcome;
  d.setFilter('outcome', name);
  assert.ok(rows(d).includes('guides/two.md'));
  assert.ok([...d.filterRows[1].options].every((o) => o.label), 'and its button has a name');
});

test('a document the surface names no comparison for shows its summary', async () => {
  const d = (await open(store())).data(), box = window.document.createElement('div');
  await until(() => strip, 'the strip');
  box.dataset.review = 'docs/b.md';
  d.mountReview(box);
  assert.match(box.textContent, /100 → 50 words/);
  assert.match(box.textContent, /names no comparison/);
});

test('an address that is none, or that GitHub refused, says so and stays in the form', async () => {
  let p = await open(store(), '#src=not-an-address');
  await p.says('Not a surface address: not-an-address.');
  p = await open(store(503));
  await p.says(AT + ' could not be read: GitHub had a fault of its own (503)');
  assert.equal(p.data().srcInput, AT);
  assert.equal(p.notes[0].why, 'The surface is not shown');
});

test('an item under the pointer is marked in the list and in the card', async () => {
  await open(store());
  await until(() => strip, 'the strip');
  const [list, root] = [strip.list, window.document.createElement('div')];
  root.innerHTML = strip.body('estate');
  list.parentElement.append(root);
  const inCard = root.querySelector('[data-id="area:docs"]'), inList = list.querySelector('[data-item="area:docs"]');
  const over = (el, type) => el.dispatchEvent(new window.MouseEvent(type, { bubbles: true }));
  over(inCard, 'pointerover');
  assert.ok(inList.hasAttribute('data-mate'));
  over(inCard, 'pointerout');
  over(inList, 'pointerover');
  assert.ok(inCard.hasAttribute('data-mate'));
});

test('the sources open under their button, and a second press or Escape closes them', async () => {
  const p = await open(store()), doc = window.document;
  await until(() => strip, 'the strip');
  const btn = doc.querySelector('[data-info]'), shown = () => !doc.querySelector('[x-ref="info"]').classList.contains('hidden');
  await p.tap(btn); assert.ok(shown());
  await p.tap(btn); assert.ok(!shown());
  await p.tap(btn);
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.ok(!shown());
});
