// docs/doc-versions.csv: a whole version number for each document sessions
// work under, raised by one when approved wording lands. doc-hold.py apply
// writes the row, so the number and the wording are in one commit.
//
// WHAT THE HISTORY CHECK SEES. Among the commits this checkout has, it reads
// the newest LANDINGS that carry a Doc-change-approved trailer. For each
// indexed document a trailer names (`-> path`), where the commit changed its
// wording and the document already had a row, the commit must add a row. A
// miss cannot be amended once pushed, so a later commit that adds a row and
// leaves the wording alone makes up for one.
//
// WHAT IT CANNOT SEE. A commit whose parent is absent, so nothing in a
// depth-one checkout: there it skips and says so, and the edit-policy job in
// .github/workflows/test.yml, which has the history, runs this file with
// DOC_VERSIONS_HISTORY=required. Nor wording changed in a merge commit, under
// a trailer naming no path, under another trailer, or under none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';
import { indexed, started } from '../build/doc-versions.mjs';

const FILE = 'docs/doc-versions.csv', LANDINGS = 50;
const HOLD = join(repoRoot, 'skills/documentation/doc-hold.py');
const ENV = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_GLOBAL: '/dev/null' };
const git = (cwd, ...a) => execFileSync('git', ['-c', 'gc.auto=0', '-C', cwd, ...a], { env: ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 });
const table = (p) => parseCsv(readFileSync(join(repoRoot, p), 'utf8'));

// What is wrong with the rows, given the documents that must have some.
function faults(rows, indexed) {
  const runs = new Map(), out = [];
  for (const r of rows) runs.set(r.document, [...(runs.get(r.document) || []), r.version]);
  for (const d of indexed) if (!runs.has(d)) out.push(`${d} has no row. npm run doc-versions starts a new document at version 1; a renamed one keeps its rows, with the path in them changed`);
  for (const [d, vs] of runs) {
    if (!indexed.includes(d)) out.push(`${d} has rows, and docs/portable.csv does not index it. Remove them, or change the path in them if it was renamed`);
    if (vs.some((v, i) => v !== String(i + 1))) out.push(`${d} reads ${vs.join(', ')}, not 1 up by one. If two landings took one number, keep both rows and renumber the later`);
  }
  return out;
}

// The landings that added no row, as { seen, missed }; seen is false where no
// commit here has a parent to compare with.
function landings(dir) {
  const log = (...a) => git(dir, 'log', '--no-merges', '--format=%H%x1f%P%x1f%B%x1e', ...a).split('\x1e').map((x) => x.trim().split('\x1f')).filter((x) => x[1]);
  const show = (ref, p) => { try { return git(dir, 'show', `${ref}:${p}`); } catch { return ''; } };
  const last = (ref) => new Map(parseCsv(show(ref, FILE)).map((r) => [r.document, +r.version]));
  const words = (ref, p) => show(ref, p).split(/\s+/).filter(Boolean).join(' ');
  const missed = [], owed = new Map();
  const landed = log(`-${LANDINGS}`, '--grep=^Doc-change-approved:');
  for (const [c, , msg] of landed) {
    const named = [...msg.matchAll(/^Doc-change-approved:.*->(.+)$/gm)].flatMap((m) => m[1].split(/[;,]/)).map((x) => x.trim());
    if (!named.length) continue;
    // Fetches a partial clone's missing files at once, not one per read.
    git(dir, 'diff', '--stat', `${c}^`, c, '--', FILE, ...named);
    const was = last(`${c}^`), now = last(c);
    for (const d of new Set(named))
      if (was.has(d) && now.has(d) && now.get(d) <= was.get(d) && words(`${c}^`, d) !== words(c, d)) missed.push({ c, d });
  }
  if (missed.length) for (const [c] of log('--', FILE)) {
    const was = last(`${c}^`);
    for (const [d, v] of last(c)) if (was.has(d) && v > was.get(d) && words(`${c}^`, d) === words(c, d)) owed.set(d, (owed.get(d) || 0) + v - was.get(d));
  }
  return { seen: landed.length > 0 || log('-1').length > 0,
    missed: missed.reverse().filter(({ d }) => { const n = owed.get(d) || 0; owed.set(d, n - 1); return n < 1; }).map(({ c, d }) => `${c.slice(0, 10)} ${d}`) };
}

test('every document docs/portable.csv indexes has its versions, 1 up by one, and no other path does', () => {
  const rows = table(FILE);
  assert.deepEqual(faults(rows, indexed()), []);
  for (const r of rows) assert.match(r.date, /^\d{4}-\d\d-\d\d$/, `${r.document} ${r.version}`);
  const paths = new Set(table('docs/registries.csv').filter((r) => r.identity.startsWith('path')).map((r) => r.id));
  assert.deepEqual(table('docs/properties.csv').filter((p) => p.property === 'version' && paths.has(p.registry)), [],
    'a second registry of files states a version; read it from ' + FILE);
});

test('a newly indexed document starts at version 1, and no other row moves', () => {
  const rows = [['a', '1'], ['a', '2'], ['c', '1']].map(([document, version]) => ({ document, version, date: '2026-12-24', propositions: '' }));
  const out = started(rows, ['a', 'b', 'c', 'd'], '2026-12-25');
  assert.deepEqual(out.map((r) => r.document + r.version), ['a1', 'a2', 'b1', 'c1', 'd1']);
  assert.deepEqual(out.filter((r) => rows.includes(r)), rows);
  assert.deepEqual(faults(out, ['a', 'b', 'c', 'd']), []);
  assert.deepEqual(started(out, ['a', 'b', 'c', 'd'], '2026-12-26'), out);
});

test('the rows are refused where a number is taken twice or skipped, or a document is renamed, removed or new', () => {
  const rows = (...vs) => vs.map(([document, version]) => ({ document, version }));
  assert.deepEqual(faults(rows(['a', '1'], ['a', '2'], ['b', '1']), ['a', 'b']), []);
  assert.match(faults(rows(['a', '1'], ['a', '2'], ['a', '2']), ['a'])[0], /reads 1, 2, 2/);
  assert.match(faults(rows(['a', '1'], ['a', '3']), ['a'])[0], /reads 1, 3/);
  assert.match(faults(rows(['a', '1']), ['a', 'new'])[0], /new has no row/);
  assert.match(faults(rows(['a', '1'], ['gone', '1']), ['a'])[0], /gone has rows/);
});

test('every landing of approved wording in this checkout\'s history adds a version row', (t) => {
  const { seen, missed } = landings(repoRoot);
  const whole = git(repoRoot, 'rev-parse', '--is-shallow-repository').trim() === 'false';
  if (process.env.DOC_VERSIONS_HISTORY === 'required') assert.ok(whole && seen, 'this run must see the history, and the checkout is shallow');
  if (!seen) return t.skip('no commit here has its parent, so no landing could be read; the edit-policy job reads them');
  if (!whole) t.diagnostic('a shallow checkout: only the landings in it were read');
  assert.deepEqual(missed, [], `add the row to ${FILE} in a commit of its own`);
});

// A repository with version rows for two documents, and a store of holds.
function sandbox(holds = {}) {
  const box = mkdtempSync(join(tmpdir(), 'versions-'));
  const put = (root, files) => { for (const [p, body] of Object.entries(files)) { mkdirSync(join(root, dirname(p)), { recursive: true }); writeFileSync(join(root, p), body); } };
  const init = (name, files) => {
    const work = join(box, name), origin = work + '.git';
    git(box, 'init', '-q', '--bare', '-b', 'main', origin); git(box, 'clone', '-q', origin, work); git(work, 'checkout', '-q', '-b', 'main');
    put(work, files); git(work, 'add', '-A'); git(work, 'commit', '-qm', 'seed'); git(work, 'push', '-q', 'origin', 'main');
    return work;
  };
  const repo = init('widget', { 'docs/a.md': '# A\n\nAlpha one here.\n\nBeta one here.\n', 'docs/b.md': '# B\n\nGamma one here.\n', 'docs/c.md': '# C\n\nDelta one here.\n',
    [FILE]: 'document,version,date,propositions\ndocs/a.md,1,2026-12-24,\ndocs/b.md,1,2026-12-24,\n' });
  const store = init('store', { '.web-tools.json': '{"doc-releases":"doc-releases"}', ...Object.fromEntries(Object.entries(holds).map(([id, [doc, w]]) => [`doc-releases/${id}.json`,
    JSON.stringify({ schema: 'doc-release/1', id, status: 'held', file: `acme/widget:docs/${doc}.md`, base: 'main', summary: 'S', edits: [{ from: `${w} one here.`, to: `${w} two here.` }] })])) });
  const apply = (id, dir = repo) => {
    const r = spawnSync('python3', ['-B', HOLD, 'apply', id, '--owner-words', 'Yes.', '--said', 'chat', '--repo-dir', dir, '--store', join(store, 'doc-releases')], { cwd: dir, env: ENV, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  const rows = () => readFileSync(join(repo, FILE), 'utf8').trim().split('\n').slice(1).map((l) => l.replace(/\d{4}-\d\d-\d\d/, 'D'));
  const commit = (msg, files = {}) => { put(repo, files); git(repo, 'add', '-A'); git(repo, 'commit', '-qm', msg); return git(repo, 'rev-parse', '--short=10', 'HEAD').trim(); };
  return { box, repo, init, apply, rows, commit, done: () => rmSync(box, { recursive: true, force: true }) };
}
const SAID = (d) => `land\n\nDoc-change-approved: "Yes." -> docs/${d}.md`;

test('apply raises a document once per commit, and running it again adds nothing', () => {
  const s = sandbox({ one: ['a', 'Alpha'], two: ['a', 'Beta'], three: ['b', 'Gamma'], four: ['c', 'Delta'] });
  try {
    assert.match(s.apply('one'), /docs\/a\.md is now version 2\. Commit docs\/doc-versions\.csv with it\./);
    s.apply('one'); s.apply('two'); s.apply('three');
    assert.deepEqual(s.rows(), ['docs/a.md,1,D,', 'docs/a.md,2,D,one;two', 'docs/b.md,1,D,', 'docs/b.md,2,D,three']);
    const before = readFileSync(join(s.repo, FILE), 'utf8');
    assert.doesNotMatch(s.apply('four'), /version/, 'a document with no row gets none');
    s.commit(`${SAID('a')}\nDoc-change-approved: "Yes." -> docs/b.md`);
    assert.deepEqual(landings(s.repo), { seen: true, missed: [] });
    assert.doesNotMatch(s.apply('one'), /version/, 'landed already');
    assert.equal(readFileSync(join(s.repo, FILE), 'utf8'), before);
  } finally { s.done(); }
});

test('the next commit raises it again, and a repository without the file gets nothing written', () => {
  const s = sandbox({ one: ['a', 'Alpha'], two: ['a', 'Beta'] });
  try {
    s.apply('one'); s.commit(SAID('a')); s.apply('two'); s.commit(SAID('a'));
    assert.deepEqual(s.rows().slice(0, 3), ['docs/a.md,1,D,', 'docs/a.md,2,D,one', 'docs/a.md,3,D,two']);
    assert.deepEqual(landings(s.repo).missed, []);
    const other = s.init('other', { 'docs/a.md': 'Alpha one here.\n' });
    assert.doesNotMatch(s.apply('one', other), /version/);
    assert.equal(git(other, 'status', '--porcelain', '-uall').trim(), 'M docs/a.md');
  } finally { s.done(); }
});

test('a landing with no row is found and made up by a later row; reflows, counts and shallow clones raise no false alarm', () => {
  const s = sandbox();
  try {
    const row = (n) => ({ [FILE]: 'document,version,date,propositions\n' + Array.from({ length: n }, (_, i) => `docs/a.md,${i + 1},2026-12-24,\n`).join('') + 'docs/b.md,1,2026-12-24,\n' });
    s.commit(SAID('a'), { 'docs/a.md': '# A\n\nAlpha one\nhere. Beta one here.\n' });
    s.commit('counts', { 'docs/b.md': '# B\n\nGamma 7 here.\n' });
    s.commit(SAID('a'), { 'docs/b.md': '# B\n\nGamma 8 here.\n' });
    s.commit(SAID('c'), { 'docs/c.md': '# C\n\nNot indexed.\n' });
    assert.deepEqual(landings(s.repo).missed, []);
    const miss = s.commit(SAID('a'), { 'docs/a.md': 'Alpha, changed.\n' });
    assert.deepEqual(landings(s.repo).missed, [`${miss} docs/a.md`]);
    const clone = (depth) => { const d = join(s.box, 'depth' + depth); git(s.box, 'clone', '-q', '--depth', String(depth), 'file://' + s.repo, d); return d; };
    s.commit('later', { 'docs/c.md': 'C.\n' });
    assert.deepEqual(landings(clone(1)), { seen: false, missed: [] });
    assert.deepEqual(landings(clone(2)), { seen: true, missed: [] }, 'the landing is the boundary, not a change to compare');
    assert.deepEqual(landings(clone(3)).missed, [`${miss} docs/a.md`]);
    s.commit(SAID('a'), { 'docs/a.md': 'Alpha, changed again.\n', ...row(2) });
    assert.equal(landings(s.repo).missed.length, 1, 'a later landing\'s own row does not hide it');
    s.commit('the missing row', row(3));
    assert.deepEqual(landings(s.repo).missed, []);
  } finally { s.done(); }
});

test('two landings at once: other documents join, one hold landed twice is one row, and one number taken twice is a conflict', () => {
  const s = sandbox();
  try {
    const head = 'document,version,date,propositions\n', a = 'docs/a.md,1,2026-12-24,\n', b = 'docs/b.md,1,2026-12-24,\n';
    const merge = (ours, theirs) => {
      const f = ['base', 'ours', 'theirs'].map((n) => join(s.box, n));
      [a + b, ours, theirs].forEach((body, i) => writeFileSync(f[i], head + body));
      const r = spawnSync('node', [join(repoRoot, 'node/derived-csv-merge.mjs'), ...f, FILE], { encoding: 'utf8' });
      return r.status ? r.stderr : readFileSync(f[1], 'utf8').slice(head.length);
    };
    const a2 = (id) => `docs/a.md,2,2026-12-25,${id}\n`, b2 = 'docs/b.md,2,2026-12-25,9-1\n';
    assert.equal(merge(a + a2('7-1') + b, a + b + b2), a + a2('7-1') + b + b2);
    assert.equal(merge(a + a2('7-1') + b, a + a2('7-1') + b), a + a2('7-1') + b);
    assert.match(merge(a + a2('7-1') + b, a + a2('8-1') + b), /changed on both sides/);
    // Git alone, as GitHub merges and as a checkout without the driver does.
    git(s.repo, 'checkout', '-q', '-b', 'side'); s.commit('side', { [FILE]: head + a + a2('8-1') + b });
    git(s.repo, 'checkout', '-q', 'main'); s.commit('main', { [FILE]: head + a + a2('7-1') + b });
    assert.throws(() => git(s.repo, 'merge', '-q', 'side'), 'the second to merge stops, and does not take the number');
  } finally { s.done(); }
});
