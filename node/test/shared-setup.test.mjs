// The setup the other test files share: fake-gh.mjs, fake-browser.mjs, lift.mjs,
// python.mjs, scratch-git.mjs, and mount and runLib in bootstrap.mjs. Each case
// holds what a test would be misled by if it broke.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fakeClock, fakeLayout, fakeSpeech, makeWindow, mount, repoRoot, runLib, startAlpine, until } from './bootstrap.mjs';
import { blobSha, fakeGH } from './fake-gh.mjs';
import { lift } from './lift.mjs';
import { py } from './python.mjs';
import { git, put, scratch, scratchRepo } from './scratch-git.mjs';

const { window } = makeWindow();
await startAlpine(window);
// A test file of its own, run in a child process: what a helper does to one.
function child(body) {
  const dir = put(scratch('shared-'), { 'x.test.mjs': body });
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, ['--test-reporter=tap', path.join(dir, 'x.test.mjs')], { cwd: repoRoot, env, encoding: 'utf8' });
  return { ...r, dir };
}
const from = (name) => JSON.stringify(pathToFileURL(path.join(repoRoot, 'node/test', name)).href);

test('fakeGH reads, lists, saves and deletes the files it is given, with the shas and refusals GitHub has', async () => {
  const gh = fakeGH({ files: { 'me/a:x.json': { n: 1 }, 'me/a:d/in/y.md': 'y', 'd/z.md': 'zé', 'me/a@side:x.json': { n: 2 } } });
  const a = new gh.GH({ repo: 'me/a' }), b = new gh.GH({ repo: 'me/b' });
  assert.equal(JSON.parse((await a.get('x.json')).text).n, 1);
  assert.equal(JSON.parse((await a.get('x.json', { ref: 'side' })).text).n, 2, 'the ref narrows');
  await assert.rejects(b.get('x.json'), { status: 404 });
  assert.equal(await a.rawText('d/z.md'), 'zé');
  assert.deepEqual((await a.ls('d')).map((f) => [f.type, f.path]), [['dir', 'd/in'], ['file', 'd/z.md']]);
  assert.deepEqual((await b.flatTree()).map((f) => f.path), ['d/z.md']);
  assert.deepEqual(gh.reads, ['me/a@main:x.json', 'me/a@side:x.json', 'me/b@main:x.json', 'me/a@main:d/z.md']);

  await a.save('x.json', { n: 3 }, 'raise');
  assert.deepEqual(gh.writes, [{ method: 'PUT', repo: 'me/a', path: 'x.json', branch: 'main', message: 'raise', text: '{\n  "n": 3\n}', value: { n: 3 } }]);
  assert.equal(JSON.parse((await a.get('x.json')).text).n, 3, 'and the next read has it');
  await assert.rejects(a.save('x.json', {}, '', { sha: blobSha('older'), strict: true }), { status: 409 });
  assert.deepEqual(await a.del('x.json'), { deleted: true });
  await assert.rejects(a.get('x.json'), { status: 404 });
});

test('fakeGH answers what is not a file from `answers`, and one number makes a file or an answer fail', async () => {
  const gh = fakeGH({
    files: { 'gone.md': 403, 'dropped.md': 0, 'late.md': async () => 'now' },
    answers: {
      pulls: [{ number: 9, head: { ref: 'claude/x' } }],
      'commits?path=docs': 500,
      'compare/**': (r) => ({ files: [], asked: r.path }),
      'POST pulls': (r) => ({ title: r.body.title }),
      '/repos/me/b': { default_branch: 'trunk' },
      'POST /graphql': { data: { viewer: 1 } },
    },
  });
  const c = new gh.GH({ repo: 'me/a' });
  assert.equal((await c.pulls())[0].head, 'claude/x', 'read by the real client');
  assert.equal((await c.compare('main', 'claude/x')).asked, 'compare/main...claude/x');
  assert.equal((await c.req('pulls', { method: 'POST', body: '{"title":"T"}' })).title, 'T');
  assert.equal((await c.req('/repos/me/b')).default_branch, 'trunk');
  assert.deepEqual(await c.graphql('query V { viewer }'), { viewer: 1 });
  assert.equal((await c.get('late.md')).text, 'now');
  await assert.rejects(c.get('gone.md'), { status: 403 });
  await assert.rejects(c.get('dropped.md'), { status: 0 });
  await assert.rejects(c.req('commits?path=docs'), { status: 500 });
  await assert.rejects(c.req('commits?path=lib'), { status: 404, message: /no answer for GET \/repos\/me\/a\/commits/ });
  assert.deepEqual(gh.unanswered.splice(0), ['GET /repos/me/a/commits']);
});

test('a request fakeGH has no answer for fails the file, though the page caught the error', () => {
  const r = child(`import test from 'node:test';
import { fakeGH } from ${from('fake-gh.mjs')};
test('quiet', async () => { const gh = fakeGH(); await new gh.GH({ repo: 'me/a' }).req('tags').catch(() => {}); });
`);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /no answer to:\s+GET \/repos\/me\/a\/tags/);
});

test('fakeClock runs a page timer at its time and not before, with until still on the real clock', async (t) => {
  const time = fakeClock(t, window);
  const seen = [], began = window.Date.now();
  window.setTimeout(async () => { seen.push('first'); await null; window.setTimeout(() => seen.push('second'), 1000); }, 5000);
  await time.advance(4900);
  assert.deepEqual(seen, []);
  await time.advance(100);
  assert.deepEqual(seen, ['first']);
  await time.advance(1000);
  assert.deepEqual(seen, ['first', 'second'], 'a timer started after a promise fires in its turn');
  assert.equal(window.Date.now() - began, 6000);
  await until(() => true);
});

test('fakeClock runs a page frame too, and leaves the frames after it running', async (t) => {
  const ran = [], frame = (name) => window.requestAnimationFrame(() => ran.push(name));
  await t.test('faked', async (inner) => {
    const time = fakeClock(inner, window);
    frame('under');
    window.cancelAnimationFrame(frame('cancelled'));
    await time.advance(20);
    assert.deepEqual(ran, ['under']);
    frame('left waiting');
  });
  frame('after');
  await until(() => ran.includes('after'), 'a frame after the fake clock');
});

test('fakeLayout calls an element drawn only while it and what holds it are shown', () => {
  const { shown } = fakeLayout(window, { width: 400 });
  const box = window.document.createElement('section');
  box.innerHTML = '<p>text</p>';
  window.document.body.append(box);
  const p = box.firstChild;
  assert.equal(p.getClientRects().length, 1);
  assert.equal(p.clientWidth, 400);
  box.style.display = 'none';
  assert.equal(p.getClientRects().length, 0);
  p.scrollIntoView();
  assert.deepEqual(shown, [p]);
  box.remove();
});

test('fakeSpeech delivers results as the browser does', () => {
  const Speech = fakeSpeech(window), heard = [];
  const r = new window.SpeechRecognition();
  r.onresult = (e) => heard.push(e.results[0][0].transcript, e.results[0].isFinal);
  Speech.last.say([{ t: 'hello', final: true }]);
  assert.deepEqual(heard, ['hello', true]);
});

test('mount gives a component its argument, and done() destroys it', async () => {
  runLib(window, 'lib/vanilla-bundle.js');
  window.Alpine.data('named', ({ name }) => ({ name, gone: false, destroy() { window.__ended = name; } }));
  const { el, data, done } = await mount(window, 'named', { props: { name: 'A' } });
  assert.equal(data.name, 'A');
  done();
  assert.equal(window.__ended, 'A');
  assert.equal(el.isConnected, false);
  const other = await mount(window, '<p x-data="{ n: 1 }" x-text="n + 1"></p>');
  assert.equal(other.el.textContent, '2');
  other.done();
});

test('lift takes a function, a constant or a property out of a script or a page, and throws for a name that is not there', () => {
  const page = `<!doctype html><script src="x.js"></script><script>
    const K = { open: '{' };
    async function a({ x } = {}) { return x + '}'; }
    window.b = function () { return K.open; };
  </script>`;
  assert.equal(new Function('window', lift(page, 'K', 'window.b') + 'return window.b();')({}), '{');
  assert.match(lift(page, 'a'), /^async function a\(.*'}'; }\n$/);
  assert.throws(() => lift(page, 'c'), /defines no c/);
});

test('py returns a value or a list of calls, sees arguments and a second script, and throws what Python raises', () => {
  const S = 'python/look-link.py';
  assert.deepEqual(py(S, 'n = args["n"]\nprint("noise")\n[n + 1, m.__name__]', { args: { n: 1 } }), [2, 'look_link']);
  assert.deepEqual(py(S, [['load_probe'], ['load_probe']].map(() => ['__getattribute__', '__name__'])).length, 2);
  assert.equal(py(S, 'load("python/cite.py").__name__'), 'cite');
  assert.throws(() => py(S, 'm.no_such_thing'), /AttributeError/);
});

test('scratch folders go when the test process ends, and a repository copied for a case is its own', () => {
  const one = scratchRepo({ files: { 'a.md': 'a' }, origin: true }), two = scratchRepo({ files: { 'a.md': 'a' }, origin: true });
  one.commit('Change', { 'a.md': 'b' }, '2026-01-02T03:04:05Z');
  one.git('push', '-q');
  assert.equal(git(one.origin, 'show', 'main:a.md'), 'b');
  assert.equal(git(two.origin, 'show', 'main:a.md'), 'a');
  assert.equal(readFileSync(path.join(two.dir, 'a.md'), 'utf8'), 'a');
  assert.equal(one.git('log', '-1', '--format=%cI').slice(0, 19), '2026-01-02T03:04:05');
  const r = child(`import { scratch } from ${from('scratch-git.mjs')};\nprocess.stdout.write('# made ' + scratch('gone-') + '\\n');\n`);
  const made = /# made (\S+)/.exec(r.stdout)[1];
  assert.equal(existsSync(made), false);
});
