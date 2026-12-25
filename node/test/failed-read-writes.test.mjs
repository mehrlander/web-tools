// A read that failed is not an empty file. Where a page reads a file, changes
// it and saves it back, taking a dropped connection or a refused read for
// "nothing there yet" saves one change over everything the file held; where a
// view only shows the file, it tells its reader there is nothing. Only a 404
// says a file is not there. GitHub's client gives a dropped connection the
// status 0 (lib/gh-api.js), so a test that a status is set lets it through.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { runLib } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { makeShell } from './shell.mjs';

const read = (f) => readFileSync(path.join(repoRoot, f), 'utf8');
const fails = (status, message = 'no answer') => Object.assign(new Error(message), { status });
const FAILURES = [['a dropped connection', fails(0)], ['a refused read', fails(403)], ['a file that is not JSON', '{"items": [{"from": "old"}']];

test('no code takes a failure with status 0 for a missing file', () => {
  const files = execFileSync('git', ['-C', repoRoot, 'ls-files', 'lib', 'app/index.html', 'pages', 'userscripts'], { encoding: 'utf8' })
    .split('\n').filter((f) => /\.(js|html)$/.test(f));
  const found = files.flatMap((f) => read(f).split('\n').map((l, i) => [f + ':' + (i + 1), l]))
    .filter(([, l]) => /\b(\w+)\??\.status\s*&&\s*\1\??\.status\s*!==\s*404|\b(\w+)\??\.status\s*!==\s*404\s*&&\s*\2\??\.status\b(?!\s*[!=<>])/.test(l)).map(([at]) => at);
  assert.deepEqual(found, [], 'write `e?.status !== 404`: a dropped connection has the status 0');
});

// Dictate's autocorrect list, the method taken from the page as it stands.
const dictate = read('pages/dictate.html').match(/\n {6}async writeList\(mutate, note\) \{\n[\s\S]*?\n {6}\},/)[0].replace(/,$/, '');
const change = async (answer) => {
  const saves = [], said = [];
  const window = { GH: class { async get() { if (answer instanceof Error) throw answer; return { text: answer }; } async save(p, v) { saves.push(v.items.map((x) => x.from)); } } };
  const Alpine = { store: () => (...a) => said.push(a[1]) };
  const page = new Function('window', 'Alpine', 'REGISTRY', 'AUTOCORRECT', 'return {' + dictate + '}')(window, Alpine, 'me/registry', 'lists/autocorrect.json');
  await Object.assign(page, { token: 't', compile() {} }).writeList((items) => [...items, { from: 'new' }], 'add');
  return { saves, said };
};
test('Dictate adds an autocorrect entry to the list it read', async () => {
  assert.deepEqual((await change(JSON.stringify({ items: [{ from: 'old' }] }))).saves, [['old', 'new']]);
  assert.deepEqual((await change(fails(404))).saves, [['new']], 'a list not begun starts with the entry');
});
for (const [what, answer] of FAILURES) test('Dictate saves no autocorrect list after ' + what, async () => {
  const { saves, said } = await change(answer);
  assert.deepEqual(saves, []);
  assert.match(said[0], /Not saved/);
});

// The app's crawls fold what they read into a stored file (state/configs.json,
// state/activity.json, state/calls.json) and save the result.
const shellReading = (answer) => {
  const { shell, win } = makeShell();
  win.LastWrite = { reconcile: (repo, p, r) => r };
  win.GH ||= {};
  return () => shell.readForFold({ get: async () => { if (answer instanceof Error) throw answer; return { text: answer, sha: 's1' }; } }, 'state/calls.json');
};
test('a fold starts from the stored file, or from nothing on a 404', async () => {
  assert.deepEqual(await shellReading('{"runs":{"a":1}}')(), { doc: { runs: { a: 1 } }, sha: 's1' });
  assert.equal(await shellReading(fails(404))(), null);
});
for (const [what, answer] of FAILURES) test('a fold does not begin after ' + what, async () => {
  await assert.rejects(shellReading(answer), (e) => e === answer || e.name === 'SyntaxError');
});
// A shell over a stored file that another device saves while the first fold is made.
const LOG = 'state/calls.json';
async function overtaken(then) {
  const { shell, win } = makeShell(), folds = [];
  const gh = fakeGH({ files: { [LOG]: { runs: { a: 1 } } } });
  Object.assign(win, { GH: gh.GH, TOKEN: 't' });
  runLib(win, 'lib/kits/last-write.js');
  const got = await shell.saveFold(shell.registry(), LOG, (held) => {
    folds.push(held);
    if (folds.length === 1) gh.files[LOG] = then;
    return { runs: { ...held.runs, mine: folds.length } };
  }, 'log').catch((e) => e);
  return { gh, got, folds };
}
test('a save that another one overtook is folded again onto what that one left', async () => {
  const { gh, got, folds } = await overtaken({ runs: { a: 1, theirs: 2 } });
  assert.deepEqual(folds, [{ runs: { a: 1 } }, { runs: { a: 1, theirs: 2 } }]);
  assert.deepEqual(gh.writes.map((w) => w.value), [{ runs: { a: 1, theirs: 2, mine: 2 } }], 'and nothing was put over it');
  assert.deepEqual([got.saved, got.doc], [true, gh.writes[0].value]);
});
test('a read that fails after a conflict ends the save with nothing saved', async () => {
  const { gh, got } = await overtaken(403);
  assert.equal(got.status, 403);
  assert.deepEqual(gh.writes, []);
});
test('a fold with nothing to save saves nothing and gives the file as it is', async () => {
  const { shell, win } = makeShell(), gh = fakeGH({ files: { [LOG]: { runs: {} } } });
  win.GH = gh.GH;
  const got = await shell.saveFold(shell.registry(), LOG, () => null, 'log');
  assert.deepEqual([got.saved, got.doc, gh.writes], [false, { runs: {} }, []]);
});
test('a crawl that cannot begin says why', async () => {
  const { shell, win } = makeShell();
  const notes = [];
  Object.assign(win, { TOKEN: 't', RepoConfigCache: { CACHE_PATH: 'state/configs.json' }, __note: (e, about) => notes.push(about.why),
    GH: class { async repos() { return [{ full_name: 'me/a', pushed_at: '' }]; } async get() { throw fails(403, 'API rate limit exceeded'); } } });
  globalThis.localStorage ||= { getItem: () => null, setItem() {} };
  const got = await shell.refreshConfigCache(true);
  assert.equal(got.error, 'API rate limit exceeded');
  assert.equal(notes.at(-1), 'The config cache refresh stopped before it saved anything');
});
