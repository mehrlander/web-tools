// gh-auth.test.mjs: saved-token changes are one account boundary, with no
// credential disclosed in the event that tells mounted surfaces to stand down.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, repoRoot } from './bootstrap.mjs';
import { sources } from './one-home.mjs';

const SRC = readFileSync(path.join(repoRoot, 'lib/gh-auth.js'), 'utf8');

function harness() {
  const { window, problems } = makeWindow();
  let memoClears = 0;
  let textClears = 0;
  // jsdom locks location and location.reload against every stub, and answers a
  // real call with "Not implemented: navigation to another Document" on the
  // virtual console. That error IS the observation: it fires only when the
  // listener actually reached location.reload().
  const reloads = () => problems.filter(
    ([, message]) => /navigation to another Document/.test(String(message))).length;
  // req fails the way gh-api.js fails: an Error carrying status, GitHub's
  // message and the rate figure as fields. `fail` is set per test.
  let fail = null;
  class FakeGH {
    static memoClear() { memoClears++; }
    get headers() { return this.token ? { Authorization: `Bearer ${this.token}` } : {}; }
    async req() {
      if (!fail) return {};
      throw Object.assign(new Error(`GitHub Error ${fail.status}`), fail);
    }
  }
  window.GH = FakeGH;
  const deleted = [];
  window.indexedDB = { deleteDatabase(name) { deleted.push(name); } };
  window.TextCollection = { clear() { textClears++; } };
  const events = [];
  window.addEventListener('web-tools:token-changed', event => events.push(event));
  window.eval(SRC);
  return { window, events, deleted, memoClears: () => memoClears, textClears: () => textClears, reloads, failWith: f => { fail = f; } };
}

test('save updates the shared token, clears request state, and emits no credential', () => {
  const h = harness();
  assert.equal(h.window.ghAuth.save('  account-a  '), 'account-a');
  assert.equal(h.window.localStorage.getItem('ghToken'), 'account-a');
  assert.equal(h.window.TOKEN, 'account-a');
  assert.equal(h.memoClears(), 1);
  assert.equal(h.events.length, 1);
  assert.equal(h.events[0].detail, null);
});

test('clear removes the saved and shared token through the same boundary', () => {
  const h = harness();
  h.window.ghAuth.save('account-a');
  h.window.localStorage.setItem('loadTiming:days', '{}');
  assert.deepEqual(h.deleted, [], 'a new token leaves the kept private texts');
  h.window.ghAuth.clear();
  assert.equal(h.window.localStorage.getItem('loadTiming:days'), null, 'the week of failures names private files');
  // The whole list is held in kept-files.test.mjs.
  for (const n of ['user-calls', 'inquiry-records', 'doc-releases', 'matters', 'propositions', 'thumbs']) assert.ok(h.deleted.includes('web-tools-' + n), n);
  assert.equal(h.window.localStorage.getItem('ghToken'), null);
  assert.equal(h.window.TOKEN, '');
  assert.equal(h.memoClears(), 2);
  assert.equal(h.events.length, 2);
  assert.ok(h.events.every(event => event.detail === null));
});

// Asserted through the listener rather than by matching the source. Three
// regexes stood here, and one of them pinned `e.key !== 'ghToken'`, so closing
// the localStorage.clear() gap would have broken the test that was supposed to
// protect the behaviour. A source match also passes on dead code.
function storageEvent(window, key, newValue) {
  const event = new window.Event('storage');
  Object.assign(event, { key, newValue, storageArea: window.localStorage });
  window.dispatchEvent(event);
  return event;
}

test('a token saved in another tab leaves this page, which goes on with it', () => {
  const h = harness();
  h.window.ghAuth.save('account-a');
  const before = h.memoClears();

  h.window.localStorage.setItem('ghToken', 'account-b');
  storageEvent(h.window, 'ghToken', 'account-b');
  assert.equal(h.window.TOKEN, 'account-b', 'the shared token follows the other tab');
  assert.equal(h.memoClears(), before + 1, 'and private request state is dropped');
  assert.equal(h.events.at(-1).detail, null, 'the notification still carries no credential');
  assert.equal(h.reloads(), 0, 'edits on this page would go with a reload');
});

test('the text proposal cache is dropped at every account boundary', () => {
  const h = harness();
  h.window.ghAuth.save('account-a');
  h.window.ghAuth.clear();
  assert.equal(h.textClears(), 2);
  h.window.localStorage.setItem('ghToken', 'account-b');
  storageEvent(h.window, 'ghToken', 'account-b');
  assert.equal(h.textClears(), 3);
});

test('another tab clearing all storage is the same boundary', () => {
  const h = harness();
  h.window.ghAuth.save('account-a');

  // localStorage.clear() in another tab fires with key === null, and the event
  // carries no newValue, so the listener has to read the value back.
  h.window.localStorage.clear();
  storageEvent(h.window, null, null);
  assert.equal(h.window.TOKEN, '', 'the signed-out state reaches this tab');
  assert.equal(h.reloads(), 1);
});

test('an unrelated storage key is not an account boundary', () => {
  const h = harness();
  h.window.ghAuth.save('account-a');
  const before = h.memoClears();
  storageEvent(h.window, 'someOtherKey', 'x');
  assert.equal(h.memoClears(), before, 'no cache is dropped');
  assert.equal(h.reloads(), 0, 'and nothing reloads');
});

// ── A page claiming the failure (ghAuth.onFail) ─────────────────────────────
// The app routes a 401 or 403 to its This browser view; a page with no
// handler, or a handler that declines, keeps the takeover.

const takeover = (window) => !!window.document.getElementById('__ghAuthForm');

test('a handler that claims a 401 receives the failure and the takeover stays away', async () => {
  const h = harness();
  h.window.ghAuth.save('ghp_abcdefghijklmnop1234');
  const seen = [];
  h.window.ghAuth.onFail(info => { seen.push(info); return true; });
  h.failWith({ status: 401, detail: 'Bad credentials', rateRemaining: null });
  const gh = new h.window.GH();
  gh.repo = 'owner/name';
  await assert.rejects(gh.req('contents/a.csv'), /401/, 'the caller still sees its own failure');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].status, 401);
  assert.equal(seen[0].detail, 'Bad credentials');
  assert.equal(seen[0].path, 'contents/a.csv');
  assert.equal(seen[0].repo, 'owner/name');
  assert.equal(seen[0].method, 'GET');
  assert.equal(seen[0].hadToken, true, 'the request carried the saved token');
  assert.equal(h.window.ghAuth.lastFail, seen[0]);
  assert.equal(takeover(h.window), false);
});

test('a handler that declines leaves the takeover to answer', async () => {
  const h = harness();
  h.window.ghAuth.onFail(() => false);
  h.failWith({ status: 403, detail: 'API rate limit exceeded', rateRemaining: 0 });
  await assert.rejects(new h.window.GH().req('contents/a.csv'));
  assert.equal(takeover(h.window), true);
});

test('a 403 with a token saved leaves the page, and its text, as it was', async () => {
  const h = harness();
  h.window.ghAuth.save('ghp_abcdefghijklmnop1234');
  h.window.document.body.innerHTML = '<textarea>unsaved</textarea>';
  h.failWith({ status: 403, detail: 'API rate limit exceeded', rateRemaining: 0 });
  await assert.rejects(new h.window.GH().req('contents/a.csv'), /403/);
  assert.equal(takeover(h.window), false);
  assert.equal(h.window.document.querySelector('textarea').value, 'unsaved');
  h.failWith({ status: 401, detail: 'Bad credentials' });
  await assert.rejects(new h.window.GH().req('contents/a.csv'));
  assert.equal(takeover(h.window), true, 'a refused token still asks for another');
});

test('a token the browser will not store is not reported as saved', () => {
  const h = harness();
  h.window.ghAuth.save('ghp_abcdefghijklmnop1234');
  Object.defineProperty(h.window, 'localStorage', { value: { getItem: () => 'ghp_abcdefghijklmnop1234', setItem() { throw new Error('QuotaExceededError'); }, removeItem() {} } });
  assert.equal(h.window.ghAuth.save('ghp_zyxwvutsrqponmlk9876'), '');
  assert.equal(h.window.TOKEN, 'ghp_abcdefghijklmnop1234', 'and the page goes on with the one it had');
  assert.equal(h.reloads(), 0);
  h.window.ghAuth.prompt('Bad credentials');
  const f = h.window.document.getElementById('__ghAuthForm');
  f.querySelector('[name=t]').value = 'ghp_zyxwvutsrqponmlk9876';
  f.onsubmit({ preventDefault() {} });
  assert.equal(f.querySelector('[data-slot=says]').textContent, h.window.ghAuth.NOT_SAVED);
  assert.equal(h.reloads(), 0);
});

test('with no handler the takeover answers, as before', async () => {
  const h = harness();
  h.failWith({ status: 401, detail: 'Bad credentials' });
  await assert.rejects(new h.window.GH().req('contents/a.csv'));
  assert.equal(takeover(h.window), true);
});

test('a quiet request reaches neither the handler nor the takeover', async () => {
  const h = harness();
  let calls = 0;
  h.window.ghAuth.onFail(() => { calls++; return true; });
  h.failWith({ status: 401, detail: 'Bad credentials' });
  await assert.rejects(new h.window.GH().req('/user', { quiet: true }));
  assert.equal(calls, 0);
  assert.equal(takeover(h.window), false);
});

// ── The form stands over the page ───────────────────────────────────────────
// It took the page's place, and a refused save threw away every edit on it.

const OLD = 'ghp_abcdefghijklmnop1234', NEW = 'ghp_zyxwvutsrqponmlk9876';
// A page the reader has typed on, unless `idle`, whose client holds the old token.
async function refusedSave({ idle = false } = {}) {
  const h = harness(), { document: doc } = h.window;
  h.window.ghAuth.save(OLD);
  Object.defineProperty(h.window.navigator, 'userActivation', { value: { hasBeenActive: true } });   // as after a tapped link
  doc.body.innerHTML = '<textarea></textarea>';
  doc.querySelector('textarea').value = 'not saved yet';
  h.window.ghAuth.bootDone();
  if (!idle) doc.querySelector('textarea').dispatchEvent(new h.window.Event('keydown', { bubbles: true }));
  const gh = Object.assign(new h.window.GH(), { token: OLD }), put = (method = 'PUT') => assert.rejects(gh.req('contents/a.md', { method }), /401/);
  h.failWith({ status: 401, detail: 'Bad credentials' });
  await put();
  const form = () => doc.getElementById('__ghAuthForm'), tap = (name) => form().querySelector(`[name=${name}]`).click();
  return { ...h, doc, gh, put, form, tap, text: () => doc.querySelector('textarea')?.value,
    type: (t) => { form().querySelector('[name=t]').value = t; form().onsubmit({ preventDefault() {} }); } };
}

test('a refused save leaves the page as it was, and a new token does not reload it', async () => {
  const p = await refusedSave();
  assert.match(p.form().textContent, /GitHub refused the saved token: Bad credentials\./);
  p.type(NEW);
  assert.match(p.form().textContent, /Token saved\s+The page is as you left it/);
  p.tap('back');
  assert.deepEqual([p.text(), p.form(), p.reloads()], ['not saved yet', null, 0]);
  assert.equal(p.gh.headers.Authorization, 'Bearer ' + NEW, 'a client made before the save goes on with the new token');
  await p.put();
  assert.ok(p.form(), 'a new token that is refused is asked for again');
});

test('a form that is closed leaves the page, and only a refused save brings it back', async () => {
  const p = await refusedSave();
  p.tap('close');
  assert.deepEqual([p.text(), p.form(), p.reloads(), says(p.window)], ['not saved yet', null, 0, '']);
  await p.put('GET');
  assert.equal(p.form(), null, 'a page that reads on a timer would ask without end');
  await p.put();
  assert.ok(p.form());
  p.tap('clear');
  assert.equal(p.window.ghAuth.resolve(), '');
  assert.equal(p.gh.headers.Authorization, undefined);
  assert.deepEqual([p.text(), p.reloads()], ['not saved yet', 0]);
});

test('a page nobody has touched is read again with the new token', async () => {
  const p = await refusedSave({ idle: true });
  p.form().querySelector('[name=t]').dispatchEvent(new p.window.Event('keydown', { bubbles: true }));   // the token itself
  p.type(NEW);
  assert.equal(p.reloads(), 1);
  const used = await refusedSave({ idle: true });
  used.doc.body.dispatchEvent(new used.window.Event('pointerdown', { bubbles: true }));
  used.type(NEW);
  assert.equal(used.reloads(), 0, 'nor is one that is used while the form stands');
});

test('closing the form over a page that never started says so', async () => {
  const h = harness();
  h.failWith({ status: 401, detail: 'Bad credentials' });
  await assert.rejects(new h.window.GH().req('contents/a.csv'));
  h.window.document.querySelector('#__ghAuthForm [name=close]').click();
  assert.match(says(h.window), /^This page did not start/);
});

// What another tab, or a page in a frame here, does to the saved token.
const elsewhere = (window, newValue) => {
  const oldValue = window.localStorage.getItem('ghToken');
  if (newValue) window.localStorage.setItem('ghToken', newValue); else window.localStorage.removeItem('ghToken');
  window.dispatchEvent(Object.assign(new window.Event('storage'), { key: 'ghToken', oldValue, newValue }));
};

test('a token saved in another tab answers the form that asks for one here', async () => {
  const p = await refusedSave();
  elsewhere(p.window, NEW);
  assert.match(p.form().textContent, /Token saved\s+The page is as you left it/);
  p.tap('back');
  assert.deepEqual([p.text(), p.form(), p.reloads(), p.gh.headers.Authorization], ['not saved yet', null, 0, 'Bearer ' + NEW]);
});

test('signing out in a framed page does not reload the page around it', () => {
  const h = harness();
  h.window.ghAuth.save(OLD);
  const gh = Object.assign(new h.window.GH(), { token: OLD });
  h.window.__signedOutInFrame = true;   // as the frame's form leaves it
  elsewhere(h.window, null);
  assert.deepEqual([h.reloads(), h.window.TOKEN, gh.headers.Authorization], [0, '', undefined]);
  elsewhere(h.window, NEW);
  elsewhere(h.window, null);
  assert.equal(h.reloads(), 1, 'one signed out in another tab does');
});

test('signing out says that unsaved drafts stay, and deletes them only when told to', () => {
  const h = harness(), kept = () => Object.keys(h.window.localStorage).filter((k) => /draft|diffTool/.test(k)).length, asked = [];
  h.window.ghAuth.save(OLD);
  for (const k of ['dictate:draft', 'diffTool.v2', 'findPill:draft']) h.window.localStorage.setItem(k, 'x');
  const answer = (...says) => { h.window.confirm = (q) => { asked.push(q); return says.shift(); }; return h.window.ghAuth.signOut(); };
  assert.equal(answer(false), false);
  assert.equal(h.window.ghAuth.resolve(), OLD);
  assert.equal(answer(true, false), true);
  assert.deepEqual([h.window.ghAuth.resolve(), kept()], ['', 3]);
  assert.match(asked[1], /The 2 unsaved drafts on this device will stay\./);
  answer(true, true);
  assert.equal(kept(), 1, 'a setting is no draft');
});

// ── The token record (wt:tokenMeta) ─────────────────────────────────────────

test('saving records when, and which token by its tail, never the token', () => {
  const h = harness();
  h.window.ghAuth.save('ghp_abcdefghijklmnopWXYZ');
  const raw = h.window.localStorage.getItem('wt:tokenMeta');
  assert.ok(!raw.includes('ghp_'), 'the record holds no copy of the token');
  const m = h.window.ghAuth.meta();
  assert.equal(m.tail, 'WXYZ');
  assert.equal(typeof m.savedAt, 'number');
  h.window.ghAuth.clear();
  assert.equal(h.window.localStorage.getItem('wt:tokenMeta'), null, 'clearing the token clears its record');
  assert.equal(h.window.ghAuth.meta(), null);
});

test('a token that arrived another way does not inherit the old record', () => {
  const h = harness();
  h.window.ghAuth.save('ghp_abcdefghijklmnopWXYZ');
  h.window.localStorage.setItem('ghToken', 'ghp_abcdefghijklmnop9999');
  assert.equal(h.window.ghAuth.meta(), null);
});

test('noteAccepted stamps the saved token only when that is the token that was accepted', () => {
  const h = harness();
  h.window.ghAuth.save('ghp_abcdefghijklmnopWXYZ');
  h.window.ghAuth.noteAccepted('someone', 'Bearer ghp_some-other-token');
  assert.equal(h.window.ghAuth.meta().okAt, undefined, 'another token cannot stamp this one');
  h.window.ghAuth.noteAccepted('mehrlander', 'Bearer ghp_abcdefghijklmnopWXYZ');
  const m = h.window.ghAuth.meta();
  assert.equal(m.login, 'mehrlander');
  assert.equal(typeof m.okAt, 'number');
  assert.equal(typeof m.savedAt, 'number', 'the saved date survives the stamp');
});

test('looksLikeToken accepts GitHub token shapes and refuses the rest', () => {
  const h = harness();
  const ok = h.window.ghAuth.looksLikeToken;
  assert.ok(ok('ghp_' + 'a'.repeat(36)));
  assert.ok(ok('github_pat_' + 'a'.repeat(40)));
  assert.ok(ok('a'.repeat(40)));
  assert.ok(!ok('not-a-token'));
  assert.ok(!ok('ghp_short'));
});

// ── A page that did not start ───────────────────────────────────────────────

const raise = (window, type, error) => window.dispatchEvent(
  Object.assign(new window.Event(type), type === 'error' ? { error } : { reason: error }));
const says = (window) => window.document.querySelector('[data-slot=boot-failed]')?.textContent.replace(/\s+/g, ' ').trim() || '';

for (const type of ['error', 'unhandledrejection']) test(`an uncaught error before Alpine starts is said above the page (${type})`, () => {
  const { window } = harness(), { document: doc } = window;
  Object.defineProperty(doc, 'readyState', { value: 'complete' });   // as it is once a module script awaits anything
  doc.body.innerHTML = '<main>the page</main>';
  doc.body.setAttribute('x-cloak', '');
  raise(window, type, new Error('kit <x> did not load'));
  assert.match(says(window), /^This page did not start kit <x> did not load/);
  assert.equal(doc.body.innerHTML, '<main>the page</main>', 'the page is not replaced');
  assert.equal(doc.querySelector('[data-slot=boot-failed]').nextSibling, doc.body, 'and a hidden page does not hide the notice');
  raise(window, type, new Error('a later one'));
  assert.doesNotMatch(says(window), /a later one/, 'the first failure shown stays');
  doc.querySelector('[name=close]').click();
  assert.equal(says(window), '');
});

test('once Alpine has started, only a library file that did not load is said', () => {
  const { window } = harness();
  window.document.dispatchEvent(new window.Event('alpine:initialized'));
  raise(window, 'error', new Error('a tap went wrong'));
  raise(window, 'error', null);
  assert.equal(says(window), '');
  raise(window, 'unhandledrejection', Object.assign(new Error('Failed to load script lib/kits/x.js: 503'), { loading: 'lib/kits/x.js' }));
  assert.match(says(window), /^Part of this page did not load Failed to load script lib\/kits\/x\.js: 503/);
});

test('bootDone says a page without Alpine has started', () => {
  const { window } = harness();
  window.ghAuth.bootDone();
  raise(window, 'error', new Error('a tap went wrong'));
  assert.equal(says(window), '');
});

// In a frame no floor button brings Alpine either, so an error of any kind, an
// hour in, put the notice over Repo Atlas and Peek.
test('a page that boots the library brings Alpine, or says when it has started', () => {
  const boots = (text) => /import\(['"][^'"]*lib\/entry\.js/.test(text), ends = /gh\.load\('alpine-bundle\.js'|ghAuth\.bootDone\(\)/;
  const pages = sources(new Set()).filter((f) => /^pages\/.*\.html$/.test(f)).map((f) => [f, readFileSync(path.join(repoRoot, f), 'utf8')]).filter(([, text]) => boots(text));
  assert.ok(pages.length > 20);
  assert.deepEqual(pages.filter(([, text]) => !ends.test(text)).map(([f]) => f), []);
});

test('the notice leaves a page that said so itself, and the token form, alone', async () => {
  const own = harness();
  own.window.document.body.innerHTML = '<div role="alert">This page could not start</div>';
  raise(own.window, 'error', new Error('x'));
  assert.equal(says(own.window), '');
  const h = harness();
  h.failWith({ status: 401 });
  await assert.rejects(new h.window.GH().req('x'));
  raise(h.window, 'error', new Error('GitHub Error 401'));
  assert.equal(says(h.window), '');
  assert.ok(h.window.document.getElementById('__ghAuthForm'));
});

test('a file that is slow to come is said until the page starts, or gives way to the failure', () => {
  const { window } = harness(), late = new Error('lib/kits/links.js has not come in 15 seconds');
  window.ghAuth.bootFailed(late, true);
  assert.match(says(window), /^This page is still loading lib\/kits\/links\.js has not come in 15 seconds/);
  window.document.dispatchEvent(new window.Event('alpine:initialized'));
  assert.equal(says(window), '');
  window.ghAuth.bootFailed(late, true);
  assert.equal(says(window), '', 'a page that has started waits for nothing');
  const failed = harness();
  failed.window.ghAuth.bootFailed(late, true);
  raise(failed.window, 'unhandledrejection', new Error('503'));
  assert.match(says(failed.window), /^This page did not start 503/);
});

test('an error before the page has a body is said once it has one', () => {
  const { window } = harness(), { document: doc } = window, body = doc.body;
  body.remove();
  raise(window, 'error', new Error('too early'));
  doc.documentElement.append(body);
  doc.dispatchEvent(new window.Event('DOMContentLoaded'));
  assert.match(says(window), /too early/);
});
