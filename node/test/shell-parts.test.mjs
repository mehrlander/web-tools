// The shell keeps its parts in files of their own, opened as they are wanted
// (app/index.html, SHELL_PARTS; window.viewParts opens them).
//
// holdParts (part-facts.mjs) keeps the page's script the frame, the address and what a
// start needs, and keeps the parts reachable. The cases after it hold a shell with none
// of the files in: what opens each part, that it opens once, what a call that came
// before the file does, and what a file that does not load leaves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, repoRoot, runLib, startAlpine, until, STATE_FILES } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { holdParts } from './part-facts.mjs';
import { capture, shellScript, SHELL_PARTS } from './shell.mjs';

const PARTS = SHELL_PARTS();
holdParts(test, { component: 'app/index.html', table: PARTS, theirs: /swipeDeck\.open|loadAsset|loadLib/,
  loads: ['kits/io.js', 'kits/recent-renders.js', 'kits/route-activity.js', 'kits/route-join.js', 'kits/stage-handoff.js'],
  kits: readdirSync(path.join(repoRoot, 'lib/kits')).filter((f) => /^shell-.*\.js$/.test(f)).map((f) => 'lib/kits/' + f) });

const { window, problems } = makeWindow({ url: 'https://localhost/web-tools/app/' });
const { document } = window;
const HUB = 'mehrlander/web-tools', HOME = 'mehrlander/web-tools-private';
const gh = fakeGH({ files: { [HOME + ':state/configs.json']: { repos: { 'me/a': { config: { estate: true } } } } },
  answers: { '/user/repos**': [{ full_name: 'me/a', pushed_at: '2026-12-24T00:00:00Z' }] } });
window.GH = gh.GH;
const asked = [], said = [], noted = [], here = async (p) => { runLib(window, 'lib/' + p); };
let load = here;
window.gh = { load: (p) => { if (/shell-/.test(p)) asked.push(/shell-(\w+)/.exec(p)[1]); return load(p); } };
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', ...STATE_FILES, 'lib/kits/csv.js', 'lib/kits/url-params.js', 'lib/kits/repo-address.js', 'lib/kits/repo-mark.js',
  'lib/kits/search-groups.js', 'lib/kits/crawl-runs.js', 'lib/kits/repo-config-cache.js', 'lib/kits/link-route.js', 'lib/kits/github-links.js', 'lib/alpineComponents/repo-menu.js']);
Alpine.store('toast', (icon, text) => { said.push(text); });
Alpine.store('browser', { repo: HUB, ref: 'main', defaultRef: 'main', stage: [], config: null });
window.__note = (e, at) => noted.push(at.why);
// own way: the page's own script, which is no file of lib/
const app = new window.Function(shellScript() + '\n;return app;')();
window.TOKEN = 't';
// own way: Alpine's own tick, after which a gesture's handlers have run
const settled = () => new Promise((r) => Alpine.nextTick(r));
// A shell with no part's file in the window, and `loader` to bring one. `fire` hands an
// event to what its wire* methods listen for.
const handlers = {};
function shell(loader = here, set = {}) {
  for (const p of Object.values(PARTS)) delete window[p.ns];
  load = loader;
  asked.length = said.length = noted.length = 0;
  const s = window.__app = Alpine.reactive(Object.assign(app(), { $nextTick: Alpine.nextTick, $watch() {}, syncUrl() {}, ensureBrowser: async () => {}, ...set }));
  const own = [window.addEventListener, document.addEventListener];
  for (const k in handlers) delete handlers[k];
  window.addEventListener = document.addEventListener = (type, fn) => { (handlers[type] ||= []).push(fn); };
  try { s.wireAppDrop(); s.wireAppPaste(); s.wireTabDrag(); } finally { [window.addEventListener, document.addEventListener] = own; }
  return s;
}
const fire = (type, e) => Promise.all((handlers[type] || []).map((fn) => fn({ target: document.body, preventDefault() { this.defaultPrevented = true; }, ...e })));
const offline = async () => { throw new Error('offline'); };
// A loader that waits to be let go.
const held = () => { let go; const gate = new Promise((r) => { go = r; }); return [async (p) => { await gate; return here(p); }, go]; };
// A drag's data as the browser gives it: gone at the first wait.
const transfer = (data) => { let live = true; Promise.resolve().then(() => { live = false; });
  return { types: Object.keys(data), files: [], items: [], getData: (t) => (live ? data[t === 'text' ? 'text/plain' : t] || '' : ''), setData(t, v) { data[t] = v; } }; };
const staged = [];
window.StageIntake = { capture, takeDrop: async (d) => { staged.push(d.text); return []; }, takePaste: async (d) => { staged.push(d.text); return { added: [] }; },
  takeFlavors: async (f) => { staged.push(f[0]?.text); return { added: [] }; }, focus() {} };
// A part's place in the page, over that shell.
function seat(s, name) {
  const el = document.createElement('div');
  Alpine.addScopeToNode(el, s);
  el.innerHTML = `<div class="contents" x-effect="drawPart($el, partSeats.${name})"></div>`;
  document.body.append(el);
  // own way: one place of the page, in the scope of a shell the case made
  Alpine.initTree(el);
  return { el, done() { Alpine.destroyTree(el); el.remove(); } };
}

test('a shell that starts, and one that changes view, asks for none', () => {
  const s = shell();
  s.goLists(); s.goMap('views'); s.goFiles('lib'); s.goProject('projects/a'); s.goLanding('pages');
  s.resetAppIcon(); s.endLinkDrag(); s.onSwipeEnd({ touches: [] }); s.closeRepoMenu();
  assert.deepEqual(asked, []);
});

// ── The crawls ───────────────────────────────────────────────────────────────
test('the crawls are asked for by the first check, once, and answer it', async () => {
  const s = shell();
  s.confirmCache = async () => {};
  await Promise.all([s.checkCache('activity'), s.checkCache('sessions')]);
  assert.deepEqual(asked, ['crawls']);
  await s.checkCache('activity');
  assert.equal(asked.length, 1);
  assert.equal(s.cacheCheck.activity.failed, 'the check did not run', 'as the crawl says where its kits are not in');
});

test('a crawl whose file did not load is a check that failed, and the next one asks again', async () => {
  const s = shell(offline);
  await s.checkCache('configs');
  assert.deepEqual([said.length, noted, s.crawlChecking.configs], [1, ['The code behind Refresh did not load'], false]);
  assert.match(said[0], /did not load: offline/);
  assert.notEqual(s.cacheCheck.configs.failed, '', 'the pill says that nothing was confirmed');
  load = here;
  await s.checkCache('configs');
  assert.deepEqual(asked, ['crawls', 'crawls']);
});

// ── A drop, a paste, a link ──────────────────────────────────────────────────
test('a drop and a paste taken before the file is in keep what they carried', async () => {
  const [late, go] = held(), s = shell(late);
  staged.length = 0;
  await fire('dragenter', { dataTransfer: transfer({ 'text/plain': 'one' }) });
  assert.deepEqual(asked, ['intake'], 'asked for as the drag comes in');
  const done = [fire('drop', { dataTransfer: transfer({ 'text/plain': 'one' }) }), fire('paste', { clipboardData: transfer({ 'text/plain': 'two\nlines' }) })];
  await settled();
  assert.deepEqual(staged, []);
  go();
  await Promise.all(done);
  assert.deepEqual([staged.sort(), asked], [['one', 'two\nlines'], ['intake']]);
  assert.equal(s._appDrag, 0);
});

test('a link let go before the file is in opens what it names', async () => {
  const s = shell();
  s.appViewsReady = Promise.resolve();
  await fire('drop', { target: Object.assign(document.createElement('div'), { closest: (q) => (q === '[data-fab-drop]' ? { getAttribute: () => 'go' } : null) }),
    dataTransfer: transfer({ 'text/uri-list': 'https://github.com/me/a/blob/main/docs/x.md', 'text/plain': '' }) });
  assert.deepEqual([s.view, s.filesFile], ['landing', ''], 'the repository did not open, so its file does not');
  Alpine.store('browser').repo = 'me/a';
  await s.openLinkRoute(s.linkRoute('me/a:docs/x.md', 'paste'));
  assert.deepEqual([s.view, s.filesFile], ['files', 'docs/x.md']);
  Alpine.store('browser').repo = HUB;
});

test('the clipboard is read inside the tap, before anything waits for the file', async () => {
  const [late, go] = held(), s = shell(late);
  let read = 0;
  staged.length = 0;
  window.io = { pasteItems: async () => { read++; return [{ kind: 'text', type: 'text/plain', text: 'three\nlines' }]; } };
  const tap = s.pasteAnywhere();
  assert.deepEqual([read, s.pasteBusy], [1, true]);
  s.pasteAnywhere();
  assert.equal(read, 1, 'a second tap waits for the first');
  go();
  await tap;
  assert.deepEqual([staged, s.pasteBusy], [['three\nlines'], false]);
});

test('a drop whose file did not load says so, and leaves the app taking the next one', async () => {
  const s = shell(offline);
  staged.length = 0;
  await fire('drop', { dataTransfer: transfer({ 'text/plain': 'one' }) });
  assert.match(said.join(), /The code for drops, pastes and links did not load: offline/);
  load = here;
  await fire('drop', { dataTransfer: transfer({ 'text/plain': 'two' }) });
  assert.deepEqual([staged, s._appDrag], [['two'], 0]);
});

// ── The dock ─────────────────────────────────────────────────────────────────
test('a pointer over a header tab asks for the dock\'s drags once, and a drag writes its data as it starts', async () => {
  const s = shell(), tab = document.createElement('button');
  tab.dataset.nav = 'lists'; tab.draggable = true; tab.setAttribute('draggable', 'true');
  await fire('pointerover', { target: document.body });
  assert.deepEqual(asked, []);
  await fire('pointerover', { target: tab });
  await fire('pointerover', { target: tab });
  await until(() => s.VIEW_DRAG, 'the part');
  assert.deepEqual(asked.sort(), ['dock', 'intake']);
  const data = {}, pads = seat(s, 'pads');
  await until(() => pads.el.querySelector('[data-dock-zones]'), 'the pads');
  s.viewDragStart({ dataTransfer: transfer(data), preventDefault() {} }, 'lists');
  assert.equal(data['application/x-web-tools-view'], 'lists');
  await until(() => pads.el.querySelectorAll('[data-dock-zone]').length === 2, 'two pads');
  const zones = pads.el.querySelector('[data-dock-zones]');
  await until(() => zones.style.display !== 'none', 'the pads to show for the drag');
  s.viewDragEnd();
  await until(() => zones.style.display === 'none', 'the pads to go once it ends');
  pads.done();
});

test('a tab dropped on the dock that already holds its view is pressed there, with no load to wait for', async () => {
  const s = shell(here), frame = document.createElement('iframe');
  await s.openPart('dock');
  s.setDock('map', 'side', 'tab=overview');
  frame.setAttribute('data-dock-frame', '');
  document.body.append(frame);
  const doc = frame.contentDocument, pressed = [];
  doc.body.innerHTML = '<main><div data-slot="frame:tabs"><button role="tab" aria-selected="true">Overview</button><button role="tab">Reach</button></div></main>';
  for (const t of doc.querySelectorAll('*')) { t.getClientRects = () => [{}]; if (t.localName === 'button') t.onclick = () => pressed.push(t.textContent); }
  s._tabDrag = { key: 'map', query: 'tab=overview', replay: { strip: 0, label: 'Reach' } };
  s.dockZoneDrop({ dataTransfer: transfer({ [s.VIEW_DRAG]: 'map' }), preventDefault() {} }, 'side');
  await until(() => pressed.length, 'the press in the docked frame');
  assert.deepEqual(pressed, ['Reach']);
  s.setDock('');
  frame.remove();
});

test('a tab dragged with no file in docks nothing, holds up no later drop and asks for the file again', async () => {
  const s = shell(offline), tab = document.createElement('button');
  tab.dataset.nav = 'lists'; tab.setAttribute('draggable', 'true');
  await fire('pointerover', { target: tab });
  await until(() => said.length, 'the reason');
  const data = {};
  s.viewDragStart({ dataTransfer: transfer(data), preventDefault() {} }, 'lists');
  s.viewDragEnd();
  assert.deepEqual([data, s._ownViewDrag, s.dockZonesOn], [{}, false, false]);
  await fire('pointerover', { target: tab });
  await settled();
  assert.equal(new Set(said).size, said.length, 'the pointer does not ask again and again');
  await fire('dragstart', { target: tab });
  await until(() => new Set(said).size < said.length, 'the reason, once more');
});

// ── The repo menu ────────────────────────────────────────────────────────────
test('a menu opens on its trigger though the tap is over by the time the file is in, and closes at the second tap', async () => {
  const [late, go] = held(), s = shell(late), menu = seat(s, 'menu');
  const trigger = document.createElement('button');
  trigger.getBoundingClientRect = () => ({ left: 40, right: 60, top: 100, bottom: 120 });
  const tap = { currentTarget: trigger, target: document.body };
  s.toggleRepoMenu('me/a', tap, 'github', { align: 'left' });
  tap.currentTarget = null;
  assert.equal(menu.el.textContent.trim(), '', 'nothing is drawn before it is asked for');
  go();
  await until(() => s.repoMenuAt && menu.el.querySelectorAll('button').length > 3, 'the rows');
  assert.equal(s.repoMenuAt.x, 40);
  s.toggleRepoMenu('me/a', { currentTarget: trigger }, 'github');
  assert.equal(s.repoMenuAt, null);
  assert.deepEqual(asked, ['menu']);
  // The branch being read is the open repository's; another one's links open it at its own.
  const open = Alpine.store('browser'), was = open.repo, gone = [];
  window.open = (url) => gone.push(url);
  const home = async (repo) => {
    s.toggleRepoMenu(repo, { currentTarget: trigger }, 'github');
    (await until(() => s.repoMenuAt && [...menu.el.querySelectorAll('button')].find((b) => /^\s*Repository/.test(b.textContent)), 'its rows')).click();
    await settled();
    return gone.at(-1);
  };
  Object.assign(open, { repo: 'me/b', ref: 'claude/x', defaultRef: 'main' });
  assert.equal(await home('me/a'), 'https://github.com/me/a');
  assert.equal(await home('me/b'), 'https://github.com/me/b/tree/claude/x');
  Object.assign(open, { repo: was, ref: 'main' });
  menu.done();
});

test('a menu whose file did not load says so, and the next tap opens it', async () => {
  const s = shell(offline), trigger = document.createElement('button');
  await s.openRepoMenu('me/a', trigger);
  assert.match(said.join(), /The repo menu did not load: offline/);
  assert.equal(s.repoMenuAt, null);
  load = here;
  await s.openRepoMenu('me/a', trigger);
  assert.ok(s.repoMenuAt);
});

// ── The swipe, the mark ──────────────────────────────────────────────────────
test('the first touch over a view brings the swipe, and that same swipe steps to the next view', async () => {
  const s = shell(here, { view: 'code' }), main = document.createElement('main');
  main.innerHTML = '<div data-pane="code"><p>text</p></div>';
  document.body.append(main);
  const at = (x) => ({ touches: [{ clientX: x, clientY: 10 }], changedTouches: [{ clientX: x, clientY: 10 }], target: main.querySelector('p'), preventDefault() {} });
  const swipe = () => { s.onSwipeStart(at(200)); s.onSwipeMove(at(150)); s.onSwipeMove(at(60)); s.onSwipeEnd(at(60)); };
  // The file comes while the finger is down.
  const started = s.onSwipeStart(at(200));
  s.onSwipeMove(at(190));
  await started;
  assert.deepEqual(asked, ['swipe']);
  const at0 = s.swipeStops.findIndex((n) => n.view === 'code'), pane = main.firstChild;
  s.onSwipeMove(at(150)); s.onSwipeMove(at(60)); s.onSwipeEnd(at(60));
  await until(() => s.view === s.swipeStops[at0 + 1].view, 'the next view');
  // The view it stepped to stands in the same pane, and takes a swipe of its own once still.
  pane.dataset.pane = s._paneKey;
  await until(() => pane.style.transform === 'translateX(0)', 'the pane to come in');
  await until(() => !pane.style.transform, 'the pane to stand still');
  swipe();
  await until(() => s.view === s.swipeStops[at0 + 2].view, 'the view after that');
  main.remove();
});

test('on an open program or persona a swipe or an arrow key steps to the one beside it, and keeps the tab', async () => {
  const s = shell(here, { view: 'program', programName: 'b', programTab: 'memory' }), main = document.createElement('main');
  const abc = ['a', 'b', 'c'].map(name => ({ name, label: name.toUpperCase(), glyph: 'ph-x' }));
  s.peersOf.program = () => ({ list: abc, i: abc.findIndex(p => p.name === s.programName) });
  main.innerHTML = '<div data-pane="program"><p>text</p></div>';
  document.body.append(main);
  const pane = main.firstChild, hint = () => main.querySelector('[data-peer]');
  const at = (x) => ({ touches: [{ clientX: x, clientY: 10 }], changedTouches: [{ clientX: x, clientY: 10 }], target: pane.firstChild, preventDefault() {} });
  const still = () => until(() => !pane.style.transform && !s._pBusy, 'the pane to stand still');
  await s.onSwipeStart(at(300)); s.onSwipeMove(at(280));
  assert.equal(hint().textContent, 'C', 'the space the drag opens names the next one');
  s.onSwipeMove(at(100)); s.onSwipeEnd(at(100));
  assert.equal(hint(), null);
  await until(() => s.programName === 'c', 'the next program');
  assert.deepEqual([s.view, s.programTab], ['program', 'memory']);
  await still();
  // A second finger ends the drag, and takes the name with it.
  s.onSwipeStart(at(60)); s.onSwipeMove(at(100));
  assert.ok(hint());
  s.onSwipeStart({ touches: [{}, {}], target: pane });
  assert.equal(hint(), null);
  await still();
  // The last one has no next: the drag gives a little and comes back.
  s.onSwipeStart(at(300)); s.onSwipeMove(at(280)); s.onSwipeMove(at(60));
  assert.equal(hint(), null);
  s.onSwipeEnd(at(60)); await still();
  assert.equal(s.programName, 'c');

  s.wirePeerKeys();
  const key = (k, from = document.body, o = {}) => from.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
  key('ArrowLeft');
  assert.equal(s.programName, 'b');
  const box = document.createElement('input'); main.append(box);
  key('ArrowLeft', box); key('ArrowLeft', document.body, { altKey: true });
  assert.equal(s.programName, 'b', 'a field and the browser keep their own');

  const people = ['x', 'y'].map(name => ({ name, label: name, emoji: '📜' }));
  Object.assign(s, { view: 'personas', personaName: 'x' });
  s.peersOf.personas = () => ({ list: people, i: people.findIndex(p => p.name === s.personaName) });
  key('ArrowRight');
  assert.equal(s.personaName, 'y');
  s.personaName = '';
  assert.equal(s.stepPeer(-1), false, 'a list has no neighbor, so a swipe there steps along the header');
  main.remove();
});

test('the first mark a framed page announces brings the file that draws it', async () => {
  const s = shell(here, { view: 'app', appView: { key: 'me/a:x.html', label: 'x', repo: 'me/a', path: 'x.html' } });
  window.__tossSubjectMark = { title: 'The page', icon: '' };
  await s.onSubjectMark();
  assert.deepEqual([asked, s._appTitle], [['mark'], 'The page']);
  window.__tossSubjectMark = null;
  s.onSubjectMark();
  assert.equal(s._appTitle, '');
  assert.deepEqual(problems, []);
});
