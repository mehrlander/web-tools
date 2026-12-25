// Shared harness for the app's INLINE shell (the plain <script> block that
// defines app()). The shell is not a lib module, so tests get at it the way
// routes-manifest.test.mjs gets at TOSS_ROUTES: read the page source. This
// helper upgrades that from regex to execution, evaluating the block against
// stubbed globals; the block's top level only defines (nothing mounts until
// Alpine starts), so a factory call is clean. Used by
// shell-projects.test.mjs, shell-branch-addresses.test.mjs and others.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, runLib, withMarkdown, withReads, withTraffic } from './bootstrap.mjs';

// The shell's parts: its SHELL_PARTS table.
export const partFiles = () => Object.values(SHELL_PARTS()).map((p) => 'lib/' + p.path);
export const SHELL_PARTS = () => new Function('return ' + /^const SHELL_PARTS = (\{[^]*?\n\});/m.exec(page)[1])();

// The views with a file of their own that the shell mounts in its scope.
export const SHELL_VIEWS = ['alpineComponents/repo-front.js', 'alpineComponents/project-view.js'];
// The markup of each, by its component's name.
export const viewTemplates = () => {
  const out = {}, win = runLib({}, 'lib/kits/repo-doc.js');
  for (const f of SHELL_VIEWS) new Function('window', 'document', 'Alpine', readFileSync(path.join(repoRoot, 'lib', f), 'utf8'))(
    win, { addEventListener: (_, start) => start() }, { data: (name, make) => { out[name] = make().template; } });
  return out;
};

// What a drop or a paste carried, out of its event (kits/stage-intake.js), for a stand-in
// of the rest of that kit.
export const { capture } = runLib({}, 'lib/kits/stage-intake.js').StageIntake;

export const page = readFileSync(path.join(repoRoot, 'app/index.html'), 'utf8');

// The one plain <script> block (the module boot loads lib and is not wanted
// here). Anchored on the token seed so a reshuffle fails loudly.
export function shellScript(src = page) {
  const m = src.match(/<script>\r?\n(window\.TOKEN[\s\S]*?)<\/script>/);
  assert.ok(m, 'the inline shell script block was not found');
  return m[1];
}

// Evaluate the block with stubbed globals and hand back a fresh app() object
// plus the stubs its methods read. Alpine is only dereferenced inside methods,
// so a plain per-call stub suffices. `search` feeds the location the block
// sees; `win` is the window object, returned so tests can set TOKEN or GH on
// it AFTER construction (the block's first line overwrites win.TOKEN with the
// placeholder, so pre-seeding a token would be lost). `dom` is a real document
// for a test of what the shell draws itself (renderDoc).
export function makeShell({ browserStore, search = '', win = {}, dom } = {}) {
  const store = browserStore ?? { repo: '' };
  // Listeners and dispatches are RECORDED rather than dropped, because a
  // handler the shell only ever registers is exactly the class of code a stub
  // that swallows both cannot be tested at all: the test has to be able to
  // fire the event and read what the shell said back.
  const events = [];
  const listeners = { document: {}, window: {} };
  const on = (bag) => (type, fn) => { (bag[type] ||= []).push(fn); };
  const doc = { addEventListener: on(listeners.document), getElementById: () => null,
                dispatchEvent: (e) => { events.push(e); return true; }, hidden: false,
                title: '', ...linkDom(), ...(dom && { createElement: (tag) => dom.createElement(tag) }) };
  if (!win.addEventListener) win.addEventListener = on(listeners.window);
  // Window announcements (a link drag in flight, for the FAB), recorded.
  const winEvents = [];
  if (!win.dispatchEvent) win.dispatchEvent = (e) => { winEvents.push(e); return true; };
  // The 'toast' store is the function notify() prefers; recording it lets
  // tests assert that a code path SPOKE, not just that it declined to act.
  const toasts = [];
  const alpine = { store: (name) => (name === 'browser' ? store
    : name === 'toast' ? ((icon, msg, cls) => toasts.push({ icon, msg, cls })) : {}) };
  const loc = { search, href: 'https://localhost/', pathname: '/app/index.html', hash: '' };
  const hist = { pushState: () => {}, replaceState: () => {} };
  const exports = {}, views = {};
  // kits/csv.js and kits/repo-address.js ride in the pre-build's boot list, so
  // the real shell always has window.Csv and window.RepoAddress by the time any
  // method runs; the harness installs them for the same reason. The board
  // pane's typed read depends on the first, the catalog's addresses on the second.
  new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/csv.js'), 'utf8'))(win);
  new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/repo-address.js'), 'utf8'))(win);
  // The query an address carries, which the shell writes to the page's own.
  new Function('window', 'location', 'history', readFileSync(path.join(repoRoot, 'lib/kits/url-params.js'), 'utf8'))(win, loc, hist);
  // The one way a repository's manifest is changed (kits/repo-config.js).
  new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/repo-config.js'), 'utf8'))(win);
  // The assistant prefixes a pasted bare branch is recognized by, from the
  // boot list too (kits/assistant-mark.js).
  new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/assistant-mark.js'), 'utf8'))(win);
  // The rules a dropped or pasted link is read by (kits/link-route.js), boot
  // list as well; it reads the two kits above at call time.
  new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/link-route.js'), 'utf8'))(win);
  // The search groups and the retired Search view's redirect
  // (kits/search-groups.js), which the shell's load chain runs before boot.
  new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/search-groups.js'), 'utf8'))(win);
  // A repository's mark and a project's icon (kits/repo-mark.js), which takes a file
  // only where it parses as an SVG, and the page cards' screenshots.
  win.DOMParser ??= class { parseFromString(t) { return { documentElement: { localName: /^\s*<svg\b/.test(t) ? 'svg' : 'html' }, getElementsByTagName: () => [] }; } };
  runLib(win, 'lib/kits/repo-mark.js', 'lib/kits/page-thumbs.js');
  // And the byte-count rule every size on screen goes through (kits/traffic.js).
  withReads(withMarkdown(withTraffic(win)));
  // The registry's three crawl caches, one copy of each for the page, over the
  // reads of whatever client the test gives it (kits/state-files.js).
  runLib(win, ...['last-write', 'user-calls', 'kept-files', 'state-files'].map((k) => 'lib/kits/' + k + '.js'));
  const run = (file) => new Function('window', 'document', 'Alpine', 'location', 'history', readFileSync(path.join(repoRoot, 'lib', file), 'utf8'))(
    win, { ...doc, addEventListener: (type, fn) => (type === 'alpine:init' ? fn() : doc.addEventListener(type, fn)) },
    { ...alpine, data: (name, make) => { views[name] = make; } }, loc, hist);
  new Function('window', 'document', 'Alpine', 'location', 'history', '__exports',
    shellScript(page) + '\n;__exports.app = app;__exports.readAhead = readAhead;')(
    win, doc, alpine, loc, hist, exports);
  // The files the page keeps beside this one, run as it runs them.
  ['kits/repo-doc.js', 'alpineComponents/gallery.js', ...SHELL_VIEWS].forEach(run);
  // `fire` is the point of the recording: hand a test the same call the browser
  // would make, so a visibility change or a bfcache restore is something the
  // suite can stage rather than something only a phone can produce.
  const fire = (target, type, ev = {}) =>
    (listeners[target][type] || []).forEach(fn => fn({ type, ...ev }));
  // The shell's parts, open from the start: each one's members laid on the shell as
  // window.viewParts lays them. How a part opens is shell-parts.test.mjs's.
  const { viewParts } = win, texts = {};
  win.viewParts = (own, where, table, shared) => {
    for (const { path: file, ns } of Object.values(table)) {
      run(file);
      Object.defineProperties(own, Object.getOwnPropertyDescriptors(win[ns].members(shared)));
    }
    return Object.assign(own, { partSeats: {}, partErr: {}, openPart: async () => true });
  };
  const shell = exports.app();
  win.viewParts = viewParts;
  // A project and a repository's front page are components the shell mounts in its own
  // scope. Their members are laid on the shell here, so a test asks one object; what each
  // one starts by itself is shell-views.test.mjs's.
  for (const name of ['repoFront', 'projectView']) {
    const { template, description, init, texts: own, ...members } = Object.getOwnPropertyDescriptors(views[name]());
    Object.assign(texts, own.value);
    for (const k of Object.keys(members)) assert.ok(!(k in shell) || k in win.RepoDoc.reader(), `${k} is the shell's and ${name}'s`);
    Object.defineProperties(shell, members);
  }
  shell.texts = texts;
  return { shell, gallery: views.gallery(), readAhead: exports.readAhead, browserStore: store, winEvents,
           win, toasts, history: hist, location: loc, doc, events, listeners, fire };
}

// The managed head tags, and deliberately nothing else. The shell replaces
// the favicon and apple-touch icon by `rel~=` and keeps the mobile title in
// step with the route; that is the whole surface a test of the app view's mark
// needs. Anything broader would be a browser, which this harness is not, and
// the canvas step it feeds is stubbed at the method instead (see
// shell-app-view-mark.test.mjs).
//
// The base values are read out of the page rather than written here, so the
// harness cannot drift from what app/index.html actually ships.
export const BASE_ICON = (page.match(/<link rel="icon"[^>]*href="([^"]+)"/) || [])[1] || '';
export const BASE_TOUCH_ICON = (page.match(/<link rel="apple-touch-icon"[^>]*href="([^"]+)"/) || [])[1] || '';
export const BASE_MOBILE_TITLE = (page.match(/<meta name="apple-mobile-web-app-title" content="([^"]+)"/) || [])[1] || '';

function linkDom() {
  const links = [];
  const matches = (el, sel) => {
    const m = /^link\[rel~="([^"]+)"\]$/.exec(sel);
    if (m) return String(el.rel || '').split(/\s+/).includes(m[1]);
    const meta = /^meta\[name="([^"]+)"\]$/.exec(sel);
    return !!meta && el.tag === 'meta' && el.name === meta[1];
  };
  // Any other tag throws: an inert object would leave a script's onload waiting
  // for ever.
  const make = (tag) => {
    assert.equal(tag, 'link', 'the harness DOM holds <link> elements and nothing else');
    return {
      tag, rel: '', href: '',
      getAttribute(n) { return this[n] === undefined ? null : this[n]; },
      setAttribute(n, v) { this[n] = String(v); },
      remove() { const i = links.indexOf(this); if (i >= 0) links.splice(i, 1); },
    };
  };
  const dom = {
    links,
    head: { appendChild: (el) => { links.push(el); return el; } },
    createElement: make,
    querySelector: (sel) => links.find((el) => matches(el, sel)) || null,
    querySelectorAll: (sel) => links.filter((el) => matches(el, sel)),
  };
  assert.ok(BASE_ICON, 'app/index.html must declare a <link rel="icon"> to capture');
  assert.ok(BASE_TOUCH_ICON, 'app/index.html must declare a <link rel="apple-touch-icon"> to capture');
  assert.ok(BASE_MOBILE_TITLE, 'app/index.html must declare an apple mobile title to update');
  const base = make('link');
  base.rel = 'icon';
  base.href = BASE_ICON;
  links.push(base);
  const touch = make('link');
  touch.rel = 'apple-touch-icon';
  touch.href = BASE_TOUCH_ICON;
  touch.setAttribute('sizes', '180x180');
  links.push(touch);
  links.push({ tag: 'meta', name: 'apple-mobile-web-app-title', content: BASE_MOBILE_TITLE });
  return dom;
}
