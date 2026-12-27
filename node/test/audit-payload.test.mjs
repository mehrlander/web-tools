// python/annotate/audit-payload.py: the build of a standoff from a run folder,
// and its delivery into a page. A build that would lose work says so and stops,
// and so does one that would write an annotation no page can read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { repoRoot } from '../repo-root.mjs';
import { put, scratch } from './scratch-git.mjs';

const SCRIPT = path.join(repoRoot, 'python/annotate/audit-payload.py');
const UNITS = [{ uid: 'u1', start: 0, end: 4, kind: 'sentence', words: 1 }, { uid: 'u2', start: 5, end: 9, kind: 'sentence', words: 1 }];
const LABELS = 'uid\tlabel\tverdict\nu1\tRULE\tKEEP\nu2\tRULE\tKEEP\n';

function run(files = {}) {
  const dir = put(scratch('audit-payload-'), { 'doc.md': 'One. Two.\n', 'vocab.tsv': 'label\tside\tgloss\nRULE\tin\ta rule\nCASE\tout\ta case\n',
    'run/units.jsonl': UNITS.map(u => JSON.stringify(u)).join('\n') + '\n', 'run/labels.tsv': LABELS, ...files });
  const go = (...args) => spawnSync('python3', [SCRIPT, ...args], { cwd: dir, encoding: 'utf8' });
  const at = path.join(dir, 'run/standoff.json');
  return { dir, go, text: () => readFileSync(at, 'utf8'), read: () => JSON.parse(readFileSync(at, 'utf8')),
    build: (...more) => go('standoff', 'doc.md', 'run', '--vocab', 'vocab.tsv', ...more) };
}

test('a rebuild refuses to lose a note, a relabel or a removal, and names --reset', () => {
  for (const edit of [{ note: 'say it shorter' }, { label: 'CASE' }, { verdict: 'DROP' }]) {
    const t = run();
    assert.equal(t.build().status, 0);
    assert.equal(t.build().status, 0, 'nothing edited, nothing to lose');
    const so = t.read();
    Object.assign(so.units[1], edit);
    put(t.dir, { 'run/standoff.json': so });
    const before = t.text(), r = t.build();
    assert.equal(r.status, 1, JSON.stringify(edit));
    assert.match(r.stderr, /1 unit\(s\) with a note, label or verdict of their own \(u2\)[^]*--reset/);
    assert.equal(t.text(), before);
    assert.equal(t.build('--reset').status, 0);
    assert.equal(t.read().units[1].label, 'RULE');
  }
});

test('a unit with no row, or a label the vocabulary lacks, stops the build', () => {
  const none = run({ 'run/labels.tsv': 'uid\tlabel\tverdict\nu1\tRULE\tKEEP\n' }).build();
  assert.equal(none.status, 1);
  assert.match(none.stderr, /u2 has no row/);
  const odd = run({ 'run/labels.tsv': LABELS.replace('u2\tRULE', 'u2\tRULEE') }).build();
  assert.equal(odd.status, 1);
  assert.match(odd.stderr, /u2 has the label 'RULEE'/);
});

test('a page without the marks is refused, and text that holds a closing script tag is delivered whole', () => {
  const doc = 'One. </script><!--<script> Two.\n';
  const t = run({ 'doc.md': doc, 'bare.html': '<html></html>', 'page.html': '<script>/* AUDIT:BEGIN *//* AUDIT:END */</script>' });
  t.build();
  const bare = t.go('payload', 'doc.md', 'run', '--inject', 'bare.html');
  assert.equal(bare.status, 1);
  assert.match(bare.stderr, /holds 0 AUDIT/);
  assert.equal(t.go('payload', 'doc.md', 'run', '--inject', 'page.html').status, 0);
  const js = /^<script>([^]*?)<\/script>/.exec(readFileSync(path.join(t.dir, 'page.html'), 'utf8'))[1];
  // own way: the characters are what an HTML parser trips on, and no code runs differently for them
  assert.doesNotMatch(js, /<!--/);
  const window = {};
  vm.runInNewContext(js, { window });
  assert.equal(window.__audit.text, doc);
});

test('a document with CRLF line endings is not called changed', () => {
  const t = run({ 'doc.md': 'One. Two.\r\n' });
  t.build();
  const r = t.go('payload', 'doc.md', 'run');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).text, 'One. Two.\n');
});

test('a command it does not know is refused, and --reset may come first', () => {
  const t = run();
  assert.equal(t.go('payloadd', 'doc.md', 'run').status, 1);
  assert.equal(t.go('--reset', 'standoff', 'doc.md', 'run', '--vocab', 'vocab.tsv').status, 0);
  assert.equal(t.read().units.length, 2);
});
