// doc-copies.test.mjs — which copies of a documentation file are sanctioned
// (lib/kits/doc-copies.js): main's and the branch holding it for review.
// Every other branch carrying a different copy folds as unsanctioned, and a
// path that is not documentation keeps the scan's list untouched.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { loadKit, runLib } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { py } from './python.mjs';

const window = loadKit('doc-copies');
const { DocCopies: D } = window;
const REPO = 'mehrlander/web-tools';
const PATH = 'docs/CONVERSATION.md';

const rows = [
  { name: 'main', status: 'baseline' },
  { name: 'claude/old-feature', status: 'differs' },
  { name: 'docs/docs', status: 'differs' },
  { name: 'claude/abandoned-pr', status: 'differs' },
  { name: 'claude/held-call', status: 'differs' },
  { name: 'claude/untouched', status: 'same' },
  { name: 'claude/no-file', status: 'missing' },
];
const call = (over) => ({ id: 'c1', status: 'held', file: `${REPO}@claude/held-call:${PATH}`, ...over });

// What the Python originals answer for the same paths: whether each is
// documentation, with no checkout to read, and its folder's staging branch.
const python = (paths) => py('skills/hooks/doc-route.py', `g = load('skills/hooks/governing-docs.py')
[[bool(g.documentation('', p)), m.folder_branch(p)] for p in args]`, { args: paths, cwd: tmpdir() });

test('basis follows governing-docs.py on path alone', () => {
  const yes = ['docs/CONVERSATION.md', 'README.md', 'skills/x/SKILL.md', 'lib/kits/CLAUDE.md',
               '.claude/agents/critic.md', 'NOTES.md', 'skills/x/references/y.md'];
  const no = ['lib/kits/doc-copies.js', 'tracker/tasks/a.md', 'chron/2026.md', 'chron/CLAUDE.md', 'x/dump/CLAUDE.md', 'tracker/tasks/SKILL.md', 'pages/a/notes.md'];
  for (const p of yes) assert.ok(D.basis(p), p);
  for (const p of no) assert.equal(D.basis(p), null, p);
  assert.deepEqual(python([...yes, ...no]).map(([doc]) => doc), [...yes.map(() => true), ...no.map(() => false)]);
  assert.ok(D.basis('node/README.md', ['node/**/*.md']));
  assert.equal(D.basis('node/README.md'), null);
});

test('folderBranch names the staging branch as doc-route.py does', () => {
  const want = {
    'docs/CONVERSATION.md': 'docs/docs',
    'README.md': 'docs/root',
    'docs/environment/testing.md': 'docs/docs.environment',
    '.claude/agents/x.md': 'docs/claude.agents',
  };
  for (const [p, branch] of Object.entries(want)) assert.equal(D.folderBranch(p), branch);
  assert.deepEqual(python(Object.keys(want)).map(([, branch]) => branch), Object.values(want));
});

test('holders: a held doc release, and the staging branch with an open PR', () => {
  const h = D.holders({ repo: REPO, path: PATH, calls: [call()], rows, openHeads: ['docs/docs', 'claude/abandoned-pr'] });
  assert.deepEqual(Object.keys(h).sort(), ['claude/held-call', 'docs/docs']);
  assert.match(h['claude/held-call'], /doc release c1/);
});

test('holders ignores releases that have landed, or name another file', () => {
  const calls = [call({ status: 'released' }), call({ file: `${REPO}@claude/held-call:docs/APP.md` }),
                 call({ file: `mehrlander/home@claude/held-call:${PATH}` })];
  assert.deepEqual(D.holders({ repo: REPO, path: PATH, calls, rows, openHeads: [] }), {});
});

test('the staging branch does not hold without an open PR or without changing the path', () => {
  assert.deepEqual(D.holders({ repo: REPO, path: PATH, calls: [], rows, openHeads: [] }), {});
  const same = rows.map((r) => (r.name === 'docs/docs' ? { ...r, status: 'same' } : r));
  assert.deepEqual(D.holders({ repo: REPO, path: PATH, calls: [], rows: same, openHeads: ['docs/docs'] }), {});
});

test('partition: main then the holder are sanctioned; other differing copies are not', () => {
  const holders = D.holders({ repo: REPO, path: PATH, calls: [call()], rows, openHeads: [] });
  const ctx = { doc: D.basis(PATH), holders, defaultBranch: 'main' };
  // The holder comes before main in the scan, so the order is partition's own.
  const { sanctioned, unsanctioned, rest } = D.partition([rows[4], ...rows.filter((r) => r !== rows[4])], ctx);
  assert.deepEqual(sanctioned.map((r) => r.name), ['main', 'claude/held-call']);
  assert.deepEqual(unsanctioned.map((r) => r.name), ['claude/old-feature', 'docs/docs', 'claude/abandoned-pr']);
  assert.deepEqual(rest.map((r) => r.name), ['claude/untouched', 'claude/no-file']);
  assert.equal(D.copyOf(rows[1], ctx), 'unsanctioned');
  assert.equal(D.copyOf(rows[0], ctx), 'main');
});

test('a path that is not documentation is left alone', () => {
  const ctx = { doc: D.basis('app/index.html'), holders: {}, defaultBranch: 'main' };
  assert.equal(ctx.doc, null);
  for (const r of rows) assert.equal(D.copyOf(r, ctx), '');
});

test('a hold with some of its edits decided still holds the file', () => {
  const h = D.holders({ repo: REPO, path: PATH, calls: [call({ open: false, undecided: [2] })], rows, openHeads: [] });
  assert.deepEqual(Object.keys(h), ['claude/held-call']);
});

// The reads behind it, through the page's client.
const reading = async (o = {}) => {
  const gh = fakeGH({ files: { 'skills/file-retrieval/sources.csv': 'name,glob\n"a, b",node/**/*.md\n', ...o.files }, answers: { pulls: [{ number: 1, head: { ref: 'docs/docs' } }], ...o.answers } });
  const notes = [];
  Object.assign(window, { GH: gh.GH, __note: (e) => notes.push(e.message), DocReleases: { list: async () => [call()], ...o.releases } });
  runLib(window, 'lib/kits/csv.js');
  const ask = (path = PATH, repo = o.repo || 'o/' + Math.random()) => D.read({ gh: new gh.GH({ repo }), repo, path, rows });
  return { gh, notes, ask };
};

test('read answers with the holders and the repository\'s own documentation paths', async () => {
  const { ask, notes } = await reading();
  const got = await ask(PATH, REPO);
  assert.deepEqual(Object.keys(got.holders).sort(), ['claude/held-call', 'docs/docs']);
  assert.ok((await ask('node/README.md', REPO)).doc, 'a quoted comma does not shift the path');
  assert.deepEqual(notes, []);
});

test('where a source did not read, no copy is called unsanctioned, and why is noted', async () => {
  for (const o of [{ answers: { pulls: 500 } }, { releases: { list: async () => { throw new Error('502'); } } },
                   { releases: { list: async () => Object.assign([call()], { unread: [{ id: 'c2', error: '502' }] }) } }]) {
    const { ask, notes } = await reading(o);
    const got = await ask();
    assert.equal(got.doc, null);
    assert.ok(rows.every((r) => D.copyOf(r, got) === ''));
    assert.equal(notes.length, 1);
  }
});

test('a repository whose document list failed once is asked again', async () => {
  const files = { 'skills/file-retrieval/sources.csv': 503 }, { gh, ask } = await reading({ files });
  assert.equal((await ask('node/README.md', 'o/again')).doc, null);
  gh.files['skills/file-retrieval/sources.csv'] = 'glob\nnode/**/*.md\n';
  assert.ok((await ask('node/README.md', 'o/again')).doc);
});
