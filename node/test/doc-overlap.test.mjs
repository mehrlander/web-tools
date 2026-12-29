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
import { loadKit, makeWindow, runLib } from './bootstrap.mjs';
import { py } from './python.mjs';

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
  // Stale files are allowed, however many; a table in which nothing can be
  // checked is not a table this lens should be reading.
  assert.ok(checked, `none of ${rows.length * 2} passage cuts is checkable; rerun python/doc-overlap.py`);
});

// The Themes part without the Map around it, reading this repository's files,
// with `more` files beside them.
function themesPart(more) {
  const { window } = makeWindow();
  let part;
  // own way: it reads this checkout's own files, whole
  window.GH = class { async get(p) { return { text: more[p] ?? readFileSync(path.join(repoRoot, p), 'utf8') }; } };
  window.Alpine = { data: (name, make) => { part = make.call({}); } };
  loadKit('csv', { window });
  runLib(window, 'lib/kits/map-ui.js', 'lib/alpineComponents/map-themes.js');
  // What the Map gives a tab (map.js), as this one asks for it.
  return Object.assign(part, { hub: () => 'me/tools', peek: (p) => p, noteOf(e) { throw e; }, hubGh: () => new window.GH(), tapJob: (what, read) => read(),
    async readOnce(into, stem, what, read) { this[into] = await read(new window.GH()); } });
}

test('the Map reads the tables and keeps similar wording off the shingle dial', async () => {
  const more = { 'x/a.md': '\u{1F600} One.\n\nThe paraphrase. Two.', 'x/b.md': 'The paraphrase.' };
  const part = themesPart(more);
  await part.tabReads();
  assert.ok(part.themeGraph.edges.length, 'the shingle table loads with the tab');
  assert.equal(part.overlap.rows.length, rows.length, 'and so does similar wording, since they share its list');
  const pairs = (dial) => { part.themeTh = dial; return part.overlapPairs.map(p => p.key); };
  assert.ok(pairs(1).length, 'the Themes tab derives its similar-wording pairs');
  assert.deepEqual(pairs(9999), pairs(1), 'the shingle threshold must not apply to the embedding measure');

  // A card cuts a passage by UTF-16 offset, as the check above does.
  const cut = 'The paraphrase.', cuts = Object.values(more).map(t => [t.indexOf(cut), t.indexOf(cut) + cut.length]);
  part.themeGraph.edges = [];
  part.overlap = { docs: Object.fromEntries(Object.entries(more).map(([f, t]) => [f, { sha: h12(t) }])),
    rows: [{ source: 'x/a.md', target: 'x/b.md', cosine: 0.8, words: 30, target_words: 30, line: 1, target_line: 1,
      start: cuts[0][0], end: cuts[0][1], target_start: cuts[1][0], target_end: cuts[1][1] }] };
  const box = document.createElement('div');
  box.innerHTML = part.themeCard(part.themeRows[0]);
  await part.themeFill(box);
  assert.deepEqual([...box.querySelectorAll('[data-theme-cut]')].map(n => n.textContent), [cut, cut]);
});

test('a passage three files carry says its words once, or pair by pair where they differ', () => {
  const part = themesPart({}), files = ['x/a.md', 'x/b.md', 'x/c.md'];
  const said = (in_, ...words) => {
    const pairs = [[0, 1], [0, 2], [1, 2]].slice(0, words.length).map(([a, b], i) => ({ a: files[a], b: files[b], words: words[i], about: words[i] === 40 }));
    const box = document.createElement('div');
    box.innerHTML = part.themeCarried({ files }, { files: files.slice(0, in_), pairs });
    return box.textContent;
  };
  assert.equal(said(2, 30), '30 words', 'the files of a two-file row need no naming');
  assert.equal(said(3, 30, 30, 30), '12330 words');
  assert.equal(said(3, 30, 40, 12), '1230 words13~40 words2312 words');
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
// arithmetic in numpy, which test.yml installs.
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
    const a = 'red red red blue blue blue blue 🌿\n\ngreen\n';
    put('a.md', a);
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
    assert.equal(a.slice(got[1].start, got[1].end), 'green', 'offsets count as a JavaScript string does');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('the two tables are written together, with their columns even when nothing matched', () => {
  const [docsOut, matches, kept] = py('python/doc-overlap.py', `
import pathlib, tempfile
at = pathlib.Path(tempfile.mkdtemp())
m.write(at, [], [])
got = [(at / f).read_text() for f in ('docs.csv', 'matches.csv')]
try: m.write(at, [dict(path='a', sha='b', prose_words=1, passages=1, shingles=1)], [dict(wrong='column')])
except ValueError: pass
got + [(at / 'docs.csv').read_text() == got[0]]`);
  assert.equal(docsOut.trim(), Object.keys(docs[0]).join(','));
  assert.equal(matches.trim(), Object.keys(rows[0]).join(','));
  assert.equal(kept, true, 'a run that failed on the second table replaced the first');
});

test('a gold set refuses words the reader did not see, and an id another seed holds', () => {
  const [edited, twice, merged] = py('python/doc-overlap-gold.py', `
import csv, pathlib, tempfile, types
at = pathlib.Path(tempfile.mkdtemp())
m.ROOT, m.GOLD, m.PASSAGES = at, at / 'gold', at / 'gold/passages.jsonl'
(at / 'run').mkdir()
def go(text, seed='1'):
    m.cut.__defaults__[-1].clear()
    (at / 'a.md').write_text(text)
    row = dict(id='g000', seed=seed, a_path='a.md', a_start=0, a_end=4, b_path='a.md', b_start=5, b_end=9)
    with (at / 'run/sample.csv').open('w', newline='') as f:
        w = csv.DictWriter(f, list(row)); w.writeheader(); w.writerow(row)
    (at / 'run/batch-0.jsonl').write_text(json.dumps(dict(id='g000', a_text='Shut', b_text='lids')))
    (at / 'run/reader-0.jsonl').write_text(json.dumps(dict(id='g000', relation='same', confidence='high', rationale='r', reading='no', consolidate='no')))
    try: m.merge(types.SimpleNamespace(run=str(at / 'run')))
    except SystemExit as e: return str(e)
    return (at / 'gold/gold.csv').read_text()
edited = go('New Shut lids')
none = (at / 'gold').exists()
first = go('Shut lids')
[[edited, none], [go('Shut lids', '2'), (at / 'gold/gold.csv').read_text() == first], first]`);
  assert.match(edited[0], /g000: a\.md changed since the sample was drawn/);
  assert.equal(edited[1], false);
  assert.match(twice[0], /belong to another seed.*g000.*--prefix/);
  assert.equal(twice[1], true);
  assert.match(merged, /^g000,1,/m);
});
