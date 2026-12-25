// The two editors of .web-tools.json on the page, the Config view
// (alpineComponents/config.js) and the repository dialog
// (alpineComponents/repo.js): what is typed stays as typed, a file that could
// not be read is said to be so, and an answer that comes late changes nothing
// of the repository now in view. The strict save is config-strict-save.test.mjs's.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, readerSettles, startAlpine, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const FILE = (repo) => repo + ':.web-tools.json';
const gh = fakeGH({ answers: { '/repos/me/a': { full_name: 'me/a', default_branch: 'main', owner: {} }, '/repos/me/b': { full_name: 'me/b', default_branch: 'main', owner: {} } } });
window.GH = gh.GH;
window.TOKEN = 'tok';
const went = [], noted = [], toasts = [];
window.__app = { hasToken: () => true, _authState: 'auth', goPublicBrowse: (r) => went.push(r) };
window.__note = (e, about) => noted.push(about.why);
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () { this.open = false; };
const Alpine = await startAlpine(window, ['lib/kits/csv.js', 'lib/kits/repo-config.js', 'lib/alpineComponents/config.js', 'lib/alpineComponents/repo.js']);
Alpine.store('browser', { repo: 'me/a', ref: 'main', defaultRef: 'main', gh: new gh.GH({ token: 'tok' }) });
Alpine.store('toast', (icon, msg) => toasts.push(msg));

const put = (repo, v) => { gh.files[FILE(repo)] = v; };
const view = async () => { const m = await mount(window, 'config()'); await until(() => !m.data.loading, 'the settings'); await Alpine.nextTick(); return m; };
const dialog = async () => { const m = await mount(window, 'repo({ inline: true })'); m.data.auth = true; return m; };
const type = async (el, text) => { el.value = text; el.dispatchEvent(new window.Event('input', { bubbles: true })); await Alpine.nextTick(); };
// A read that waits to be let go.
const slow = (v) => { let go; const wait = new Promise((r) => { go = r; }); return [async () => { await wait; return v; }, go]; };

test('every text box of both forms keeps a space and a new line as they are typed', async () => {
  put('me/a', { estate: true, pins: ['a'], projects: ['news'], pages: ['x.html'], stage: { files: ['f'], targets: ['t'] } });
  const v = await view(), d = await dialog();
  await d.data.openDialog('me/a', { tab: 'settings' });
  const boxes = [...v.el.querySelectorAll('input:not([type]), textarea'), ...d.el.querySelectorAll('input:not([type]), textarea')]
    .filter((b) => !/draft|fieldQ|newPage|tokenInput/.test(b.getAttribute('x-model') || ''));
  assert.ok(boxes.length > 18, boxes.length + ' boxes');
  for (const b of boxes) {
    const text = b.tagName === 'TEXTAREA' ? 'one two \n' : 'one ';
    await type(b, text);
    assert.equal(b.value, text, b.getAttribute('x-model') || b.getAttribute('@input'));
  }
  assert.deepEqual(JSON.parse(v.data.draft).pins, ['one two'], 'and the file gets them trimmed');
  assert.deepEqual(JSON.parse(v.data.draft).stage, { files: ['one two'], targets: ['one two'] });
  await d.data.dlgSave();
  assert.deepEqual(gh.writes.pop().value.pins, ['one two']);
  v.done(); d.done();
});

test('a page keeps its row, and the box its focus, while its path is typed anew', async () => {
  put('me/a', { pages: ['x.html'] });
  const m = await view(), box = m.el.querySelector('input[\\@input*="\'path\'"]');
  await type(box, ''); await type(box, 'y.html');
  assert.equal(m.el.querySelector('input[\\@input*="\'path\'"]'), box);
  assert.deepEqual(JSON.parse(m.data.draft).pages, ['y.html']);
  m.done();
});

test('a file that could not be read is said to be so, with no empty form and no new badge', async () => {
  put('me/a', 502); noted.length = 0;
  const v = await view(), d = await dialog();
  assert.match(await readerSettles(v.el), /could not read \.web-tools\.json/);
  assert.doesNotMatch(await readerSettles(v.el), /\bnew\b|General|Save config/);
  await d.data.openDialog('me/a', { tab: 'settings' });
  assert.match(await readerSettles(d.el), /could not read \.web-tools\.json/);
  assert.doesNotMatch(await readerSettles(d.el), /\bnew\b|On dashboard/);
  assert.equal(noted.length, 2);
  put('me/a', { icon: 'ph-star' });
  for (const m of [v, d]) [...m.el.querySelectorAll('[data-config-problem] button')].forEach((b) => b.click());
  await until(() => v.data.obj.icon === 'ph-star' && d.data.dlg.obj.icon === 'ph-star', 'the second read');
  v.done(); d.done();
});

test('a file that is not JSON shows its text, and is saved once it is mended', async () => {
  for (const which of ['view', 'dialog']) {
    put('me/a', '{ "icon": "ph-star", }'); gh.writes.length = 0;
    const m = which === 'view' ? await view() : await dialog();
    if (which === 'dialog') { await m.data.openDialog('me/a', { tab: 'settings' }); }
    const box = m.el.querySelector('textarea[x-model$="draft"]');
    await until(() => box.value === '{ "icon": "ph-star", }', which + ': the text as it is');
    assert.match(await readerSettles(m.el), /does not read as a config/);
    await type(box, '{ "icon": "ph-star" }');
    await (which === 'view' ? m.data.save() : m.data.dlgSave());
    assert.deepEqual(gh.writes.map((w) => w.value), [{ icon: 'ph-star' }], which);
    m.done();
  }
});

test('moving to another repository during a save leaves that one alone, and typing during it is kept', async () => {
  put('me/a', { icon: 'ph-star' }); put('me/b', { icon: 'ph-moon' });
  const m = await view(), saved = [];
  window.document.addEventListener('web-tools:config-saved', (e) => saved.push(e.detail.repo), { once: true });
  m.data.draft = '{ "icon": "ph-sun" }'; m.data.jsonEdited();
  const out = m.data.save();
  Alpine.store('browser').repo = 'me/b';
  await out; await until(() => m.data.repo === 'me/b' && !m.data.loading, 'the other repository'); await Alpine.nextTick();
  assert.deepEqual([m.data.obj.icon, m.data.dirty, ...saved], ['ph-moon', false, 'me/a']);
  Alpine.store('browser').repo = 'me/a';
  await until(() => m.data.repo === 'me/a' && !m.data.loading, 'the way back'); await Alpine.nextTick();
  assert.deepEqual([m.data.obj.icon, m.data.dirty], ['ph-sun', false], 'what was saved is no unsaved edit');
  m.data.draft = '{ "icon": "ph-leaf" }'; m.data.jsonEdited();
  const again = m.data.save();
  m.data.draft = '{ "icon": "ph-leaf", "note": "more" }'; m.data.jsonEdited();
  await again; await Alpine.nextTick();
  assert.deepEqual([JSON.parse(m.data.draft).note, m.data.dirty], ['more', true]);
  await m.data.save(); assert.equal(gh.writes.at(-1).value.note, 'more');
  m.done();
});

test('the dialog shows the repository in its title, however late the one before it answers', async () => {
  const [read, go] = slow({ icon: 'ph-a' });
  put('me/a', read); put('me/b', { icon: 'ph-b' });
  const m = await dialog(), first = m.data.openDialog('me/a', { tab: 'settings' });
  await until(() => gh.reads.at(-1)?.startsWith('me/a'), 'the first read');
  await m.data.dlgSave(); assert.equal(m.data.dlg.saving, false, 'nothing is saved while it loads');
  await m.data.openDialog('me/b', { tab: 'settings' });
  go(); await first;
  assert.deepEqual([m.data.dlg.repo, m.data.dlg.obj.icon, m.data.dlg.gh.repo], ['me/b', 'ph-b', 'me/b']);
  gh.answers['/repos/me/c'] = 502;
  await m.data.openDialog('me/c', { tab: 'settings' });
  assert.match(await readerSettles(m.el), /could not read me\/c/);
  m.done();
});

test('JSON typed in the dialog outlives a look at Info, and stays on screen while it does not parse', async () => {
  put('me/a', { icon: 'ph-star' });
  const m = await dialog();
  await m.data.openDialog('me/a', { tab: 'config' });
  m.data.dlg.draft = '{ "icon": "ph-sun" }';
  m.data.dlgTab('info'); m.data.dlgTab('config');
  assert.equal(JSON.parse(m.data.dlg.draft).icon, 'ph-sun');
  m.data.dlg.draft = '{ "icon": ';
  m.data.dlgTab('info');
  assert.deepEqual([m.data.tab, m.data.dlg.draft], ['config', '{ "icon": ']);
  m.data.dlg.draft = '{}'; m.data.dlgTab('info');
  const box = m.el.querySelector('dialog');
  [...m.el.querySelectorAll('button')].find((b) => /Browse files/.test(b.textContent)).click();
  assert.deepEqual([box.open, ...went], [false, 'me/a'], 'the dialog is not left over the page it opened');
  m.done();
});

test('only a refused token signs the reader out, and a string that is no token is not saved', async () => {
  const saved = []; let meta = { login: 'me' };
  window.ghAuth = { meta: () => meta, looksLikeToken: (t) => t.startsWith('ghp_'), save: (t) => saved.push(t) };
  const m = await dialog(), rows = () => [m.data.auth, m.data.user, m.data.tokenExpired];
  const client = (status) => ({ headers: { Authorization: 'Bearer t' }, req: async () => { throw Object.assign(new Error('GitHub Error ' + status + ' (4012 left)'), { status }); }, repos: async () => { throw new Error('offline'); } });
  noted.length = 0;
  await m.data.setup(client(502), { quiet: true });
  assert.deepEqual(rows(), [true, 'me', false]);
  assert.match(m.data.reposErr, /could not be read \(offline\)/); assert.equal(noted.length, 2);
  await m.data.setup(client(401), { quiet: true });
  assert.deepEqual(rows(), [false, '', true]);
  meta = null; await m.data.setup(client(0), { quiet: true });
  assert.deepEqual(rows(), [false, '', false]);
  m.data.tokenInput = 'hello'; await m.data.saveToken();
  assert.match(m.data.tokenNote, /^Not a token shape: 5 characters/); assert.deepEqual(saved, []);
  m.done();
});
