// Two matters on one held release (inquiry matters-gz4meg). Each matter's
// Approve decides its own edits, and doc-hold.py apply reads only a release's
// last decision line, so every line must carry each verdict an earlier line
// gave. Fixtures only: a fake GitHub holding the document, the release and its
// decision log, and a throwaway git store for doc-hold.py apply.
//
//   kits/doc-releases.js         `undecided`: the edits the last line leaves open
//   kits/call-answer.js          releaseCall: accepts a release with
//                                undecided edits, reads the log just before
//                                writing, and carries earlier verdicts
//   alpineComponents/matter-brief.js    approve: one releaseCall per held document
//   skills/documentation/doc-hold.py    apply --matter after both approvals

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { makeWindow, repoRoot, runLib } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { scratch, scratchRepo, GIT_ENV } from './scratch-git.mjs';

const STORE = 'me/private';
const DOC = 'One.\n\nTwo.\n\nThree.\n';
const REL_PATH = 'doc-holds/f00dcafe-shared.json';
const LOG_PATH = 'doc-holds/f00dcafe-shared.decisions.jsonl';
// Edits 1 and 2 are matter A's, edit 3 matter B's.
const REL = { schema: 'doc-release/1', id: 'f00dcafe-shared', status: 'held', session: 'f00dcafe', slug: 'shared',
  file: 'me/widget:docs/x.md', base: 'main', created: '2026-12-22T00:00:00+00:00',
  edits: [{ from: 'One.', to: 'First.' }, { from: 'Two.', to: 'Second.' }, { from: 'Three.', to: 'Third.' }],
  matters: [{ id: 'a-matter-aaaaaa', covers: [{ edit: 1 }, { edit: 2 }] }, { id: 'b-matter-bbbbbb', covers: [{ edit: 3 }] }] };
const A_EDITS = [1, 2], B_EDITS = [3];

// The store as GitHub holds it: the release and its log, a save under a stale
// sha refused with 409. A race: just before the next save, `race` (if set) runs
// once, standing for another tab's write, so that save arrives stale.
let race = null;
const gh = fakeGH({ files: { 'me/widget:docs/x.md': DOC }, answers: {
  '/user': { login: 'owner' },
  'PUT contents/**': async () => { const r = race; race = null; await r?.(); },
} });
const files = {
  has: (p) => `${STORE}@main:${p}` in gh.files,
  get: (p) => gh.files[`${STORE}@main:${p}`],
  set: (p, text) => { gh.files[`${STORE}@main:${p}`] = text; },
};
const reset = (log = '') => {
  for (const k of Object.keys(gh.files)) if (k.startsWith(STORE)) delete gh.files[k];
  files.set(REL_PATH, JSON.stringify(REL));
  if (log) files.set(LOG_PATH, log);
};

const { window } = makeWindow();
let matterBrief;
Object.assign(window, { GH: gh.GH, TOKEN: 'tkn', gh: { load: async () => {} }, Diff: {},
  MdSurface: { patch: (p, a, b) => 'PATCH ' + p + ' ' + JSON.stringify(b) },
  Alpine: { data: (name, make) => { if (name === 'matterBrief') matterBrief = make; } } });
runLib(window, ...['repo-address', 'call-answer', 'doc-releases'].map((k) => `lib/kits/${k}.js`), 'lib/vanilla-bundle.js',
  'lib/alpineComponents/matter-brief.js');
const F = window.CallAnswer, D = window.DocReleases;
// The kits run in the jsdom window's realm: copy before a deep comparison.
const J = (x) => JSON.parse(JSON.stringify(x));

// The release as the Docs view and the matter page hold it: read from the
// fake store through the kit's own assembly.
async function held() {
  const entries = [REL_PATH, LOG_PATH].filter(files.has).map((p) => ({ path: p, type: 'blob', sha: p }));
  const [r] = await D.fromTree(entries, { text: (p) => files.get(p), store: null });
  return { ...r, _repo: STORE, _ref: 'main', _path: REL_PATH };
}
const lines = () => String(files.get(LOG_PATH) || '').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const verdicts = () => Object.fromEntries((lines().at(-1)?.decisions || []).map((d) => [d.edit, d.decision]));
// The matter page's Approve, confirmed, on the documents a matter holds: each
// a release and the edits of it that are the matter's. Answers the last line.
async function approveAll(...docs) {
  const page = matterBrief({ id: 'm' });
  let wrote;
  window.CallAnswer = { ...F, releaseCall: async (...a) => { const line = await F.releaseCall(...a); wrote = line; return line; } };
  Object.assign(page, { m: { id: 'm', status: 'open' }, held: docs.map(([r, own]) => ({ r, edits: own.map((edit) => ({ edit })) })), armed: true, open: async () => {} });
  await page.approve();
  assert.equal(page.sendErr, '');
  return wrote;
}
const approve = async (own, r = null) => approveAll([r || await held(), own]);

test('undecided: every edit before any line; after one, the edits it leaves open or does not name', () => {
  assert.deepEqual(J(D.undecided(REL, [])), [1, 2, 3]);
  assert.deepEqual(J(D.undecided(REL, [{ decisions: [{ edit: 1, decision: 'confirmed' }, { edit: 2, decision: 'discarded' }, { edit: 3, decision: 'open' }] }])), [3]);
  assert.deepEqual(J(D.undecided(REL, [{ decisions: [{ edit: 1, decision: 'amended', to: 'x' }] }])), [2, 3]);
  assert.deepEqual(J(D.undecided(REL, [{ decisions: [{ edit: 3, decision: 'confirmed' }] }, { decisions: [{ edit: 1, decision: 'confirmed' }] }])), [2, 3],
    'only the last line counts, as doc-hold.py apply reads it');
});

test('A approved, then B: both matters\' edits end confirmed', async () => {
  reset();
  await approve(A_EDITS);
  let r = await held();
  assert.equal(r.open, false, 'a line exists');
  assert.deepEqual(J(r.undecided), [3], 'B\'s edit is still undecided');
  await approve(B_EDITS);
  assert.deepEqual(verdicts(), { 1: 'confirmed', 2: 'confirmed', 3: 'confirmed' });
  r = await held();
  assert.deepEqual(J(r.undecided), []);
});

test('B approved, then A: the same end', async () => {
  reset();
  await approve(B_EDITS);
  await approve(A_EDITS);
  assert.deepEqual(verdicts(), { 1: 'confirmed', 2: 'confirmed', 3: 'confirmed' });
});

test('B approved never resets an earlier discard or amendment, nor its text or note', async () => {
  reset(JSON.stringify({ answer: '1 discarded, 1 amended', decisions: [
    { edit: 1, decision: 'discarded', note: 'not needed' }, { edit: 2, decision: 'amended', to: 'Second, amended.' }, { edit: 3, decision: 'open' }] }) + '\n');
  await approve(B_EDITS);
  const last = lines().at(-1).decisions;
  assert.deepEqual(last.map((d) => d.decision), ['discarded', 'amended', 'confirmed']);
  assert.equal(last[0].note, 'not needed', 'the discard\'s note is carried');
  assert.equal(last[1].to, 'Second, amended.', 'the amended text is carried');
});

test('a release whose edits are all decided offers nothing to approve, and releaseCall refuses it', async () => {
  reset();
  await approve(A_EDITS);
  await approve(B_EDITS);
  const r = await held();
  assert.equal(r.open, false);
  assert.deepEqual(J(r.undecided), []);
  await assert.rejects(F.releaseCall(r, { token: 't', decisions: ['open', 'open', 'confirmed'] }), /already answered/);
  assert.equal(lines().length, 2, 'nothing more written');
});

test('approved in another tab since B loaded: B reads the log before writing and keeps A\'s verdicts', async () => {
  reset();
  const stale = await held();
  assert.equal(stale.open, true, 'B loaded before any decision');
  await approve(A_EDITS);
  await approve(B_EDITS, stale);
  assert.deepEqual(verdicts(), { 1: 'confirmed', 2: 'confirmed', 3: 'confirmed' }, 'A\'s confirms survive B\'s stale copy');
});

test('a write that loses a race re-reads the log and carries what landed in between', async () => {
  reset();
  const forB = await held();
  // B's write is refused because A's approval landed first.
  race = async () => { await approve(A_EDITS); };
  const entry = await approve(B_EDITS, forB);
  assert.equal(race, null, 'the race ran');
  assert.equal(lines().length, 2, 'A\'s line, then B\'s retried line');
  assert.deepEqual(verdicts(), { 1: 'confirmed', 2: 'confirmed', 3: 'confirmed' }, 'both matters\' verdicts survive');
  assert.deepEqual(J(entry.decisions).map((d) => d.decision), ['confirmed', 'confirmed', 'confirmed'], 'releaseCall resolves to the line it wrote');
});

// A NEW DOCUMENT is held whole, with no edits array: it counts as one edit,
// undecided until any line is written, and a second approval is refused,
// on a retry too.
const NEW_PATH = 'doc-holds/f00dcafe-new-doc.json', NEW_LOG = 'doc-holds/f00dcafe-new-doc.decisions.jsonl';
const NEW = { schema: 'doc-release/1', id: 'f00dcafe-new-doc', status: 'held', session: 'f00dcafe', slug: 'new-doc', new: true,
  content: '# New\n\nBody.\n', file: 'me/widget:docs/new.md', base: 'main', created: '2026-12-22T00:00:00+00:00',
  matters: [{ id: 'b-matter-bbbbbb', covers: [{ edit: 1 }] }] };
async function heldNew() {
  const entries = [NEW_PATH, NEW_LOG].filter((p) => files.has(p)).map((p) => ({ path: p, type: 'blob', sha: p }));
  const [r] = await D.fromTree(entries, { text: (p) => files.get(p), store: null });
  return { ...r, _repo: STORE, _ref: 'main', _path: NEW_PATH };
}
const newLines = () => String(files.get(NEW_LOG) || '').split('\n').filter(Boolean);

test('a new document is approvable before any decision and not after', async () => {
  assert.deepEqual(J(D.undecided(NEW, [])), [1], 'one undecided edit, the whole document');
  assert.deepEqual(J(D.undecided(NEW, [{ answer: 'approved', decisions: [] }])), [], 'decided by any line');
  reset(); files.set(NEW_PATH, JSON.stringify(NEW));
  const before = await heldNew();
  assert.deepEqual(J(before.undecided), [1]);
  await F.releaseCall(before, { token: 't', from: 'the matter page', note: 'Approved' });
  assert.equal(newLines().length, 1, 'one line written');
  assert.equal(JSON.parse(newLines()[0]).answer, 'approved');
  const after = await heldNew();
  assert.deepEqual(J(after.undecided), []);
  await assert.rejects(F.releaseCall(after, { token: 't' }), /already answered/, 'a decided new document is refused');
  await assert.rejects(F.releaseCall(before, { token: 't' }), /already answered/, 'a stale copy is refused too, from the log read before writing');
  assert.equal(newLines().length, 1, 'nothing more written');
});

test('a second approval of a new document is refused on a retry after a lost race', async () => {
  reset(); files.set(NEW_PATH, JSON.stringify(NEW));
  const stale = await heldNew();
  race = async () => { await F.releaseCall(await heldNew(), { token: 't', note: 'Approved elsewhere' }); };
  await assert.rejects(F.releaseCall(stale, { token: 't' }), /already answered/);
  assert.equal(newLines().length, 1, 'only the line that won');
});

test('a matter holding one new document and one shared release approves both', async () => {
  reset(); files.set(NEW_PATH, JSON.stringify(NEW));
  await approveAll([await held(), A_EDITS], [await heldNew(), [1]]);
  assert.deepEqual(verdicts(), { 1: 'confirmed', 2: 'confirmed', 3: 'open' });
  assert.equal(JSON.parse(newLines()[0]).answer, 'approved');
  assert.deepEqual(J((await heldNew()).undecided), []);
});

// doc-hold.py apply reads the last line; after both approvals, applying one
// matter writes only that matter's edits.
test('doc-hold.py apply --matter after both approvals writes only that matter\'s edits', async () => {
  reset();
  await approve(A_EDITS);
  await approve(B_EDITS);
  const store = scratchRepo({ origin: true, files: { '.web-tools.json': '{}', [REL_PATH]: files.get(REL_PATH), [LOG_PATH]: files.get(LOG_PATH) } });
  for (const [m, want] of [['a-matter-aaaaaa', 'First.\n\nSecond.\n\nThree.\n'], ['b-matter-bbbbbb', 'One.\n\nTwo.\n\nThird.\n']]) {
    const repo = scratchRepo({ origin: true, files: { 'docs/x.md': DOC }, at: path.join(scratch('shared-'), 'me/widget') });
    const r = spawnSync('python3', ['-B', path.join(repoRoot, 'skills/documentation/doc-hold.py'), 'apply', REL.id, '--matter', m, '--store', path.join(store.dir, 'doc-holds')],
      { cwd: repo.dir, env: { ...GIT_ENV, DOC_DRAFTS_LOCAL: '1' }, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(path.join(repo.dir, 'docs/x.md'), 'utf8'), want, m + ': only its own edits');
  }
});
