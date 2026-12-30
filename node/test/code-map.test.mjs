// The Code view as a reader uses it (lib/alpineComponents/code-map.js): zoom from
// a build into a folder's files and back out, open a file or a family and follow
// what it uses, draw the same map in the other forms, and what the view says when
// the map or a kit does not load. The kits are the real ones; the canvas keeps
// the words written on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, mount, runLib, until } from './bootstrap.mjs';
import { fakeLayout } from './fake-browser.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window, problems } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const { document } = window;
fakeLayout(window, { width: 900 });
window.ResizeObserver = class { constructor(fn) { this.fn = fn; } observe() { this.fn(); } disconnect() {} };
window.HTMLCanvasElement.prototype.getContext = () => new Proxy({ measureText: (s) => ({ width: s.length * 6 }), getImageData: () => ({ data: [90, 90, 90] }), createLinearGradient: () => ({ addColorStop() {} }) },
  { get: (t, k) => k in t ? t[k] : () => {}, set: (t, k, v) => { t[k] = v; return true; } });

const file = (path, layer, family, app, more) => ({ path, layer, family, lines: 100, bytes: 5000, tests: 1,
  ...(app ? { bundle: { app: { raw: app, gz: app / 10 }, lib: { raw: app, gz: app / 10 } } } : {}), ...more });
const family = (key, layer, files) => ({ key, title: key.split('/').pop(), kind: 'household', layer, files, head: files[0] });
const MAP = {
  layers: [['entry', 'Shell'], ['component', 'Components'], ['kit', 'Kits'], ['page', 'Pages']].map(([key, label]) => ({ key, label, note: 'about ' + label })),
  bundles: [{ key: 'app' }, { key: 'lib' }],
  files: [
    file('app/index.html', 'entry', 'app/index', 0), file('lib/alpineComponents/list.js', 'component', 'list', 40000, { reads: ['state/a.json'] }),
    file('lib/kits/draw.js', 'kit', 'draw', 20000, { tests: 0 }), file('lib/kits/draw-more.js', 'kit', 'draw', 10000),
    file('lib/kits/save.js', 'kit', 'save', 8000, { reads: ['state/a.json'] }), file('pages/look.html', 'page', 'look', 0),
  ],
  families: [family('app/index', 'entry', ['app/index.html']), family('list', 'component', ['lib/alpineComponents/list.js']),
    family('draw', 'kit', ['lib/kits/draw.js', 'lib/kits/draw-more.js']), family('save', 'kit', ['lib/kits/save.js']), family('look', 'page', ['pages/look.html'])],
  edges: [{ from: 'app/index.html', to: 'lib/alpineComponents/list.js', kind: 'mounts' }, { from: 'lib/alpineComponents/list.js', to: 'lib/kits/draw.js', kind: 'loads' },
    { from: 'lib/kits/draw.js', to: 'lib/kits/draw-more.js', kind: 'loads' }, { from: 'pages/look.html', to: 'lib/kits/draw.js', kind: 'loads' }],
  events: [{ from: 'lib/kits/save.js', to: 'lib/alpineComponents/list.js', event: 'web-tools:saved' }],
  routes: [{ key: 'shell', files: ['app/index.html'] }, { key: 'lists', files: ['lib/alpineComponents/list.js', 'pages/look.html'] }],
};
const AT = 'data/code-map/web-tools.json';
const gh = fakeGH({ files: { [AT]: MAP } });
window.GH = gh.GH;
window.gh = new gh.GH({ repo: 'me/page' });
let absent = '';
window.gh.load = async (p) => { if (p === absent) throw new Error('no ' + p); runLib(window, 'lib/' + p); };
const noted = [];
window.__note = (e, at) => noted.push(at.why);
await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/kits/source-peek.js', 'lib/alpineComponents/code-map.js']);

const open = async () => {
  const m = await mount(window, "codeMap({ host: 'view' })");
  await until(() => m.data.data || m.data.err, 'the map');
  return m;
};
let v = await open();
const one = (sel) => v.el.querySelector(sel);
const text = (el) => el.textContent.replace(/\s+/g, ' ').trim();
const crumbs = () => [...one('[data-at="code-crumbs"]').querySelectorAll('button')].map(text);
const button = (label) => [...v.el.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === label || text(b) === label);
const address = () => new URL(window.location.href).searchParams;
const canvas = () => one('canvas[data-overview]');
// The tile a title stands on, tapped at its middle; a group is tapped on its header.
const drawn = () => { const s = canvas().__treemap.scene; return [...s.leaves, ...s.groups].map((t) => t.node.title); };
const tap = (title) => {
  const s = canvas().__treemap.scene, leaf = s.leaves.find((t) => t.node.title === title), t = leaf || s.groups.find((g) => g.node.title === title);
  assert.ok(t, title + ' is not drawn; these are: ' + drawn().join(', '));
  canvas().dispatchEvent(new window.MouseEvent('click', { bubbles: true, clientX: t.x + t.w / 2, clientY: t.y + (leaf ? t.h / 2 : 6) }));
};
const panel = () => one('[data-at="code-detail"]');
const opened = (title) => until(() => v.data.tipOpen && text(panel()).startsWith(title), title + ' in the panel');
const links = (name) => { const head = [...panel().querySelectorAll('.font-medium')].find((h) => text(h).startsWith(name)); return [...(head?.parentElement.querySelectorAll('button') || [])].map(text); };

test('it opens on the app\'s build, and a tap goes into a folder, a family and a file, each in the address', async () => {
  await until(() => canvas()?.__treemap?.scene.leaves.length, 'the treemap');
  assert.deepEqual(crumbs(), ['App build']);
  assert.equal(text(one('[data-at="code-total"]')), '76 KB');
  tap('Shared kits');
  await until(() => crumbs().length === 2, 'the folder');
  assert.equal(address().get('at'), 'app/kit');
  assert.deepEqual(drawn().filter((t) => /list/.test(t)), [], 'the components are out of it');
  await until(() => drawn().includes('save'), 'the folder drawn');
  tap('save');
  await opened('save');
  assert.match(text(panel()), /Kits · 100 lines · 4\.9 KB source · 7\.8 KB in dist\/app\.js/);
  assert.equal(address().get('family'), 'file:lib/kits/save.js');
  assert.deepEqual(links('Sends events to'), ['list1']);
});

test('Backspace and a crumb go up a level, and Back returns to the one before', async () => {
  v.data.drill('app/kit/draw');
  await until(() => crumbs().join() === 'App build,Shared kits,draw', 'the family');
  await until(() => canvas().__treemap.root.title === 'draw', 'the family drawn');
  canvas().dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
  await until(() => crumbs().join() === 'App build,Shared kits', 'the level above');
  one('[data-at="code-crumbs"] button').click();
  await until(() => crumbs().join() === 'App build', 'the top');
  assert.equal(address().get('at'), null);
  window.history.back();
  await until(() => crumbs().join() === 'App build,Shared kits', 'the level before');
});

test('the pointer gets a card for the tile under it, and the arrow keys one for the next tile', async () => {
  v.data.drill('app/kit');
  await until(() => canvas().__treemap.root.title === 'Shared kits', 'the folder drawn');
  const leaves = () => canvas().__treemap.scene.leaves, card = () => text(one('[data-at="code-hover"]'));
  const point = (t) => canvas().dispatchEvent(new window.MouseEvent('mousemove', { bubbles: true, clientX: t.x + t.w / 2, clientY: t.y + t.h / 2 }));
  const [more, save] = ['draw-more', 'save'].map((n) => leaves().find((t) => t.node.title === n));
  point(more);
  assert.match(card(), /^draw-more ?lib\/kits\/draw-more\.js ?9\.8 KB · 26\.3% of view · Kits ?tap for its files and links$/);
  point(save);
  assert.match(card(), /^save ?lib\/kits\/save\.js ?7\.8 KB · 21\.1% of view/, 'the card follows the pointer');
  const area = (t) => t.w * t.h, draw = leaves().find((t) => t.node.title === 'draw');
  assert.ok(Math.abs(area(draw) / area(more) - 2) < 0.1, 'twice the bytes is twice the area');

  // The name read out for the tile the keys are on.
  const said = () => text(canvas().nextElementSibling).split('.')[0];
  const key = (k) => { canvas().dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true })); return said(); };
  const { matches } = window.Element.prototype;   // jsdom knows no keyboard focus
  canvas().matches = function (s) { return s === ':focus-visible' || matches.call(this, s); };
  canvas().focus();
  assert.ok(said(), 'the first tile, on focus');
  const all = [...canvas().__treemap.scene.groups, ...leaves()].map((t) => t.node.title);
  assert.deepEqual([key('Home'), key('End')], [all[0], all.at(-1)]);
  for (let i = 0; i < 3; i++) key('ArrowLeft');
  assert.match(said(), /^draw/, 'away from save, which stands at the right');
  for (let i = 0; i < 3; i++) key('ArrowRight');
  assert.equal(said(), 'save');
  canvas().blur();
  v.data.drill('app');
});

test('each measure draws its own parts: views by what they reach, pages, and the source', async () => {
  button('Views').click();
  await until(() => crumbs().join() === 'Views', 'the views');
  assert.match(text(one('[data-at="code-total"]')), /1 view/);
  await until(() => drawn().join() === 'list,draw,draw-more,lists', 'a view with the files it reaches');
  button('Pages').click();
  await until(() => /1 pages · the pre-build is 76 KB/.test(text(one('[data-at="code-total"]'))), 'the pages');
  button('Source').click();
  await until(() => canvas().__treemap.root.title === 'Source', 'the source');
  assert.match(drawn().join(), /Shell/, 'the shell has source and no bytes in the build');
});

test('a family says what it uses, who uses it and what data it shares, and a link in it opens the other', async () => {
  v.data.choose('list', true); await opened('list');
  assert.deepEqual(['Uses', 'Used by', 'Shares data with', 'Hears events from'].map((n) => links(n).join()), ['draw1', 'index1', 'save1', 'save1']);
  [...panel().querySelectorAll('button')].find((b) => text(b) === 'draw1').click();
  await opened('draw');
  assert.match(text(panel()), /Kits · 2 files · 200 lines · 29 KB in dist\/app\.js/);
  assert.deepEqual(links('Used by'), ['list1', 'look1']);
  const row = [...panel().querySelectorAll('li a')].find((a) => /draw\.js/.test(a.textContent));
  assert.match(row.href, /mehrlander\/web-tools\/blob\/HEAD\/lib\/kits\/draw\.js$/);
  assert.ok(row.querySelector('[data-title-tip="No node/test file names it"]'));
  v.data.choose('route:lists', true); await opened('View: lists');
  assert.match(text(panel()), /3 files reached · 68 KB in dist\/app\.js/);
  assert.deepEqual(links('Frames').map((t) => t.slice(0, 4)), ['look']);
  v.data.choose('file:lib/kits/draw.js', true); await opened('draw');
  await until(() => /4\.9 KB source/.test(text(panel())), 'the file, after the family of its name');
  assert.deepEqual([links('Uses'), links('Used by')], [['draw-more'], ['list', 'look']]);
});

test('Bands, Radial and Force draw every family, one tapped opens, and a layer narrows them', async () => {
  const nodes = () => [...new Set([...one('[data-at="code-figure"]').querySelectorAll('[data-node]')].map((n) => n.dataset.node ?? n.getAttribute('data-node')))].sort().join();
  for (const form of ['Bands', 'Radial', 'Force']) {
    button(form).click();
    await until(() => nodes() === 'app/index,draw,list,look,save', form);
    assert.equal(address().get('form'), form.toLowerCase());
    one('[data-node="save"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true, clientX: 5, clientY: 5 }));
    await opened('save');
    v.data.choose('');
  }
  button('Bands').click();
  (await until(() => [...v.el.querySelectorAll('button')].find((b) => /^Kits ?2$/.test(text(b))), 'the families counted')).click();
  await until(() => nodes() === 'draw,save', 'the kits alone');
  assert.match(text(one('[data-group="kit"]')), /2 files · 200 ln · 29 ?KB · used by 2/, 'a tile says how many families use it');
  button('Pages').click();
  await until(() => canvas() && crumbs().join() === 'Pages', 'a measure is drawn in the Overview');
  assert.equal(address().get('form'), null);
  v.data.layer = '';
});

test('a file picked marks its family in Bands, Radial and Force, and a view picked fades nothing', async () => {
  const circle = (family) => v.el.querySelector(`circle[data-node="${family}"]`);
  v.data.choose('file:lib/kits/draw.js', true); await until(() => v.data.tipOpen && text(panel()).includes('draw.js'), 'the file in the panel');
  button('Force').click();
  await until(() => circle('draw') && v.data.form === 'force', 'Force');
  assert.deepEqual(['draw', 'list', 'save'].map((f) => circle(f).getAttribute('opacity')), ['0.85', '0.85', '0.18'], 'the family and what it touches stay, the rest fades');
  assert.ok(v.el.querySelectorAll('line').length, 'its links are drawn');
  button('Radial').click();
  await until(() => v.data.form === 'radial' && v.el.querySelector('svg[aria-label*="radial"]'), 'Radial');
  assert.ok(v.el.querySelectorAll('svg[aria-label*="radial"] g path').length, 'its files\' links are drawn');
  v.data.choose('route:lists', true); await opened('View: lists');
  button('Force').click();
  await until(() => circle('draw') && v.data.form === 'force', 'Force');
  assert.deepEqual([...new Set([...v.el.querySelectorAll('circle[data-node]')].map((c) => c.getAttribute('opacity')))], ['0.85']);
  v.data.choose('');
});

test('a second tap closes a panel, and a tap on a tile whose panel was closed opens it again', async () => {
  v.data.choose('list'); await opened('list');
  v.data.choose('list');
  assert.equal(v.data.tipOpen, false);
  assert.equal(v.data.sel, '');
  v.data.choose('list'); await opened('list');
  v.data.tipOpen = false;   // what ✕ and Escape do
  v.data.choose('list'); await opened('list');
  v.data.choose('');
});

test('Force sizes by what this page read, joins families, and leaves out a kind of link', async () => {
  window.__traffic = [{ url: 'https://x/lib/kits/draw.js' }, { url: 'https://x/lib/kits/draw.js?x' }];
  button('Force').click(); button('Families').click();
  await until(() => one('svg circle[data-node="draw"]'), 'the families');
  const lines = () => one('[data-at="code-figure"] svg').querySelectorAll('line').length;
  const all = lines();
  v.data.shared = false; await until(() => lines() === all - 1, 'no shared data');
  v.data.eventLinks = false; await until(() => lines() === all - 2, 'no events');
  v.data.data = { ...v.data.data };   // the traffic is read as the map is
  await until(() => button('Reads'), 'a measure of this page\'s reads');
  const r = (key) => Number(one(`circle[data-node="${key}"]`).getAttribute('r'));
  assert.ok(r('draw') > r('save') && r('list') > r('draw'), 'by the bytes each adds');
  button('Fan-in').click();
  await until(() => r('draw') > r('list') && r('list') > r('save'), 'by how many use it');
  button('Reads').click();
  await until(() => r('draw') > 2 * r('list'), 'the file that was read is the large one');
  delete window.__traffic;
  button('Overview').click();
});

test('an address opens the map where it names, the panel of its family included', async () => {
  v.done();
  window.history.replaceState(null, '', '?at=source/kit&family=draw');
  v = await open();
  await opened('draw');
  assert.deepEqual(crumbs(), ['Source', 'Kits']);
  v.done();
  window.history.replaceState(null, '', '?form=bands');
  v = await open();
  await until(() => one('[data-group="kit"]'), 'the bands');
  assert.match(text(one('[data-group="kit"] h3')), /^Kits ?2 families · 300 ln · 37 KB · about Kits$/);
});

test('a map that did not read is said, and so is a kit a form needs', async () => {
  window.history.replaceState(null, '', '?');
  v.done(); gh.files[AT] = 500; noted.length = 0;
  v = await open();
  assert.match(text(v.el), /Code map load failed: .*500/);
  assert.equal(noted.length, 1);
  v.done(); gh.files[AT] = MAP;
  const { Diagram } = window;
  delete window.Diagram; absent = 'kits/diagram.js';
  try {
    v = await open();
    assert.match(text(v.el), /Not every form can be drawn: kits\/diagram\.js did not load\./);
    await until(() => canvas()?.__treemap?.scene.leaves.length, 'the Overview still draws');
  } finally { window.Diagram = Diagram; absent = ''; }
});

test('nothing above printed an error', () => assert.deepEqual(problems, []));
