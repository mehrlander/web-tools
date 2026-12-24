// docs/doc-versions.csv: a whole version number for each document sessions
// work under, raised by one when a commit changes its words. doc-hold.py apply
// writes the row for approved wording and node/build/doc-versions.mjs, a commit
// rule, for any other change, so the number and the words are in one commit.
//
// WHAT THE HISTORY CHECK SEES. It is the guard for a commit made without the
// hook. It reads the newest COMMITS here that change a listed document. Where
// the document's words changed and it already had a row, the commit must add
// one. A merge is read too, for a document that differs from every parent's:
// two branches can each write the same row for different words, and git joins
// them into one. A miss cannot be amended once pushed, so a later commit that
// adds a row and leaves the words alone makes up for one.
//
// WHAT IT CANNOT SEE. A commit from before the hook raised versions (its parent
// has no such rule) is held only where a Doc-change-approved trailer names the
// document. A commit whose parent is absent is not read, so nothing in a
// depth-one checkout: there it skips and says so, and the edit-policy job in
// .github/workflows/test.yml, which has the history, runs this file with
// DOC_VERSIONS_HISTORY=required.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';
import { indexed, started, update } from '../build/doc-versions.mjs';
import { versions } from '../build/vendor-docs.mjs';
import { readRules } from '../build/commit-rules.mjs';

const FILE = 'docs/doc-versions.csv', COMMITS = 100;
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

// The changes to listed documents that added no row, as { seen, missed }; seen
// is false where no commit here has a parent to compare with.
function landings(dir) {
  const show = (ref, p) => { try { return git(dir, 'show', `${ref}:${p}`); } catch { return ''; } };
  const last = (ref) => new Map(parseCsv(show(ref, FILE)).map((r) => [r.document, +r.version]));
  const words = (ref, p) => show(ref, p).split(/\s+/).filter(Boolean).join(' ');
  const ruled = (ref) => parseCsv(show(ref, 'docs/commit-rules.csv')).some((r) => r.rule === 'doc-versions' && /\.md(;|$)/.test(r.sources));
  // Each commit with the listed files it changes: for a merge (-c), those that
  // differ from every parent's. A commit at a shallow clone's edge has no parent.
  const log = (...a) => git(dir, 'log', '--full-history', '--no-renames', '-c', '--name-only', '--format=%x1e%H%x1f%P%x1f%B%x1f', ...a)
    .split('\x1e').slice(1).map((x) => x.split('\x1f')).map(([c, p, msg, files]) => ({ c, parents: p.split(' ').filter(Boolean), msg, files: files.split('\n').filter(Boolean) }))
    .filter((x) => x.parents.length);
  // What a commit did to each document listed before it.
  const changes = ({ c, parents, files }) => {
    // Fetches a partial clone's missing files at once, not one per read.
    for (const p of parents) git(dir, 'diff', '--stat', p, c, '--', FILE, ...files);
    const was = parents.map(last), now = last(c);
    return [...now].filter(([d]) => was.some((w) => w.has(d))).map(([d, v]) => ({ d,
      up: v - Math.max(...was.map((w) => w.get(d) || 0)), moved: files.includes(d) && parents.every((p) => words(p, d) !== words(c, d)) }));
  };
  const listed = [...last('HEAD').keys()], missed = [], owed = new Map();
  for (const x of listed.length ? log(`-${COMMITS}`, '--', ...listed) : []) {
    if (!x.files.length) continue;
    const lack = changes(x).filter((y) => y.moved && y.up < 1);
    if (!lack.length) continue;
    const named = [...x.msg.matchAll(/^Doc-change-approved:.*->(.+)$/gm)].flatMap((m) => m[1].split(/[;,]/)).map((d) => d.trim());
    const all = x.parents.some(ruled);
    for (const { d } of lack) if (all || named.includes(d)) missed.push({ c: x.c, d });
  }
  if (missed.length) for (const x of log('--no-merges', '--', FILE))
    for (const { d, up, moved } of changes({ ...x, files: listed })) if (up > 0 && !moved) owed.set(d, (owed.get(d) || 0) + up);
  return { seen: log('-1').length > 0,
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

test('every change to a listed document\'s words in this checkout\'s history adds a version row', (t) => {
  const { seen, missed } = landings(repoRoot);
  const whole = git(repoRoot, 'rev-parse', '--is-shallow-repository').trim() === 'false';
  if (process.env.DOC_VERSIONS_HISTORY === 'required') assert.ok(whole && seen, 'this run must see the history, and the checkout is shallow');
  if (!seen) return t.skip('no commit here has its parent, so no change could be read; the edit-policy job reads them');
  if (!whole) t.diagnostic('a shallow checkout: only the changes in it were read');
  assert.deepEqual(missed, [], `add the row to ${FILE} in a commit of its own; where the commit is a merge, merge main into the branch locally`);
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
// The sandbox with the commit rule running before each commit and merge, as
// .githooks runs it: the rows are written, and the file is staged.
const RULE = { 'docs/commit-rules.csv': 'order,rule,sources\n1,doc-versions,docs/*.md\n', 'docs/portable.csv': 'kind,path\ndoc,docs/a.md\ndoc,docs/b.md\n' };
function hooked(holds) {
  const s = sandbox(holds), hook = join(s.repo, '.git/hooks/pre-commit');
  s.commit('the rule', RULE);
  mkdirSync(dirname(hook), { recursive: true });
  const body = `#!/bin/sh\nnode --input-type=module -e "import { update } from '${pathToFileURL(join(repoRoot, 'node/build/doc-versions.mjs'))}'; update(process.cwd(), '2026-12-25')" && git add ${FILE}\n`;
  writeFileSync(hook, body, { mode: 0o755 });
  writeFileSync(hook.replace('pre-commit', 'pre-merge-commit'), readFileSync(join(repoRoot, '.githooks/pre-merge-commit')), { mode: 0o755 });
  const put = (d, text) => writeFileSync(join(s.repo, `docs/${d}.md`), text);
  const head = () => git(s.repo, 'show', `HEAD:${FILE}`).trim().split('\n').slice(1).filter((l) => !/,1,/.test(l)).map((l) => l.replace(/\d{4}-\d\d-\d\d,/, ''));
  const clean = () => { assert.deepEqual(landings(s.repo).missed, []); assert.deepEqual(update(s.repo), [], 'a refresh on a clean tree adds nothing'); assert.equal(git(s.repo, 'status', '--porcelain'), ''); };
  return { ...s, put, head, clean, git: (...a) => git(s.repo, ...a) };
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

test('the commit hook raises a document whose words changed, once, and never twice beside apply', () => {
  const s = hooked({ one: ['a', 'Alpha'] });
  try {
    s.commit('reflow', { 'docs/a.md': '# A\n\nAlpha one\nhere.\n\n\nBeta one here.\n' }); assert.deepEqual(s.head(), []);
    s.git('checkout', '-q', 'HEAD~1', '--', 'docs/a.md'); s.commit('back');
    s.apply('one'); s.commit(SAID('a')); assert.deepEqual(s.head(), ['docs/a.md,2,one']);
    s.commit('by hand', { 'docs/a.md': '# A\n\nAlpha three.\n', 'docs/b.md': '# B\n\nGamma three.\n', 'docs/c.md': '# C\n\nNot listed.\n' });
    assert.deepEqual(s.head(), ['docs/a.md,2,one', 'docs/a.md,3,', 'docs/b.md,2,']);
    s.commit('again', { 'docs/b.md': '# B\n\nGamma four.\n' });
    assert.deepEqual(s.head().at(-1), 'docs/b.md,3,', 'two commits on one branch are two versions');
    s.clean();
    s.git('commit', '-q', '--amend', '-m', 'the message alone'); assert.deepEqual(s.head().at(-1), 'docs/b.md,3,');
    writeFileSync(join(s.repo, 'docs/c.md'), 'Other.\n'); s.git('add', '-A'); s.git('commit', '-q', '--amend', '--no-edit'); assert.deepEqual(s.head().at(-1), 'docs/b.md,3,');
    s.put('b', '# B\n\nGamma five.\n'); s.git('commit', '-qa', '--amend', '--no-edit');
    assert.deepEqual(s.head().at(-1), 'docs/b.md,4,', 'an amendment that changes the words raises it again');
    s.clean();
    // git revert runs no pre-commit hook, and takes the rows back with the words.
    s.git('revert', '--no-edit', 'HEAD'); assert.match(landings(s.repo).missed.join(), /docs\/b\.md$/);
    s.git('checkout', '-q', 'HEAD~1', '--', FILE); writeFileSync(join(s.repo, FILE), readFileSync(join(s.repo, FILE), 'utf8') + 'docs/b.md,5,2026-12-26,\n'); s.commit('the row');
    assert.equal(s.head().at(-1), 'docs/b.md,5,');
    s.clean();
  } finally { s.done(); }
});

test('a partial commit raises what is staged, and a row waiting for another document does not land early', () => {
  const s = hooked({ one: ['a', 'Alpha'], two: ['b', 'Gamma'] });
  try {
    s.put('a', '# A\n\nStaged.\n'); s.git('add', 'docs/a.md'); s.put('a', '# A\n\nStaged, then more.\n'); s.put('b', '# B\n\nUnstaged.\n');
    s.git('commit', '-qm', 'a alone'); assert.deepEqual(s.head(), ['docs/a.md,2,']);
    s.git('commit', '-qm', 'by path', '--', 'docs/b.md'); assert.deepEqual(s.head(), ['docs/a.md,2,', 'docs/b.md,2,']);
    s.git('commit', '-qam', 'the rest'); assert.deepEqual(s.head(), ['docs/a.md,2,', 'docs/a.md,3,', 'docs/b.md,2,']);
    s.clean();
  } finally { s.done(); }
  const t = hooked({ one: ['a', 'Alpha'], two: ['b', 'Gamma'] });
  try {
    t.apply('one'); t.apply('two'); t.git('add', 'docs/b.md'); t.git('commit', '-qm', SAID('b')); assert.deepEqual(t.head(), ['docs/b.md,2,two']);
    t.apply('one'); t.git('commit', '-qam', SAID('a')); assert.deepEqual(t.head(), ['docs/a.md,2,one', 'docs/b.md,2,two']);
    t.clean();
    t.git('commit', '--no-verify', '-qam', 'nothing', '--allow-empty');
    t.put('a', '# A\n\nNo hook.\n'); t.git('commit', '--no-verify', '-qam', 'no hook');
    assert.equal(landings(t.repo).missed.length, 1, 'found with no trailer, since the rule was in force');
    writeFileSync(join(t.repo, FILE), readFileSync(join(t.repo, FILE), 'utf8').replace('one\n', 'one\ndocs/a.md,3,2026-12-26,\n'));
    t.git('commit', '-qam', 'the missing row'); assert.deepEqual(t.head(), ['docs/a.md,2,one', 'docs/a.md,3,', 'docs/b.md,2,two'], 'the hook keeps a row that makes up for a miss');
    t.clean();
  } finally { t.done(); }
});

test('a merge adds nothing for words a side already raised, and raises words neither side had', () => {
  const s = hooked();
  const branch = (name, files) => { s.git('checkout', '-q', '-b', name, 'main'); s.commit(name, files); s.git('checkout', '-q', 'main'); };
  const A = (x, y) => `# A\n\nAlpha ${x} here.\n\nBeta ${y} here.\n`;
  try {
    branch('other', { 'docs/b.md': '# B\n\nGamma two.\n' }); branch('beta', { 'docs/a.md': A('one', 'two') }); branch('server', { 'docs/a.md': A('one', 'three') });
    s.commit('alpha', { 'docs/a.md': A('two', 'one') });
    s.git('merge', '-q', '--no-edit', 'other'); assert.deepEqual(s.head(), ['docs/a.md,2,', 'docs/b.md,2,']); s.clean();
    // A side whose change has no row, made before the rule, is not raised by a merge.
    s.git('checkout', '-q', '-b', 'old', 'main'); s.put('b', '# B\n\nGamma old.\n'); s.git('commit', '--no-verify', '-qam', 'old'); s.git('checkout', '-q', '-b', 'work', 'main'); s.commit('work', { 'docs/c.md': 'C.\n' });
    s.git('merge', '-q', '--no-edit', 'old'); assert.deepEqual(s.head(), ['docs/a.md,2,', 'docs/b.md,2,']); s.git('checkout', '-q', 'main');
    // Both wrote version 2 of a.md on one day, so git joins the two rows.
    s.git('branch', 'before'); assert.throws(() => s.git('merge', '-q', '--no-edit', 'beta'), /merge --continue/); s.git('-c', 'core.editor=true', 'merge', '--continue');
    assert.deepEqual(s.head(), ['docs/a.md,2,', 'docs/a.md,3,', 'docs/b.md,2,']); s.clean();
    s.git('checkout', '-q', 'before'); s.git('merge', '-q', '--no-edit', '--no-verify', 'server');
    assert.match(landings(s.repo).missed.join(), /docs\/a\.md$/, 'as GitHub merges, with no hook, one number for two texts is found');
  } finally { s.done(); }
});

test('the rule runs for every listed document, none is generated, and the plugin copy merges where the registry does', () => {
  const docs = indexed(), rule = readRules(repoRoot).find((r) => r.rule === 'doc-versions');
  const seen = new Set(git(repoRoot, 'ls-files', '--', ...rule.sources).split('\n'));
  assert.deepEqual(docs.filter((d) => !seen.has(d)), [], 'docs/commit-rules.csv, rule doc-versions: a source must match each');
  assert.doesNotMatch(git(repoRoot, 'check-attr', 'edit', '--', ...docs), /regenerated|tool-written/, 'a document a tool rewrites would rise with no one changing its wording');
  const row = (document, version) => ({ document, version, date: 'D', propositions: 'x' });
  assert.equal(versions([row('docs/APP.md', '1'), row('docs/CONVERSATION.md', '1'), row('docs/CONVERSATION.md', '2'), row('skills/default/SKILL.md', '1')]),
    'document,version\ndocs/CONVERSATION.md,1\ndocs/CONVERSATION.md,2\nskills/default/SKILL.md,1\n');
  const s = sandbox();
  try {
    const copy = (c, q) => ({ 'copy.csv': versions([...'12'.slice(0, c)].map((v) => row('docs/CONVERSATION.md', v)).concat([...'12'.slice(0, q)].map((v) => row('docs/QUALIFIED-WRITING.md', v)))) });
    s.commit('base', copy(1, 1)); git(s.repo, 'checkout', '-q', '-b', 'side'); s.commit('side', copy(1, 2));
    git(s.repo, 'checkout', '-q', 'main'); s.commit('main', copy(2, 1)); git(s.repo, 'merge', '-q', '--no-edit', 'side');
    assert.equal(readFileSync(join(s.repo, 'copy.csv'), 'utf8'), copy(2, 2)['copy.csv']);
  } finally { s.done(); }
});
