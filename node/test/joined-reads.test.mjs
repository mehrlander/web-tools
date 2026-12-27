// Many small files read in few requests (lib/gh-fetch.js, joinedText and textAt),
// and the stores that read theirs so (lib/kits/kept-files.js, `text`). Run with
// the real client over a fake GitHub that answers the joined queries, and
// fake-indexeddb. A page is a new window over the same storage.

import 'fake-indexeddb/auto';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, runLib, until } from './bootstrap.mjs';
import { fakeGH, blobSha } from './fake-gh.mjs';

const STORE = 'mehrlander/web-tools-private';
const call = (i, more = {}) => ({ schema: 'user-call/1', id: 'c' + i, status: 'open', created: '2026-12-01', question: 'Déjà vu ' + i + '?', ...more });
const calls = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['user-calls/c' + i + '.json', call(i)]));

// Job names come from the real ledger, run once on a window of its own.
class Loader { async load() {} async get() { return { text: '', sha: '', size: 0 }; } async read() {} }
const ledger = Object.assign(new EventTarget(), { gh: new Loader(), fetch: async () => new Response(''), location: { hash: '' } });
// own way: gh-boot.js takes a loader as well as a window
await new Function('gh', 'window', 'document', readFileSync(path.join(repoRoot, 'lib/gh-boot.js'), 'utf8'))(ledger.gh, ledger, undefined);

let gh, storage, notes, senders, token;
const github = (files, answers = {}) => {
  gh = fakeGH({ files, answers: { ...answers, 'POST /graphql': (r) => { senders.push(ledger.__jobOf()?.job?.name); return answers['POST /graphql']; } } });
};
beforeEach(async () => {
  storage = new Map(); notes = []; senders = [];
  token = 'ghp_' + Math.random();   // a refusal is remembered for its token
  globalThis.localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => { storage.set(k, String(v)); }, removeItem: (k) => { storage.delete(k); } };
  for (const { name } of await indexedDB.databases()) await new Promise((r) => { const q = indexedDB.deleteDatabase(name); q.onsuccess = q.onerror = q.onblocked = r; });
});
function page() {
  const win = Object.assign(new EventTarget(), { GH: gh.GH, TOKEN: token, gh: new Loader(), __job: ledger.__job, __jobOf: ledger.__jobOf, __note: (e, how) => notes.push(how.why) });
  globalThis.window = win;
  gh.requests.length = 0;
  return runLib(win, ...['last-write', 'user-calls', 'kept-files', 'inquiry-records', 'propositions', 'matters', 'doc-releases'].map((k) => 'lib/kits/' + k + '.js'));
}
const client = (win, more) => new win.GH({ repo: STORE, token: win.TOKEN, ...more });
const joined = () => gh.requests.filter((r) => r.full === '/graphql').map((r) => Object.keys(r.body.variables).length - 2);
const alone = () => gh.requests.filter((r) => /git\/blobs|contents/.test(r.path)).length;
const ids = (list) => list.map((c) => c.id).sort().join();

test('a store of 120 files this device lacks takes the listing and three requests, and each text is the file as it is', async () => {
  github({ ...calls(120), 'user-calls/c7.answers.jsonl': '{"answer":"Yes"}\n' });
  const list = await page().UserCalls.list();
  assert.deepEqual([joined(), alone(), gh.requests.length], [[50, 50, 21], 0, 4], 'an answers file goes with the calls');
  assert.equal(list.length, 120);
  assert.equal(list.unread, undefined);
  assert.deepEqual([list.find((c) => c.id === 'c7').open, list.find((c) => c.id === 'c8').question], [false, 'Déjà vu 8?']);
});

test('what is kept already is not asked for, a few that moved are read alone, and many together', async () => {
  github(calls(30));
  await page().UserCalls.list();
  let win = page();
  assert.equal((await win.UserCalls.list()).length, 30);
  assert.deepEqual([joined(), alone()], [[], 0]);
  const move = (n, word) => { for (let i = 0; i < n; i++) gh.files['user-calls/c' + i + '.json'] = call(i, { question: word }); };
  move(3, 'moved'); win = page();
  assert.equal((await win.UserCalls.list()).filter((c) => c.question === 'moved').length, 3);
  assert.deepEqual([joined(), alone()], [[], 3]);
  move(12, 'again'); win = page();
  assert.equal((await win.UserCalls.list()).filter((c) => c.question === 'again').length, 12);
  assert.deepEqual([joined(), alone()], [[12], 0]);
});

test('a file cut short is read alone, whole, and the rest are not', async () => {
  github({ ...calls(20), 'user-calls/c3.json': call(3, { question: 'x'.repeat(600e3) }) });
  const list = await page().UserCalls.list();
  assert.deepEqual([joined(), alone()], [[20], 1]);
  assert.equal(list.find((c) => c.id === 'c3').question.length, 600e3);
});

test('a text that is not the file byte for byte is not taken: the file is read alone', async () => {
  github({ 'a/bytes': new Uint8Array([0x7b, 0xff, 0x7d]), 'a/mark': '\uFEFF{}', ...Object.fromEntries([...'bcdefghi'].map((x) => ['a/' + x, x])) });
  const win = page(), texts = await Promise.all(Object.values(gh.files).map((v) => win.KeptFiles.text(client(win), blobSha(v))));
  assert.deepEqual(texts, ['{\uFFFD}', '{}', ...'bcdefghi'], 'the first is no UTF-8, and a byte order mark is not text');
  assert.deepEqual([joined(), alone()], [[10], 1]);
});

test('where GraphQL is refused every file is read alone, it is asked once, and nothing is called missing', async () => {
  github({ ...calls(20), ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => ['inquiries/r-' + i + '.md', 'x' + i])) }, { 'POST /graphql': 403 });
  const win = page(), list = await win.UserCalls.list();
  assert.deepEqual([list.length, list.unread, joined(), alone()], [20, undefined, [20], 20]);
  const { records, unread } = await win.InquiryRecords.readAll(client(win));
  assert.deepEqual([records.length, unread, joined().length, alone()], [9, [], 1, 29]);
  assert.deepEqual(notes, ['20 files of ' + STORE + ' are read one at a time']);
});

test('a fault of GitHub\'s is not a refusal: the next files are asked for together again', async () => {
  github({ ...calls(20), ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => ['inquiries/r-' + i + '.md', 'x' + i])) });
  const win = page(), was = gh.answers['POST /graphql'];
  gh.answers['POST /graphql'] = 502;
  assert.equal((await win.UserCalls.list()).length, 20);
  gh.answers['POST /graphql'] = was;
  await win.InquiryRecords.readAll(client(win));
  assert.deepEqual([joined(), alone()], [[20, 9], 20]);
});

test('without a token nothing is asked of GraphQL', async () => {
  github(calls(20));
  const win = page();
  win.TOKEN = '';
  assert.equal((await win.UserCalls.list()).length, 20);
  assert.deepEqual([joined(), alone()], [[], 20]);
});

test('one file that could not be read is said to be unread, by its reason, and the others show', async () => {
  let refuse = false;
  github({ ...calls(20), 'user-calls/c5.json': () => refuse ? 500 : call(5) });
  gh.answers['git/trees/main:user-calls'] = () => { refuse = true; };
  const list = await page().UserCalls.list();
  assert.equal(list.length, 19);
  assert.deepEqual(list.unread, [{ id: 'c5', error: 'GitHub had a fault of its own (500)' }]);
  assert.deepEqual([joined(), alone()], [[20], 2], 'it was asked for alone, raw and then as JSON, before it was called unread');
});

test('a file saved while the joined read is out is shown as saved', async () => {
  let go;
  github(calls(20));
  const was = gh.answers['POST /graphql'];
  gh.answers['POST /graphql'] = async () => { gh.answers['POST /graphql'] = was; await new Promise((r) => { go = r; }); };
  const win = page(), reading = win.UserCalls.list();
  await until(() => go, 'the joined read');
  const before = blobSha(gh.files['user-calls/c2.json']), text = JSON.stringify(call(2, { question: 'saved' }));
  gh.files['user-calls/c2.json'] = text;
  win.LastWrite.wrote(STORE, 'user-calls/c2.json', { was: before, sha: blobSha(text), text });
  go();
  assert.equal((await reading).find((c) => c.id === 'c2').question, 'saved');
});

test('two that ask for one file while it is out share its request', async () => {
  github(Object.fromEntries([...'abcdefghij'].map((x) => ['docs/' + x, x])));
  const win = page(), all = () => Promise.all([...'abcdefghij'].map((x) => client(win).textAt('docs/' + x)));
  const first = all();
  await null; await null; await null;
  assert.deepEqual(await Promise.all([first, all()]), [[...'abcdefghij'], [...'abcdefghij']]);
  assert.deepEqual([joined(), alone()], [[10], 0]);
});

test('by path, a file that is not there is null with no second read, and one that failed is asked for again and thrown', async () => {
  github(Object.fromEntries([...'abcdefgh'].map((x) => ['docs/' + x, x])));
  const read = (win) => Promise.allSettled([...'abcdefgh', 'none'].map((x) => client(win).textAt('docs/' + x))).then((all) => all.map((r) => r.reason?.status ?? r.value));
  assert.deepEqual(await read(page()), [...'abcdefgh', null]);
  assert.deepEqual([joined(), alone()], [[9], 0]);
  gh.files['docs/c'] = 500;
  assert.deepEqual(await read(page()), ['a', 'b', 500, ...'defgh', null]);
  assert.deepEqual([joined(), alone()], [[9], 2], 'with a failure in the answer, none of it says that a file is not there');
});

test('a read by path is of the ref the client names', async () => {
  github({ ...Object.fromEntries([...'abcdefgh'].map((x) => [STORE + '@main:docs/' + x, 'main ' + x])), [STORE + '@claude/x:docs/a']: 'branch a' });
  const win = page(), [at, ...rest] = await Promise.all([client(win, { ref: 'claude/x' }).textAt('docs/a'), ...[...'abcdefgh'].map((x) => client(win).textAt('docs/' + x))]);
  assert.deepEqual([at, rest[0], joined()], ['branch a', 'main a', [9]]);
});

test('each request belongs to a job, and a store that two views read at once to its own, with the cause of the one that asked', async () => {
  const at = '2026-12-20', matter = (i) => ({ schema: 'matter/1', id: 'm-' + i, title: 'M', why: 'A reason.', status: 'open', created: at, updated: at, sessions: [], releases: [{ id: 'aaaaaaaa-hold' }] });
  const proposition = (n) => ({ schema: 'proposition/1', n, title: 'P' + n, why: 'A reason.', status: 'open', created: at, updated: at, sessions: ['aaaaaaaa'], pairs: [], documents: [{ status: 'held', draft: 1, file: 'me/x:a.md', session: 'aaaaaaaa', slug: 'b', edits: [{ from: 'e', to: 'f' }] }] });
  github({ 'propositions/ids.json': {}, 'doc-holds/none.txt': '', 'doc-releases/none.txt': '',
    ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [['matters/m-' + i + '.json', matter(i)], ['propositions/' + (i + 1) + '.json', proposition(i + 1)], ['docs/' + i, 'x']]).flat()) });
  const win = page();
  const [matters] = await win.GH.job('A view', 'tap', () => Promise.all([win.Matters.list(), win.DocReleases.list()]));
  await win.GH.job('Icons', () => Promise.all(Array.from({ length: 9 }, (_, i) => client(win).textAt('docs/' + i))));
  assert.equal(matters.length, 18);
  assert.deepEqual(senders.sort(), ['Icons', 'Read the matters', 'Read the propositions']);
  assert.deepEqual(ledger.__jobs.filter((j) => /^Read the (m|p)/.test(j.name)).slice(-2).map((j) => j.cause), ['tap', 'tap']);
});

test('a mark that two ask for is read once, in a job of its own', async () => {
  github({ 'mehrlander/web-tools:lib/favicon.svg': '<svg/>' }, { 'contents/**': () => { senders.push(ledger.__jobOf()?.job?.name); } });
  const { RepoMark } = runLib(page(), 'lib/kits/repo-mark.js'), mark = RepoMark.spec({}, 'mehrlander/web-tools');
  await Promise.all([RepoMark.load(mark), RepoMark.load(mark)]);
  assert.deepEqual(senders, ['Icons and marks']);
});
