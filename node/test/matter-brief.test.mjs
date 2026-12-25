// The matter view (alpineComponents/matter-brief.js) offers Approve by the
// rule web-tools#2346 set for pages/matter.html: while any of the matter's
// own edits in a held release is undecided (DocReleases' `undecided`), a new
// document counting as edit 1. Fixtures only: the real kits assemble the
// releases from in-memory trees, and nothing is written.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
window.GH = fakeGH().GH;
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/repo-address.js', 'lib/kits/word-counts.js', 'lib/kits/matters.js',
  'lib/kits/doc-releases.js', 'lib/alpineComponents/matter-brief.js',
]);
window.RepoMark = { of: async () => null, spec: () => ({}), html: () => '' };

const at = '2026-12-22T00:00:00+00:00';
const SHARED = { schema: 'doc-release/1', id: 'f00dcafe-shared', status: 'held', session: 'f00dcafe', slug: 'shared',
  file: 'me/widget:docs/x.md', base: 'main', created: at,
  edits: [{ from: 'one alpha', to: 'one beta' }, { from: 'two gamma', to: 'two delta' }] };
const NEW = { schema: 'doc-release/1', id: 'f00dcafe-new-doc', status: 'held', session: 'f00dcafe', slug: 'new-doc', new: true,
  content: '# New\n\nBody.\n', file: 'me/widget:docs/new.md', base: 'main', created: at };
const LINE_A = JSON.stringify({ answer: 'released', decisions: [{ edit: 1, decision: 'confirmed' }, { edit: 2, decision: 'open' }] }) + '\n';
const LINE_NEW = JSON.stringify({ answer: 'approved', decisions: [] }) + '\n';
const M = (id, releases) => ({ schema: 'matter/1', id, title: id, why: 'w', status: 'open', created: at, updated: at, releases, sessions: ['f00dcafe'] });

// Mount the view for `id` over the given store files and read what it offers.
async function view(id, matters, files) {
  const entries = Object.keys(files).map((p) => ({ path: p, type: 'blob', sha: p }));
  const rels = await window.DocReleases.fromTree(entries, { text: (p) => files[p], store: null });
  window.Matters.list = async () => matters;
  window.DocReleases.list = async () => rels;
  const host = window.document.createElement('div');
  window.__opts = { id };
  host.setAttribute('x-data', 'matterBrief(window.__opts)');
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  for (let i = 0; i < 30 && !Alpine.$data(host).m; i++) { await tick(2); await new Promise((r) => setTimeout(r, 5)); }
  await tick(3);
  const d = Alpine.$data(host), btn = host.querySelector('[data-matter-approve]');
  const out = { approvable: d.approvable.map((x) => x.r.id), pending: d.approvable.map((x) => d.pending(x).map((e) => e.edit)),
    left: host.querySelector('[data-matter-unread]').textContent,
    button: btn ? btn.textContent.replace(/\s+/g, ' ').trim() : null };
  Alpine.destroyTree(host); host.remove(); await tick(2);
  return JSON.parse(JSON.stringify(out));
}
const shared = (log) => ({ 'doc-holds/f00dcafe-shared.json': JSON.stringify(SHARED), ...(log ? { 'doc-holds/f00dcafe-shared.decisions.jsonl': log } : {}) });
const newDoc = (log) => ({ 'doc-holds/f00dcafe-new-doc.json': JSON.stringify(NEW), ...(log ? { 'doc-holds/f00dcafe-new-doc.decisions.jsonl': log } : {}) });
const A = M('a-matter-aaaaaa', [{ id: SHARED.id, edits: [1] }]);
const B = M('b-matter-bbbbbb', [{ id: SHARED.id, edits: [2] }, { id: NEW.id }]);

test('the second matter on a shared release keeps its Approve after the first is approved', async () => {
  const before = await view('b-matter-bbbbbb', [A, B], shared(''));
  assert.deepEqual(before.approvable, [SHARED.id]);
  const after = await view('b-matter-bbbbbb', [A, B], shared(LINE_A));
  assert.deepEqual(after.approvable, [SHARED.id], 'still offered after A\'s line');
  assert.deepEqual(after.pending, [[2]], 'only B\'s own undecided edit');
  assert.equal(after.button, 'Approve 1 edit');
  const forA = await view('a-matter-aaaaaa', [A, B], shared(LINE_A));
  assert.deepEqual(forA.approvable, [], 'A, decided, offers nothing');
  assert.equal(forA.button, null);
});

test('the matter names what of its own did not read, and nothing of another matter', async () => {
  const needing = { ...B, needs: ['a-matter-aaaaaa'] }, unread = [{ id: 'a-matter-aaaaaa', error: 'x' }, { id: 'c-matter-cccccc', error: 'x' }];
  assert.equal((await view(B.id, [A, needing], shared(''))).left, '');
  assert.equal((await view(B.id, Object.assign([needing], { unread }), shared(''))).left, '1 record could not be read: a-matter-aaaaaa');
  assert.equal((await view(B.id, [A, B], { ...shared(''), 'doc-holds/f00dcafe-new-doc.json': '<html>' })).left, '1 record could not be read: ' + NEW.id);
});

test('a new document is approvable before a decision and not after', async () => {
  const before = await view('b-matter-bbbbbb', [A, B], newDoc(''));
  assert.deepEqual(before.approvable, [NEW.id]);
  assert.deepEqual(before.pending, [[1]]);
  const after = await view('b-matter-bbbbbb', [A, B], newDoc(LINE_NEW));
  assert.deepEqual(after.approvable, []);
  assert.equal(after.button, null);
});

test('a matter holding one new document and one shared release approves both, counting each undecided edit', async () => {
  const v = await view('b-matter-bbbbbb', [A, B], { ...shared(LINE_A), ...newDoc('') });
  assert.deepEqual(v.approvable.sort(), [NEW.id, SHARED.id].sort());
  assert.equal(v.button, 'Approve 2 edits', 'edit 2 of the shared release and the new document');
});
