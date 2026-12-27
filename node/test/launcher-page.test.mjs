// pages/launcher.html, which builds the popup launcher's bookmarklet: it is the file
// in bookmarklets/ with its head filled in and nothing else changed, the token every
// tool on this site shares is never half written nor removed unasked, and a read that
// failed is said.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, repoRoot, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';

const { window } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/launcher.html' });
const FILE = readFileSync(path.join(repoRoot, 'bookmarklets/popup-launcher.js'), 'utf8').trim();
const GOOD = 'ghp_' + 'a'.repeat(36), NEW = 'ghp_' + 'b'.repeat(36);
const asked = [], sent = [];
let yes = true, file, list;
window.AppCssProbe = { start() {} };   // lib/kits/app-css-probe.js, which the page takes by its own script tag
window.confirm = (m) => { asked.push(m); return yes; };
window.fetch = async (url, { headers = {} } = {}) => {
  sent.push([String(url), headers.Authorization || '']);
  const body = /popup-launcher/.test(url) ? file : list;
  return typeof body === 'number' ? { ok: false, status: body, text: async () => '', json: async () => ({ message: 'refused' }) }
    : { ok: true, status: 200, text: async () => body, json: async () => body };
};
async function open(o = {}) {
  asked.length = sent.length = 0; yes = true; file ??= FILE; list ??= [{ name: 'one.html' }];
  const p = await openPage(window, 'launcher.html', { gh: fakeGH(), token: GOOD, ...o });
  const field = p.root.querySelector('input[placeholder^=github_pat]');
  const say = (v, type) => { field.value = v; field.dispatchEvent(new window.Event(type, { bubbles: true })); };
  return { p, d: p.data(), field, type: (v) => { for (let i = 1; i <= v.length; i++) say(v.slice(0, i), 'input'); }, leave: () => say(field.value, 'change'),
    saved: () => window.localStorage.getItem('ghToken') };
}

test('the bookmarklet is the file with its token, repository and version filled in, byte for byte', async () => {
  const { d } = await open();
  await until(() => d.template, 'the file');
  assert.equal(d.bookmarklet, FILE.replace("const t='',R='mehrlander/web-tools',F='main'", `const t='${GOOD}',R='mehrlander/web-tools',F='main'`));
  Object.assign(d, { token: '', repo: 'me/tools', ref: 'claude/x' });
  assert.equal(d.bookmarklet, FILE.replace("R='mehrlander/web-tools',F='main'", "R='me/tools',F='claude/x'"));
  assert.ok(FILE.startsWith("javascript:(async()=>{const t='',R='mehrlander/web-tools',F='main';"));
});

test('the shared token is saved whole as the field is left, and never half', async () => {
  const { p, type, leave, saved } = await open();
  type(NEW.slice(0, 7));
  assert.equal(saved(), GOOD, 'as it is typed');
  leave();
  assert.equal(saved(), GOOD, 'and when half a one is left');
  await p.says('Not remembered');
  type(NEW);
  leave();
  assert.equal(saved(), NEW);
});

test('the shared token is not removed without a question', async () => {
  const { d, type, leave, saved } = await open();
  yes = false;
  d.token = '';
  d.persist();
  assert.deepEqual([asked.length, saved(), d.token, d.remember], [1, GOOD, GOOD, true]);
  yes = true;
  d.forget();
  assert.deepEqual([saved(), d.remember], [null, false]);
});

test('a bookmarklet or a list that cannot be read is said, and can be read again', async () => {
  file = 500; list = 403;
  const { p, d } = await open();
  await p.says('The bookmarklet could not be read: HTTP 500');
  await p.says("Couldn't list popups: refused");
  assert.equal(p.button('Copy').disabled, true);
  file = FILE; list = [{ name: 'one.html' }];
  await d.fetchTemplate();
  await d.fetchPopups();
  await p.says('one');
  assert.equal(p.button('Copy').disabled, false);
});

test('another repository in the field reads its own list, with the token', async () => {
  const { p, d } = await open();
  await p.says('one');
  list = [{ name: 'theirs.html' }];
  const repo = p.root.querySelector('input[placeholder="owner/name"]');
  repo.value = 'me/tools';
  for (const type of ['input', 'change']) repo.dispatchEvent(new window.Event(type, { bubbles: true }));
  await p.says('theirs');
  assert.deepEqual(sent.at(-1), ['https://api.github.com/repos/me/tools/contents/popups?ref=main', 'Bearer ' + GOOD]);
  assert.equal(d.popups.length, 1);
});

// That lib/own-version.js is asked, and what it refuses: refs-select.test.mjs. This
// window has no module loader, so here the file does not come.
test('a version nothing answers for gives no bookmarklet, and the page says so', async () => {
  const { p, d } = await open({ search: '?use=refs/pull/5/head' });
  await p.says('The bookmarklet could not be read');
  assert.equal(d.template, '');
  assert.ok(!sent.some(([u]) => /popup-launcher/.test(u)));
});
