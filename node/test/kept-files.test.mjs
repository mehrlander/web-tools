// The files a view draws from this device's last copy (lib/kits/kept-files.js),
// run with the real gh-api.js, gh-boot.js, gh-auth.js and gh-store.js over a
// fake GitHub that answers trees, contents and blobs as api.github.com does, and
// fake-indexeddb. A page is a new window over the same storage. Each promise of
// the kit is a case here.

import 'fake-indexeddb/auto';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { until } from './bootstrap.mjs';

const read = (f) => readFileSync(path.join(repoRoot, 'lib', f), 'utf8');
const { default: GH } = await import('data:text/javascript;base64,' + Buffer.from(read('gh-api.js')).toString('base64'));
const headers = Object.getOwnPropertyDescriptor(GH.prototype, 'headers'), { req } = GH.prototype;
const REPO = 'me/private', DB = 'web-tools-kept-files';
const A = 'lists/a.json', B = 'lists/b.json', C = 'lists/c.json', ABC = [A, B, C];
const soon = (ms = 25) => new Promise((r) => setTimeout(r, ms));
const shaOf = (t) => createHash('sha1').update('blob ' + Buffer.byteLength(t) + '\0').update(t).digest('hex');

// ── A GitHub, and this browser's storage ────────────────────────────────────
let git, calls, storage, tab, broken;
const treeOf = (dir) => JSON.stringify({ tree: Object.entries(git).filter(([p]) => p.startsWith(dir + '/')).map(([p, t]) => ({ path: p.slice(dir.length + 1), type: 'blob', sha: shaOf(t), size: Buffer.byteLength(t) })) });
const etagOf = (body) => '"' + shaOf(body) + '"';
const json = (body, status = 200, head = {}) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...head } });
async function github(url, { headers: h = {}, method = 'GET' } = {}) {
  const at = decodeURIComponent(url.replace('https://api.github.com/repos/' + REPO + '/', '').replace(/[?&]media=raw$/, ''));
  calls.push(method === 'GET' ? at.replace(/\?ref=main$/, '') : method + ' ' + at);
  const out = await broken?.(at);
  if (out) return out;
  if (method === 'PUT') return json({ content: { sha: 'new' } });
  const blob = /^git\/blobs\/(\w+)/.exec(at), file = /^contents\/(.+)\?/.exec(at), dir = /^git\/trees\/main:(.+)$/.exec(at);
  if (blob) { const t = Object.values(git).find((x) => shaOf(x) === blob[1]); return new Response(t, { headers: { 'content-type': 'application/vnd.github.raw' } }); }
  if (file) {
    const t = git[file[1]];
    if (t == null) return json({ message: 'Not Found' }, 404);
    return json({ sha: shaOf(t), size: Buffer.byteLength(t), content: t.length > 900 ? '' : Buffer.from(t).toString('base64') });
  }
  const tree = treeOf(dir[1]), etag = etagOf(tree);
  return h['If-None-Match'] === etag ? new Response(null, { status: 304 }) : json(tree, 200, { etag });
}
const failing = (status, head = {}) => () => { if (!status) throw new TypeError('Failed to fetch'); return json({ message: 'no' }, status, head); };

const realIdb = indexedDB, real = setTimeout;
const setIdb = (value) => Object.defineProperty(globalThis, 'indexedDB', { value, writable: true, configurable: true, enumerable: true });
beforeEach(async () => {
  git = { [A]: 'a one', [B]: 'b one', [C]: 'c one' }; calls = []; storage = new Map([['ghToken', 'ghp_first_aaaa']]); tab = new Map(); broken = null;
  setIdb(realIdb);
  [globalThis.localStorage, globalThis.sessionStorage] = [storage, tab].map((m) => ({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } }));
  await new Promise((r) => { const q = indexedDB.deleteDatabase(DB); q.onsuccess = q.onerror = r; });
});

// A page of the app: its own window, clients and kits, over what is stored.
async function page() {
  const win = new EventTarget();
  Object.assign(win, { GH, location: { hash: '', search: '', reload() {} }, fetch: github, gh: new (class { async load() {} async get() { return { text: '' }; } async read() {} })() });
  globalThis.window = win;
  Object.defineProperty(GH.prototype, 'headers', headers); GH.prototype.req = req; GH.memoClear();
  // A dropped connection is tried once more after a wait, which no case here needs in full.
  const quick = (fn, ms, ...a) => real(fn, ms === 600 ? 1 : ms, ...a);
  globalThis.setTimeout = quick;
  await new Function('gh', 'window', 'document', 'console', read('gh-boot.js'))(win.gh, win, undefined, console);
  globalThis.fetch = win.fetch;
  for (const f of ['gh-auth.js', 'gh-store.js', 'kits/last-write.js', 'kits/user-calls.js', 'kits/kept-files.js']) new Function('window', read(f))(win);
  win.__notes.length = 0;
  return win;
}
const client = (win, token = storage.get('ghToken')) => new win.GH({ repo: REPO, ref: 'main', token });
// A view: what it was given, in order, and what it shows.
const view = (win, paths = ABC) => {
  const v = { drew: [], on: {} };
  v.feed = win.KeptFiles.feed(paths, (files, { at, kept }) => { v.drew.push([kept ? 'kept' : 'read', ...files.keys()]); v.at ??= at; Object.assign(v.on, Object.fromEntries(files)); }, { job: 'A view' });
  v.read = (how) => v.feed.read(client(win), how);
  return v;
};
// A first visit, stored and left.
const visited = async (paths = ABC) => {
  const v = view(await page(), paths); await v.read(); await keeps(...paths.map((p) => git[p]));
  calls = []; return v;
};
const stored = () => new Promise((res) => {
  const q = indexedDB.open(DB);
  q.onupgradeneeded = () => q.transaction.abort();
  q.onerror = () => res(null);
  q.onsuccess = () => { const s = q.result.transaction('blobs').objectStore('blobs'), k = s.getAllKeys(), v = s.getAll(); v.onsuccess = () => { q.result.close(); res(new Map(k.result.map((x, i) => [x, v.result[i]]))); }; };
});
// What is stored, once `ok` holds of it. The kit keeps a file after it is drawn.
const storedOnce = async (ok, what) => {
  for (const end = Date.now() + 8000; ; await soon(5)) {
    const s = await stored();
    if (ok(s)) return s;
    if (Date.now() > end) assert.fail('timed out waiting for ' + what);
  }
};
const keeps = (...texts) => storedOnce((s) => s && texts.every((t) => s.has(shaOf(t))), 'the copies kept');
const drops = (text) => storedOnce((s) => !s?.has(shaOf(text)), 'the old copy dropped');
const forgotten = () => storedOnce((s) => s === null, 'the database deleted');

// ── What is drawn, and what is asked ────────────────────────────────────────
test('a first visit says there is no kept copy, then draws each file as it arrives, a read each', async () => {
  const win = await page(), v = view(win), from = Date.now();
  const got = await v.read();
  assert.deepEqual(v.drew[0], ['kept'], 'the first call is an empty Map');
  assert.deepEqual(v.drew.slice(1).map((d) => d.length), [2, 2, 2], 'then one file at a time');
  assert.deepEqual(v.on, git);
  assert.deepEqual(calls, ABC.map((p) => 'contents/' + p), 'and no tree: nothing is kept that it could settle');
  assert.deepEqual(got.changed.sort(), ABC);
  assert.ok(got.at >= from && v.feed.at === got.at);
});

test('a second visit draws the kept copy before GitHub answers, asks one read and draws nothing further', async () => {
  await visited();
  let answer; const waits = new Promise((r) => { answer = r; });
  broken = async () => { await waits; };
  const v = view(await page()), from = Date.now(), reading = v.read();
  await until(() => v.drew.length, 'the kept copy, while the read is out');
  assert.deepEqual(v.drew, [['kept', ...ABC]], 'drawn while the read is out');
  assert.deepEqual(v.on, git);
  assert.ok(v.at > 0 && v.at < from, 'with the time it was read');
  assert.equal(v.feed.at, v.at);
  answer();
  const got = await reading;
  assert.deepEqual([got.changed, v.drew.length], [[], 1], 'nothing moved, so nothing is drawn again');
  assert.deepEqual(calls, ['git/trees/main:lists']);
  assert.ok(v.feed.at >= from, 'and what is drawn is now known current');
});

test('one file moved: the tree and that file are read, and that file alone is drawn', async () => {
  await visited();
  git[B] = 'b two';
  const v = view(await page());
  assert.deepEqual((await v.read()).changed, [B]);
  assert.deepEqual(calls, ['git/trees/main:lists', 'git/blobs/' + shaOf('b two')]);
  assert.deepEqual(v.drew, [['kept', ...ABC], ['read', B]]);
  assert.deepEqual(v.on, git);
  await drops('b one');   // the copy it replaced
});

test('files that moved together are drawn together, in the order the view names them', async () => {
  await visited();
  git[A] = 'a two'; git[C] = 'c two';
  broken = async (at) => { if (at.includes(shaOf('a two'))) await soon(20); };
  const v = view(await page());
  await v.read();
  assert.deepEqual(v.drew.at(-1), ['read', A, C]);
});

test('a later read on the same page draws only what moved since, from no storage', async () => {
  const v = await visited();
  v.drew.length = 0;
  await v.read({ cause: 'timer' });
  assert.deepEqual([v.drew, calls], [[], ['git/trees/main:lists']]);
  git[A] = 'a two';
  await v.read({ cause: 'timer' });
  assert.deepEqual(v.drew, [['read', A]]);
});

test('a file over the contents API\'s size is read by its blob, and kept like any other', async () => {
  git[B] = 'b'.repeat(1000);
  await visited();
  const v = view(await page());
  await v.read();
  assert.deepEqual([v.drew, v.on[B].length, calls.length], [[['kept', ...ABC]], 1000, 1]);
});

test('a file its folder no longer lists is drawn as null, which is not an empty file', async () => {
  git[B] = '';
  await visited();
  delete git[C];
  const v = view(await page());
  await v.read();
  assert.equal(v.on[B], '');
  assert.deepEqual([v.drew.at(-1), v.on[C]], [['read', C], null]);
  await drops('c one');
  const next = view(await page());
  await next.read();
  assert.deepEqual(next.drew[0], ['kept', A, B], 'and is not kept');
});

test('files in two folders are settled by a tree each, and a folder with nothing kept is read file by file', async () => {
  git['state/s.json'] = 's one';
  await visited();
  const v = view(await page(), [A, 'state/s.json']);
  await v.read();
  assert.deepEqual(calls.sort(), ['contents/state/s.json', 'git/trees/main:lists']);
  await keeps('s one'); calls = [];
  await view(await page(), [A, 'state/s.json']).read();
  assert.deepEqual(calls.sort(), ['git/trees/main:lists', 'git/trees/main:state']);
});

// ── A read that fails ───────────────────────────────────────────────────────
for (const [name, how, says, head] of [
  ['the connection drops (status 0)', failing(0), /did not answer/],
  ['GitHub refuses the token (401)', failing(401), /refused the token/],
  ['the hour is spent (403)', failing(403, { 'x-ratelimit-remaining': '0' }), /hourly limit/],
  ['GitHub refuses the read (403)', failing(403, { 'x-ratelimit-remaining': '9' }), /refused the read/],
  ['GitHub has no such folder (404)', failing(404), /no such file/],
  ['the answer is cut short', () => json(treeOf('lists').slice(0, 30), 200, { etag: etagOf(treeOf('lists')) }), /could not be parsed/],
]) test('a refresh fails, ' + name + ': the kept copy stays with its age, the reason is given and noted, and the next read recovers', async () => {
  await visited();
  git[A] = 'a two';
  broken = how;
  const win = await page(), v = view(win);
  let asked = false; win.ghAuth.onFail(() => (asked = true));
  const e = await v.read().then(() => null, (x) => x);
  assert.match(e.why, says);
  assert.deepEqual(e.failed, ABC);
  assert.deepEqual([v.drew, v.on[A]], [[['kept', ...ABC]], 'a one']);
  assert.equal(v.feed.at, v.at, 'the age is still the kept copy\'s');
  assert.equal(win.__notes.length, 1);
  assert.match(win.__notes[0].why, /^Shown as last read: lists\/a\.json/);
  assert.equal(win.__notes[0].job, 'A view');
  assert.equal(asked, false, 'the page\'s token prompt does not take the rows away');
  broken = null;
  await v.read();
  assert.equal(v.on[A], 'a two');
});

test('a first visit that fails draws nothing and says so, unlike an empty file', async () => {
  for (const [status, says] of [[0, /did not answer/], [403, /refused/], [404, /no such file/]]) {
    broken = failing(status);
    const win = await page(), v = view(win, [A]);
    let asked = false; win.ghAuth.onFail(() => (asked = true));
    await assert.rejects(() => v.read(), (e) => says.test(e.why) && e.status === status);
    assert.deepEqual([v.drew, v.feed.at], [[['kept']], 0]);
    assert.equal(asked, status === 403, 'with nothing to keep on screen, a refused token is the page\'s to ask about');
  }
  broken = null; git[A] = '';
  const v = view(await page(), [A]);
  await v.read();
  assert.deepEqual([v.on, v.drew.length], [{ [A]: '' }, 2]);
});

test('a file cut short on the way is neither drawn nor kept, and is read again next time', async () => {
  await visited();
  git[B] = 'b two, longer'; const sha = shaOf(git[B]);
  broken = (at) => at.includes(sha) && new Response('b two', { headers: { 'content-type': 'application/vnd.github.raw' } });
  const win = await page(), v = view(win);
  await assert.rejects(() => v.read(), (e) => /cut short/.test(e.why) && e.failed.join() === B);
  assert.equal(v.on[B], 'b one');
  await soon();
  assert.equal((await stored()).has(sha), false);
  broken = null;
  await v.read();
  assert.equal(v.on[B], 'b two, longer');
});

test('one of several files fails: the others are drawn and kept, and the age stays that of the oldest', async () => {
  await visited();
  git[A] = 'a two'; git[B] = 'b two';
  broken = (at) => at.includes(shaOf('b two')) && failing(500)();
  const v = view(await page());
  await assert.rejects(() => v.read(), (e) => e.failed.join() === B);
  assert.deepEqual([v.on[A], v.on[B]], ['a two', 'b one']);
  assert.equal(v.feed.at, v.at);
  await keeps('a two'); broken = null; calls = [];
  const next = view(await page());
  await next.read();
  assert.deepEqual([next.drew, calls.length], [[['kept', ...ABC], ['read', B]], 2]);
});

test('a view that cannot draw a file leaves it unkept, and the read says so', async () => {
  const win = await page(), feed = win.KeptFiles.feed([A], (files) => { if (files.size) throw new Error('not a list'); });
  await assert.rejects(() => feed.read(client(win)), (e) => e.why === 'not a list');
  await soon();
  assert.equal(await stored(), null);
});

// ── Whose copy it is ────────────────────────────────────────────────────────
test('signing out drops what the token read, and the copy is gone from the device', async () => {
  const win = await page();
  await view(win).read();
  assert.equal((await keeps('a one')).get(shaOf('a one')), 'a one');
  win.ghAuth.clear();
  await forgotten();   // though this page holds it open
  assert.equal(storage.has('wt:kept'), false);
});

// What is in each of these databases, as 1 or 0, after putting a private text in it.
const stores = (win, names) => ({
  fill: () => Promise.all(names.map((n) => win.UserCalls.shaStore(n).putMany([['s1', 'private']]))),
  held: async () => (await Promise.all(names.map(async (n) => (await win.UserCalls.shaStore(n).getMany(['s1'])).size))).join(''),
  async empty() {
    let now;
    for (const end = Date.now() + 8000; Date.now() < end && /1/.test(now = await this.held());) await soon(5);
    assert.equal(now, '0'.repeat(names.length), names.join());
  },
});

test('signing out deletes every web-tools- store, one no file names among them, and a new token deletes none', async () => {
  const win = await page(), all = ['web-tools-' + randomUUID(), 'web-tools-user-calls', 'wt-program-paths'], mine = stores(win, all), others = stores(win, ['traffic-store', 'another-web-tools-page']);
  await mine.fill(); await others.fill();
  win.ghAuth.save('ghp_second_bbbb'); await soon();
  assert.equal(await mine.held(), '111');
  win.ghAuth.clear();
  await mine.empty();
  assert.equal(await others.held(), '11', 'a store of another name is left');
});

test('a sign-out made by a page without gh-auth.js deletes them as the next page loads', async () => {
  const names = ['web-tools-' + randomUUID(), 'wt-program-paths'];
  await visited();
  await stores(window, names).fill();
  storage.delete('ghToken');
  await stores(await page(), names).empty();
});

test('a page reloaded before the browser lists its databases leaves the rest to the next one, once', async () => {
  const names = ['web-tools-' + randomUUID()], win = await page();
  await stores(win, names).fill();
  setIdb({ open: (...a) => realIdb.open(...a), deleteDatabase: (n) => realIdb.deleteDatabase(n), databases: () => new Promise(() => {}) });
  win.ghAuth.clear(); await soon();
  assert.equal(await stores(win, names).held(), '1');
  setIdb(realIdb);
  await stores(await page(), names).empty();
  await until(() => !storage.has('wt:signedOut'), 'nothing left to do');
  await stores(win, names).fill();
  assert.equal(await stores(await page(), names).held(), '1');
});

test('where the browser does not list its databases, signing out deletes each one lib/ and the app name', async () => {
  const kits = readdirSync(path.join(repoRoot, 'lib'), { recursive: true }).filter((f) => /\.js$/.test(f)).map(read).filter((t) => t.includes('shaStore'));
  kits.push(readFileSync(path.join(repoRoot, 'app/index.html'), 'utf8'));
  const named = [...new Set(kits.flatMap((t) => [...t.matchAll(/(?:shaStore(?:\?\.)?\(|(?:DB|STORE) = |cache: )'((?:web-tools|wt)-[\w-]+)'/g)].map((m) => m[1])))].filter((n) => n !== DB);
  assert.ok(named.length >= 10, 'found: ' + named);
  setIdb({ open: (...a) => realIdb.open(...a), deleteDatabase: (n) => realIdb.deleteDatabase(n) });
  const win = await page(), each = stores(win, named);
  await each.fill();
  win.ghAuth.clear();
  await each.empty();
});

test('another token never sees the first one\'s copy, however the token was changed', async () => {
  await visited();
  storage.set('ghToken', 'ghp_second_bbbb');   // by a page without gh-auth.js
  const v = view(await page());
  await forgotten();   // dropped as the next page loads
  await v.read();
  assert.deepEqual(v.drew[0], ['kept'], 'nothing kept');
  const win = await page(), other = [];
  await soon();
  await win.KeptFiles.feed([A], (files, { kept }) => { if (kept) other.push(...files.keys()); }).read(client(win, 'ghp_third_cccc'));
  assert.deepEqual(other, [], 'nor by a client carrying one of its own');
});

test('a read under way when the token changes draws nothing more and keeps nothing', async () => {
  const win = await page(), v = view(win);
  let answer; const waits = new Promise((r) => { answer = r; });
  broken = async () => { await waits; };
  const reading = v.read(); await until(() => calls.length, 'the read to be out');
  win.ghAuth.save('ghp_second_bbbb'); answer();
  await assert.rejects(() => reading, /token changed/);
  await soon();
  assert.deepEqual([v.on, await stored()], [{}, null]);
});

test('nor does one that had drawn some of its files', async () => {
  const win = await page(), v = view(win, [A, B]);
  let answer; const waits = new Promise((r) => { answer = r; });
  broken = async (at) => { if (at.includes(B)) await waits; };
  const reading = v.read(); await until(() => A in v.on, 'the first file drawn');
  win.ghAuth.clear(); answer();
  await assert.rejects(() => reading, /token changed/);
  await soon();
  assert.deepEqual([v.on, await stored(), storage.has('wt:kept')], [{ [A]: 'a one' }, null, false]);
});

test('an answer kept under a name is this token\'s alone, and goes with it', async () => {
  const win = await page(), gh = client(win), known = async (g) => [...await win.KeptFiles.recall(g, ['merged:1', 'merged:2'])];
  assert.deepEqual(await known(gh), []);
  await win.KeptFiles.remember(gh, [['merged:1', '2026-12-01']]);
  assert.deepEqual(await known(gh), [['merged:1', '2026-12-01']]);
  assert.deepEqual(await known(Object.assign(client(win), { repo: 'me/other' })), [], 'nor is it another repository\'s');
  const other = client(win, 'ghp_third_cccc');
  await win.KeptFiles.remember(other, [['merged:2', 'x']]);
  assert.deepEqual([await known(other), await known(gh)], [[], [['merged:1', '2026-12-01']]], 'a token this browser does not save keeps nothing');
  win.ghAuth.clear();
  await forgotten();
});

test('the token is not in what is kept', async () => {
  await visited();
  const all = JSON.stringify([...(await stored()), storage.get('wt:kept')]);
  assert.equal(all.includes('ghp_first'), false);
});

// ── Storage ─────────────────────────────────────────────────────────────────
for (const [name, breaks] of [
  ['is not there', () => setIdb(undefined)],
  ['will not open', () => { setIdb({ open() { const r = {}; real(() => r.onerror?.()); return r; }, deleteDatabase() { throw new Error('blocked'); } }); }],
  ['throws', () => { setIdb({ open() { throw new Error('blocked'); } }); globalThis.localStorage.setItem = () => { throw new Error('blocked'); }; }],
]) test('storage that ' + name + ': every visit reads and draws, and the view is not told', async () => {
  breaks();
  for (let i = 0; i < 2; i++) {
    calls = [];
    const v = view(await page());
    await v.read(); await soon();
    assert.deepEqual([v.on, calls.length], [git, 3]);
  }
});

test('storage that is full keeps the older copies whole, and the page still draws the new', async () => {
  await visited();
  git[A] = 'a two';
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (v, k) { if (v === 'a two') throw new DOMException('full', 'QuotaExceededError'); return put.call(this, v, k); };
  try {
    const win = await page(), v = view(win);
    await v.read(); await soon();
    assert.equal(v.on[A], 'a two');
    assert.match(win.__notes.at(-1).why, /keeps no copy/);
  } finally { IDBObjectStore.prototype.put = put; }
  const next = view(await page());
  await next.read();
  assert.deepEqual([next.drew[0], next.drew[1], next.on[A]], [['kept', ...ABC], ['read', A], 'a two']);
});

test('what is kept has a bound: the files longest unread go first', async () => {
  const big = 'x'.repeat(9e6);
  for (const n of ['1', '2', '3']) {
    git['big/' + n + '.json'] = n + big;
    await view(await page(), ['big/' + n + '.json']).read(); await keeps(n + big);
  }
  const all = await drops('1' + big);
  assert.deepEqual(['1', '2', '3'].map((n) => all.has(shaOf(n + big))), [false, true, true]);
});

// ── What this page saved ────────────────────────────────────────────────────
// A page that has visited, and saves A while GitHub goes on naming the old one.
const saving = async () => {
  await visited();
  const win = await page(), v = view(win);
  await v.read();
  const save = (text) => { win.LastWrite.wrote(REPO, A, { was: shaOf(git[A]), sha: shaOf(text), text }, 'main'); return text; };
  calls = []; v.drew.length = 0;
  return { win, v, save };
};
test('a save is drawn by the next read, though GitHub still names the version it replaced', async () => {
  const { v, save } = await saving(), mine = save('a mine');
  await v.read();
  assert.deepEqual([v.drew, v.on[A], calls], [[['read', A]], mine, ['git/trees/main:lists']], 'from the text the page holds');
  await v.read();
  assert.deepEqual(v.on[A], mine, 'and is not undone');
  await keeps(mine);
});
test('a save made while a read is out is drawn by that read', async () => {
  const { v, save } = await saving();
  let mine; broken = async () => { broken = null; mine = save('a mine'); git[C] = 'c two'; };
  const got = await v.read();
  assert.deepEqual([v.on[A], v.on[C], got.changed.sort()], [mine, 'c two', [A, C]]);
});
test('a first read that lags behind a save draws the save', async () => {
  const win = await page(), v = view(win, [A]);
  win.LastWrite.wrote(REPO, A, { was: shaOf('a one'), sha: shaOf('a mine'), text: 'a mine' }, 'main');
  await v.read();
  assert.equal(v.on[A], 'a mine');
});
test('a page loaded again inside the lag does not bring the older copy back, and one past it believes GitHub', async (t) => {
  const { v, save } = await saving(), mine = save('a mine');
  await v.read(); await keeps(mine);
  const next = view(await page());
  await next.read();
  assert.deepEqual(next.drew, [['kept', ...ABC]]);
  assert.equal(next.on[A], mine);
  const from = Date.now(); t.mock.method(Date, 'now', () => from + 11 * 60000);
  await next.read();
  assert.equal(next.on[A], 'a one');
});
test('what a tab holds of its saves goes with the token', async () => {
  const { win, save } = await saving(); save('a mine');
  assert.match(tab.get('wt:lastWrite'), /a\.json/);
  win.ghAuth.clear();
  assert.equal(tab.size, 0);
});

// ── Two readers ─────────────────────────────────────────────────────────────
test('two views asking at the same moment share each request, and one view asked twice reads once', async () => {
  await visited();
  git[A] = 'a two';
  broken = async () => { await soon(20); };
  const win = await page(), one = view(win), two = view(win, [A, B]);
  const twice = [one.read(), one.read()];
  await Promise.all([...twice, two.read()]);
  assert.equal(twice[0], twice[1]);
  assert.deepEqual(calls, ['git/trees/main:lists', 'git/blobs/' + shaOf('a two')]);
  assert.deepEqual([one.on, two.on[A]], [git, 'a two']);
});

test('two tabs writing at once lose none of each other\'s files, and a stale one cannot undo a newer', async () => {
  const [w1, w2] = [await page(), await page()];
  globalThis.window = w1;
  await Promise.all([view(w1, [A, B]).read(), view(w2, [C]).read()]);
  const ix = JSON.parse((await keeps('a one', 'b one', 'c one')).get('index'));
  assert.deepEqual(Object.keys(ix.files).sort(), ABC.map((p) => REPO + '@main:' + p));
  // A tree that lags names the older sha again. Its text is gone, so the newer entry stands.
  const late = view(w1); await late.read(); await soon();
  git[A] = 'a two'; await view(w2).read(); await keeps('a two');
  git[A] = 'a one'; await late.read(); await soon();
  git[A] = 'a two';
  const v = view(await page()); await v.read();
  assert.deepEqual([v.drew, v.on[A]], [[['kept', ...ABC]], 'a two']);
});

// ── Drawing, never writing ──────────────────────────────────────────────────
test('nothing a view is given can be saved from: no sha, and a save that is not strict is refused', async () => {
  const win = await page(), given = [];
  const feed = win.KeptFiles.feed([A], (files, how) => given.push(how));
  const got = await feed.read(client(win));
  for (const o of [got, ...given, feed]) assert.equal(JSON.stringify(o).includes(shaOf('a one')), false);
  const gh = client(win); calls = [];
  await assert.rejects(async () => gh.save(A, 'mine', 'edit'), /kept copy/);
  assert.deepEqual(calls, [], 'before any request');
  await gh.save(A, 'mine', 'edit', { sha: (await gh.get(A, GH.FRESH)).sha, strict: true });
  await gh.save(B, 'mine', 'edit');
  assert.deepEqual(calls, ['contents/' + A, 'PUT contents/' + A, 'PUT contents/' + B], 'a strict save goes, and so does one of a file no view draws');
});

test('the read is a job, and every call it makes is in the traffic record as that job\'s', async () => {
  await visited();
  git[A] = 'a two';
  const win = await page();
  await view(win).read({ cause: 'tap' });
  const job = win.__jobs.find((j) => j.name === 'A view');
  assert.deepEqual([job.cause, job.state, job.calls], ['tap', 'done', 2]);
  assert.deepEqual(win.__traffic.map((r) => r.job), [job.id, job.id]);
});

test('a listed file that does not exist is null on a first visit too', async () => {
  delete git[B];
  const v = view(await page(), [A, B, 'other/d.json']);
  git['other/e.json'] = 'e';
  await v.read();
  assert.deepEqual(v.on, { [A]: 'a one', [B]: null, 'other/d.json': null });
});
