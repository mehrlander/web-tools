// data/doc-overlap/ — the passage-embedding tables the Themes tab's Related
// lens reads, written by hand with python/doc-overlap.py.
//
// The model is not here and cannot be: the suite is browser-free and
// model-free, and the generator needs Python 3.12 and a model download. So this
// holds what can be checked without it. The shapes, and every match pointing
// at a file the scan read. And, for every file whose bytes still hash to what
// the scan recorded, that each passage's UTF-16 offsets cut out text with the
// recorded hash: the same slice the browser takes, so a unit mismatch (code
// points against UTF-16, which an emoji makes differ) fails here rather than
// showing the wrong words beside the right line number.
//
// A file edited since the scan is STALE, not wrong: its rows stop being
// checkable, and the lens says so in place of the cut. Failing on it would turn
// every doc edit red until someone reran a model the suite cannot run, so it is
// counted and left to the next run of the generator.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';
import { mapSource } from './map-source.mjs';

const dir = path.join(repoRoot, 'data', 'doc-overlap');
const docs = parseCsv(readFileSync(path.join(dir, 'docs.csv'), 'utf8'));
const rows = parseCsv(readFileSync(path.join(dir, 'matches.csv'), 'utf8'));
const h12 = (s) => createHash('sha256').update(s, 'utf8').digest('hex').slice(0, 12);

test('the two tables have the columns the lens reads', () => {
  assert.deepEqual(Object.keys(docs[0]), ['path', 'sha', 'prose_words', 'passages', 'shingles']);
  assert.deepEqual(Object.keys(rows[0]), ['source', 'start', 'end', 'line', 'words', 'hash',
    'target', 'target_start', 'target_end', 'target_line', 'target_words', 'target_hash', 'cosine']);
  assert.ok(docs.length > 100 && rows.length > 100, 'the tables parsed short');
});

test('every match joins two different files the scan read, above the floor', () => {
  const known = new Set(docs.map(d => d.path));
  assert.equal(known.size, docs.length, 'a file appears twice in docs.csv');
  const keys = new Set();
  for (const r of rows) {
    assert.ok(known.has(r.source) && known.has(r.target), `${r.source} -> ${r.target}: not in docs.csv`);
    assert.notEqual(r.source, r.target);
    const c = +r.cosine;
    assert.ok(c >= 0.75 && c <= 1.0005, `${r.source}:${r.start}: cosine ${r.cosine} is outside the floor`);
    assert.ok(+r.start < +r.end && +r.target_start < +r.target_end);
    const k = r.source + ':' + r.start + '>' + r.target;
    assert.ok(!keys.has(k), 'a passage keeps one best match per other file: ' + k);
    keys.add(k);
  }
});

test('offsets cut the recorded text out of every file the scan still describes', () => {
  const fresh = new Map();
  for (const d of docs) {
    const p = path.join(repoRoot, d.path);
    if (!existsSync(p)) continue;
    const text = readFileSync(p, 'utf8');
    if (h12(text) === d.sha) fresh.set(d.path, text);
  }
  let checked = 0;
  for (const r of rows) {
    for (const [file, a, b, h] of [[r.source, r.start, r.end, r.hash], [r.target, r.target_start, r.target_end, r.target_hash]]) {
      const text = fresh.get(file);
      if (!text) continue;
      assert.equal(h12(text.slice(+a, +b)), h, `${file} [${a}, ${b}) no longer cuts the passage the scan hashed`);
      checked++;
    }
  }
  // Stale files are allowed; a table in which nothing can be checked is not a
  // table this lens should be reading.
  assert.ok(checked > rows.length / 2, `only ${checked} of ${rows.length * 2} passage cuts are checkable; rerun python/doc-overlap.py`);
});

test('the Map reads the tables and keeps similar wording off the shingle dial', () => {
  const src = mapSource();
  assert.match(src, /const OVERLAP_MATCHES = 'data\/doc-overlap\/matches\.csv'/);
  const pairs = src.slice(src.indexOf('get overlapPairs(){'), src.indexOf('get themeEdges(){'));
  assert.ok(pairs.length > 100, 'the Themes tab derives its similar-wording pairs');
  assert.doesNotMatch(pairs, /themeTh/, 'the shingle threshold must not apply to the embedding measure');
  assert.match(src, /tabReads\(\) \{ return Promise\.all\(\[this\.loadThemes\(\), this\.loadOverlap\(\)\]\); \}/, 'both measures load with the tab, since they share its list');
  assert.match(src, /text\.slice\(start, end\)/, 'a card cuts passages by UTF-16 offset, as this test does');
});

// data/doc-overlap/gold-set/gold.csv — the hand-labelled sample that scores the
// cutoff (python/doc-overlap-gold.py; the method is the gold-set skill). The
// file is precious: a rerun of its agents would label a different set, so it is
// never regenerated, only checked. More labels come from a new seed.
//
// passages.jsonl beside it holds the text each label is about, keyed by the
// sha256 of that text: a content id, in docs/locators.md's terms, which no edit
// to a doc can break. The rows' offsets are a span pinned to the commit the
// labels were merged at (the README names it) and are checked here only against
// the stored text, never against today's files. Until 2026-10-23 they were read
// against today's files, so every edit above a sampled passage moved it, and 27
// commits re-anchored the record by hand.
const goldPath = path.join(dir, 'gold-set', 'gold.csv');
const passagesPath = path.join(dir, 'gold-set', 'passages.jsonl');
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

test('the gold set carries its labels in their domains, and the text each is about', () => {
  if (!existsSync(goldPath)) return;
  const gold = parseCsv(readFileSync(goldPath, 'utf8'));
  assert.ok(gold.length >= 100, 'the gold set parsed short');
  const RELATIONS = ['same', 'summary', 'related', 'conflict', 'unrelated', 'fragment'];
  const stored = readFileSync(passagesPath, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
  for (const p of stored) assert.equal(sha(p.text), p.id, `${p.id.slice(0, 12)}: the stored text hashes to its id`);
  const text = new Map(stored.map(p => [p.id.slice(0, 12), p.text]));
  assert.equal(text.size, stored.length, 'no two stored passages share the 12 digits a row names them by');
  const named = new Set();
  for (const g of gold) {
    assert.ok(RELATIONS.includes(g.relation) && RELATIONS.includes(g.reader_relation), `${g.id}: relation`);
    for (const k of ['reading', 'consolidate']) assert.ok(['yes', 'no'].includes(g[k]), `${g.id}: ${k}`);
    if (g.consolidate === 'yes') assert.ok(['same', 'summary'].includes(g.relation), `${g.id}: consolidate needs same or summary`);
    if (g.verdict) assert.equal(g.verdict === 'confirm', g.relation === g.reader_relation, `${g.id}: verdict and relation disagree`);
    assert.ok(+g.stratum_seats >= 1 && +g.stratum_seats <= +g.stratum_size, `${g.id}: sampling weight`);
    for (const s of ['a', 'b']) {
      const t = text.get(g[s + '_hash']);
      assert.ok(t !== undefined, `${g.id} ${s}: the text it was labelled on is stored`);
      // UTF-16 code units, the unit of the offsets and of a JS string's length.
      assert.equal(+g[s + '_end'] - +g[s + '_start'], t.length, `${g.id} ${s}: the pinned span is as long as its text`);
      named.add(g[s + '_hash']);
    }
  }
  assert.equal(named.size, stored.length, 'every stored passage belongs to a gold row');
});

// The generator itself, run on two small documents with a stand-in model that
// counts words, so the vectors it returns have different lengths. It does its
// arithmetic in numpy, which the suite does not install.
const numpy = spawnSync('python3', ['-c', 'import numpy']).status === 0;

test('the generator scores passages by their wording, whatever their length', { skip: !numpy && 'numpy not installed' }, () => {
  const root = mkdtempSync(path.join(tmpdir(), 'doc-overlap-'));
  const put = (name, text) => { mkdirSync(path.dirname(path.join(root, name)), { recursive: true }); writeFileSync(path.join(root, name), text); };
  try {
    for (const f of ['python/doc-overlap.py', 'python/duplicated-claims.py', 'python/annotate/segment.py']) {
      mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
      copyFileSync(path.join(repoRoot, f), path.join(root, f));
    }
    put('stand-in/huggingface_hub.py', 'def snapshot_download(*a, **k): return ""\n');
    put('stand-in/model2vec.py', `import numpy as np
class StaticModel:
    @classmethod
    def from_pretrained(cls, path): return cls()
    def encode(self, texts, **k):
        return np.array([[t.split().count(w) for w in ("red", "blue", "green")] for t in texts])
`);
    put('a.md', 'red red red blue blue blue blue\n\ngreen\n');
    put('b.md', 'blue\n\ngreen green green\n');
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
    execFileSync('git', ['init', '-q', root], { env });
    execFileSync('git', ['-C', root, 'add', 'a.md', 'b.md'], { env });
    const run = spawnSync('python3', [path.join(root, 'python/doc-overlap.py')],
      { encoding: 'utf8', env: { ...env, PYTHONPATH: path.join(root, 'stand-in') } });
    assert.equal(run.status, 0, run.stderr);
    const got = parseCsv(readFileSync(path.join(root, 'data/doc-overlap/matches.csv'), 'utf8'));
    assert.deepEqual(got.map(r => [r.source, r.line, r.target, r.target_line, r.cosine]), [
      ['a.md', '1', 'b.md', '1', '0.800'], ['a.md', '3', 'b.md', '3', '1.000'],
      ['b.md', '1', 'a.md', '1', '0.800'], ['b.md', '3', 'a.md', '3', '1.000']]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
