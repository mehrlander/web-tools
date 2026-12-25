// A failure the page went on without, on record: window.__note (lib/gh-boot.js).
// Run in Node's own realm against the real gh-boot.js, as view-jobs.test.mjs is,
// since V8's async frames, which name the running job, do not cross into jsdom's.
// The pane that shows the record: traffic-failures.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { fakeClock } from './fake-browser.mjs';

const tick = () => new Promise((r) => setTimeout(r, 1));

async function boot() {
  const win = {
    // A class, since gh-boot wraps these methods on the loader's prototype.
    gh: new (class { async load() {} async get() { return { text: '' }; } async read() {} })(),
    fetch: async () => ({ status: 200, headers: { get: () => null } }),
    location: { hash: '' }, addEventListener() {}, fired: 0, dispatchEvent() { win.fired++; },
  };
  await new Function('gh', 'window', 'CustomEvent', 'performance', 'setTimeout', 'clearTimeout', 'document', 'console',
    readFileSync(path.join(repoRoot, 'lib/gh-boot.js'), 'utf8'))(
    win.gh, win, CustomEvent, performance, setTimeout, clearTimeout, undefined, console);
  win.__notes.length = 0;
  return win;
}
const refused = (left) => Object.assign(new Error('GitHub Error 403: API rate limit exceeded (Rate Rem: ' + left + ')'), { status: 403 });

test('a note keeps the message, where it was caught, what the page goes without, the job and the time', async () => {
  const win = await boot();
  const from = Date.now();
  await win.__job('Load the lists', { cause: 'boot' }, async () => {
    try { await tick(); throw refused(0); }
    catch (e) { assert.equal(win.__note(e, { where: 'kits/lists.js', why: 'lists/a.json is left out' }), undefined); }
  });
  assert.equal(win.__notes.length, 1);
  const { t, last, ...n } = win.__notes[0];
  assert.deepEqual(n, { id: 1, where: 'kits/lists.js', why: 'lists/a.json is left out', job: 'Load the lists', count: 1,
    message: 'GitHub Error 403: API rate limit exceeded (Rate Rem: 0)' });
  assert.ok(t >= from && t === last);
  win.__note(refused(0), { where: 'kits/lists.js', why: 'lists/b.json is left out' });
  assert.equal(win.__notes[1].job, '', 'no job was running');
});

test('the same failure again raises a count, and another file or reason is its own entry', async () => {
  const win = await boot();
  const at = { where: 'kits/lists.js', why: 'lists/a.json is left out' };
  for (const left of [12, 11, 0]) win.__note(refused(left), at);
  assert.equal(win.__notes.length, 1, 'the calls remaining in the message do not make it a new failure');
  assert.equal(win.__notes[0].count, 3);
  assert.match(win.__notes[0].message, /Rem: 0/, 'the latest message is the one kept');
  win.__note(new TypeError('Load failed'), at);
  win.__note(refused(0), { ...at, why: 'lists/b.json is left out' });
  assert.deepEqual(win.__notes.map((n) => n.count), [3, 1, 1]);
});

test('the list is capped, and a failure that keeps happening stays in it', async () => {
  const win = await boot();
  for (let i = 0; i < 500; i++) {
    win.__note(new Error('gone'), { where: 'a.js', why: 'one' });
    win.__note(new Error('gone'), { where: 'file-' + 'x'.repeat(i) + '.js' });
  }
  assert.ok(win.__notes.length <= 100, 'kept ' + win.__notes.length);
  assert.equal(win.__notes.find((n) => n.where === 'a.js').count, 500);
});

test('no file text, token or URL query is kept', async () => {
  const win = await boot();
  win.TOKEN = 'plain-secret-value';
  const text = '{"title": "A private list",\n "items": [],}';
  const at = { where: 'a.js', why: 'x' };
  try { JSON.parse(text); } catch (e) { win.__note(e, at); }
  try { JSON.parse('Private words, not JSON'); } catch (e) { win.__note(e, at); }
  win.__note(new Error('Failed: https://raw.example/o/r/a.md?token=ABCDEF123 (404)'), at);
  win.__note(new Error('refused Authorization: Bearer abcdefghijkl and ghp_0123456789abcdef and github_pat_11AA_bb'), at);
  win.__note(new Error('sent plain-secret-value'), at);
  win.__note(Object.assign(new Error('403'), { body: 'BODY', headers: { authorization: 'token abcdefghijkl' } }), at);
  const kept = JSON.stringify(win.__notes);
  for (const no of ['private', 'title', 'Private words', 'ABCDEF123', 'abcdefghijkl', 'ghp_', 'github_pat', 'plain-secret-value', 'BODY'])
    assert.ok(!kept.includes(no), no + ' was kept in ' + kept);
  assert.ok(kept.includes('https://raw.example/o/r/a.md'), 'the address itself stays');
});

test('a note never throws and is safe to call before gh-boot has run', async () => {
  const win = await boot();
  for (const e of [undefined, null, 'a string', 7, {}, Object.create(null), { get message() { throw new Error('trap'); } }])
    for (const at of [undefined, null, {}, { where: null, why: 3 }]) assert.doesNotThrow(() => win.__note(e, at));
  win.__notes = null;
  assert.doesNotThrow(() => win.__note(new Error('x'), { where: 'a.js' }));
  // Before gh-boot there is no __note, so every caller has to ask for it.
  const callers = execFileSync('git', ['-C', repoRoot, 'grep', '-nE', '__note(\\?\\.)?\\(', '--', 'lib', 'app', 'pages', 'userscripts'], { encoding: 'utf8' }).trim().split('\n')
    .filter((l) => !/:\s*\/\//.test(l));
  assert.ok(callers.length > 10, 'the callers were found');
  assert.deepEqual(callers.filter((l) => !l.includes('window.__note?.(')), []);
});

test('a note redraws the pane as a job or a call does', async (t) => {
  const time = fakeClock(t);
  const win = await boot();
  await time.advance(300);
  win.fired = 0;
  win.__note(new Error('x'), { where: 'a.js' });
  assert.equal(win.fired, 0, 'the caller does not wait for the redraw');
  await time.advance(300);
  assert.equal(win.fired, 1);
});
