// Two branches that edit different parts of one source file merge on GitHub,
// generated files included.
//
// GitHub merges line by line and runs no merge driver, and a pull request in
// conflict gets no checks. So a generated file a branch commits must keep the
// lines of the source it holds, and a registry a branch adds rows to must not
// hold a number that most edits change. The files that count or index the whole
// tree are written on main only (docs/commit-rules.csv) and are not held here.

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
import { about, keepCount } from '../build/counts.mjs';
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
  // The app's second file is its texts alone, as the module's default.
  const { body } = parse(built, { ecmaVersion: 'latest', sourceType: 'module' }), second = body[0].type === 'ExportDefaultDeclaration';
  const at = second ? body[0].declaration : body.flatMap(n => n.declarations || []).find(d => d.id.name === '__CACHE').init;
  return vm.runInNewContext('(' + built.slice(at.start, at.end) + ')');
}
const emit = (cache) => buildKit.emit({ ghApiSrc: 'export default class GH {}\n// Auto-bootstrap when loaded\n', cache, repo: 'o/r', defaultRef: 'main', bare: true });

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
  for (const f of ['dist/app.js', 'dist/app-later.js', 'dist/web-tools.js', 'dist/web-tools-later.js', 'dist/budget-lens.js', 'dist/dictate.js']) {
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
});

test('python/csv-census.py stores a count as node/build/counts.mjs does', () => {
  const cases = [];
  for (const n of [0, 1, 9, 10, 11, 95, 99, 100, 101, 105, 115, 995, 999, 1005, 5251, 5850, 728459, 12345678])
    for (const s of [null, 0, 1, 10, 11, 100, 105, 110, 1000, 5300, 5251, 730000, 12000000]) cases.push([s, n]);
  const program = `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location('census', 'python/csv-census.py')
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
print(json.dumps([m.keep_count(s, n) for s, n in json.load(sys.stdin)]))
`;
  const r = spawnSync('python3', ['-X', 'utf8', '-c', program], { cwd: repoRoot, encoding: 'utf8', input: JSON.stringify(cases) });
  assert.equal(r.status, 0, r.stderr || r.error?.message);
  assert.deepEqual(JSON.parse(r.stdout), cases.map(([s, n]) => keepCount(s, n)));
});

test('main\'s new counts merge with a row a branch adds, and two edits to one file leave its row as it was', (t) => {
  const cols = ['path', 'role', 'lines'], text = (rows) => writeCsv(rows.map(([p, role, lines]) => ({ path: p, role, lines })), cols);
  const stamp = (stored, sizes) => writeCsv(parseCsv(stored).map(r => ({ ...r, lines: keepCount(r.lines, sizes[r.path]) })), cols);
  const base = text([['a.js', 'one', 3200], ['b.js', 'two', 640], ['c.js', 'three', 90], ['d.js', 'four', 1200]]);
  const main = stamp(base, { 'a.js': 3260, 'b.js': 650, 'c.js': 91, 'd.js': 2000 });
  assert.equal(main, base.replace('1200', '2000'));
  const merged = merge(box(t), base, main, text([['a.js', 'one', 3200], ['ab.js', 'new', ''], ['b.js', 'two', 640], ['c.js', 'three', 90], ['d.js', 'four', 1200]]));
  assert.equal(merged.conflicts, 0);
  assert.equal(stamp(merged.text, { 'a.js': 3260, 'ab.js': 40, 'b.js': 650, 'c.js': 91, 'd.js': 2000 }).split('\n')[2], 'ab.js,new,40', 'main fills in the new row');
});

test('a registry a branch adds rows to holds no exact count', () => {
  const COUNTS = { 'docs/docs.csv': 'words', 'docs/harness.csv': 'lines' };
  const exact = Object.entries(COUNTS).flatMap(([file, c]) => parseCsv(read(file))
    .filter(r => r[c] && about(Number(r[c])) !== Number(r[c])).map(r => `${file} ${r.path}: ${r[c]}`));
  assert.deepEqual(exact, [], 'store it through node/build/counts.mjs');
});
