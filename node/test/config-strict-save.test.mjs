// The two .web-tools.json editors, the Config view (alpineComponents/config.js)
// and the repo dialog's Settings and Config tabs (alpineComponents/repo.js),
// save a draft the reader edited from the file as it was read. gh-store.js's
// save() retries a conflict by refetching the sha and putting again, which is
// right for a cache and wrong for an edit: the retry replaces any commit that
// landed while the editor was open. So both editors pass the sha they read with
// `strict`, show a conflict instead of retrying past it, and refuse to save
// after a read that failed for any reason but a 404, since the template shown in
// that case would replace the file.
//
// The components' methods are driven directly, off the factory each registers
// with Alpine.data, over a GH stub; no Alpine mount, no network.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, makeWindow } from './bootstrap.mjs';

const { window } = makeWindow();

let FILE = { text: '{"estate":true}', sha: 'sha-read' };   // what a read returns
let READ_ERROR = null;                                     // or what it throws
let SAVE_ERROR = null;
const SAVES = [];
const TOASTS = [];
window.GH = class {
  constructor(o) { this.o = o; }
  async get(p) {
    if (p !== '.web-tools.json') throw Object.assign(new Error('404'), { status: 404 });
    if (READ_ERROR) throw READ_ERROR;
    return FILE;
  }
  async save(p, obj, message, opts) {
    SAVES.push({ p, obj, opts });
    if (SAVE_ERROR) throw SAVE_ERROR;
    return { content: { sha: 'sha-new' } };
  }
};
window.GH.FRESH = { cache: 'no-store' };
window.TOKEN = 'tok';
window.__app = { hasToken: () => true, _authState: 'auth' };

const factories = {};
const stores = {
  toast: (icon, msg, cls) => TOASTS.push({ msg, cls }),
  browser: { repo: 'me/home', ref: 'main', defaultRef: 'main' },
};
window.Alpine = { data: (name, fn) => { factories[name] = fn; }, store: (k) => stores[k] };
for (const f of ['lib/kits/repo-address.js', 'lib/kits/repo-config.js', 'lib/alpineComponents/config.js', 'lib/alpineComponents/repo.js']) {
  new window.Function(readFileSync(path.join(repoRoot, f), 'utf8'))();
}
window.document.dispatchEvent(new window.Event('alpine:init'));

const reset = () => {
  FILE = { text: '{"estate":true}', sha: 'sha-read' };
  READ_ERROR = SAVE_ERROR = null;
  SAVES.length = 0; TOASTS.length = 0;
};
const conflict = () => Object.assign(new Error('GitHub Error 409'), { status: 409 });

// ── the Config view ─────────────────────────────────────────────────────────
const configView = () => {
  const c = factories.config();
  c.$nextTick = (fn) => fn();
  return c;
};

test('the Config view saves strictly under the sha it read, then under the sha it wrote', async () => {
  reset();
  const c = configView();
  await c.load();
  await c.save();
  assert.equal(SAVES[0].opts.sha, 'sha-read');
  assert.equal(SAVES[0].opts.strict, true);
  await c.save();
  assert.equal(SAVES[1].opts.sha, 'sha-new', 'a second save is strict against its own write');
});

test('the Config view shows a conflict rather than replacing a newer commit', async () => {
  reset();
  const c = configView();
  await c.load();
  SAVE_ERROR = conflict();
  await c.save();
  assert.equal(SAVES.length, 1, 'one attempt, no retry here');
  assert.ok(TOASTS.some(t => /changed on GitHub after it was loaded/.test(t.msg)), 'the conflict is named');
  assert.ok(!TOASTS.some(t => /Config saved/.test(t.msg)));
});

test('the Config view refuses to save after a failed read, and creates a missing file', async () => {
  reset();
  READ_ERROR = Object.assign(new Error('GitHub Error 502'), { status: 502 });
  const c = configView();
  await c.load();
  await c.save();
  assert.equal(SAVES.length, 0, 'the template shown in place of the file is not saved over it');
  assert.ok(TOASTS.some(t => /could not read \.web-tools\.json/.test(t.msg)));

  reset();
  READ_ERROR = Object.assign(new Error('GitHub Error 404'), { status: 404 });
  const fresh = configView();
  await fresh.load();
  await fresh.save();
  assert.equal(SAVES.length, 1, 'a 404 is the one failed read that may save');
  assert.equal(SAVES[0].opts.sha, undefined);
  assert.equal(SAVES[0].opts.strict, true, 'a file created meanwhile still fails the save');
});

// ── the repo dialog ─────────────────────────────────────────────────────────
const dialog = () => {
  const r = factories.repo({});
  r.auth = true;
  r.tab = 'settings';
  return r;
};

test('the repo dialog saves strictly under the sha it read', async () => {
  reset();
  const r = dialog();
  r.dlg.repo = 'me/home';
  await r.dlgLoadConfig('me/home', 'main');
  await r.dlgSave();
  assert.equal(SAVES[0].opts.sha, 'sha-read');
  assert.equal(SAVES[0].opts.strict, true);
  assert.equal(r.dlg.sha, 'sha-new');
});

test('the repo dialog shows a conflict rather than replacing a newer commit', async () => {
  reset();
  const r = dialog();
  r.dlg.repo = 'me/home';
  await r.dlgLoadConfig('me/home', 'main');
  SAVE_ERROR = conflict();
  await r.dlgSave();
  assert.equal(SAVES.length, 1);
  assert.ok(TOASTS.some(t => /changed on GitHub after it was loaded/.test(t.msg)));
});

test('the repo dialog refuses to save after a failed read', async () => {
  reset();
  READ_ERROR = new TypeError('Failed to fetch');
  const r = dialog();
  r.dlg.repo = 'me/home';
  await r.dlgLoadConfig('me/home', 'main');
  await r.dlgSave();
  assert.equal(SAVES.length, 0);
  assert.ok(TOASTS.some(t => /could not read \.web-tools\.json/.test(t.msg)));
});

test('the Config view knows an edit from the file, and keeps it across another repository', async () => {
  reset();
  const c = configView();
  await c.load();
  assert.equal(c.dirty, false, 'nothing to save on arrival');
  c.draft = '{"estate":true,"order":4}'; c.jsonEdited();
  assert.equal(c.dirty, true);
  stores.browser.repo = 'me/other';
  FILE = { text: '{"icon":"ph-x"}', sha: 'sha-other' };
  await c.load();
  assert.equal(c.dirty, false, 'the other repository opens clean');
  assert.match(TOASTS.at(-1).msg, /me\/home/, 'and the kept edits are named');
  stores.browser.repo = 'me/home';
  FILE = { text: '{"estate":false}', sha: 'sha-newer' };
  await c.load();
  assert.equal(JSON.parse(c.draft).order, 4, 'the draft is back');
  await c.save();
  assert.equal(SAVES[0].opts.sha, 'sha-read', 'saved strictly against the file it was written over');
  c.draft = '{"order":9}';
  FILE = { text: '{"estate":true}', sha: 'sha-3' };
  await c.discard();
  assert.equal(c.dirty, false);
  assert.equal(JSON.parse(c.draft).estate, true);
});
