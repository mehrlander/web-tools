// node/test/anchors.test.mjs
// python/annotate/anchors.py: the annotations that point into a document,
// checked against it, driven against two throwaway checkouts side by side, as
// the estate's are: a document repo holding a standoff, and a notes store whose
// notes quote passages of that document.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { readRules } from '../build/commit-rules.mjs';
import { GIT_ENV, scratch, scratchRepo } from './scratch-git.mjs';

const ANCHORS = path.join(repoRoot, 'python', 'annotate', 'anchors.py');

const tmp = scratch('anchors-');
const repo = (name, files, beside = tmp) => {
  const r = scratchRepo({ files, at: path.join(beside, name) });
  r.git('remote', 'add', 'origin', `https://github.com/o/${name}.git`);
  return r;
};

// Four sentences, one said twice, so a quote of it needs its context.
const S = ['Close the lid, because the contents spoil.', 'Check it twice.', 'An aside that will go.', 'Check it twice.'];
const DOC = S.join('\n\n') + '\n';
const spans = [];
for (let i = 0, at = 0; i < S.length; at += S[i].length + 2, i++) spans.push([at, at + S[i].length]);
const standoff = {
  kind: 'standoff/1', self: { repo: 'o/doc', path: 'runs/x/standoff.json' },
  target: { path: 'doc.md', sha256: createHash('sha256').update(DOC).digest('hex') },
  units: spans.map(([start, end], i) => ({ uid: 'u-' + i, start, end, kind: 'sent' })),
};
const doc = repo('doc', { 'doc.md': DOC, 'other.md': 'A line nobody edits.\n', 'runs/x/standoff.json': JSON.stringify(standoff) });

const note = (id, about, exact, prefix = '', suffix = '') =>
  ({ id, at: '2026-10-06T00:00:00Z', author: 'me', about, text: 'a note', anchor: { exact, prefix, suffix } });
const NOTES = [
  note('n1', 'o/doc:doc.md', S[0]),
  note('n2', 'o/doc:doc.md', S[1], 'contents spoil.\n\n', '\n\nAn aside'),
  note('n3', 'o/doc:other.md', 'A line nobody edits.'),
  note('n4', 'o/absent:x.md', 'Anything.'),
  note('n6', 'o/doc:gone.md', 'Never there.'),
  { id: 'n5', at: '2026-10-06T00:00:00Z', author: 'me', about: 'o/doc:doc.md', text: 'about the whole file, no quote' },
];
repo('store', { '.web-tools.json': '{"notes": "notes"}\n', 'notes/notes.jsonl': NOTES.map((n) => JSON.stringify(n)).join('\n') + '\n' });

const runIn = (r, ...args) => spawnSync('python3', [ANCHORS, ...args], { cwd: r.dir, env: GIT_ENV, encoding: 'utf8' });
const run = (...args) => runIn(doc, ...args);
const rows = (...args) => {
  const r = run('--json', ...args);
  assert.equal(r.status, 0, r.stderr);
  return Object.fromEntries(r.stdout.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
    .map((x) => [x.kind === 'note' ? x.what.split(' ')[1] : 'standoff', x]));
};

// Each case starts from the committed document and makes its own edit.
const SEED = doc.git('rev-parse', 'HEAD');
const EDITED = DOC.replace('because', 'since').replace(S[2] + '\n\n', '');
test.beforeEach(() => doc.git('reset', '-q', '--hard', SEED));

test('every quote and the standoff are checked against the document as it stands', () => {
  const r = rows();
  assert.equal(r.n1.verdict, 'ok');
  assert.match(r.n1.detail, /found once, line 1/);
  assert.equal(r.n2.verdict, 'ok');
  assert.match(r.n2.detail, /found 2 times; its context picks line 3/, 'a repeated quote is placed by its context');
  assert.equal(r.n3.verdict, 'ok');
  assert.equal(r.n4.verdict, 'unverifiable', 'a repo not checked out is not called broken');
  assert.match(r.n4.detail, /o\/absent is not checked out/);
  assert.equal(r.n6.verdict, 'broken');
  assert.match(r.n6.detail, /the file is gone/);
  assert.equal(r.standoff.verdict, 'ok', 'the target still hashes to the pinned sha256');
  assert.equal('n5' in r, false, 'a note with no quote points at no passage');
  assert.equal(run().status, 0, 'a report, not a gate');
  assert.equal(run('--strict').status, 1, 'unless asked to be one');
});

test('an edit to the document shows which annotations no longer line up', () => {
  doc.put({ 'doc.md': EDITED });
  const r = rows();
  assert.equal(r.n1.verdict, 'changed', 'the quoted words were edited');
  assert.match(r.n1.detail, /edited; the closest passage is line 1, \d+% alike/);
  assert.equal(r.n2.verdict, 'ok', 'an edit elsewhere leaves a quote alone');
  assert.equal(r.standoff.verdict, 'changed');
  assert.match(r.standoff.detail, /its target changed since it was annotated/);
});

test('at commit, only what the commit changes is checked, against the staged text, and only trouble is printed', () => {
  assert.equal(run('--staged').stdout, '', 'nothing staged, nothing to say');
  doc.put({ 'doc.md': EDITED });
  doc.git('add', 'doc.md');
  doc.put({ 'doc.md': DOC }); // working file differs from the staged text
  const r = rows('--staged');
  assert.deepEqual(Object.keys(r).sort(), ['n1', 'standoff'], 'not the ok quote, not other files, not other repos');
  assert.equal(r.n1.verdict, 'changed', 'judged on the staged text, not the working file');
  assert.match(r.standoff.detail, /3 of 4 units are found again, 1 would need annotating again \(python\/annotate\/reanchor\.py\)/,
    'the standoff is re-anchored from HEAD to the staged text');
  const hook = run(...readRules().find((x) => x.rule === 'anchors').command.split(' ').slice(2));
  assert.equal(hook.status, 1, "the commit rule prints a check's output only when it fails");
  assert.match(hook.stdout, /2 annotation\(s\) point into what this commit changes/);
});

test('a file renamed in the commit leaves its quotes pointing at nothing, and says where it went', () => {
  doc.git('mv', 'other.md', 'moved.md');
  const r = rows('--staged');
  assert.equal(r.n3.verdict, 'broken');
  assert.match(r.n3.detail, /renamed to moved\.md/);
});

test('a store whose only quote is unverifiable passes --strict', () => {
  const store = repo('store2', { '.web-tools.json': '{"notes": "notes"}\n', 'notes/notes.jsonl': JSON.stringify(NOTES[3]) + '\n' }, scratch('anchors-lone-')); // no sibling checkouts
  const r = runIn(store, '--strict');
  assert.equal(r.status, 0, 'unverifiable is not bad: ' + r.stdout + r.stderr);
  assert.match(r.stdout, /^1 annotation\(s\): unverifiable 1$/m);
});

// Each file's answer is kept by its size and modification time, so an edit
// that makes a file a standoff, or stops it being one, must be seen.
test('a file that becomes a standoff, or stops being one, is seen on the next run', () => {
  const d = repo('later', { 'doc.md': DOC, 'runs/y/s.json': '{"kind": "other"}' });
  const count = () => runIn(d, '--json').stdout.split('\n').filter((l) => l.includes('standoff o/later:runs/y/s.json')).length;
  assert.equal(count(), 0);
  d.put({ 'runs/y/s.json': { ...standoff, self: { repo: 'o/later', path: 'runs/y/s.json' } } });
  assert.equal(count(), 1, 'the edited file is read again');
  d.put({ 'runs/y/s.json': '{"kind": "other"}' });
  assert.equal(count(), 0, 'and again when it stops being one');
});

test('an annotation that could not be read is counted, so finding none is not read as there being none', () => {
  const lone = repo('store3', { '.web-tools.json': '{"notes": "notes"}\n', 'notes/notes.jsonl': '{bad\n', 'runs/s.json': '{"kind": "standoff/1",' }, scratch('anchors-bad-'));
  const r = runIn(lone);
  assert.equal(r.status, 0);
  assert.match(r.stderr, /could not read 2 place\(s\).*first a line of store3\/notes\/notes\.jsonl/);
  assert.equal(run().stderr, '');
});
