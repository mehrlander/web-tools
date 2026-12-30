// python/swarm/swarm.py and ladder.py: what a run's ledger takes in. A ledger is
// written over many agents' work, so a repeated or empty step must not erase it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { put, scratch } from './scratch-git.mjs';

const tool = name => (...a) => spawnSync('python3', [path.join(repoRoot, 'python/swarm', name + '.py'), ...a], { encoding: 'utf8' });
const swarm = tool('swarm'), ladder = tool('ladder');
const rows = (...r) => r.map(x => JSON.stringify(x)).join('\n') + '\n';

test('a swarm run is not started over, records no model nobody named, and a harvest says what each part came from', () => {
  const dir = put(scratch(), { 'd.md': 'One sentence here. Another one.\n' }), run = path.join(dir, 'run');
  const led = () => readFileSync(path.join(run, 'ledger.json'), 'utf8');
  assert.equal(swarm('init', run, path.join(dir, 'd.md'), '1', '1').status, 0);
  put(run, { 'r1-core.jsonl': rows({ tag: 'core', anchors: ['S1'], text: 'One sentence.' }) });
  const merged = swarm('merge', run, '1');
  assert.equal(merged.status, 0, merged.stdout + merged.stderr);
  assert.equal(JSON.parse(led()).rounds[0].readers[0].model, '');
  const before = led(), again = swarm('init', run, path.join(dir, 'd.md'), '1', '1');
  assert.equal(again.status, 1);
  assert.match(again.stderr, /holds a run already/);
  assert.equal(led(), before);
  put(run, { 'r1-harvest.json': { text: 'One sentence.', map: [{ quote: 'One sentence.' }], core: [{ id: '1.c1', quote: 'One sentence.' }] } });
  const h = swarm('harvest', run, '1');
  assert.equal(h.status, 1);
  assert.match(h.stderr, /map 1: needs "from"/);
  assert.doesNotMatch(h.stderr, /Traceback/);
});

test('a ladder keeps a fence whole, and a merge with no file leaves the ledger as it was', () => {
  const dir = put(scratch(), { 'd.md': 'Before it.\n\n```\none\n\ntwo\n```\nAfter it, close.\n' }), run = path.join(dir, 'run');
  const at = path.join(run, 'ledger.json');
  assert.equal(ladder('init', run, path.join(dir, 'd.md'), '1', '8', '--bold').status, 0);
  assert.deepEqual(JSON.parse(readFileSync(at, 'utf8')).blocks.map(b => [b.kind, b.text]),
    [['para', 'Before it.'], ['code', '```\none\n\ntwo\n```'], ['para', 'After it, close.']]);
  const before = readFileSync(at, 'utf8');
  for (const what of ['repairs', 'ideas', 'edits', 'ratings']) {
    const r = ladder('merge', run, what);
    assert.equal(r.status, 1, what);
    assert.match(r.stderr, /no .*jsonl in .*unchanged/);
  }
  assert.equal(readFileSync(at, 'utf8'), before);
  put(run, { 'reader.jsonl': rows({ problem: 'names', blocks: ['P1'], quote: 'it' }) });
  assert.match(ladder('check', run, path.join(run, 'reader.jsonl')).stdout, /note is empty/);
  const fix = (from, text) => ({ repair: 'names', blocks: ['P3'], from, text, why: 'w' });
  put(run, { 'reader.jsonl': rows(fix('After it', 'After the fence'), fix('it, close', 'it, near')) });
  const r = ladder('merge', run, 'repairs');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /no longer fits after the repairs before it, and is left out: "it, close"/);
  assert.equal(JSON.parse(readFileSync(at, 'utf8')).repairs.length, 1);
});
