// What waits on the owner (lib/kits/user-calls.js). The fixture is a store
// with four live user calls (one answered, one closed, two open) and one
// moved to user-calls/closed/, home's Text collection with four proposals, and the
// document three of them name. Of those three, one is pending as Dictate
// would stage it (one block the file still holds), one spans two blocks and
// so is never staged, and one was applied long ago; the fourth names a file
// that cannot be read. What is under test: which calls are open, what counts
// as pending, what is kept beside it as unstageable or moot and why, the per-file
// fold, and the links.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, makeWindow } from './bootstrap.mjs';

const sha = (s) => createHash('sha256').update(s.trim(), 'utf8').digest('hex');
const DOC = '# Title\n\nKept as it is.\n\nFirst of a run.\n\nSecond of the run.\n\nTail.\n';
const STORE = 'mehrlander/web-tools-private';
const CALLS = {
  'a1-open.json': { schema: 'user-call/1', id: 'a1-open', kind: 'decision', status: 'open', created: '2026-10-04T02:00:00Z',
                    question: 'Open?' },
  'a1-merge.json': { schema: 'user-call/1', id: 'a1-merge', kind: 'merge', status: 'open', created: '2026-10-04T01:00:00Z', question: 'Merge #9?' },
  'a1-done.json': { schema: 'user-call/1', id: 'a1-done', kind: 'decision', status: 'open', created: '2026-10-04T03:00:00Z', question: 'Done?' },
  'a1-closed.json': { schema: 'user-call/1', id: 'a1-closed', kind: 'decision', status: 'closed', created: '2026-10-04T04:00:00Z', question: 'Old?' },
};
const PAIRS = [
  ['Kept as it is.', 'Kept.', 'docs/x.md', 'https://github.com/mehrlander/web-tools/pull/1'],
  ['First of a run.\n\nSecond of the run.', 'One.', 'docs/x.md', 'https://github.com/mehrlander/web-tools/pull/2'],
  ['Applied long ago.', 'Gone.', 'docs/x.md', 'https://github.com/mehrlander/web-tools/pull/3'],
  ['Anything.', 'Else.', 'docs/missing.md', 'https://github.com/mehrlander/web-tools/pull/4'],
  // Stageable, but a reader voted it down in reviews.jsonl: rejected, so not pending.
  ['Tail.', 'End.', 'docs/x.md', 'https://github.com/mehrlander/web-tools/pull/5'],
];
const REVIEWS = [
  { from: sha('Tail.'), to: sha('End.'), by: 'owner', at: '2026-10-07T00:00:00Z', vote: 'down', note: 'not wanted' },
  { from: sha('Kept as it is.'), to: sha('Kept.'), by: 'owner', at: '2026-10-07T00:00:01Z', note: 'check the tone' },
];
const TEXTS = [...new Set(PAIRS.flatMap(([a, b]) => [a, b]))];
const FILES = {
  [STORE + ':user-calls/a1-done.answers.jsonl']: JSON.stringify({ answer: 'Yes', at: 't' }) + '\n',
  'mehrlander/home:projects/text/passages.jsonl': TEXTS.map((t) => JSON.stringify({ id: sha(t), text: t })).join('\n') + '\n',
  'mehrlander/home:projects/text/variants.jsonl': PAIRS.map(([a, b]) =>
    JSON.stringify({ from: sha(a), to: sha(b), author: 'Claude', purpose: 'update' })).join('\n') + '\n',
  'mehrlander/home:projects/text/proposals.jsonl': PAIRS.map(([a, b, p, basis]) =>
    JSON.stringify({ from: sha(a), to: sha(b), repo: 'mehrlander/web-tools', path: p, basis,
                     ...(a === 'Kept as it is.' ? { why: 'The old sentence names a file that is gone.' } : {}) })).join('\n') + '\n',
  'mehrlander/home:projects/text/reviews.jsonl': REVIEWS.map((r) => JSON.stringify(r)).join('\n') + '\n',
  'mehrlander/web-tools:docs/x.md': DOC,
};
for (const [n, c] of Object.entries(CALLS)) FILES[STORE + ':user-calls/' + n] = JSON.stringify(c);
// A call closed and moved: user-call.py close puts its files in closed/.
FILES[STORE + ':user-calls/closed/a1-gone.json'] = JSON.stringify({ schema: 'user-call/1', id: 'a1-gone', kind: 'decision',
  status: 'closed', created: '2026-09-01T00:00:00Z', question: 'Gone?', closed: { answer: 'No' } });
FILES[STORE + ':user-calls/closed/a1-gone.answers.jsonl'] = JSON.stringify({ answer: 'No', at: 't0' }) + '\n';
// Every read the fake serves, so a test can say what was never fetched.
const READS = [];

class FakeGH {
  static FRESH = { cache: 'no-store' };
  static refFor() { return window.__ref || null; }
  constructor(o) { this.repo = o.repo; this.ref = o.ref || 'main'; }
  async ls(dir) {
    const pre = this.repo + ':' + dir + '/';
    const names = Object.keys(FILES).filter((k) => k.startsWith(pre)).map((k) => k.slice(pre.length));
    if (!names.length) throw Object.assign(new Error('404'), { status: 404 });
    return [...names, 'user-call.py'].map((name) => ({ name, type: 'file' }));
  }
  // The store's directory as one git tree, and its blobs by sha, as list() reads them.
  // Not recursive, as GitHub's is not: a subfolder is one `tree` entry.
  async req(p) {
    READS.push('req ' + p);
    const m = /^git\/trees\/main:(.+)$/.exec(p);
    if (!m) throw Object.assign(new Error('404'), { status: 404 });
    const pre = this.repo + ':' + m[1] + '/';
    const names = Object.keys(FILES).filter((k) => k.startsWith(pre)).map((k) => k.slice(pre.length));
    if (!names.length) throw Object.assign(new Error('404'), { status: 404 });
    const dirs = [...new Set(names.filter((n) => n.includes('/')).map((n) => n.split('/')[0]))];
    return { tree: [...names.filter((n) => !n.includes('/')).map((n) => ({ path: n, type: 'blob', sha: sha(FILES[pre + n]) })),
                    ...dirs.map((d) => ({ path: d, type: 'tree', sha: 'tree-' + d })), { path: 'sub', type: 'tree', sha: 'x' }] };
  }
  async _blobBytes(h) {
    const k = Object.keys(FILES).find((key) => sha(FILES[key]) === h);
    READS.push('blob ' + (k || h));
    if (k == null) throw Object.assign(new Error('404'), { status: 404 });
    return new TextEncoder().encode(FILES[k]);
  }
  async get(p) {
    READS.push('get ' + this.repo + ':' + p);
    const t = FILES[this.repo + ':' + p] ?? 404;   // a number is a read that fails
    if (typeof t === 'number') throw Object.assign(new Error(String(t)), { status: t });
    return { text: t, sha: sha(t), size: t.length, path: p };
  }
}
const { window } = makeWindow();
if (!window.crypto?.subtle) Object.defineProperty(window, 'crypto', { value: webcrypto });
Object.assign(window, { GH: FakeGH, TOKEN: 't' });
for (const kit of ['repo-address.js', 'csv.js', 'text-collection.js', 'md-diff.js', 'md-variants.js', 'user-calls.js', 'kept-files.js'])
  new Function('window', 'document', readFileSync(path.join(repoRoot, 'lib/kits', kit), 'utf8'))(window, window.document);
const U = window.UserCalls;

test('a call is open while its status is open and no answer has come back; newest first', async () => {
  const all = await U.list();
  assert.deepEqual(all.map((c) => c.id), ['a1-closed', 'a1-done', 'a1-open', 'a1-merge']);
  assert.deepEqual(all.filter((c) => c.open).map((c) => c.id), ['a1-open', 'a1-merge']);
  assert.equal(all.find((c) => c.id === 'a1-done').answers[0].answer, 'Yes');
});

test('a proposal counts only as Dictate would stage it: one block the file still holds', async () => {
  const by = await U.pendingEdits();
  const x = by.get('mehrlander/web-tools:docs/x.md');
  assert.equal(x.staged, 1, 'the two-block one is never staged, the applied one is gone, and the rejected one is not pending');
  assert.deepEqual(x.bases, ['https://github.com/mehrlander/web-tools/pull/1'], 'the bases are the staged ones only');
  assert.deepEqual(x.items, [{ from: 'Kept as it is.', to: 'Kept.', author: 'Claude', purpose: 'update', kind: 'edit',
    basis: 'https://github.com/mehrlander/web-tools/pull/1', why: 'The old sentence names a file that is gone.', gloss: '', fromId: sha('Kept as it is.'), toId: sha('Kept.'),
    notes: [{ by: 'owner', at: '2026-10-07T00:00:01Z', note: 'check the tone' }] }],
    'each staged block carries its text as it stands and as proposed, its kind, its reason, its passage ids and its comments');
  assert.equal('calls' in x, false, 'documentation calls are retired: no call is filed under a document');
  assert.deepEqual(x.unstaged.map((u) => [u.from, u.reason, u.kind, u.basis]), [
    ['First of a run.\n\nSecond of the run.', 'spans', 'edit', 'https://github.com/mehrlander/web-tools/pull/2'],
  ], 'what Dictate cannot stage and a person still could is kept beside, with its reason; the rejected one is answered and left out');
  assert.deepEqual(x.moot.map((u) => [u.from, u.reason, u.kind]), [['Applied long ago.', 'gone', 'edit']],
    'one whose text is gone is moot, kept apart');
  const missing = by.get('mehrlander/web-tools:docs/missing.md');
  assert.equal(missing.staged, 0, 'a file main no longer holds stages nothing');
  assert.deepEqual(missing.unstaged, []);
  assert.deepEqual(missing.moot.map((u) => [u.from, u.to, u.reason]), [['Anything.', 'Else.', 'file']], 'its proposals are moot, and say why');
});

test('proposals that did not read are not "no proposals", and are asked for again', async () => {
  const kept = { ...FILES }, passages = 'mehrlander/home:projects/text/passages.jsonl';
  U.clear();
  try {
    FILES[passages] = 403;
    await assert.rejects(U.pendingEdits({ fresh: true }), /403/);
    Object.assign(FILES, kept, { 'mehrlander/web-tools:docs/x.md': 403 });
    const some = await U.pendingEdits({ fresh: true });
    assert.deepEqual(some.unread, [{ id: 'mehrlander/web-tools:docs/x.md', error: 'GitHub refused the read (403)' }]);
    assert.equal(some.has('mehrlander/web-tools:docs/missing.md'), true);
  } finally { Object.assign(FILES, kept); }
  assert.equal((await U.pendingEdits({ fresh: true })).unread, undefined);
});

test('a pair whose proposed text is in the file has been applied, and is not counted as unstageable', async () => {
  const keep = FILES['mehrlander/web-tools:docs/x.md'];
  FILES['mehrlander/web-tools:docs/x.md'] = keep.replace('Tail.', 'Tail.\n\nGone.');
  try {
    const x = (await U.pendingEdits({ fresh: true })).get('mehrlander/web-tools:docs/x.md');
    assert.deepEqual(x.unstaged.map((u) => u.reason), ['spans']);
    assert.deepEqual(x.moot, [], 'applied is neither');
  } finally { FILES['mehrlander/web-tools:docs/x.md'] = keep; }
});

test("links: a pick call answered on its board and every other call on its call page, Dictate for a file's proposals, at the version the page runs at", () => {
  const merge = { kind: 'merge', _repo: STORE, _ref: 'main', _path: 'user-calls/a1-merge.json' };
  assert.equal(U.href(merge), 'https://mehrlander.github.io/web-tools/pages/user-call.html#src=' + STORE + ':user-calls/a1-merge.json');
  const pick = { kind: 'pick', _repo: STORE, _ref: 'main', _path: 'user-calls/a1-picks.json' };
  assert.equal(U.href(pick), 'https://mehrlander.github.io/web-tools/pages/image-board.html#user-call=' + STORE + ':user-calls/a1-picks.json',
    'a pick call is answered on its image board, not on a call page that only links there');
  assert.equal(U.dictateHref({ file: 'mehrlander/web-tools:docs/x.md', proposed: true }),
    'https://mehrlander.github.io/web-tools/pages/dictate.html?file=mehrlander/web-tools:docs/x.md&proposed');
  assert.equal(U.dictateHref({ file: 'mehrlander/web-tools:docs/x.md', proposed: 'tighten' }),
    'https://mehrlander.github.io/web-tools/pages/dictate.html?file=mehrlander/web-tools:docs/x.md&proposed=tighten');
  window.__ref = 'claude/x';
  assert.equal(U.dictateHref({ file: 'mehrlander/web-tools:docs/x.md', proposed: true }),
    'https://mehrlander.github.io/web-tools/pages/toss-render.html#gh=mehrlander/web-tools@claude/x:pages/dictate.html?file=mehrlander/web-tools:docs/x.md&proposed');
  assert.equal(U.href({ ...pick, board: { ideas: 'me/x:b.json' } }),
    'https://mehrlander.github.io/web-tools/app/?use=claude/x&view=program&program=content&pick=' + STORE + ':user-calls/a1-picks.json', 'an idea board in the app at that version too');
  assert.match(U.invitation({ id: 'a1', question: 'Q?', consultation: { request: 'R' }, _repo: STORE, _path: 'p' }, { to: 'Code' }), /app\/\?use=claude\/x&view=calls&tab=comment&item=a1/);
  window.__ref = null;
});

test('a down vote answered by an up vote on the same pair leaves the proposal pending', async () => {
  const key = 'mehrlander/home:projects/text/reviews.jsonl';
  const keep = FILES[key];
  FILES[key] = keep + JSON.stringify({ from: sha('Tail.'), to: sha('End.'), by: 'second', at: '2026-10-07T00:00:02Z', vote: 'up' }) + '\n';
  try {
    const x = (await U.pendingEdits({ fresh: true })).get('mehrlander/web-tools:docs/x.md');
    assert.equal(x.staged, 2, 'the down vote no longer rejects it once someone voted it up');
  } finally { FILES[key] = keep; }
});

test('a proposal is a tightening when its purpose only rewords, and an edit otherwise, an unknown purpose included', () => {
  const K = window.mdVariants.kind;
  assert.deepEqual(['tighten', 'clarify', 'half-length', 'hemingway'].map(K), ['tighten', 'tighten', 'tighten', 'tighten']);
  assert.deepEqual(['update', 'repair', 'document', 'qualify'].map(K), ['edit', 'edit', 'edit', 'edit']);
  assert.equal(K('a-purpose-not-yet-named'), 'edit', 'a new purpose arrives with the corrections, not among the cuts');
  assert.equal(K(undefined), 'edit');
});

test('list reads the live folder alone: nothing under user-calls/closed/ is fetched or listed', async () => {
  READS.length = 0;
  const all = await U.list({ fresh: true });
  assert.equal(all.some((c) => c.id === 'a1-gone'), false, 'a moved call is not in the list');
  assert.deepEqual(READS.filter((r) => r.startsWith('req ')), ['req git/trees/main:user-calls'], 'one tree read, of the live folder');
  assert.deepEqual(READS.filter((r) => r.includes('closed/')), [], 'no blob or file under closed/ is read');
});

test('get finds a closed call on demand, falling back from the live folder to closed/', async () => {
  READS.length = 0;
  const c = await U.get('a1-gone', { fresh: true });
  assert.equal(c.id, 'a1-gone');
  assert.equal(c._path, 'user-calls/closed/a1-gone.json', 'its path is where it was found');
  assert.equal(c.open, false);
  assert.equal(c.answers[0].answer, 'No', 'its answers are read beside it in closed/');
  assert.deepEqual(READS, ['get ' + STORE + ':user-calls/a1-gone.json', 'get ' + STORE + ':user-calls/closed/a1-gone.json',
    'get ' + STORE + ':user-calls/closed/a1-gone.answers.jsonl'], 'the live path first, then closed/, and nothing else');
  const live = await U.get('a1-merge', { fresh: true });
  assert.equal(live._path, 'user-calls/a1-merge.json', 'a live call is read where it is');
  assert.equal(await U.get('a1-nowhere', { fresh: true }), null, 'a call in neither folder is null');
});

test('readAt and closedPath: a call address falls back to closed/ on a 404 only', async () => {
  assert.equal(U.closedPath('user-calls/a.json'), 'user-calls/closed/a.json');
  assert.equal(U.closedPath('user-calls/closed/a.json'), 'user-calls/closed/a.json');
  assert.equal(U.closedPath('doc-releases/a.json'), 'doc-releases/a.json');
  const g = new FakeGH({ repo: STORE });
  assert.deepEqual(await U.readAt(g, 'user-calls/a1-gone.json'),
    { text: FILES[STORE + ':user-calls/closed/a1-gone.json'], path: 'user-calls/closed/a1-gone.json' });
  assert.equal((await U.readAt(g, 'user-calls/a1-merge.json')).path, 'user-calls/a1-merge.json');
  await assert.rejects(U.readAt(g, 'user-calls/a1-nowhere.json'), (e) => e.status === 404);
  await assert.rejects(U.readAt(g, 'doc-releases/none.json'), (e) => e.status === 404);
  const live = STORE + ':user-calls/a1-gone.json';
  FILES[live] = 403; READS.length = 0;
  try {
    await assert.rejects(U.readAt(g, 'user-calls/a1-gone.json'), (e) => e.status === 403);
    assert.deepEqual(READS, ['get ' + live]);
  } finally { delete FILES[live]; }
});

test('a manual invitation preserves the live record, guards concurrent changes and produces a signed note request', async () => {
  const before = window.GH;
  const c = { ...CALLS['a1-open.json'], _repo: STORE, _path: 'user-calls/a1-open.json', open: true };
  const writes = [];
  window.GH = class {
    async get() { return { text: JSON.stringify({ ...CALLS['a1-open.json'], brief: 'Latest' }), sha: 'abc' }; }
    async save(path, body, message, opts) { writes.push({ path, record: JSON.parse(body), opts }); }
  };
  try {
    await assert.rejects(U.addInvite(c, ' ', 'Review?'));
    c.consultation = await U.addInvite(c, 'Code', 'Review?');
    assert.equal(writes.length, 1);
    const [{ path, record, opts }] = writes;
    assert.equal(path, c._path);
    assert.equal(opts.sha, 'abc');
    assert.equal(opts.strict, true);
    assert.equal(record.brief, 'Latest');
    assert.equal(record.status, 'open');
    assert.equal(record.purpose, undefined);
    const text = U.invitation(c, c.consultation.invitees[0]);
    assert.ok(text.includes('Code') && text.includes('Review?') && text.includes('signed comment'));
    assert.ok(text.includes(STORE + ':' + path) && text.includes('tab=comment&item=a1-open'));
  } finally { window.GH = before; }
});

test('a consultation appears under its lead and related inquiries without an owner badge', async () => {
  let factory;
  const doc = { addEventListener: (event, fn) => { if (event === 'alpine:init') fn(); } };
  const source = readFileSync(path.join(repoRoot, 'lib/alpineComponents/inquiries.js'), 'utf8');
  const review = { id: 'a1-review', open: true, purpose: 'consultation', inquiry_record: 'lead-abc123#3',
    related_inquiries: ['other-def456'], consultation: { request: 'Review?' } };
  const owner = { id: 'a1-decision', open: true, inquiry_record: 'lead-abc123' };
  const host = { esc: String, RepoAddress: window.RepoAddress, UserCalls: { ...U, list: async () => [review, owner] } };
  new Function('window', 'document', 'Alpine', source)(host, doc, { data: (_, create) => { factory = create; } });
  const view = factory();
  const lead = { id: 'lead-abc123', status: 'open', calls: [review.id] };
  const other = { id: 'other-def456', status: 'closed' };
  view.rows = [lead, other];
  Object.assign(view, { hasToken: () => true, redraw() {} });
  await view.loadCalls();
  assert.deepEqual(lead.waiting, [owner.id]);
  assert.deepEqual(other.waiting, []);
  assert.deepEqual(view.callIdsOf(other), [review.id]);
  assert.match(view.callsPanel(other), /Requests for comment/);
  assert.match(view.callsPanel(lead), /tab=comment/);
});
