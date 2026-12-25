// lib/kits/state-files.js: one parsed copy of each crawl file for the whole page,
// drawn from this device's last copy and then as GitHub holds it. Over the real
// kits/kept-files.js, last-write.js and gh-store.js, a fake GitHub and
// fake-indexeddb. A page is a new window over the same storage.
import 'fake-indexeddb/auto';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, runLib, until, withReads } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { deriveReaders, readSources } from '../build/cache-readers.mjs';
import { stripComments } from '../build/docs-reach.mjs';

const REPO = 'me/registry', ACT = 'state/activity.json', SES = 'state/sessions.json';
let gh, storage;
beforeEach(async () => {
  storage = new Map([['ghToken', 'ghp_first_aaaa']]);
  globalThis.localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => { storage.set(k, String(v)); }, removeItem: (k) => { storage.delete(k); } };
  await new Promise((r) => { const q = indexedDB.deleteDatabase('web-tools-kept-files'); q.onsuccess = q.onerror = q.onblocked = r; });
  gh = fakeGH({ files: { [ACT]: { repos: { 'me/a': { openPRs: [1] } } }, [SES]: { rows: [{ id: 's1' }] } } });
});
function page() {
  const win = Object.assign(new EventTarget(), { GH: gh.GH, notes: [], gh: { load: async () => {} } });
  win.__note = (e, how) => win.notes.push(how.why);
  globalThis.window = win;
  runLib(withReads(win), ...['last-write', 'user-calls', 'kept-files', 'state-files'].map((k) => 'lib/kits/' + k + '.js'));
  const client = (token = storage.get('ghToken')) => new gh.GH({ repo: REPO, ref: 'main', token });
  const asked = () => gh.requests.splice(0).map((r) => r.path.replace(/(blobs\/).+/, '$1'));
  return { win, client, asked, read: (path, o) => win.StateFiles.read(client(), path, o) };
}
// What a draw was given: the document's rows or repositories, and whether it was kept.
const drawing = () => { const got = []; return Object.assign((doc, { at, kept }) => got.push([Object.keys(doc?.repos || {}).join() || (doc?.rows || []).map((r) => r.id).join(), kept, at > 0]), { got }); };
// A first visit, stored.
const visited = async () => {
  const p = page(); await p.read(ACT); await p.read(SES);
  let n = 0; await until(() => { p.win.UserCalls.shaStore('web-tools-kept-files').getMany(['index']).then((m) => { n = (m.get('index')?.match(/"sha"/g) || []).length; }); return n === 2; }, 'both kept');
  gh.requests.length = 0;
};

test('every reader of a page shares one read and one copy, which nothing can write to', async () => {
  const p = page(), [a, b] = await Promise.all([p.read(ACT), p.read(ACT)]);
  assert.equal(a.doc, b.doc);
  assert.equal((await p.read(ACT)).doc, a.doc, 'and so does one a moment later');
  assert.deepEqual(p.asked(), ['contents/' + ACT]);
  assert.deepEqual([a.doc, a.doc.repos, (await p.read(SES)).doc.rows].map(Object.isFrozen), [true, true, true]);
});

test('a second visit draws the kept copy before GitHub answers, and reads no file where none moved', async () => {
  await visited();
  let answer; const waits = new Promise((r) => { answer = r; });
  gh.answers['git/trees/*'] = () => waits;
  const p = page(), draw = drawing(), reading = p.read(ACT, { draw });
  await until(() => draw.got.length, 'the kept copy');
  assert.deepEqual(draw.got, [['me/a', true, true]]);
  delete gh.answers['git/trees/*']; answer();
  const { doc } = await reading;
  assert.deepEqual([Object.keys(doc.repos), draw.got.length, p.asked()], [['me/a'], 1, ['git/trees/main:state']]);
});

test('a file that moved is drawn over the kept one, for the reader that asked and every view watching', async () => {
  await visited();
  gh.files[ACT] = { repos: { 'me/a': {}, 'me/b': {} } };
  const p = page(), draw = drawing(), view = drawing(), other = drawing();
  p.win.StateFiles.watch(p.client(), ACT, view);
  p.win.StateFiles.watch(p.client(), SES, other);
  assert.deepEqual(view.got, [], 'a watch asks for nothing');
  await p.read(ACT, { draw });
  assert.deepEqual(draw.got, [['me/a', true, true], ['me/a,me/b', false, true]]);
  assert.deepEqual([view.got, other.got], [draw.got, []]);
  const late = drawing(), stop = p.win.StateFiles.watch(p.client(), ACT, late);
  assert.deepEqual(late.got, [['me/a,me/b', false, true]], 'one that starts later has it at once');
  stop(); gh.files[ACT] = { repos: {} };
  await p.read(ACT, { fresh: true });
  assert.deepEqual([late.got.length, view.got.length, draw.got.length], [1, 3, 2], 'and one that stopped is left alone');
});

test('GitHub is asked again a minute on, or at once by a fresh read, and an unmoved file is not drawn again', async (t) => {
  const p = page(), draw = drawing();
  await p.read(ACT); p.asked();
  p.win.StateFiles.watch(p.client(), ACT, draw);
  await p.read(ACT, { fresh: true });
  assert.deepEqual(p.asked(), ['git/trees/main:state']);
  const from = Date.now(); t.mock.method(Date, 'now', () => from + 61000);
  assert.ok((await p.read(ACT)).at >= from + 61000);
  assert.deepEqual([p.asked(), draw.got.length], [['git/trees/main:state'], 1]);
});

for (const [name, status, says] of [['a dropped connection', 0, /did not answer/], ['a refused read', 403, /refused the read/]]) {
  test('a refresh that fails, ' + name + ', leaves the copy on screen and says why and how old it is', async () => {
    await visited();
    gh.answers['git/trees/*'] = status;
    const p = page(), draw = drawing(), from = Date.now(), e = await p.read(ACT, { draw }).catch((x) => x);
    assert.match(p.win.GH.why(e), says);
    assert.ok(e.at > 0 && e.at < from);
    assert.deepEqual(draw.got, [['me/a', true, true]]);
    gh.answers['git/trees/*'] = undefined;
    await p.read(ACT, { draw });
    assert.deepEqual(draw.got.length, 2, 'the next read recovers, with the copy at hand first');
  });
  test('a first read that fails, ' + name + ', says so and draws nothing', async () => {
    gh.files[ACT] = status;
    const p = page(), draw = drawing(), e = await p.read(ACT, { draw }).catch((x) => x);
    assert.match(e.why, says);
    assert.deepEqual([e.at, draw.got], [0, []]);
  });
}

test('a file that is not there is a 404, as is a registry this token cannot see, and one that went leaves what was shown', async () => {
  const p = page(), draw = drawing(), was = gh.files[ACT];
  delete gh.files[ACT];
  const none = await p.read(ACT, { draw }).catch((e) => e);
  assert.deepEqual([none.status, none.doc, none.at, draw.got], [404, null, 0, []]);
  gh.files[ACT] = was;
  assert.deepEqual(Object.keys((await p.read(ACT)).doc.repos), ['me/a'], 'and read once it is there');
  delete gh.files[ACT];
  const gone = await p.read(ACT, { fresh: true, draw }).catch((e) => e);
  assert.deepEqual([gone.status, Object.keys(gone.doc.repos), gone.at > 0], [404, ['me/a'], true]);
  delete gh.files[SES];
  assert.equal((await page().read(SES).catch((e) => e)).status, 404);
  gh.unanswered.splice(0);
});

test('what this page saved is drawn by the next read, over an answer that still lags', async () => {
  const p = page(), view = drawing();
  await p.read(ACT);
  const was = await p.client().get(ACT, p.win.GH.FRESH), lagging = await p.client().req('git/trees/main:state');
  p.win.StateFiles.watch(p.client(), ACT, view);
  await assert.rejects(p.client().save(ACT, { repos: { 'me/mine': {} } }, 'edit'), /kept copy/, 'and it is saved strictly');
  await p.client().save(ACT, { repos: { 'me/mine': {} } }, 'edit', { sha: was.sha, strict: true });
  gh.answers['git/trees/*'] = lagging; gh.requests.length = 0;
  await p.read(ACT, { fresh: true });
  assert.deepEqual(view.got.at(-1), ['me/mine', false, true]);
  assert.deepEqual(p.asked(), ['git/trees/main:state'], 'from the text the page holds');
});

test('a view that throws is noted, and the others draw', async () => {
  const p = page(), draw = drawing();
  p.win.StateFiles.watch(p.client(), ACT, () => { throw new Error('its own fault'); });
  p.win.StateFiles.watch(p.client(), ACT, draw);
  await p.read(ACT);
  assert.deepEqual([draw.got.length, p.win.notes], [1, ['A view did not draw ' + ACT]]);
});

test('another token is not given the first one\'s copy, and signing out drops it with every watch', async () => {
  const p = page(), other = drawing(), after = drawing();
  await p.read(ACT);
  p.win.StateFiles.watch(p.client('ghp_second_bbbb'), ACT, other);
  p.win.dispatchEvent(new Event('web-tools:token-changed'));
  p.win.StateFiles.watch(p.client(), ACT, after);
  assert.deepEqual([other.got, after.got], [[], []]);
  await p.read(ACT);
  assert.deepEqual([other.got, after.got.at(-1)[0]], [[], 'me/a']);
});

// Read by no other way: a second read of 2 to 3 MB that no later visit gains
// from. The two Map files are to be moved; the list may only get shorter.
test('every file of the app and the pages reads these three through StateFiles', () => {
  const LEFT = ['lib/alpineComponents/map-reach.js', 'lib/alpineComponents/map.js'];
  const sources = readSources(repoRoot).filter((s) => ['configs', 'activity', 'sessions'].includes(s.key));
  assert.equal(sources.length, 3);
  const code = (f) => stripComments(readFileSync(path.join(repoRoot, f), 'utf8'));
  const readers = [...new Set([...deriveReaders(repoRoot, sources).values()].flat())];
  assert.ok(readers.length > 10, 'the scan finds the readers');
  const direct = /\.(?:get|bytes)\([^\n]*(?:state\/(?:configs|activity|sessions)\.json|Repo(?:Config|Activity|Sessions)Cache[^\n]*CACHE_PATH)/;
  // The crawl's own file folds onto a fresh read.
  const other = readers.filter((f) => f !== 'lib/kits/sessions-crawl.js' && (!/\bStateFiles\b/.test(code(f)) || direct.test(code(f))));
  assert.deepEqual(other.sort(), LEFT, 'read it with StateFiles.read or watch (lib/kits/state-files.js)');
});
