// session-page.test.mjs: what pages/session.html opens for an address, and when
// it leaves. The page's own component runs here; the view it mounts is
// session-brief.js's, whose tests are its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadKit, makeWindow, repoRoot, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';

const SRC = readFileSync(path.join(repoRoot, 'pages/session.html'), 'utf8');
const code = [...SRC.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((c) => c.includes("Alpine.data('sessionPage'"));
const { RepoAddress } = loadKit('repo-address.js'), { LinkRoute } = loadKit('link-route.js', { window: { RepoAddress } });

// The page at an address, top-level, with a deck that says what was opened.
function page(address, { token = 't' } = {}) {
  const at = new URL('https://x.test/pages/session.html' + address), opened = [], notes = [], heard = {};
  let make, left = '', deck = null;
  const location = { get href() { return at.href; }, protocol: 'https:', get search() { return at.search; }, get hash() { return at.hash; }, replace: (u) => { left = u; } };
  const history = { state: null, replaceState: (_s, _t, to) => { at.href = new URL(to, at).href; } };
  const window = { RepoAddress, LinkRoute, GH: { token: () => token }, __depsReady: Promise.resolve(), __note: (e, about) => notes.push(about.why), GzPayload: loadKit('gz-payload.js').GzPayload,
    SessionRecords: { recent: async () => [{ id: 'c0ffee01', ended: 0, name: 'one' }] },
    swipeDeck: { open: (o) => { opened.push(window.__sessionTarget); deck = { ...o, drop() { deck = null; o.onClose(); } }; return deck; } } };
  window.self = window.top = window;
  new Function('window', 'document', 'Alpine', 'location', 'history', 'addEventListener', code)(window,
    { addEventListener: (_, f) => f() }, { data: (_, f) => { make = f; } }, location, history, (n, f) => { heard[n] = f; });
  const self = make();
  self.$nextTick = () => {};
  // A link that changes the fragment alone: Back's popstate closes an open deck first.
  const link = async (hash) => { at.hash = hash; if (deck) deck.drop(); heard.hashchange(); await new Promise((r) => setTimeout(r)); };
  const saveToken = async (t) => { token = t; heard['web-tools:token-changed'](); await new Promise((r) => setTimeout(r)); };   // as another tab does
  return { self, opened, notes, link, saveToken, close: () => deck.drop(), left: () => left, at };
}

test('a link to another place in the session on screen opens it there, and the way out still leads out', async () => {
  const p = page('#id=c0ffee01');
  await p.self.init();
  await p.link('#id=c0ffee01&pane=files');
  assert.deepEqual([p.left(), p.opened.map((o) => o.pane)], ['', [undefined, 'files']]);
  p.self.stampFind('a word');   // the page's own search writes the address
  p.close();
  assert.match(p.left(), /view=sessions/);
});

test('a page opened with no session listens for one', async () => {
  const p = page('');
  await p.self.init();
  assert.equal(p.self.busy, false);
  await p.link('#id=c0ffee01');
  assert.equal(p.opened.length, 1);
});

test('signed out, the page says the list of sessions needs a token, and lists them once there is one', async () => {
  const p = page('', { token: '' });
  await p.self.init();
  assert.deepEqual([p.self.noToken, p.self.recent.length], [true, 0]);
  await p.saveToken('t');
  assert.deepEqual([p.self.noToken, p.self.recent.length], [false, 1]);
});

test('a link is waited on, not met with the empty form', () => {
  assert.equal(page('#id=c0ffee01').self.busy, true);
});

test('a record asked for on a branch is said to be main\'s', async () => {
  const p = page('#gh=me/store@claude/x:sessions/a.json');
  await p.self.init();
  assert.match(p.self.err, /read on main, not claude\/x/);
});

test('a damaged link says so, and is noted', async () => {
  const p = page('#gz=H4sIAAAA');
  await p.self.init();
  assert.match(p.self.err, /^This link is cut short or damaged/);
  assert.deepEqual(p.notes, ['The session is not shown']);
});

test('a pasted address opens the session it names, or says that it names none', async () => {
  for (const [text, hash] of [
    ['https://github.com/me/repo/tree/claude/some-branch', '#branch=claude%2Fsome-branch'],
    ['https://github.com/mehrlander/web-tools/compare/main...claude/some-branch', '#branch=claude%2Fsome-branch'],
    ['https://mehrlander.github.io/web-tools/pages/session.html#id=c0ffee01', '#id=c0ffee01'],
    ['origin/claude/some-branch', '#branch=claude%2Fsome-branch'], ['c0ffee01', '#id=c0ffee01'],
    ['me/store:sessions/a.json', '#gh=me%2Fstore%3Asessions%2Fa.json'],
  ]) {
    const p = page('');
    await p.self.init();
    await p.self.enter(text);
    assert.equal(p.at.hash, hash, text);
    assert.equal(p.opened.length, 1, text);
  }
  for (const text of ['https://claude.ai/code/session_01ABCdefABCdefABCdefABCd', 'https://example.com/a:b']) {
    const p = page('');
    await p.self.init();
    await p.self.enter(text);
    assert.deepEqual([p.opened.length, !!p.self.err], [0, true], text);
  }
});

// pages/turn.html lists the same sessions, and is run whole.
test('signed out, the turn page says that the sessions need a token, and reads on once there is one', async () => {
  const { window } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/turn.html' });
  window.SessionRecords = { recent: async () => [{ id: 'c0ffee01', ended: 0, name: 'The newest ask' }], pathOf: async () => '' };
  for (const hash of ['', '#id=c0ffee01']) {
    const p = await openPage(window, 'turn.html', { gh: fakeGH({}), hash, token: '' });
    await p.says('this browser has no GitHub token saved');
    assert.equal(p.data().err, '');
    window.localStorage.setItem('ghToken', 't');
    window.dispatchEvent(new window.Event('web-tools:token-changed'));   // as gh-auth.js tells of one saved in another tab
    await p.says('The newest ask');
    await until(() => !p.data().noToken, 'the notice to go');
  }
});
