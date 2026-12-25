// The app view's mark: what a tab, a bookmark and a home-screen tile carry.
//
// The shell once stamped one title and one favicon for every route, so
// budget-drs, News and the estate dashboard all read as "Web Tools" under the
// hex nut. An app view is a page some repo PROMOTED and `?app=<slug>` is a whole
// address; both should name the app. The base shell now has its own raster tile
// too, and it must survive a visit to one of those promoted app views.
//
// The mark itself is the framed page's OWN icon and title, resolved by
// toss-render (a private repo's icon file is reachable no other way than
// through the token) and announced up undimmed on `toss-subject-mark`. So the
// wiring under test here is: who listens, which name wins, whose key the icon
// belongs to, and when it all drops. The canvas step that rasterizes the icon
// is stubbed at the method: a test of that arithmetic against a fake canvas
// would prove nothing a browser cares about.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, repoRoot, tick } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { lift } from './lift.mjs';
import { makeShell, page, BASE_ICON, BASE_TOUCH_ICON, BASE_MOBILE_TITLE } from './shell.mjs';

const toss = readFileSync(path.join(repoRoot, 'pages/toss-render.html'), 'utf8');

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const SVG = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>";

// A shell sitting on an app view, with the canvas stubbed to whatever this
// test wants it to have produced.
function onAppView({ png = PNG, key = 'me/home:app.html', label = 'Budget DRS',
                     labelFrom } = {}) {
  const h = makeShell();
  h.shell.view = 'app';
  h.shell.appView = { key, label, labelFrom, repo: 'me/home', path: 'app.html' };
  h.shell.iconPng = async () => png;
  return h;
}

const icons = (doc) => doc.querySelectorAll('link[rel~="icon"]').map((l) => l.href);
const tiles = (doc) => doc.querySelectorAll('link[rel~="apple-touch-icon"]').map((l) => l.href);
const tileTitle = (doc) => doc.querySelector('meta[name="apple-mobile-web-app-title"]')?.content;

test('the page ships a 180 px Web Tools tile and mobile title', () => {
  assert.equal(BASE_TOUCH_ICON, '../apple-touch-icon.png');
  assert.equal(BASE_MOBILE_TITLE, 'Web Tools');
  assert.match(page, /<link rel="apple-touch-icon" sizes="180x180" href="\.\.\/apple-touch-icon\.png">/);
  const png = readFileSync(path.join(repoRoot, 'apple-touch-icon.png'));
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10],
    'the declared touch icon is a PNG');
  assert.equal(png.readUInt32BE(16), 180, 'the PNG width matches its sizes attribute');
  assert.equal(png.readUInt32BE(20), 180, 'the PNG height matches its sizes attribute');
});

test('the tab leads with the app view, and every other route keeps product-first', () => {
  const { shell, doc, browserStore } = makeShell();
  shell.view = 'app';
  shell.appView = { key: 'k', label: 'Budget DRS' };
  shell.syncUrl();
  assert.equal(doc.title, 'Budget DRS · Web Tools',
    'a tab and bookmark truncate from the right, so the app has to lead');
  assert.equal(tileTitle(doc), 'Budget DRS', 'an installed app uses the short app-view name');

  // The repo case is unchanged: the product leads, owner dropped.
  shell.view = 'landing';
  shell.appView = null;
  browserStore.repo = 'me/home';
  shell.syncUrl();
  assert.equal(doc.title, 'Web Tools · home');
  assert.equal(tileTitle(doc), 'Web Tools', 'repo context does not lengthen the installed tile name');

  browserStore.repo = shell.DEFAULT_REPO;
  shell.syncUrl();
  assert.equal(doc.title, 'Web Tools', 'the default repo is not worth naming');
});

test('the mark replaces the hex nut, and adds the tile iOS reads', async () => {
  const { shell, doc } = onAppView();
  assert.deepEqual(icons(doc), [BASE_ICON], 'the page opens on its own mark');
  assert.deepEqual(tiles(doc), [BASE_TOUCH_ICON], 'the page opens on its own raster tile');

  await shell.applyAppIcon('me/home:app.html', SVG);
  assert.deepEqual(icons(doc), [PNG], 'exactly one icon link, and it is the app\'s');
  assert.deepEqual(tiles(doc), [PNG],
    'iOS reads apple-touch-icon and will not take the SVG most of these pages declare');
  assert.equal(doc.querySelector('link[rel~="apple-touch-icon"]').getAttribute('sizes'), '180x180');
});

test('leaving an app view restores the Web Tools favicon and tile', async () => {
  const { shell, doc } = onAppView();
  await shell.applyAppIcon('me/home:app.html', SVG);

  shell.view = 'repos';
  shell.appView = null;
  shell.syncUrl();                       // every route change passes through stamp()
  assert.deepEqual(icons(doc), [BASE_ICON], 'the shell gets its own mark back');
  assert.deepEqual(tiles(doc), [BASE_TOUCH_ICON], 'the shell gets its own iOS tile back');
});

test('a cleared mark is a message: the tab drops on it', async () => {
  const { shell, doc, win } = onAppView();
  await shell.applyAppIcon('me/home:app.html', SVG);

  // toss-render clears on every setSubject, which is what makes the drop
  // happen when the frame starts on something else rather than whenever the
  // next mark finishes resolving.
  win.__tossSubjectMark = null;
  shell.onSubjectMark();
  assert.deepEqual(icons(doc), [BASE_ICON]);
  assert.deepEqual(tiles(doc), [BASE_TOUCH_ICON]);
});

test('a declared label outranks the page\'s own title', () => {
  const { shell, doc, win } = onAppView();      // labelFrom undefined: declared
  win.__tossSubjectMark = { icon: null, title: 'DRS budget lens' };
  shell.onSubjectMark();
  assert.equal(doc.title, 'Budget DRS · Web Tools',
    'the sidebar and the header nav show the declared label; the tab may not disagree');
});

test('a cold address link takes the page\'s title over the filename it invented', () => {
  // ?app=owner/repo:path before the crawl resolves: nothing declared a name,
  // so the fallback is `app.html`, which names nothing.
  const { shell, doc, win } = onAppView({ label: 'app.html', labelFrom: 'path' });
  assert.equal(shell.appTabName(shell.appView), 'app.html', 'the bare fallback');

  win.__tossSubjectMark = { icon: null, title: 'DRS budget lens' };
  shell.onSubjectMark();
  assert.equal(doc.title, 'DRS budget lens · Web Tools');

  // And it goes when the view does, rather than captioning the next screen.
  shell.view = 'repos';
  shell.appView = null;
  shell.syncUrl();
  assert.equal(doc.title, 'Web Tools');
});

test('an address with no declared label says so, and the five-key form says which', () => {
  const { shell } = makeShell();
  shell.appViews = [];
  const bare = shell.appViewFromUrl({ app: 'me/home:projects/x/app.html' });
  const five = shell.appViewFromUrl({ appRepo: 'me/home', appPath: 'a.html', appLabel: 'News' });
  const cold = shell.appViewFromUrl({ appRepo: 'me/home', appPath: 'a.html' });
  return Promise.all([bare, five, cold]).then(([b, f, c]) => {
    assert.equal(b.labelFrom, 'path', 'a bare address invents its name from the path');
    assert.equal(f.labelFrom, 'url', 'the five-key form carries one, which is why it exists');
    assert.equal(c.labelFrom, 'path', 'and falls back when it does not');
  });
});

test('a mark cannot land on the view that replaced the one it belongs to', async () => {
  const { shell, doc } = onAppView();
  // The reader switched while the canvas was decoding.
  shell.iconPng = async () => { shell.appView = { key: 'me/home:other.html', label: 'News' }; return PNG; };
  await shell.applyAppIcon('me/home:app.html', SVG);
  assert.deepEqual(icons(doc), [BASE_ICON], 'the stale mark is dropped, not painted');
});

test('switching between two app views drops the outgoing mark at once', async () => {
  const { shell, doc } = onAppView();
  await shell.applyAppIcon('me/home:app.html', SVG);
  // Both are view==='app', so stamp()'s reset never fires between them.
  shell.goAppView({ key: 'me/home:other.html', label: 'News' });
  assert.deepEqual(icons(doc), [BASE_ICON],
    'the tab must not name the app the reader just left');
});

test('a canvas that fails leaves the tab alone rather than drawing a broken mark', async () => {
  const { shell, doc } = onAppView({ png: null });
  await shell.applyAppIcon('me/home:app.html', SVG);
  assert.deepEqual(icons(doc), [SVG], 'the tab still gets the real icon, unrasterized');
  assert.deepEqual(tiles(doc), [BASE_TOUCH_ICON],
    'the stable Web Tools tile survives when the app icon cannot be rasterized');
});

test('the listener is wired at init, once, and not per frame load', async () => {
  const { shell, win, listeners, fire } = makeShell();
  shell.$watch = shell.ensureBrowser = shell.syncDeckFrame = shell.loadNew = shell.loadWaitingCount = shell.loadEstateSidebar = () => {};
  globalThis.requestAnimationFrame = () => {};
  win.GH = fakeGH().GH;
  let heard = 0;
  shell.onSubjectMark = () => { heard++; };
  await shell.init();
  fire('window', 'toss-subject-mark');
  assert.equal(heard, 1);
  shell.goAppView({ key: 'me/home:app.html', label: 'Budget DRS' });
  assert.equal(listeners.window['toss-subject-mark'].length, 1, 'opening an app view adds no second listener');
});

test('toss-render hands the icon up undimmed, and clears the mark with the subject', async () => {
  const host = makeWindow().window, heard = [];
  host.addEventListener('toss-subject-mark', () => heard.push(host.__tossSubjectMark && { ...host.__tossSubjectMark }));
  const { window: page } = makeWindow({ html: `<!doctype html><title>Budget lens</title><link rel="icon" href="${SVG}">` });
  const frame = Object.assign(new page.EventTarget(), { contentDocument: page.document });
  const own = [], waiting = [];
  const setSubject = new Function('window', 'frame', 'setFavicon', 'dimIcon', 'iconDataUri', 'isCanonicalSubject', 'MutationObserver', 'CustomEvent', 'baseIcon', 'ICON_WATCH_MS',
    'let cancelIconWatch = null;' + lift(toss, 'markHosts', 'announceMark', 'clearMark', 'adoptSubjectIcon', 'setSubject') + 'return setSubject;')(
    { parent: host, dispatchEvent() {} }, frame, (icon) => own.push(icon), async (src) => 'dimmed ' + src,
    () => new Promise((r) => waiting.push(r)), async () => false, page.MutationObserver, host.CustomEvent, 'base', 0);
  setSubject({ repo: 'me/home', path: 'app.html' });
  frame.dispatchEvent(new page.Event('load'));
  assert.deepEqual(heard, [null, { icon: null, title: 'Budget lens' }], 'the title goes up before the icon is resolved');
  waiting[0](SVG);
  await tick();
  assert.deepEqual(heard.at(-1), { icon: SVG, title: 'Budget lens' }, 'the icon goes up as the page drew it, and the title stays');
  assert.deepEqual(own, ['base', 'dimmed ' + SVG], 'this tab takes the dimmed one');
  setSubject(null);
  assert.equal(host.__tossSubjectMark, null, 'the mark goes with its subject');
  assert.equal(heard.at(-1), null, 'and the host is told');
});
