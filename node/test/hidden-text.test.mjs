// node/render/hidden-text.mjs: what happens to the readings after the browser.
// The probe itself needs a page and is not run here.

import test from 'node:test';
import assert from 'node:assert/strict';
import { group, flagged, rowOf, toCsv, COLS } from '../render/hidden-text.mjs';

const hit = (over = {}) => ({ kind: 'cut', why: 'ellipsis', sig: 'span.truncate', rest: 'tip', text: 'a', box: [1, 2, 3, 4], seen: 0.5, px: 40, ...over });

test('alike elements make one flag with a count and at most three texts', () => {
  const g = group(['a', 'b', 'b', 'c', 'd'].map(text => hit({ text })));
  assert.equal(g.length, 1);
  assert.equal(g[0].n, 5);
  assert.deepEqual(g[0].texts, ['a', 'b', 'c']);
});

test('a different kind, reason or class is a different flag', () => {
  assert.equal(group([hit(), hit({ kind: 'over' }), hit({ why: 'clamp' }), hit({ sig: 'td' })]).length, 4);
});

test('one member with no way to the rest makes the whole flag reported', () => {
  const [g] = group([hit(), hit({ rest: 'none', box: [9, 9, 9, 9], text: 'z' }), hit({ rest: 'press' })]);
  assert.equal(g.rest, 'none');
  assert.deepEqual(g.box, [9, 9, 9, 9]);
  assert.ok(flagged(g));
});

test('text whose rest is given elsewhere is not reported', () => {
  for (const rest of ['tip', 'expand', 'here']) assert.equal(flagged(hit({ rest })), false, rest);
  assert.equal(flagged(hit({ rest: 'press' })), true);
  assert.equal(flagged(hit({ rest: 'press', why: 'clamp' })), false);
});

test('a text holding commas, quotes and newlines stays one CSV cell', () => {
  const [g] = group([hit({ text: 'say "no", then\ngo' })]);
  const csv = toCsv([rowOf('v', 'desk', g)]);
  assert.equal(csv.split('\n')[0], COLS.join(','));
  assert.ok(csv.includes('"say ""no"", then\ngo"'));
});
