// kits/list-filter.js — the stand-in filter box the header's find pill drives
// over a declared list that has no box of its own (inquiry view-search-9l12tr,
// question 1). Pinned here, browser-free: which lists are long enough to owe
// one, that typing hides the rows and the groups left empty and only this
// list's own rows, that rows drawn later are filtered as they land, and that
// reset shows everything again. jsdom lays nothing out, so every element
// counts as on screen and height never decides.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, loadKit, repoRoot } from './bootstrap.mjs';
import { lift } from './lift.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const doc = window.document;
window.Element.prototype.getClientRects = function () { return [{}]; };
loadKit('list-filter', { window });
const LF = window.ListFilter;

function list(n, { pattern = 'list', groups = false } = {}) {
  const root = doc.createElement('main');
  const wrap = doc.createElement('div');
  wrap.setAttribute('data-pattern', pattern);
  const l = doc.createElement('div');
  l.setAttribute('data-part', 'list');
  const g1 = doc.createElement('div'), g2 = doc.createElement('div');
  if (groups) { g1.setAttribute('data-part', 'group'); g2.setAttribute('data-part', 'group'); l.append(g1, g2); }
  for (let i = 0; i < n; i++) {
    const it = doc.createElement('div');
    it.setAttribute('data-part', 'item');
    it.textContent = (i % 2 ? 'Salt water ' : 'Fresh air ') + i;
    // A list nested in an item is that item's, not this one's.
    if (i === 0) {
      const inner = doc.createElement('div');
      inner.setAttribute('data-part', 'list');
      const sub = doc.createElement('span');
      sub.setAttribute('data-part', 'item');
      sub.textContent = 'nested';
      inner.append(sub);
      it.append(inner);
    }
    (groups ? (i < n / 2 ? g1 : g2) : l).append(it);
  }
  wrap.append(l);
  root.append(wrap);
  doc.body.append(root);
  return { root, l, g1, g2 };
}
const type = (box, q) => { box.value = q; box.dispatchEvent(new window.Event('input')); };
const shown = (l) => [...l.querySelectorAll(':scope [data-part="item"]')]
  .filter(it => it.parentElement.closest('[data-part="list"]') === l && !it.hidden).length;

test('a short list owes no filter; a long one gets a hidden stand-in box before it', () => {
  const short = list(LF.LONG - 1);
  assert.equal(LF.boxFor(short.root), null);
  short.root.remove();
  const long = list(10, { pattern: 'card-grid' });
  const box = LF.boxFor(long.root);
  assert.ok(box);
  assert.equal(box.nextElementSibling.nextElementSibling, long.l, 'the box and its empty note sit just before the list');
  assert.ok(box.hasAttribute('data-list-filter'));
  assert.ok(!box.hasAttribute('data-find-input'), 'not a view box for the key router');
  assert.equal(box.placeholder, 'Filter these cards');
  assert.equal(LF.boxFor(long.root), box, 'asked again, the same box');
  long.root.remove();
});

test("the find pill takes a long list's box where the view has none of its own", () => {
  const findPill = new window.Function(lift(readFileSync(path.join(repoRoot, 'app/index.html'), 'utf8'), 'findPill') + 'return findPill;')();
  const { root } = list(LF.LONG), short = list(LF.LONG - 1), pill = findPill();
  pill.find();
  assert.equal(pill.has, true);
  assert.equal(pill.placeholder, LF.boxFor(root).placeholder);
  root.remove();
  pill.find();
  assert.equal(pill.has, false, 'a short list owes none');
  short.root.remove();
});

test('typing hides the rows that lack a word, and the groups left empty; reset shows all', async () => {
  const { root, l, g1, g2 } = list(10, { groups: true });
  const box = LF.boxFor(root);
  type(box, 'salt');
  assert.equal(shown(l), 5);
  assert.equal(box.dataset.findCount, '5');
  type(box, 'salt 9');
  assert.equal(shown(l), 1);
  assert.equal(g1.hidden, true, 'a group with no shown row hides');
  assert.equal(g2.hidden, false);
  assert.equal(l.querySelector('[data-part="item"] [data-part="item"]').hidden, false,
    'a nested list\'s rows are not this filter\'s');
  // A row drawn later is filtered as it lands.
  const late = doc.createElement('div');
  late.setAttribute('data-part', 'item');
  late.textContent = 'Fresh air 99';
  g2.append(late);
  await new Promise(r => setTimeout(r, 0));
  assert.equal(late.hidden, true);
  type(box, 'nowhere');
  const empty = root.querySelector('[data-list-filter-empty]');
  assert.equal(empty.hidden, false);
  assert.equal(empty.textContent, 'No rows match "nowhere".');
  LF.reset(box);
  assert.equal(empty.hidden, true);
  assert.equal(shown(l), 11);
  assert.equal(g1.hidden, false);
  root.remove();
});

test('rows drawn after the box arrives are in its count, with no query typed', async () => {
  // The Map's Events tab draws nine rows and then the rest; the pill kept 9.
  const { root, l } = list(LF.LONG);
  const box = LF.boxFor(root);
  assert.equal(box.dataset.findCount, String(LF.LONG));
  for (let i = 0; i < 5; i++) {
    const it = doc.createElement('div');
    it.setAttribute('data-part', 'item');
    l.append(it);
  }
  await new Promise(r => setTimeout(r));
  assert.equal(box.dataset.findCount, String(LF.LONG + 5));
  root.remove();
});

test('a heading marked as the group stays with its shown rows, beside it in a section or in one run', () => {
  for (const shape of ['sections', 'run']) {
    const { root, l } = list(0), heads = [];
    for (const name of ['Salt', 'Fresh']) {
      const box = shape === 'run' ? l : l.appendChild(doc.createElement('section'));
      const head = box.appendChild(doc.createElement('h3'));
      head.setAttribute('data-part', 'group');
      heads.push(head);
      for (let i = 0; i < 5; i++) {
        const row = box.appendChild(doc.createElement('div'));
        row.setAttribute('data-part', 'item');
        row.textContent = name + ' ' + i;
      }
    }
    const box = LF.boxFor(root);
    type(box, 'fresh 3');
    assert.deepEqual(heads.map(h => h.hidden), [true, false], shape);
    type(box, 'salt');
    assert.deepEqual(heads.map(h => h.hidden), [false, true], shape);
    LF.reset(box);
    assert.deepEqual(heads.map(h => h.hidden), [false, false], shape);
    root.remove();
  }
});
