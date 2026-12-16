// kits/word-counts.js against Python difflib, the rule doc-hold.py stats
// uses (a word is a run of non-space characters; SequenceMatcher with no
// junk and autojunk=False; a replaced word counts once on each side): a few
// fixed pairs, and every edit held in a sibling web-tools-private checkout's
// doc-releases/ where one is present.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { makeWindow } from './bootstrap.mjs';
import { repoRoot } from '../repo-root.mjs';

const { window } = makeWindow();
window.eval(readFileSync(join(repoRoot, 'lib/kits/word-counts.js'), 'utf8'));
const W = window.WordCounts;

const py = (pairs) => JSON.parse(execFileSync('python3', ['-B', '-c', `
import difflib, json, sys
out = []
for a, b in json.load(sys.stdin):
    a, b = str(a or "").split(), str(b or "").split()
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

const store = join(dirname(repoRoot), 'web-tools-private', 'doc-releases');
test('every held edit in the sibling store counts as difflib does', { skip: !existsSync(store) && 'no web-tools-private checkout beside this one' }, () => {
  const pairs = [];
  for (const f of readdirSync(store).filter((n) => n.endsWith('.json'))) {
    const r = JSON.parse(readFileSync(join(store, f), 'utf8'));
    if (!r.new) for (const e of r.edits || []) pairs.push([e.from, e.to]);
  }
  const want = py(pairs);
  pairs.forEach(([a, b], i) => {
    const c = W.count(a, b);
    assert.deepEqual([c.removed, c.added], want[i], 'pair ' + i);
  });
});
