// doc-copies.test.mjs — which copies of a documentation file are sanctioned
// (lib/kits/doc-copies.js): main's and the branch holding it for review.
// Every other branch carrying a different copy folds as unsanctioned, and a
// path that is not documentation keeps the scan's list untouched.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadKit } from './bootstrap.mjs';

const { DocCopies: D } = loadKit('doc-copies');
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
const call = (over) => ({ id: 'c1', kind: 'documentation', open: true, file: `${REPO}@claude/held-call:${PATH}`, ...over });

test('basis follows governing-docs.py on path alone', () => {
  for (const p of ['docs/CONVERSATION.md', 'README.md', 'skills/x/SKILL.md', 'lib/kits/CLAUDE.md',
                   '.claude/agents/critic.md', 'NOTES.md', 'skills/x/references/y.md']) {
    assert.ok(D.basis(p), p);
  }
  for (const p of ['lib/kits/doc-copies.js', 'tracker/tasks/a.md', 'chron/2026.md', 'x/dump/a.md', 'pages/a/notes.md']) {
    assert.equal(D.basis(p), null, p);
  }
  assert.ok(D.basis('node/README.md', ['node/**/*.md']));
  assert.equal(D.basis('node/README.md'), null);
});

test('folderBranch names the staging branch as doc-route.py does', () => {
  assert.equal(D.folderBranch('docs/CONVERSATION.md'), 'docs/docs');
  assert.equal(D.folderBranch('README.md'), 'docs/root');
  assert.equal(D.folderBranch('docs/environment/testing.md'), 'docs/docs.environment');
  assert.equal(D.folderBranch('.claude/agents/x.md'), 'docs/claude.agents');
});

test('holders: an open documentation call, and the staging branch with an open PR', () => {
  const h = D.holders({ repo: REPO, path: PATH, calls: [call()], rows, openHeads: ['docs/docs', 'claude/abandoned-pr'] });
  assert.deepEqual(Object.keys(h).sort(), ['claude/held-call', 'docs/docs']);
  assert.match(h['claude/held-call'], /user call c1/);
});

test('holders ignores calls that are not open, not documentation, or name another file', () => {
  const calls = [call({ open: false }), call({ kind: 'pick' }), call({ file: `${REPO}@claude/held-call:docs/APP.md` }),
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
  const { sanctioned, unsanctioned, rest } = D.partition(rows, ctx);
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
