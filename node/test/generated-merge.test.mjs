// Two branches that edit different parts of one source file merge on GitHub,
// generated files included.
//
// GitHub merges line by line and runs no merge driver, and a pull request in
// conflict gets no checks. So a generated file must keep the lines of the
// source it holds, and must not hold a number that most edits change. Each
// test edits one source file twice, far apart, generates from each edit, and
// merges the results as GitHub does.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { parse } from 'acorn';
import { repoRoot } from '../repo-root.mjs';
import { loadKit } from '../build/kit-shim.mjs';
import { bundleText, bundleEntries, stripComments } from '../build/bundle-text.mjs';
import { about, keepCount, keepCounts, QUARTER } from '../build/counts.mjs';
import { parseCsv, writeCsv } from '../build/registries-load.mjs';

const { buildKit } = loadKit(repoRoot, 'lib/build.js');
const read = (f) => readFileSync(path.join(repoRoot, f), 'utf8');

function box(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'generated-merge-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// The three-way text merge, as { text, conflicts }.
function merge(dir, base, left, right) {
  const files = [left, base, right].map((text, i) => { const f = path.join(dir, 'side' + i); writeFileSync(f, text); return f; });
  const r = spawnSync('git', ['merge-file', '-p', ...files], { encoding: 'utf8', maxBuffer: 1 << 28 });
  assert.ok(r.status >= 0 && r.status < 128, r.stderr);
  return { text: r.stdout, conflicts: r.status };
}

// The text of each cached file, as the page that imports the build gets it.
function cacheOf(built) {
  const at = parse(built, { ecmaVersion: 'latest', sourceType: 'module' }).body
    .flatMap(n => n.declarations || []).find(d => d.id.name === '__CACHE').init;
  return vm.runInNewContext('(' + built.slice(at.start, at.end) + ')');
}
const emit = (cache) => buildKit.emit({ ghApiSrc: 'export default class GH {}\n', cache, repo: 'o/r', defaultRef: 'main', bare: true });

// ── The bundles ─────────────────────────────────────────────────────────────

test('two edits far apart in one lib file merge cleanly in a bundle, into the build of the merged file', (t) => {
  const file = 'lib/alpineComponents/stage.js', src = read(file).split('\n');
  const edit = (...at) => src.map((l, i) => (at.includes(i) ? `${l}\nwindow.__edit${i} = \`line \${${i}} \\\\ \`;\n// and why` : l)).join('\n');
  // Two blank lines of the source's top level, a quarter and three quarters down.
  const blank = src.map((l, i) => [l, i]).filter(([l]) => l === '').map(([, i]) => i);
  const [a, b] = [blank[Math.floor(blank.length / 4)], blank[Math.floor(blank.length * 3 / 4)]];
  const build = (text) => emit({ 'lib/a.js': 'let a;\n', [file]: text, 'lib/z.js': 'let z;\n' });
  const merged = merge(box(t), build(edit()), build(edit(a)), build(edit(b)));
  assert.equal(merged.conflicts, 0);
  assert.equal(merged.text, build(edit(a, b)));
});

test('two branches that each add lines to one long comment merge in the bundle as in the file', (t) => {
  const said = (n) => `// line ${n} of a comment that opens a file and says what it is for`;
  const src = (extra) => Array.from({ length: 60 }, (_, n) => [said(n), ...(extra[n] || [])]).flat().join('\n') + '\nlet a = 1;\n';
  const build = (extra) => emit({ 'lib/a.js': stripComments(src(extra)) });
  const left = { 8: ['// added by one branch', '// in two lines'] }, right = { 47: ['// added by the other'] };
  const merged = merge(box(t), build({}), build(left), build(right));
  assert.equal(merged.conflicts, 0);
  assert.equal(merged.text, build({ ...left, ...right }));
});

test('a bundled text is the file\'s, whatever characters it holds', () => {
  const cache = {
    'lib/marks.js': 'const s = `a ${b} \\` $ $$ ${`c`}`;\nconst re = /\\\\\\/$/;\n',
    'lib/odd.js': 'a\r\nb\rc\0\x01\x1b\x7f \u2028\u2029 \u{1f600} \ud83d',
    'lib/ends.js': 'ends in a dollar $', 'lib/brace.js': '{starts with a brace', 'lib/empty.js': '',
  };
  assert.deepEqual({ ...cacheOf(emit(cache)) }, cache);
});

test('the committed bundles hold each file\'s text on lines of its own', () => {
  for (const f of ['dist/app.js', 'dist/web-tools.js', 'dist/budget-lens.js', 'dist/dictate.js']) {
    const built = read(f), cache = cacheOf(built), entries = bundleEntries(built);
    for (const [file, text] of Object.entries(cache))
      assert.ok(text === bundleText(path.join(repoRoot, file)) || stripComments(text, file) === stripComments(read(file), file), `${f}: ${file} is not the file's text`);
    // node/build/code-map.mjs measures each file by its entry.
    assert.deepEqual(entries.map(e => e.path), Object.keys(cache), f);
    for (const { path: file, entry } of entries) assert.equal(entry.split('\n').length, cache[file].split('\n').length + 1, `${f}: ${file}`);
  }
});

test('the app bundle\'s heading states no number of files, which every added file would change', () => {
  assert.doesNotMatch(read('dist/app.js').split('\n\n')[0], /\d/);
});

// ── The comments payload ────────────────────────────────────────────────────

test('two edits far apart in one file merge cleanly in the comments payload', (t) => {
  const dir = box(t), say = (n) => `// Comment ${n} says why the code below it is there, in a dozen words or more, as they do.`;
  const code = (extra = {}) => Array.from({ length: 12 }, (_, n) => [extra[n] || say(n), `const c${n} = ${n};`, ...(extra['code' + n] || []), '']).flat().join('\n');
  // Each side adds lines, which moves every comment below them. Comments 7 and
  // 8 are neighbours, one rewritten on each side, and both sides edit the long
  // comment 5, one near its top and one near its end.
  const long = (...edits) => Array.from({ length: 9 }, (_, n) => say('5, line ' + n) + (edits.includes(n) ? ' Edited.' : '')).join('\n');
  const sides = [{ 5: long() }, { 2: say('2, now longer, on two lines') + '\n' + say('2b'), code4: ['let left = 1;', 'left++;'], 5: long(1), 7: say('7, rewritten') },
    { 5: long(7), 8: say('8, rewritten'), code8: ['let right = 1;'], 10: say('10, rewritten') }];
  const program = `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location('comments', 'python/comment-blocks.py')
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
out = []
for src in json.load(sys.stdin):
    rows = [[kind, text, [], []] for _, kind, text in m.blocks_of('lib/x.js', src)]
    out.append(m.render([['lib/x.js', rows]]))
print(json.dumps(out))
`;
  const r = spawnSync('python3', ['-X', 'utf8', '-c', program], { cwd: repoRoot, encoding: 'utf8',
    input: JSON.stringify([...sides, { ...sides[1], ...sides[2], 5: long(1, 7) }].map(code)) });
  assert.equal(r.status, 0, r.stderr || r.error?.message);
  const [base, left, right, both] = JSON.parse(r.stdout);
  assert.equal(JSON.parse(base).files[0][1].length, 12);
  const merged = merge(dir, base, left, right);
  assert.equal(merged.conflicts, 0);
  assert.equal(merged.text, both);
});

test('the committed comments payload has each line of a comment on a line, a blank line between blocks, and no line number', () => {
  const text = read('data/comments/web-tools.json'), { files } = JSON.parse(text);
  let lines = 3;
  for (const [file, rows] of files) {
    lines += 2 + rows.length - 1;
    for (const [kind, said, ...rest] of rows) {
      assert.ok(typeof kind === 'string' && rest.length === 2 && rest.every(Array.isArray), file);
      for (const l of [].concat(said)) assert.ok(typeof l === 'string' && !l.includes('\n'), file);
      lines += Array.isArray(said) ? said.length + 2 : 1;
    }
  }
  assert.equal(text.split('\n').length, lines);
});

// ── Counts ──────────────────────────────────────────────────────────────────

test('a stored count is rounded, and stays until the true one is more than a tenth away', () => {
  assert.deepEqual([0, 7, 42, 99, 104, 5251, 728459].map(about), [0, 7, 42, 99, 100, 5300, 730000]);
  assert.equal(keepCount(undefined, 5251), 5300);
  assert.equal(keepCount('', 5251), 5300);
  assert.equal(keepCount('5300', 5800), 5300);
  assert.equal(keepCount('5300', 5900), 5900);
  assert.equal(keepCount('5300', 4800), 4800);
  assert.equal(keepCount('5251', 5251), 5300, 'an exact count is replaced');
  assert.equal(keepCount('0', 1), 1, 'none is never kept for some');
  assert.equal(keepCount('1', 0), 0, 'nor some for none');
  assert.deepEqual([keepCount('5300', 6200, QUARTER), keepCount('5300', 7200, QUARTER)], [5300, 7200], 'a check allows a quarter');
});

test('python/csv-census.py stores a count as node/build/counts.mjs does', () => {
  const cases = [];
  for (const n of [0, 1, 9, 10, 11, 95, 99, 100, 101, 105, 115, 995, 999, 1005, 5251, 5850, 728459, 12345678])
    for (const s of [null, 0, 1, 10, 11, 100, 105, 110, 1000, 5300, 5251, 730000, 12000000]) cases.push([s, n]);
  const program = `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location('census', 'python/csv-census.py')
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
print(json.dumps([[m.keep_count(s, n), m.keep_count(s, n, m.QUARTER)] for s, n in json.load(sys.stdin)]))
`;
  const r = spawnSync('python3', ['-X', 'utf8', '-c', program], { cwd: repoRoot, encoding: 'utf8', input: JSON.stringify(cases) });
  assert.equal(r.status, 0, r.stderr || r.error?.message);
  assert.deepEqual(JSON.parse(r.stdout), cases.map(([s, n]) => [keepCount(s, n), keepCount(s, n, QUARTER)]));
});

test('two edits to one file leave a registry\'s row as it was, and two rows that do move merge', (t) => {
  const cols = ['path', 'lines', 'tested'], stamp = (stored, sizes) => writeCsv(keepCounts(
    sizes.map(([p, lines]) => ({ path: p, lines, tested: 'yes' })), parseCsv(stored), ['lines']), cols);
  const base = stamp('', [['a.js', 3214], ['b.js', 640], ['c.js', 90], ['d.js', 1210]]);
  assert.equal(stamp(base, [['a.js', 3260], ['b.js', 640], ['c.js', 90], ['d.js', 1210]]), base);
  const left = stamp(base, [['a.js', 4000], ['b.js', 640], ['c.js', 90], ['d.js', 1230]]);
  const right = stamp(base, [['a.js', 3190], ['b.js', 640], ['c.js', 90], ['d.js', 2000]]);
  const merged = merge(box(t), base, left, right);
  assert.equal(merged.conflicts, 0);
  assert.equal(stamp(merged.text, [['a.js', 3976], ['b.js', 640], ['c.js', 90], ['d.js', 2020]]), merged.text, 'a run after the merge changes nothing');
});

test('no committed file holds an exact count of something most commits change', () => {
  const COUNTS = {
    'data/csv-census.csv': ['rows', 'bytes'], 'docs/docs.csv': ['words'], 'docs/kits.csv': ['lines'],
    'docs/components.csv': ['lines', 'loads'], 'docs/harness.csv': ['lines'],
  };
  const exact = [];
  const hold = (file, name, n) => { if (about(Number(n)) !== Number(n)) exact.push(`${file} ${name}: ${n}`); };
  for (const [file, cols] of Object.entries(COUNTS)) for (const r of parseCsv(read(file))) for (const c of cols) hold(file, `${r.path} ${c}`, r[c]);
  for (const f of JSON.parse(read('data/code-map/web-tools.json')).files) {
    for (const k of ['lines', 'bytes', 'tests']) hold('code map', `${f.path} ${k}`, f[k]);
    for (const [b, s] of Object.entries(f.bundle || {})) for (const k of ['raw', 'gz']) hold('code map', `${f.path} ${b} ${k}`, s[k]);
  }
  assert.deepEqual(exact, [], 'store it through node/build/counts.mjs');
});
