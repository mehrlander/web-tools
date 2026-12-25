// One FAB per window: a framed document boots the loader without the FAB.
//
// The fab declines to mount in a frame by itself (alpineComponents/fab.js,
// init), so a second launcher never drew. What did happen is that the frame
// still read and ran fab.js and path-picker.js, about a megabyte, to draw
// nothing. Two places decide that load and both are pinned here: wantsFab in
// lib/gh-boot.js, which lib/entry.js and dist/web-tools.js both boot through,
// and the toolbox script at the end of pages/toss-render.html. The decision is
// lifted out and run, as in gh-boot-look.test.mjs; which standalone pages show
// the FAB is not this file's subject beyond their answer staying yes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { repoRoot } from '../repo-root.mjs';

const read = p => readFileSync(path.join(repoRoot, p), 'utf8');
const BOOT = read('lib/gh-boot.js');
const TOSS = read('pages/toss-render.html');

const lifted = BOOT.match(/function wantsFab\(win\) \{[\s\S]*?\n\}/);
assert.ok(lifted, 'wantsFab is declared in gh-boot.js');
const wantsFab = new Function(lifted[0] + '\nreturn wantsFab;')();

const page = (html, props = {}) => {
  const win = { document: new JSDOM(html).window.document, ...props };
  win.self = win;
  if (!('top' in props)) win.top = win;
  return win;
};
const PLAIN = '<!doctype html><html><body></body></html>';

test('a page in a window of its own gets the FAB', () => {
  assert.equal(wantsFab(page(PLAIN)), true);
});

test('data-no-fab on html or body, and a hosting shell, still decline it', () => {
  assert.equal(wantsFab(page('<!doctype html><html data-no-fab><body></body></html>')), false);
  assert.equal(wantsFab(page('<!doctype html><html><body data-no-fab></body></html>')), false);
  assert.equal(wantsFab(page(PLAIN, { __fabHosted: true })), false);
});

test('a framed page does not, stamped by a renderer or not', () => {
  assert.equal(wantsFab(page(PLAIN, { top: {} })), false);
});

test('gh-boot loads the FAB only behind that answer', () => {
  const gate = BOOT.indexOf('wantsFab(window)');
  assert.ok(gate > 0);
  for (const m of BOOT.matchAll(/gh\.load\(FAB_BOOT\.\w+\)/g)) assert.ok(m.index > gate, m[0] + ' comes after the gate');
});

test('gh-boot, run in its own window and in a frame, loads the FAB in the first only', async () => {
  // The mount block, with its waits cut to nothing and its loads recorded.
  const block = BOOT.match(/  try \{\n    if \([^\n]*wantsFab\(window\)[\s\S]*?\n  \} catch \(e\) \{ console\.warn\('gh-boot: use-mode extras failed/);
  assert.ok(block, 'the FAB mount block is where it was');
  const names = BOOT.match(/const FAB_BOOT = (\{[\s\S]*?\n\});/)[1];
  const boot = async (props) => {
    const win = page(PLAIN, props), loaded = [];
    const gh = { load: async (p) => { loaded.push(p); if (/alpine-bundle/.test(p)) win.document.dispatchEvent(new win.document.defaultView.Event('alpine:initialized')); } };
    new Function('window', 'document', 'gh', 'setTimeout', `${lifted[0]}\nconst FAB_BOOT = ${names};\n${block[0]}', e); }`)(
      win, win.document, gh, (fn) => setImmediate(fn));
    for (let i = 0; i < 300; i++) await new Promise(setImmediate);
    return loaded;
  };
  assert.deepEqual(await boot({}), ['alpineComponents/fab.js', 'alpineComponents/path-picker.js', 'alpine-bundle.js']);
  assert.deepEqual(await boot({ top: {} }), []);
});

test('the FAB waits for the page\'s own files, then starts Alpine and is mounted by it at once', async () => {
  // The mount block on a clock the test moves, so its waits are the real ones.
  const block = BOOT.match(/  try \{\n    if \([^\n]*wantsFab\(window\)[\s\S]*?\n  \} catch \(e\) \{ console\.warn\('gh-boot: use-mode extras failed/)[0];
  const names = BOOT.match(/const FAB_BOOT = (\{[\s\S]*?\n\});/)[1];
  let now = 0;
  const timers = [];
  const until = async (t) => {
    for (;;) {
      await new Promise(setImmediate);
      timers.sort((a, b) => a.at - b.at);
      if (!timers.length || timers[0].at > t) break;
      const next = timers.shift();
      now = next.at;
      next.fn();
    }
    now = t;
  };
  const inited = [], loaded = [];
  const win = page(PLAIN, { GH: { _loading: 1, _loadQuietAt: 0 } });
  const gh = { load: async (p) => {
    loaded.push(p);
    if (!/alpine-bundle/.test(p)) return;
    win.Alpine = { initTree: (el) => inited.push(el) };
    win.document.dispatchEvent(new win.document.defaultView.Event('alpine:initialized'));
  } };
  new Function('window', 'document', 'gh', 'setTimeout', 'Date', `${lifted[0]}\nconst FAB_BOOT = ${names};\n${block}', e); }`)(
    win, win.document, gh, (fn, ms) => timers.push({ at: now + ms, fn }), { now: () => now });
  await until(5000);
  assert.deepEqual(loaded, [], 'the page is still loading its own files');
  win.GH._loading = 0; win.GH._loadQuietAt = now;
  await until(5300);
  assert.deepEqual(loaded, [], 'nor in the first moment after them, when the next may be about to start');
  await until(6000);
  assert.deepEqual(loaded, ['alpineComponents/fab.js', 'alpineComponents/path-picker.js', 'alpine-bundle.js']);
  const mount = win.document.querySelector('[x-data="fab()"]');
  assert.ok(mount, 'mounted as soon as Alpine has started, not when the wait for it runs out');
  assert.deepEqual(inited, [mount], 'and handed to the Alpine already running, or it would be dead markup');
});

// The toolbox script, run against a stub window with its import and gh stubbed.
async function toolbox({ framed, top = false, hosted = false }) {
  const script = [...TOSS.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)].pop()[1];
  assert.match(script, /FAB toolbox/, 'the last module script is the toolbox');
  const mount = TOSS.match(/<div x-data="fab\(\)"[^>]*><\/div>/)[0];
  const document = new JSDOM('<!doctype html><html><body>' + mount + '</body></html>').window.document;
  const window = { __tossTopMode: top };
  window.self = window;
  window.top = framed ? {} : window;
  if (hosted) window.__fabHosted = true;
  const loaded = [];
  const body = script.replace(/import\((['"][^'"]+['"])\)/, 'load($1)');
  assert.notEqual(body, script, 'the loader import moved');
  const AsyncFunction = (async () => {}).constructor;
  await new AsyncFunction('window', 'document', 'load', 'gh', body)(window, document,
    async src => { loaded.push(src.replace(/^.*\/lib\//, '')); }, { load: async p => { loaded.push(p); } });
  return { loaded, mounts: document.querySelectorAll('[x-data^="fab"]').length };
}

test('toss-render on its own boots the loader, the FAB and Alpine', async () => {
  assert.deepEqual(await toolbox({ framed: false }),
    { loaded: ['entry.js?ref=main', 'alpineComponents/fab.js', 'alpine-bundle.js'], mounts: 1 });
});

test('toss-render in a frame boots the loader and leaves no FAB mount behind', async () => {
  // The mount goes because a data file starts Alpine here, which would
  // evaluate fab() with nothing registered.
  assert.deepEqual(await toolbox({ framed: true }), { loaded: ['entry.js?ref=main'], mounts: 0 });
});

test('top mode still loads none of it', async () => {
  assert.deepEqual((await toolbox({ framed: false, top: true })).loaded, []);
});

test('toss-render tossed by another renderer also starts Alpine, which its Link action is read through', async () => {
  // The outer renderer stamps __fabHosted into what it renders; an app view's
  // frame carries no stamp and keeps the shorter boot above.
  assert.deepEqual(await toolbox({ framed: true, hosted: true }),
    { loaded: ['entry.js?ref=main', 'alpine-bundle.js'], mounts: 0 });
});
