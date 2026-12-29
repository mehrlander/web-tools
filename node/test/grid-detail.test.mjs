// kits/grid-detail.js: a table's selected row, and the card that shows it.
// What the cases hold is that the two move together and that the strip draws
// a span of a long table, not all of it.

import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeLayout, makeWindow, runLib, until } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
fakeLayout(window);
runLib(window, 'lib/vanilla-bundle.js', 'lib/kits/swipe-deck.js', 'lib/kits/record-deck.js', 'lib/kits/linked-swiper.js', 'lib/kits/grid-detail.js');

// The part of Tabulator the kit reads: rows, a selection, and events.
const grid = (n) => {
  const on = {}, element = window.document.createElement('div');
  const all = Array.from({ length: n }, (_, i) => ({ key: 'k' + i, text: 'text ' + i }));
  const table = {
    element, initialized: true, shown: all, selected: null,
    on: (k, fn) => { on[k] = fn; }, off: (k) => { delete on[k]; },
    fire: (k, ...a) => on[k]?.(...a), events: on,
    comp: (d) => ({ getData: () => d, select: () => { table.selected = d.key; } }),
    getRows: () => table.shown.map(table.comp),
    getColumns: () => ['key', 'text'].map(f => ({ getField: () => f, getDefinition: () => ({ title: f }) })),
    deselectRow: () => { table.selected = null; }, scrollToRow: async () => {},
  };
  return table;
};
const open = (n, o) => {
  const table = grid(n), pane = window.document.createElement('div');
  window.document.body.append(pane);
  const detail = window.gridDetail.attach(table, pane, o);
  return { table, pane, detail, head: () => pane.querySelector('[data-ls=head]').textContent, cards: () => pane.querySelectorAll('.sd-slide').length };
};

test('opens on the first row, or on the row the address names', () => {
  const a = open(4);
  assert.equal(a.table.selected, 'k0');
  assert.match(a.head(), /k0.*1\/4/s);
  assert.equal(open(4, { at: { col: 'key', row: 'k2' } }).table.selected, 'k2');
});

test('a tapped row and an arrow key move the card, and a step on the card moves the row', async () => {
  const { table, pane, head } = open(5);
  table.fire('rowClick', { target: pane }, table.comp(table.shown[3]));
  assert.equal(table.selected, 'k3');
  assert.match(head(), /k3/);
  table.element.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
  assert.equal(table.selected, 'k2');
  assert.match(head(), /k2.*3\/5/s);
  // The strip settles on the picked card a frame after the pick.
  const track = pane.querySelector('.sd-track');
  await until(() => track.scrollLeft === 2 * track.clientWidth, 'the strip at the picked card');
  pane.querySelector('[data-swipe-step="1"]').click();
  await until(() => table.selected === 'k3', 'the next row');
});

test('a filter keeps the open row while it is shown, and opens the first when it is not', async () => {
  const { table, detail, head } = open(6);
  detail.go(4);
  table.shown = table.shown.slice(3);
  table.fire('dataFiltered');
  await until(() => detail.count() === 3, 'the filtered rows');
  assert.equal(table.selected, 'k4');
  assert.match(head(), /k4.*2\/3/s);
  table.shown = table.shown.slice(2);
  table.fire('dataFiltered');
  await until(() => detail.count() === 1, 'the one row');
  assert.equal(table.selected, 'k5');
  table.shown = [];
  table.fire('dataFiltered');
  await until(() => detail.count() === 0, 'no rows');
  assert.equal(table.selected, null);
});

test('a long table draws a span of cards around the open row, and counts them all', () => {
  const { detail, head, cards } = open(5000);
  assert.ok(cards() < 200, cards() + ' cards');
  detail.go(3000);
  assert.match(head(), /k3000.*3001\/5000/s);
  assert.ok(cards() < 200, cards() + ' cards');
});

test('destroy lets go of the table and empties the pane', () => {
  const { table, pane, detail } = open(3);
  detail.destroy();
  assert.deepEqual(Object.keys(table.events), []);
  assert.equal(table.selected, null);
  assert.equal(pane.childNodes.length, 0);
});
