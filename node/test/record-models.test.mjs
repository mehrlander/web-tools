// kits/record-models.js: an inquiry's own model, counted for one record.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const window = {};
for (const f of ['inquiry-records', 'record-models']) new Function('window', readFileSync(path.join(repoRoot, 'lib/kits', f + '.js'), 'utf8'))(window);
const rec = window.InquiryRecords.read(`---
id: sample-abc123
title: A sample
status: open
program: content
---

Goal: one.

## Questions

1. **First.** Which?
2. **Second.** When?

## Landing

- [web-tools#12](https://github.com/mehrlander/web-tools/pull/12): question 2.

## Related

- [other-abc124](other-abc124.md): beside it.

## Progress log

- 2026-12-01: Opened. Next: the owner answers.
`);
const counts = (xs, k) => Object.fromEntries(xs.map((x) => [x[k], x.n]));

test('an inquiry is counted by its parts and by the records it points to', () => {
  const m = window.RecordModels.of('inquiry', rec);
  assert.equal(m.id, 'sample-abc123');
  assert.deepEqual(counts(m.parts, 'name'), { 'Goal and background': null, Questions: 2, Positions: 0, Decisions: 0, Landing: 1, Log: 1 });
  assert.deepEqual(counts(m.links, 'to'), { Program: 1, 'Related inquiries': 1, Sessions: 0, 'Pull requests': 1, 'User calls': 0, 'Research files': 0 });
  assert.equal(m.from, null);
});

test('a record that links here twice counts once, and an unknown kind has no model', () => {
  const m = window.RecordModels.of('inquiry', rec, [{ k: 'inquiry', s: 'a' }, { k: 'inquiry', s: 'a' }, { k: 'find', s: 'b' }, { k: 'inquiry', s: 'c' }]);
  assert.deepEqual(m.from, [{ of: 'Inquiries', n: 2 }, { of: 'Finds', n: 1 }]);
  assert.equal(window.RecordModels.of('nothing', rec), null);
});
