// kits/csv-edits.js: a CSV's held edits read as the cells they change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, runLib } from './bootstrap.mjs';

const { window } = makeWindow();
runLib(window, 'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/word-counts.js', 'lib/kits/csv-edits.js');
const { CsvEdits } = window, plain = (v) => JSON.parse(JSON.stringify(v));
const FILE = 'key,when,text\na,never,Run it once.\nb,daily,Close it.\n';

test('each changed row names its edit, its changed cells and the rest of the row', () => {
  const rows = plain(CsvEdits.rows(FILE, [
    { from: 'a,never,Run it once.', to: 'a,never,Run it twice.' },
    { from: 'b,daily,Close it.', to: 'b,daily,Close it.\nc,weekly,Open it.' }]));
  assert.deepEqual(rows.map((r) => [r.edit, r.kind, r.key, r.cells.map((c) => c.col), (r.rest || []).map((c) => c.text)]),
    [[0, 'changed', 'a', ['text'], ['never']], [1, 'added', 'c', ['when', 'text'], []]]);
});

test('an edit over the whole file counts the words of its changed cells alone', () => {
  assert.deepEqual(plain(CsvEdits.words(FILE, { from: FILE, to: FILE.replace('once', 'twice') })), { add: 1, del: 1 });
  assert.deepEqual(plain(CsvEdits.words(FILE, { from: 'b,daily,Close it.', to: 'b,daily,Close it.\nc,weekly,Open it.' })), { add: 4, del: 0 });
});

test('a reason stands once per edit, and a tap shows and hides the rest of the row', () => {
  const el = window.document.createElement('div'), told = [];
  const rows = CsvEdits.rows(FILE, [{ from: FILE, to: FILE.replace('once', 'twice').replace('Close', 'Shut') }]);
  CsvEdits.draw(el, rows, { reason: () => 'Says <how> often', story: (b, i) => told.push(i) });
  assert.equal(el.querySelectorAll('[data-part=row]').length, 2);
  assert.deepEqual([...el.querySelectorAll('[data-part=reason]')].map((p) => p.textContent), ['Says <how> often']);
  assert.deepEqual(told, [0]);
  const rest = el.querySelector('[data-part=rest]'), b = el.querySelector('[data-act=rest]');
  assert.equal(rest.hidden, true);
  b.click();
  assert.deepEqual([rest.hidden, b.getAttribute('aria-expanded'), rest.querySelector('[data-part=same]').lastChild.textContent], [false, 'true', 'never']);
  b.click();
  assert.equal(rest.hidden, true);
});
