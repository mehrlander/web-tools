// The folders of records drawn from this device's last copy: the user calls,
// the inquiry records, and the matters and held documents with their
// propositions (lib/kits/user-calls.js, inquiry-records.js, matters.js,
// doc-releases.js, propositions.js, over kits/kept-files.js and last-write.js).
// Run with the real gh-api.js and gh-store.js over a fake GitHub that answers
// trees, contents and blobs, and can answer a tree as it was before the last
// write, and fake-indexeddb. A page is a new window over the same storage.

import 'fake-indexeddb/auto';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const read = (f) => readFileSync(path.join(repoRoot, 'lib', f), 'utf8');
const { default: GH } = await import('data:text/javascript;base64,' + Buffer.from(read('gh-api.js')).toString('base64'));
const API = 'https://api.github.com/repos/mehrlander/web-tools-private/';
const shaOf = (t) => createHash('sha1').update('blob ' + Buffer.byteLength(t) + '\0').update(t).digest('hex');
const soon = (ms = 25) => new Promise((r) => setTimeout(r, ms));
const later = () => { let go; const wait = new Promise((r) => { go = r; }); return { wait, go }; };

const call = (id, more = {}) => JSON.stringify({ schema: 'user-call/1', id, status: 'open', created: '2026-12-0' + id.slice(-1), question: id + '?', ...more });
const record = (id, status = 'open') => `---\nid: ${id}\ntitle: ${id}\nstatus: ${status}\n---\n# ${id}\n`;
const matter = (id, more = {}) => JSON.stringify({ schema: 'matter/1', id, title: id, why: 'A reason.', status: 'open', created: 'c', updated: 'u', releases: [{ id: 'aaaaaaaa-one' }], sessions: ['aaaaaaaa'], ...more });
const hold = (id) => JSON.stringify({ schema: 'doc-hold/1', id, status: 'held', created: 'c', file: 'me/x:docs/a.md', edits: [{ from: 'a', to: 'b' }, { from: 'c', to: 'd' }] });
const proposition = (n) => JSON.stringify({ schema: 'proposition/1', n, title: 'P' + n, why: 'A reason.', status: 'open', created: 'c', updated: 'v', sessions: ['aaaaaaaa'], pairs: [],
  documents: [{ status: 'held', draft: 1, file: 'me/x:docs/b.md', session: 'aaaaaaaa', slug: 'b', edits: [{ from: 'e', to: 'f' }] }] });

let git, behind, calls, storage, broken;
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
async function github(url, { method = 'GET', body } = {}) {
  const at = decodeURIComponent(url.replace(API, '').replace(/[?&]media=raw$/, ''));
  calls.push((method === 'GET' ? '' : method + ' ') + at.replace(/\?ref=main$/, ''));
  const out = await broken?.(at);
  if (out) return out;
  const file = /^contents\/([^?]+)/.exec(at)?.[1], dir = /^git\/trees\/main:(.+)$/.exec(at)?.[1], blob = /^git\/blobs\/(\w+)/.exec(at)?.[1];
  if (method === 'PUT') {
    const b = JSON.parse(body), text = Buffer.from(b.content, 'base64').toString();
    if ((b.sha || null) !== (git[file] == null ? null : shaOf(git[file]))) return json({ message: 'does not match' }, 409);
    git[file] = text;
    return json({ content: { sha: shaOf(text) } });
  }
  if (blob) { const t = [...Object.values(git), ...Object.values(behind || {})].find((x) => shaOf(x) === blob); return t == null ? json({ message: 'Not Found' }, 404) : new Response(t, { headers: { 'content-type': 'application/vnd.github.raw' } }); }
  if (file) return git[file] == null ? json({ message: 'Not Found' }, 404) : json({ sha: shaOf(git[file]), size: git[file].length, content: Buffer.from(git[file]).toString('base64') });
  const files = Object.entries(behind || git).filter(([p]) => p.startsWith(dir + '/') && !p.slice(dir.length + 1).includes('/'));
  return files.length ? json({ tree: files.map(([p, t]) => ({ path: p.slice(dir.length + 1), type: 'blob', sha: shaOf(t) })) }) : json({ message: 'Not Found' }, 404);
}

beforeEach(async () => {
  calls = []; behind = null; broken = null; storage = new Map([['ghToken', 'ghp_first_aaaa']]);
  git = { 'user-calls/c1.json': call('c1'), 'user-calls/c2.json': call('c2'), 'user-calls/c2.answers.jsonl': '{"answer":"Yes"}\n',
          'inquiries/a-aaaaaa.md': record('a-aaaaaa'), 'inquiries/b-bbbbbb.md': record('b-bbbbbb'),
          'matters/one.json': matter('one'), 'doc-holds/aaaaaaaa-one.json': hold('aaaaaaaa-one'),
          'propositions/ids.json': '{}', 'propositions/7.json': proposition(7) };
  globalThis.localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => { storage.set(k, String(v)); }, removeItem: (k) => { storage.delete(k); } };
  for (const { name } of await indexedDB.databases()) await new Promise((r) => { const q = indexedDB.deleteDatabase(name); q.onsuccess = q.onerror = q.onblocked = r; });
});
async function page() {
  const win = Object.assign(new EventTarget(), { GH, TOKEN: storage.get('ghToken'), notes: [], gh: new (class { async load() {} })() });
  win.__note = (e, how) => win.notes.push(how.why);
  globalThis.window = win; globalThis.fetch = github; GH.memoClear();
  for (const f of ['gh-store.js', ...['last-write', 'user-calls', 'kept-files', 'inquiry-records', 'matters', 'propositions', 'doc-releases'].map((k) => 'kits/' + k + '.js')]) new Function('window', 'gh', read(f))(win, win.gh);
  return win;
}
const client = (win) => new win.GH({ repo: 'mehrlander/web-tools-private', ref: 'main', token: win.TOKEN });
// GitHub, slower than this device.
const slow = async (at) => { if (/^git\/trees/.test(at)) await soon(); };
// The kits' lists, each by what names one of its records and the state a reader would see.
const LISTS = {
  calls: { list: (w, o) => w.UserCalls.list({ token: w.TOKEN, ...o }), says: (l) => l.map((c) => c.id + (c.open ? '' : ' answered')).join(), edit: () => { git['user-calls/c1.json'] = call('c1', { status: 'closed' }); }, then: 'c2 answered,c1 answered' },
  inquiries: { list: (w, o) => w.InquiryRecords.readAll(client(w), o), says: (l) => l.records.map((r) => r.name + /status: (\w+)/.exec(r.text)[1]).join(), edit: () => { git['inquiries/b-bbbbbb.md'] = record('b-bbbbbb', 'closed'); }, then: 'a-aaaaaa.mdopen,b-bbbbbb.mdclosed' },
  matters: { list: (w, o) => w.Matters.list({ token: w.TOKEN, ...o }), says: (l) => l.map((m) => m.id + ' ' + m.status).join(), edit: () => { git['matters/one.json'] = matter('one', { status: 'dropped' }); }, then: '7 open,one dropped' },
  holds: { list: (w, o) => w.DocReleases.list({ token: w.TOKEN, ...o }), says: (l) => l.map((r) => r.id + ' ' + r.undecided).join(), edit: () => { git['propositions/7.decisions.jsonl'] = '{"document":1,"draft":1,"decisions":[{"edit":1,"decision":"confirmed"}]}\n'; }, then: 'aaaaaaaa-one 1,2,7-1 ' },
};
// A view of one: what it was given, in order.
const view = (win, L) => { const v = { given: [] }; v.read = async (o = {}) => { v.last = await L.list(win, { ...o, kept: (l, at) => v.given.push(['kept', L.says(l), at]) }); v.given.push(['read', L.says(v.last)]); return v.last; }; return v; };

for (const [name, L] of Object.entries(LISTS)) {
  test(name + ': a second visit gives the records as last read, with when, before GitHub answers, then what moved', async () => {
    const first = view(await page(), L), from = Date.now();
    await first.read(); await soon();
    assert.equal(first.given.length, 1, 'nothing is kept on a first visit');
    const was = first.given[0][1];
    L.edit(); calls = [];
    const gate = later(); broken = async (at) => { if (/^git\/trees/.test(at)) await gate.wait; };
    const v = view(await page(), L), reading = v.read();
    await soon();
    assert.equal(v.given.length, 1, 'while the read is out');
    assert.deepEqual(v.given[0].slice(0, 2), ['kept', was]);
    assert.ok(v.given[0][2] >= from && v.given[0][2] <= Date.now());
    gate.go(); await reading;
    assert.deepEqual(v.given[1], ['read', L.then]);
    assert.equal(calls.filter((c) => /blobs/.test(c)).length, 1, 'one record moved, one blob read: ' + calls);
  });

  test(name + ': a refresh that fails gives the last records and then the failure, and a first read that fails gives none', async () => {
    broken = () => { throw new TypeError('Failed to fetch'); };
    const first = view(await page(), L);
    await assert.rejects(() => first.read(), (e) => e.status === 0);
    assert.deepEqual(first.given, []);
    broken = null;
    await first.read({ fresh: true }); await soon();
    broken = () => json({ message: 'no' }, 403);
    const v = view(await page(), L);
    await assert.rejects(() => v.read(), (e) => e.status === 403);
    assert.deepEqual(v.given.map((g) => g[0]), ['kept']);
  });

  test(name + ': another token never sees the first one\'s records', async () => {
    await view(await page(), L).read(); await soon();
    storage.set('ghToken', 'ghp_second_bbbb');
    const v = view(await page(), L);
    await v.read();
    assert.deepEqual(v.given.map((g) => g[0]), ['read']);
  });

  test(name + ': a list that has not moved says so', async () => {
    await view(await page(), L).read(); await soon();
    broken = slow;
    const win = await page();
    let kept;
    const now = await L.list(win, { kept: (l) => { kept = l; } });
    assert.ok(now.rev && now.rev === kept.rev);
  });
}

test('a record that did not read is named among the last ones too, and read again', async () => {
  broken = (at) => at.includes(shaOf(git['user-calls/c1.json'])) && json({ message: 'no' }, 500);
  await LISTS.calls.list(await page()); await soon();
  broken = slow;
  let kept;
  const win = await page(), now = await LISTS.calls.list(win, { kept: (l) => { kept = l; } });
  assert.deepEqual([kept.map((c) => c.id), kept.unread.map((u) => u.id)], [['c2'], ['c1']]);
  assert.deepEqual([now.length, now.unread, win.notes], [2, undefined, []]);
  assert.notEqual(now.rev, kept.rev);
});

test('a record that has not moved is the same object from the last list to the next, for calls and held documents', async () => {
  for (const L of [LISTS.calls, LISTS.holds]) await L.list(await page());
  await soon(); broken = slow;
  const win = await page();
  LISTS.calls.edit(); LISTS.holds.edit();
  for (const [L, still, moved] of [[LISTS.calls, 'c2', 'c1'], [LISTS.holds, 'aaaaaaaa-one', '7-1']]) {
    let kept;
    const now = await L.list(win, { kept: (l) => { kept = l; } }), of = (l, id) => l.find((x) => x.id === id);
    assert.equal(of(now, still), of(kept, still));
    assert.notEqual(of(now, moved), of(kept, moved));
  }
});

// ── A save, and a tree that lags behind it ──────────────────────────────────
const answer = (win) => client(win).save('user-calls/c1.answers.jsonl', '{"answer":"No"}\n', 'answer', { strict: true });

test('a call answered here is answered in the next list, though GitHub still answers with the folder as it was', async () => {
  const win = await page();
  await LISTS.calls.list(win); await soon();
  behind = { ...git };
  await answer(win);
  calls = [];
  const now = await LISTS.calls.list(win, { fresh: true });
  assert.equal(LISTS.calls.says(now), 'c2 answered,c1 answered');
  assert.deepEqual(calls, ['git/trees/main:user-calls'], 'its text is the one this page wrote');
  await soon();
  // What is kept is the list with the answer in it.
  broken = slow;
  const next = view(await page(), LISTS.calls);
  await next.read();
  assert.equal(next.given[0][1], 'c2 answered,c1 answered');
  // Past the lag GitHub has it, and what others do since stands.
  behind = null; delete git['user-calls/c1.answers.jsonl']; git['user-calls/c1.json'] = call('c1', { question: 'Again?' });
  assert.equal(LISTS.calls.says(await LISTS.calls.list(await page())), 'c2 answered,c1');
});

test('a list asked for before a save, and answered after it, holds the save', async () => {
  const win = await page();
  const tree = later(); broken = async (at) => { if (/^git\/blobs/.test(at)) await tree.wait; };
  const reading = LISTS.calls.list(win);
  await soon();
  broken = null; await answer(win); tree.go();
  assert.equal(LISTS.calls.says(await reading), 'c2 answered,c1 answered');
});

test('a decision given here stands in the held documents and their matters, over a tree that lags', async () => {
  const win = await page();
  await LISTS.holds.list(win); await LISTS.matters.list(win);
  behind = { ...git };
  await client(win).save('propositions/7.decisions.jsonl', '{"document":1,"draft":1,"decisions":[{"edit":1,"decision":"confirmed"}]}\n', 'decide', { strict: true });
  await client(win).save('doc-holds/aaaaaaaa-one.decisions.jsonl', '{"decisions":[{"edit":2,"decision":"discarded"}]}\n', 'decide', { strict: true });
  assert.equal(LISTS.holds.says(await LISTS.holds.list(win, { fresh: true })), 'aaaaaaaa-one 1,7-1 ');
});
