// Two matters on one held release (inquiry matters-gz4meg). Each matter's
// Approve decides its own edits, and doc-hold.py apply reads only a release's
// last decision line, so every line must carry each verdict an earlier line
// gave. Fixtures only: a fake GH holding the document, the release and its
// decision log in memory, and a throwaway git store for doc-hold.py apply.
//
//   kits/doc-releases.js         `undecided`: the edits the last line leaves open
//   alpineComponents/user-call-form.js  releaseCall: accepts a release with
//                                undecided edits, reads the log just before
//                                writing, and carries earlier verdicts
//   skills/documentation/doc-hold.py    apply --matter after both approvals

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path, { join, dirname } from 'node:path';
import { makeWindow, repoRoot } from './bootstrap.mjs';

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

// The store as GitHub would hold it: the release and its log, written by PUT.
const files = new Map();
// A race: before the next PUT to the log lands, `race` (if set) runs once,
// standing for another tab's write, and that PUT is refused with 409.
let race = null;
const reset = (log = '') => { files.clear(); files.set(REL_PATH, JSON.stringify(REL)); if (log) files.set(LOG_PATH, log); };
class FakeGH {
  constructor(conf = {}) { this.repo = conf.repo || ''; }
  async get(p) {
    if (this.repo === 'me/widget' && p === 'docs/x.md') return { text: DOC };
    if (this.repo === STORE && files.has(p)) return { text: files.get(p), sha: 'sha-' + files.get(p).length };
    throw Object.assign(new Error('404'), { status: 404 });
  }
  async req(p, o = {}) {
    if (p === '/user') return { login: 'owner' };
    if (o.method === 'PUT' && this.repo === STORE && race) {
      const r = race; race = null; await r();
      throw Object.assign(new Error('409'), { status: 409 });
    }
    if (o.method === 'PUT' && this.repo === STORE) {
      files.set(p.replace(/^contents\//, ''), Buffer.from(JSON.parse(o.body).content, 'base64').toString('utf8'));
      return {};
    }
    return {};
  }
  static FRESH = { cache: 'no-store' };
  static toBase64 = (s) => Buffer.from(s, 'utf8').toString('base64');
}

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
window.GH = FakeGH;
window.TOKEN = 'tkn';
window.gh = { load: async () => {} };
window.Diff = {};
window.MdSurface = { patch: (p, a, b) => 'PATCH ' + p + ' ' + JSON.stringify(b) };
for (const k of ['lib/kits/repo-address.js', 'lib/kits/call-answer.js', 'lib/kits/doc-releases.js']) {
  new window.Function('window', readFileSync(path.join(repoRoot, k), 'utf8'))(window);
}
for (const p of ['lib/vanilla-bundle.js', 'lib/alpineComponents/user-call-form.js']) {
  new window.Function(readFileSync(path.join(repoRoot, p), 'utf8'))();
}
const F = window.UserCallForm, D = window.DocReleases;
// The kits run in the jsdom window's realm: copy before a deep comparison.
const J = (x) => JSON.parse(JSON.stringify(x));

// The release as the Docs view and the matter page hold it: read from the
// fake store through the kit's own assembly.
async function held() {
  const entries = [...files.keys()].map((p) => ({ path: p, type: 'blob', sha: p }));
  const [r] = await D.fromTree(entries, { text: (p) => files.get(p), store: null });
  return { ...r, _repo: STORE, _ref: 'main', _path: REL_PATH };
}
const lines = () => String(files.get(LOG_PATH) || '').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const verdicts = () => Object.fromEntries((lines().at(-1)?.decisions || []).map((d) => [d.edit, d.decision]));
// A matter's Approve, as the matter page sends it: its undecided edits
// confirmed, every other edit left open for releaseCall to carry.
async function approve(own, r = null) {
  r = r || await held();
  const mine = new Set(own.filter((k) => r.undecided.includes(k)));
  const decisions = r.edits.map((_, i) => (mine.has(i + 1) ? 'confirmed' : 'open'));
  return F.releaseCall(r, { token: 't', from: 'the matter page', decisions, note: 'Approved' });
}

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
  await approve(A_EDITS);
  await approve(B_EDITS);
  await F.releaseCall(await heldNew(), { token: 't', from: 'the matter page', note: 'Approved' });
  assert.deepEqual(verdicts(), { 1: 'confirmed', 2: 'confirmed', 3: 'confirmed' });
  assert.equal(JSON.parse(newLines()[0]).answer, 'approved');
  assert.deepEqual(J((await heldNew()).undecided), []);
});

// doc-hold.py apply reads the last line; after both approvals, applying one
// matter writes only that matter's edits.
const ENV = { ...process.env, DOC_DRAFTS_LOCAL: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_GLOBAL: '/dev/null' };
const git = (cwd, ...a) => execFileSync('git', ['-c', 'gc.auto=0', '-C', cwd, ...a], { env: ENV, encoding: 'utf8' });
function initRepo(box, name, tree) {
  const origin = join(box, name + '.git'), work = join(box, name);
  mkdirSync(origin, { recursive: true });
  git(origin, 'init', '-q', '--bare', '-b', 'main');
  git(box, 'clone', '-q', origin, work);
  git(work, 'checkout', '-q', '-b', 'main');
  for (const [p, body] of Object.entries(tree)) { mkdirSync(join(work, dirname(p)), { recursive: true }); writeFileSync(join(work, p), body); }
  git(work, 'add', '-A'); git(work, 'commit', '-qm', 'seed'); git(work, 'push', '-q', 'origin', 'main');
  return work;
}

test('doc-hold.py apply --matter after both approvals writes only that matter\'s edits', async () => {
  reset();
  await approve(A_EDITS);
  await approve(B_EDITS);
  const box = mkdtempSync(join(tmpdir(), 'shared-release-'));
  try {
    const store = initRepo(box, 'store', { '.web-tools.json': '{}', [REL_PATH]: files.get(REL_PATH), [LOG_PATH]: files.get(LOG_PATH) });
    const run = (repo, args) => spawnSync('python3', ['-B', join(repoRoot, 'skills/documentation/doc-hold.py'), ...args, '--store', join(store, 'doc-holds')], { cwd: repo, env: ENV, encoding: 'utf8' });
    for (const [m, want] of [['a-matter-aaaaaa', 'First.\n\nSecond.\n\nThree.\n'], ['b-matter-bbbbbb', 'One.\n\nTwo.\n\nThird.\n']]) {
      const repo = initRepo(box, 'widget-' + m, { 'docs/x.md': DOC });
      const r = run(repo, ['apply', REL.id, '--matter', m]);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(readFileSync(join(repo, 'docs/x.md'), 'utf8'), want, m + ': only its own edits');
    }
  } finally { rmSync(box, { recursive: true, force: true }); }
});
