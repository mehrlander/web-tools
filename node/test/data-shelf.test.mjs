// kits/data-shelf.js: a loosely shaped shelf record made regular before it is
// checked, as the importer and the persistence kit use it.

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadKit } from './bootstrap.mjs';

const { coerceShelfRecord } = loadKit('data-shelf').dataShelf;
const coerce = (r, opts) => ({ ...coerceShelfRecord(r, opts) });

test('a record keeps its own context, and takes the default only when it has none', () => {
  assert.equal(coerce({ context: 'mine' }, { defaultContext: 'page' }).context, 'mine');
  assert.equal(coerce({}, { defaultContext: 'page' }).context, 'page');
  assert.equal('context' in coerce({}), false);
});

test('tags, notes and autorun are made regular, and the record given is left alone', () => {
  const given = { tags: 'a, b,,c ', notes: null, autorun: 1 };
  const out = coerce(given);
  assert.deepEqual([[...out.tags], out.notes, out.autorun], [['a', 'b', 'c'], '', true]);
  assert.deepEqual(given, { tags: 'a, b,,c ', notes: null, autorun: 1 });
  assert.deepEqual([...coerce({ tags: ['x'] }).tags], ['x']);
  assert.deepEqual([...coerce({ tags: 4, notes: 12 }).tags], []);
  assert.equal(coerce({ notes: 12 }).notes, '12');
});
