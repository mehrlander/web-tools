// kits/word-counts.js against Python difflib, by the rule in the kit's
// header. The fixed pairs run everywhere. A second check covers every edit in
// the doc-hold records of a web-tools-private checkout beside this one,
// and skips with its reason when there is none or it is behind its main.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeWindow } from './bootstrap.mjs';
import { repoRoot } from '../repo-root.mjs';
import { privateDir, privateSkip } from '../private-root.mjs';

const { window } = makeWindow();
window.eval(readFileSync(join(repoRoot, 'lib/kits/word-counts.js'), 'utf8'));
const W = window.WordCounts;

const py = (pairs) => JSON.parse(execFileSync('python3', ['-B', '-c', `
import difflib, json, sys
out = []
text = lambda v: "\\n".join(v[k] for k in ("text", "note") if v.get(k)) if isinstance(v, dict) else str(v or "")
for a, b in json.load(sys.stdin):
    a, b = text(a).split(), text(b).split()
    r = d = 0
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if op in ("delete", "replace"): r += i2 - i1
        if op in ("insert", "replace"): d += j2 - j1
    out.append([r, d])
print(json.dumps(out))`], { input: JSON.stringify(pairs), encoding: 'utf8', maxBuffer: 1 << 26 }));

const PAIRS = [
  ['a b c', 'a b c'],
  ['a b c', 'a x c'],
  ['', 'one two three'],
  ['one two three', ''],
  ['the cat sat on the mat', 'the dog sat on a mat today'],
  ['a a a b a a', 'a b a a a a b'],
  ['x  y\n\tz', 'x y z w'],
  [{ text: 'Check-ins', note: 'Timed ones and noise.' }, { text: 'Check-ins', note: 'Noise.' }],
  [{ text: 'Only text' }, { text: 'Only text', note: 'and a note' }],
];

test('the kit counts as difflib does on fixed pairs', () => {
  const want = py(PAIRS);
  PAIRS.forEach(([a, b], i) => {
    const c = W.count(a, b);
    assert.deepEqual([c.removed, c.added], want[i], JSON.stringify([a, b]));
    assert.equal(c.net, c.added - c.removed);
  });
});

test('ops rebuild both sides', () => {
  for (const [a, b] of PAIRS) {
    const ops = W.ops(a, b);
    assert.equal(ops.flatMap((o) => [...o.a]).join(' '), W.words(a).join(' '));
    assert.equal(ops.flatMap((o) => [...o.b]).join(' '), W.words(b).join(' '));
  }
});

test('a new document counts its content as added, one edit', () => {
  const rows = W.edits({ new: true, content: 'one two three' });
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].removed, rows[0].added], [0, 3]);
});

test('an edit to a list entry reads as its text and note', () => {
  const [row] = W.edits({ edits: [{ item: 'P39', from: { text: 'Check-ins', note: 'Timed ones.' }, to: { text: 'Check-ins', note: 'None.' } }] });
  assert.deepEqual([row.from, row.to, row.removed, row.added], ['Check-ins\nTimed ones.', 'Check-ins\nNone.', 2, 1]);
});

// doc-holds/, and doc-releases/ where a checkout still has the folder it moved from.
const stores = ['doc-holds', 'doc-releases'].map(privateDir).filter(Boolean);
test('every edit in the sibling doc-hold records counts as difflib does', { skip: !stores.length && privateSkip('doc-holds') }, () => {
  const pairs = [];
  for (const store of stores) for (const f of readdirSync(store).filter((n) => n.endsWith('.json'))) {
    const r = JSON.parse(readFileSync(join(store, f), 'utf8'));
    if (!r.new) for (const e of r.edits || []) pairs.push([e.from, e.to]);
  }
  const want = py(pairs);
  pairs.forEach(([a, b], i) => {
    const c = W.count(a, b);
    assert.deepEqual([c.removed, c.added], want[i], 'pair ' + i);
  });
});
