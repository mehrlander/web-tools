// The Map's Gallery, Dimensions, Forms, Sources, Components and Model tabs over eight coded pages: a card, a square and a count open the deck of pages, and each slide says how its page is built.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readerSees, readerSettles, tick, until } from './bootstrap.mjs';
import { committed, HUB, mapPage, REGISTRY } from './map-page.mjs';

const { window, notes, shown, open } = await mapPage();
const { document } = window;
window.CSS ??= { escape: (s) => String(s).replace(/[^\w-]/g, (c) => '\\' + c) };
let blobs = 0;
window.URL.createObjectURL = () => 'blob:shot-' + ++blobs;
const HOME = 'mehrlander/home', csv = (rows) => rows.map((r) => r.map((c) => /[",]/.test(c) ? '"' + c.replaceAll('"', '""') + '"' : c).join(',')).join('\n') + '\n';
const UNITS = [['unit', 'at', 'repo', 'app_ring', 'host', 'kind', 'view', 'label', 'address', 'files'],
  ['web-tools:map/one', 'aaa1111', 'web-tools', '0', 'Web Tools app', 'tab', 'map', 'Map: Set › One', '?view=map&tab=one', 'lib/map.js;lib/one.js'],
  ['web-tools:map/two', 'aaa1111', 'web-tools', '0', 'Web Tools app', 'tab', 'map', 'Map: Two', '?view=map&tab=two', 'lib/map.js'],
  ['web-tools:view/three', 'aaa1111', 'web-tools', '0', 'Web Tools app', 'view', 'three', 'Three', '?view=three', 'lib/three.js'],
  ['web-tools:pages/four', 'aaa1111', 'web-tools', '3', '', 'page', '', 'Four', '', 'pages/four.html'],
  ['web-tools:pages/five', 'aaa1111', 'web-tools', '3', '', 'page', '', 'Five', '', 'pages/five.html'],
  ['web-tools:pages/six', 'aaa1111', 'web-tools', '3', '', 'page', '', 'Six', '', 'pages/six.html'],
  ['web-tools:shell', 'aaa1111', 'web-tools', '0', 'Web Tools app', 'shell', '', 'Shell', '', 'app/index.html']];
const CODED = [['unit', 'frame', 'body', 'phone', 'job', 'answer', 'built_on', 'hand_evidence', 'form', 'style', 'notes', 'confidence', 'coder', 'at'],
  ['web-tools:map/one', 'tabs;lede;search', 'list-detail', 'stack', 'respond;explore', 'approval', 'map.js;linkedSwiper.attach', '', 'session', 'house', 'A list, drawn at one.js:12 and by lib/other.js; see gone.js.', 'high', 'reader-1', 'bbb2222'],
  ['web-tools:map/two', '', 'list', 'same', 'explore', '', 'map.js;hand', 'lib/map.js:40; lib/map.js:55', 'memo?', 'own', '', '', '', ''],
  ['web-tools:view/three', 'tabs', 'list', 'hide:sidebar', 'follow', '', '', '', '', 'house', 'Plain.', '', '', ''],
  ['web-tools:pages/four', '', 'grid', 'switch', 'explore', '', 'tabulator', '', '', 'house', '', '', '', ''],
  ['web-tools:pages/five', '', 'tool', 'takeover', 'make', '', '', '', '', 'house', '', '', '', ''],
  ['web-tools:pages/six', '', 'tool', 'wrap-cost', 'make', '', '', '', '', 'house', '', '', '', ''],
  ['web-tools:shell', '', 'host', 'squeeze', '', '', '', '', '', 'house', '', '', '', '']];
const INSTANCES = [['unit', 'coded', 'declared', 'kit', 'parts', 'missing', 'stray', 'contract', 'slots'],
  ['web-tools:map/one', 'list-detail', 'list-detail', '', 'list 1; item 3', '', '', 'holds: a pick redraws the card', 'tabs; lede (hidden)'],
  ['web-tools:map/two', 'list', 'list', '', 'list 1', 'item', '', 'fails: no item', '']];
const PRIVATE = { [HOME + ':data/ui-units/units.csv']: csv([UNITS[0], ['budget-drs:view/ledger', 'ccc3333', 'budget-drs', '2', 'budget-drs app', 'framed page', '', 'Ledger', 'ledger.html', 'ledger.html']]),
  [HOME + ':data/ui-units/coded.csv']: csv([CODED[0], ['budget-drs:view/ledger', '', 'list', 'same', 'explore', '', '', '', '', 'house', '', '', '', '']]), [HOME + ':data/ui-units/instances.csv']: 404 };
const THUMBS = REGISTRY + ':thumbs/' + HUB + '/ui-units/';
const FILES = { ...committed('data/ui-units/dimensions.csv', 'data/ui-units/codes.csv', 'data/ui-units/parts.csv'),
  [HUB + ':data/ui-units/units.csv']: csv(UNITS), [HUB + ':data/ui-units/coded.csv']: csv(CODED), [HUB + ':data/ui-units/instances.csv']: csv(INSTANCES) };
const SHOTS = { ...PRIVATE, [THUMBS + 'thumbs.csv']: 'unit,desk,phone\nweb-tools:map/one,one-desk.jpg,one-phone.jpg\nweb-tools:map/two,,two-phone.jpg\n', [THUMBS + 'component-shots.json']: {},
  [THUMBS + 'ui-unit-marks.json']: { 'web-tools:map/one': { desk: { slots: [{ k: 'frame', n: 'Tabs', box: [0, 0, 1, 0.1] }] } } }, [REGISTRY + ':thumbs/' + HOME + '/ui-units/thumbs.csv']: 'unit,desk,phone\n',
  ...Object.fromEntries(['one-desk', 'one-phone', 'two-phone'].map((n) => [THUMBS + n + '.jpg', 'jpg'])) };

const plain = (el) => el ? readerSees(el).replace(/\s+/g, ' ') : '';
async function units(tab, o = {}) {
  const m = await open(tab, { host: '', files: { ...FILES, ...o.files }, token: o.token, app: o.app });
  await until(() => m.part.patReg, 'the coding');
  const deck = () => m.frame.deckAt('units');
  // The slide the deck shows, and its words.
  const slide = () => deck()?.deck.track.children[deck().deck.active()];
  const head = () => plain([...document.querySelectorAll('.sd-header')].at(-1));
  const at = (title, what) => until(() => head().includes(title) && /How it is put together/i.test(plain(slide())) && plain(slide()), what || 'the slide of ' + title);
  const go = (i, title) => { deck().deck.go(i); return at(title); };
  const button = (text, root = m.el) => until(() => [...root.querySelectorAll('button')].find((b) => b.textContent.replace(/\s+/g, ' ').trim() === text), 'the button ' + text);
  const done = async () => { deck()?.close(); await until(() => !document.querySelector('.sd-header'), 'the deck to close'); m.done(); };
  return { ...m, deck, slide, head, at, go, button, done };
}
const goes = { goMapTab(t) { this.mapTab = t; } };
const says = (text, ...parts) => { for (const p of parts) assert.ok(text.includes(p), p + ' in: ' + text); };

test('a card opens its section as a deck, and the slide says where the page lives, how it is put together and what draws it', async () => {
  const m = await units('units', { token: true, files: SHOTS });
  (await until(() => m.el.querySelector('[data-unit="web-tools:map/one"]'), 'the card')).click();
  const one = await m.at('Map: Set › One');
  says(m.head(), 'Explore · ring 0 · web-tools', '1 / 4');
  says(one, 'Web Tools app Map Set One', "[Ring 0, Built in: the app's built-in views, and their tabs] Built in", '?view=map&tab=one Open',
    'Slot declared in the markup and shown here] Tabs', 'Slot declared in the markup, hidden at this address] Lede', 'Slot not found in the markup at this address] Search box',
    'List and detail', 'A region is written for one session', 'Declared in its markup, and holds : a pick redraws the card', '] List 1', '] Item 3', 'Stack side by side becomes top over bottom',
    'A list, drawn at one.js:12 and by other.js ; see gone.js.', 'coded by reader-1, high confidence', 'linkedSwiper.attach', 'No shared kit draws a List and detail, so each unit draws its own.');
  const links = [...m.slide().querySelectorAll('a[href*="github.com"]')].map((a) => a.getAttribute('href').split('/blob/')[1]);
  assert.deepEqual(links, ['bbb2222/lib/one.js#L12', 'bbb2222/lib/other.js', 'bbb2222/lib/map.js', 'bbb2222/lib/one.js'], 'at the commit the coder read, a file nothing names left as text');
  assert.equal(m.slide().querySelectorAll('h3').length, 4);
  assert.equal(m.slide().querySelector('nav + span [class*="bg-primary"]'), m.slide().querySelector('nav + span span span'), 'its ring is the first of the five');
  assert.equal(m.slide().querySelectorAll('nav + span span span').length, 5);
  await until(() => [...m.slide().querySelectorAll('img')].filter((i) => /^blob:/.test(i.getAttribute('src'))).length === 2, 'both shots');
  assert.match(plain(m.slide().querySelector('img').parentElement), /Tabs/, 'its controls named over the desktop shot');
  await until(() => m.el.querySelectorAll('[data-pat-card].ring-2').length, 'the card ringed');
  assert.equal(m.el.querySelector('[data-pat-card].ring-2').dataset.unit, 'web-tools:map/one');
  says(await m.go(1, 'Map: Two'), 'nothing chooses what it shows', 'and fails : no item; missing item', 'written for one memo (a candidate type)', 'its own code', 'lib/ map.js:40', 'lib/ map.js:55');
  await until(() => m.el.querySelector('[data-pat-card].ring-2')?.dataset.unit === 'web-tools:map/two', 'the next card ringed');
  says(await m.go(3, 'Four'), 'web-tools Four', 'A Grid has a shared kit, tabulator, and this unit calls it.', 'The pages of web-tools');
  m.slide().querySelector('[data-pat-open="web-tools:pages/six"]').click();
  await m.at('Six');
  says(m.head(), 'The pages of web-tools · ring 3', '3 / 3');
  assert.equal(document.querySelectorAll('.sd-header').length, 1, 'in the place of the first deck');
  await m.done();
});

test('a slide\'s count opens the pages it counts, at the page it was tapped on', async () => {
  const m = await units('units', { token: true, files: SHOTS });
  const tap = (by) => m.slide().querySelector(`[data-pat-rel="${by}"]`).click();
  (await until(() => m.el.querySelector('[data-unit="web-tools:map/two"]'), 'the card')).click();
  says(await m.at('Map: Two'), '3 coded units share this', '3 coded List, 2 in Web Tools and 1 in budget-drs');
  tap('body');
  await until(() => /List · ring 0/.test(m.head()), 'the pages coded List');
  says(m.head(), 'Map: Two', '2 / 3');
  await m.at('Map: Two');
  says(await m.go(0, 'Ledger'), 'budget-drs app Ledger', 'Framed');
  await m.go(1, 'Map: Two');
  tap('call');
  await until(() => /Calls map\.js/.test(m.head()), 'the pages that call it');
  says(m.head(), '2 / 2');
  await m.at('Map: Two');
  tap('file');
  await until(() => /map\.js · ring 0/.test(m.head()) && !/Calls/.test(m.head()), 'the pages of the file');
  await m.at('Map: Two');
  says(await m.go(0, 'Map: Set › One'), 'Set › One');
  await m.done();
});

test('Dimensions as a table puts the pages under each code, reorders by the column tapped, and a row opens the pages in that order', async () => {
  const m = await units('dimensions');
  (await m.button('Table')).click();
  const table = await until(() => { const t = m.el.querySelector('table'); return t.querySelector('tbody tr') && t; }, 'the table');
  const rows = () => [...table.querySelectorAll('tbody tr')].filter((r) => r.style.display !== 'none').map((r) => [...r.cells].map((c) => plain(c).trim()));
  await until(() => rows().length === 13, 'a row per page and code');
  assert.deepEqual(rows().slice(0, 2), [['Explore 3'], ['Map: Set › One Web Tools app', 'Respond, Explore', 'Approval', 'List and detail', 'Tabs, Lede, Search box', 'Stack', 'Built in']]);
  assert.deepEqual(rows().slice(-2).map((r) => r[0]), ['None 1', 'Shell Web Tools app']);
  (await m.button('Phone', table)).click();
  await until(() => rows().length === 14 && rows()[0].length === 1, 'the rows by phone');
  assert.deepEqual(rows().filter((r) => r.length === 1).map((r) => r[0]).sort(), ['Hide 1', 'Same 1', 'Squeeze 1', 'Stack 1', 'Switch 1', 'Takeover 1', 'Wrap cost 1']);
  (await m.button('Page', table)).click();
  await until(() => rows().length === 7, 'the pages by name');
  const names = ['Five', 'Four', 'Map: Set › One', 'Map: Two', 'Shell', 'Six', 'Three'];
  assert.deepEqual(rows().map((r) => r[0].replace(/ (web-tools|Web Tools app)$/, '')), names);
  [...table.querySelectorAll('tbody tr')].find((r) => plain(r).startsWith('Five')).click();
  // Each page's phone, drawn as its own arrangement and named.
  const phone = async (i) => { says(await m.go(i, names[i]), 'On a phone'); const f = m.slide().querySelector('figure + figure'); return [plain(f.querySelector('figcaption .font-medium')).replace(/^ ?\[.*\] /, '').trim(), f.firstElementChild.querySelectorAll('span').length]; };
  await m.at('Five');
  const drawn = [];
  for (const i of names.keys()) drawn.push(await phone(i));
  assert.deepEqual(drawn, [['Takeover', 5], ['Switch', 4], ['Stack', 2], ['Same', 7], ['Squeeze', 10], ['Wrap cost', 17], ['Hide', 6]]);
  says(plain(m.slide()), 'drops the sidebar');
  says(m.head(), 'All pages', '7 / 7');
  await m.done();
});

test('Pages shows a dimension\'s shots in sections by it, and a code\'s own link goes to its section', async () => {
  const m = await units('dimensions', { app: goes });
  const block = (name) => until(() => [...m.el.querySelectorAll('section section')].find((s) => s.querySelector('.text-lg')?.textContent === name), 'the block ' + name);
  const pages = async (name) => (await block(name)).querySelector('button[data-part="links"]').click();
  const gallery = async () => { await until(() => m.frame.mapTab === 'units', 'the Gallery'); return () => [...m.el.querySelectorAll('section[id^="pat-"] [data-pat-head] span.text-lg')].map((h) => h.textContent); };
  const back = async () => { m.frame.setTab('dimensions'); await until(() => m.frame.mapTab === 'dimensions', 'Dimensions'); };
  await pages('Body');
  const sections = await gallery();
  await until(() => sections()[0] === 'List', 'the sections by body');
  assert.deepEqual(sections(), ['List', 'Tool', 'Grid', 'List and detail', 'Host']);
  const none = (await until(() => m.sees().match(/No page is coded (.*)\./), 'the codes no page has'))[1].split(', ');
  assert.ok(none.includes('Figure') && none.includes('Card grid') && !none.includes('Tool'), none.join());
  await back();
  (await until(() => m.el.querySelector('[data-at="dim-body-tool"]'), 'the code Tool')).click();
  await until(() => /Body: Tool 1 view · 1 page|Body: Tool 2 pages/.test(plain(m.el.querySelector('[data-at="dim-detail"]'))), 'what Tool means');
  shown.length = 0;
  (await m.button('Their shots, in Pages')).click();
  await until(() => shown.some((el) => el.id === 'pat-tool'), 'its section in view');
  await back();
  await pages('Answer');
  await gallery();
  await until(() => sections().join() === 'Approval', 'the sections by answer');
  assert.equal(m.part.patPick.job, 'respond', 'under Respond, the job an answer belongs to');
  await back();
  await pages('Phone');
  await gallery();
  await until(() => m.el.querySelectorAll('[data-pat-card]').length === 1, 'the pages that answer and have a phone layout');
  m.done();
});

test('as the Gallery scrolls, the section held at the top counts its cards and names the one in view until the filters move', async () => {
  const m = await units('units');
  const pane = m.el.closest('[data-pane="map"]') || document.querySelector('[data-pane="map"]');
  await until(() => m.el.querySelectorAll('[data-pat-card]').length === 8, 'the cards');
  assert.equal(m.el.querySelector('[data-pat-cardbar]'), null);
  pane.dispatchEvent(new window.Event('scroll'));
  const bar = await until(() => m.el.querySelector('[data-pat-cardbar]'), 'the strip');
  assert.match(plain(m.el.querySelector('#pat-explore [data-pat-head]')), /Explore 3 \/ 3/);
  assert.match(plain(bar), /Four web-tools pages\/four\.html Body Grid/);
  (await until(() => m.el.querySelector('[data-at="chip-job-make"]'), 'the chip Make')).click();
  await until(() => /Make 2 \/ 2/.test(plain(m.el.querySelector('#pat-make [data-pat-head]'))), 'the section now held');
  await until(() => /Six/.test(plain(m.el.querySelector('[data-pat-cardbar]'))), 'and its card');
  m.done();
});

const FORMS = committed('docs/forms/README.md', 'docs/subjects.csv');
test('a form picked is put in the address, its card quotes the README with links that open, and a page on it opens', async () => {
  window.marked ??= (await import('marked')).marked;
  window.DOMPurify ??= (await import('dompurify')).default(window);
  const m = await units('forms', { files: FORMS });
  const row = (id) => until(() => m.el.querySelector(`[data-row="${id}"]`), 'the row ' + id);
  const card = (id) => until(() => m.el.querySelector(`[data-form-detail="${id}"] dd a`) && m.el.querySelector(`[data-form-detail="${id}"]`), 'the card ' + id);
  await until(() => m.el.querySelector('[data-form-detail]'), 'the cards');
  (await row('answer:approval')).click();
  await until(() => window.__app.mapCtx.form === 'answer:approval', 'the address');
  const approval = await card('answer:approval');
  const hrefs = [...approval.querySelectorAll('dd a')].map((a) => a.getAttribute('href'));
  assert.ok(hrefs.length && hrefs.every((h) => h.startsWith('https://github.com/' + HUB + '/blob/main/') && !h.includes('..')), hrefs.join(' '));
  approval.querySelector('[data-form-unit]').click();
  await m.at('Map: Set › One');
  says(m.head(), 'Approval · ring 0');
  m.part.addressed({ form: 'subject:session' });
  await until(() => m.el.querySelector('[data-row="subject:session"]').getAttribute('aria-selected') === 'true', 'the form of the address');
  await m.done();
});

test('Forms still draws where the reader of Markdown does not load, and says so', async () => {
  const load = window.markdownHtml.load;
  window.markdownHtml.load = async () => { throw Object.assign(new Error('refused'), { status: 500 }); };
  const m = await units('forms', { files: FORMS });
  try {
    await until(() => m.el.querySelector('[data-row="subject:session"]'), 'the forms');
    assert.ok(notes.includes('The README\'s words show as written'), notes.join());
  } finally { window.markdownHtml.load = load; m.done(); }
});

test('Sources names the private coding only for a reader who can open it', async () => {
  const m = await units('dimensions', { token: true, files: SHOTS });
  const listed = () => m.frame.mapSources.filter((s) => s.repo === HOME).map((s) => s.path.split('/').pop());
  assert.deepEqual([...listed()], ['units.csv', 'coded.csv', 'instances.csv']);
  m.part.patScope = 'web-tools';
  await until(() => !listed().length, 'none under Web Tools alone');
  m.done();
});

// ── Components ─────────────────────────────────────────────────────────────
const LIB = 'lib/alpineComponents/', board = LIB + 'board.js', picker = LIB + 'picker.js', twin = LIB + 'twin.js', solo = 'pages/solo.html#solo', hub = LIB + 'hub.js', wide = LIB + 'wide.js', leaf = LIB + 'leaf.js';
const COMPONENTS = [['path', 'names', 'source', 'gloss', 'lines', 'views', 'leads', 'loads', 'mounts', 'mounted_by', 'pages', 'patterns', 'kits', 'events', 'options', 'hears', 'codes', 'parts', 'setups', 'seen_at', 'seen_label', 'tested'],
  [board, 'board', 'library', 'The board', '900', 'board', 'board', '1', '1', 'app/index.html', 'web-tools:view/board', '1', 'csv', 'web-tools:saved', '', '', 'list:2;card-grid', 'item;odd', '0', '', '', 'yes'],
  [picker, 'picker;pickerMini', 'library', 'Picks one', '300', 'board', '', '1', '2', board + ';pages/four.html', ['map/one', 'map/two', 'view/three', 'pages/four', 'pages/five', 'pages/six'].map((u) => 'web-tools:' + u).join(';'), '0', '', '', 'rows', 'web-tools:saved', '', '', '2', 'app/index.html?view=board#row=1', 'The board\'s header', ''],
  [twin, 'twin', 'library', '', '200', 'left;right', 'left;right', '1', '1', 'app/index.html', 'web-tools:view/left;web-tools:view/right', '0', '', '', '', '', '', '', '0', '', '', 'yes'],
  [solo, 'solo', 'page', 'On its own page', '100', '', '', '0', '1', 'pages/solo.html', 'web-tools:pages/solo.html', '0', '', '', '', '', '', '', '0', '', '', 'yes'],
  [hub, 'hub', 'library', 'Holds many', '80', 'h0', 'h0', '1', '1', '', [...Array(12).keys()].map((i) => 'web-tools:map/h' + i).join(';') + ';web-tools:pages/h.html', '0', '', '', '', '', '', '', '0', '', '', 'yes'],
  [wide, 'wide', 'library', 'Is in many', '70', '', '', '1', '1', '', [...Array(12).keys()].map((i) => 'web-tools:view/w' + i).join(';') + ';web-tools:pages/w.html', '0', '', '', '', '', '', '', '0', '', '', 'yes'],
  [leaf, 'leaf', 'library', 'Inside the board', '50', '', '', '1', '1', board, '', '0', '', '', '', '', '', '', '0', '', '', 'yes']];
const box = (n, b) => ({ n, box: b });
const PLACED = { ...SHOTS, [THUMBS + 'thumbs.csv']: 'unit,desk,phone\n' + ['map/one', 'view/three', 'pages/four', 'pages/five', 'pages/six'].map((u) => `web-tools:${u},one-desk.jpg,one-phone.jpg\n`).join(''),
  [THUMBS + 'component-shots.json']: { picker: { desk: { file: 'one-desk.jpg', box: [0, 0, 1, 1] } } },
  [THUMBS + 'ui-unit-marks.json']: { 'web-tools:map/one': { desk: { comps: [box('picker', [0, 0, 0.3, 0.2]), box('pickerMini', [0, 0.2, 0.3, 0.1]), box('board', [0, 0, 1, 1])], unseen: [] } },
    'web-tools:view/three': { desk: { comps: [box('picker', [0, 0, 0.01, 0.5])], unseen: [] } }, 'web-tools:pages/four': { desk: { comps: [], unseen: [{ n: 'picker', why: 'hidden' }] } }, 'web-tools:pages/five': { desk: { comps: [], unseen: [] } } } };
async function components(o = {}) {
  const matches = window.matchMedia;
  window.matchMedia = (q) => ({ matches: /hover/.test(q), addEventListener() {}, removeEventListener() {} });
  const m = await units('components', { app: { mapCtx: o.ctx || {} }, files: { [HUB + ':docs/components.csv']: csv(COMPONENTS), ...o.files }, token: o.token });
  const card = (path) => m.el.querySelector(`[data-comp-card="${path}"]`);
  const row = (path) => m.el.querySelector(`[data-row="${path}"]`);
  const picked = (path) => until(() => row(path)?.getAttribute('aria-selected') === 'true' && card(path), 'the component ' + path);
  const panel = () => document.querySelector('[data-comp-def-panel]');
  const over = (el) => el.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true }));
  await until(() => row(leaf), 'the list');
  return { ...m, card, row, picked, panel, over, done: () => { window.matchMedia = matches; m.done(); } };
}

test('a component is reached by its address, from the component it sits in, and by a tap on its row', async () => {
  const m = await components({ ctx: { component: 'pickerMini' } });
  await m.picked(picker);
  (await until(() => [...m.row(leaf).querySelectorAll('button')].find((b) => plain(b).includes('in board')), 'the component leaf sits in')).click();
  says(plain(await m.picked(board)), 'The board', 'board()', '900 lines', 'Draws the view', 'Mounted by', 'app/index.html', 'Mounts', 'picker', 'leaf', 'Kits loaded', 'csv');
  m.row(twin).click();
  await m.picked(twin);
  assert.equal(window.__app.mapCtx.component, 'twin');
  (await m.button('untested 1')).click();
  await until(() => m.el.querySelectorAll('[data-components-list] [data-row]').length === 1, 'the untested alone');
  await m.picked(picker);
  window.__app.mapCtx = { component: 'solo' };
  await m.picked(solo);
  await until(() => /^\[solo\] solo\b/.test(plain(m.el.querySelector('[data-components-root] [data-part="detail"]'))), 'its card at the front');
  assert.ok(m.row(leaf), 'an address outside the filter clears it');
  m.done();
});

test('a tap on a chip is heard once, though the page tables arrive while the list waits for its frame', async () => {
  const frame = window.requestAnimationFrame, held = [];
  window.requestAnimationFrame = globalThis.requestAnimationFrame = (f) => held.push(f);
  let m;
  try {
    m = await components();
    await until(() => m.part.patReg, 'the page tables');
    await readerSettles(m.el, { quiet: 60 });
  } finally { window.requestAnimationFrame = globalThis.requestAnimationFrame = frame; }
  assert.ok(held.length > 1, 'the list was asked for more than once');
  for (const f of held) frame(f);
  await m.picked(board);
  const own = window.Alpine.raw(m.part.$root._x_dataStack[0]), was = own.componentClick;
  let taps = 0;
  own.componentClick = function (...a) { taps++; return was.apply(this, a); };
  (await until(() => m.card(board).querySelector('[data-comp-def]'), 'a chip')).click();
  assert.equal(taps, 1);
  await until(m.panel, 'its definition');
  m.done();
});

test('the Gallery pane draws the shots that hold a component, how much of each it covers, and why the others do not', async () => {
  const m = await components({ ctx: { component: 'picker' }, files: PLACED, token: true });
  await m.picked(picker);
  await until(() => m.part.patMarks && m.part.componentShots, 'the marks on the shots');
  (await until(() => m.el.querySelector('[data-comp-pane="gallery"]'), 'the Gallery pane')).click();
  await until(() => /Outside the shot/.test(plain(m.card(picker))), 'the shots');
  const text = plain(m.card(picker));
  says(text, "1/2 The board's header", '100% all of it', '2/2 Map: Set › One', '9% top left', 'in 2 places', 'Outside the shot 1 Three', 'Drawing nothing 1 Four', 'Not mounted 1 Five', 'Not in the shot 1 Six', 'No shot 1 Map: Two');
  assert.equal(m.card(picker).querySelector('figure a').getAttribute('href'), '../app/index.html?view=board#row=1&show=component:picker');
  assert.equal(m.card(picker).querySelectorAll('figure')[1].querySelectorAll('span.border-emerald-600.absolute').length, 2, 'the component outlined, and no other');
  m.done();
});

test('the Live pane runs a component on its stage, in place, at a view it leads or on its page', async () => {
  const m = await components({ ctx: { component: 'picker' } });
  await m.picked(picker);
  (await until(() => m.el.querySelector('[data-comp-pane="demo"]'), 'the Live pane')).click();
  const frame = (path) => m.card(path)?.querySelector('[data-comp-frame]')?.dataset.compFrame;
  const choices = (path) => [...m.card(path).querySelectorAll('[data-comp-view]')].map(plain).map((t) => t.replace(/\[.*\]/, '').trim());
  await until(() => frame(picker) === '../lib/alpineComponents/demos/index.html?c=picker', 'the stage');
  assert.deepEqual(choices(picker), ['On the stage', 'In place']);
  m.card(picker).querySelector('[data-comp-view="place"]').click();
  await until(() => frame(picker) === '../app/index.html?view=board#row=1&show=component:picker', 'the board, with the picker ringed');
  m.row(twin).click();
  await m.picked(twin);
  await until(() => frame(twin) === '../app/index.html?view=left', 'the first view');
  assert.deepEqual(choices(twin), ['left', 'right']);
  m.card(twin).querySelector('[data-comp-view="view:right"]').click();
  await until(() => frame(twin) === '../app/index.html?view=right', 'the second');
  await until(() => m.card(twin).querySelector('[data-comp-view="view:right"]').getAttribute('aria-current') === 'true', 'the second marked');
  m.row(solo).click();
  await m.picked(solo);
  await until(() => frame(solo) === '../pages/solo.html#solo', 'its page');
  m.done();
});

test('a pattern, a part and an event each say what they are in a panel, whose chips lead on to the next and to a component', async () => {
  const m = await components({ ctx: { component: 'board' }, files: PLACED, token: true });
  await m.picked(board);
  const chip = (key, root = m.card(board)) => until(() => root.querySelector(`[data-comp-def="${key}"]`), 'the chip ' + key);
  const panelSays = (re) => until(() => re.test(plain(m.panel())) && plain(m.panel()), String(re));
  (await chip('pattern:list')).click();
  says(await panelSays(/rows or entries/), 'List', 'one entry per item', '3 pages in Patterns', 'codes.csv', 'Item group');
  (await chip('part:group', m.panel())).click();
  says(await panelSays(/the heading of an item group/), 'Item group', 'parts.csv', 'List and detail');
  (await chip('part:odd')).click();
  await panelSays(/No row in parts\.csv defines this part/);
  (await chip('event:web-tools:saved')).click();
  says(await panelSays(/Sent by/), 'Sent by board', 'Heard by picker');
  m.panel().querySelector(`[data-comp-go="${picker}"]`).click();
  await m.picked(picker);
  assert.equal(m.panel(), null);
  m.row(board).click();
  await m.picked(board);
  const again = await chip('event:web-tools:saved');
  again.click();
  await panelSays(/Sent by/);
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await until(() => !m.panel(), 'the panel shut');
  m.done();
});

test('the pointer over a chip or a count opens its panel, and leaving closes it', async () => {
  const m = await components({ ctx: { component: 'board' } });
  await m.picked(board);
  m.over(await until(() => m.card(board).querySelector('[data-comp-def="pattern:list"]'), 'a chip'));
  await until(() => /rows or entries/.test(plain(m.panel())), 'what a list is');
  m.over(m.row(hub).querySelector('[data-comp-pages]'));
  says(await until(() => /Pages held by hub/.test(plain(m.panel())) && plain(m.panel()), 'the pages of hub'), 'Draws these pages', 'Map (12)', 'Pages (1)', 'pages/h.html');
  m.over(m.row(wide).querySelector('[data-comp-pages]'));
  says(await until(() => /Pages holding wide/.test(plain(m.panel())) && plain(m.panel()), 'the pages that hold wide'), 'App views (12)', 'Standalone pages (1)');
  m.over(document.body);
  await until(() => !m.panel(), 'the panel gone');
  const count = m.row(picker).querySelector('[data-comp-pages]');
  count.click();
  const link = await until(() => [...m.panel()?.querySelectorAll('a') || []].find((a) => a.textContent === 'Map: Two'), 'a page in it');
  link.addEventListener('click', (e) => e.preventDefault());
  link.click();
  await until(() => !m.panel(), 'the panel gone once a page is chosen');
  m.done();
});

test('Components full screen follows the list, and its header changes the pane of every card', async () => {
  const m = await components({ ctx: { component: 'board' } });
  await m.picked(board);
  (await until(() => m.el.querySelector('[data-components-root] [data-swipe-cards]'), 'the way to full screen')).click();
  const head = await until(() => document.querySelector('.sd-header'), 'the deck');
  const panel = head.parentElement, slide = (path) => panel.querySelector(`[data-comp-card="${path}"]`);
  await until(() => /board/.test(plain(head)) && slide(board), 'the board');
  await tick(2);
  slide(board).querySelector(`[data-comp-go="${twin}"], [data-comp-go="${picker}"]`).click();
  await until(() => /picker/.test(plain(head)) && slide(picker), 'the component tapped on the card');
  await m.picked(picker);
  head.querySelector('[data-comp-pane="demo"]').click();
  await until(() => slide(picker)?.querySelector('[data-comp-frame]'), 'it, running');
  slide(picker).querySelector('[data-comp-view="place"]').click();
  await until(() => /show=component:picker/.test(slide(picker)?.querySelector('[data-comp-frame]')?.dataset.compFrame), 'the other place it runs');
  m.row(twin).click();
  await until(() => /twin/.test(plain(head)), 'the row tapped');
  const track = [...panel.querySelectorAll('*')].find((el) => el.children.length === COMPONENTS.length - 1 && el.contains(slide(twin)));
  track.scrollTo({ left: 3 * track.clientWidth });
  await until(() => /solo/.test(plain(head)) && m.row(solo).getAttribute('aria-selected') === 'true', 'the slide paged to');
  (await until(() => [...head.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Close'), 'Close')).click();
  await until(() => !document.querySelector('.sd-header'), 'the deck closed');
  m.done();
});

// ── Model ──────────────────────────────────────────────────────────────────
test('Model draws each pattern and object with its regions named, says what a part holds, and opens the pages coded with one', async () => {
  const m = await units('model', { app: goes });
  const root = await until(() => m.el.querySelector('[data-model-root]'), 'the tree');
  const strip = await until(() => m.frame.stripAt(root), 'the cards');
  const card = (term) => root.querySelector(`[data-model-card="${term}"]`);
  const says = (term) => card(term) ? plain(card(term)).replace(/\s+/g, ' ') : '';
  const pick = async (term, re) => { strip.pick(term); await until(() => re.test(says(term)), term).catch(() => assert.match(says(term), re)); };
  // The words on each drawing, and how many shapes stand on it besides its frame.
  const drawn = {
    'body:figure': ['chart, legend', 7], 'body:document': ['prose', 6], 'body:fields': ['label, value', 6], 'body:tool': ['input, output', 2], 'body:list': ['item, item, item', 4], 'body:card-grid': [Array(6).fill('item').join(', '), 7],
    'body:grid': ['column headers, item, item, item', 4], 'body:deck-page': ['item', 6], 'pattern:single': ['Main region', 1], 'body:list-detail': ['List, Detail', 6], 'body:linked-swiper': ['List, Detail', 7], 'body:header-swiper': ['Header, Strip', 4],
    'body:source-beside': ['Reader, Material', 7], 'body:list-stack': ['List, List, List', 6], 'body:app-split': ['Pane, Pane', 2], 'body:host': ['Pane', 1],
  };
  assert.deepEqual([...m.part.patReg.codes].filter((c) => c.axis === 'body').map((c) => 'body:' + c.code).concat('pattern:single').sort(), Object.keys(drawn).sort());
  for (const [term, want] of Object.entries(drawn)) {
    strip.pick(term);
    assert.equal(m.part.modelSel, term, 'a row and a card for it');
    const got = () => { const svg = card(term)?.querySelector('[data-diagram="map-model-pattern"] svg'); return svg && [[...svg.querySelectorAll('text')].map((t) => t.textContent).join(', '), svg.querySelectorAll('rect, circle').length - 1]; };
    await until(() => got()?.join() === want.join(), term + ' drawn as ' + want).catch(() => assert.deepEqual(got(), want, term));
    // A pattern's drawing shows the parts its card lists, bar the optional ones.
    const parts = [...card(term).querySelectorAll('li > [data-model-go^="part:"]')].map(plain);
    if (parts.length) assert.deepEqual([...new Set(want[0].split(', '))], parts, term);
  }
  await pick('level:simple', /one object, not made of items .* Figure 0 Document 0 Fields 0 Tool 2/);
  await pick('level:pattern', /its parts and their arrangement.*Position.*Link.*Order.*Single object 5 List and detail 1 .*Host 1/);
  await pick('part:list', /Part the element that holds the items Objects Collection .* In these patterns List and detail Linked list and swiper Stacked lists$/);
  await pick('part:header', /Part proposed name .* Document the guide or the question Tool\? where the reader answers .* Position Document over Tool/);
  card('part:header').querySelector('[data-model-go="body:tool"]').click();
  await until(() => m.part.modelSel === 'body:tool', 'the member tapped');
  await pick('body:list', /Collection rows or entries, read by scanning.*2 pages and tabs hold this object alone.*Map: Two Three/);
  card('body:list').querySelector('[data-model-units]').click();
  await until(() => m.frame.mapTab === 'units' && [...m.el.querySelectorAll('[data-pat-card]')].map((c) => c.dataset.unit).sort().join() === 'web-tools:map/two,web-tools:view/three', 'the two pages alone');
  m.done();
});

test('Model draws a picked pattern as a page that works, and the parts against the patterns with the pages of each', async () => {
  const m = await units('model', { app: goes });
  const q = (sel) => m.el.querySelector('[data-model-figure] ' + sel), tap = async (sel) => (await until(() => q(sel), sel)).click();
  const panel = (re) => until(() => re.test(plain(q('[data-model-panel]'))), String(re)).catch(() => assert.match(plain(q('[data-model-panel]')), re));
  (await until(() => m.el.querySelector('[data-at="model-fig-page"]'), 'the figures')).click();
  const inside = (part) => plain(q(`[data-model-region="${part}"]`));
  await until(() => /Item 1/.test(inside('part:detail')), 'List and detail first');
  // A pick in the list redraws the detail; a step of the swiper moves the pick.
  await tap('[data-model-region="part:list"] [data-model-do="a:2"]');
  await until(() => /Item 3/.test(inside('part:detail')), 'the detail redrawn');
  await tap('[data-model-cell="body:linked-swiper|"]');
  await tap('[data-model-region="part:detail"] [aria-label="Next"]');
  await until(() => plain(q('[data-model-region="part:list"] [aria-pressed="true"][data-model-do]')) === 'Item 2', 'the pick moved');
  // Stacked lists have no link: a pick in one leaves the others.
  await tap('[data-model-cell="body:list-stack|"]');
  await tap('[data-model-do="b:1"]');
  await until(() => [...m.el.querySelectorAll('[data-model-region="part:list"] [aria-pressed="true"][data-model-do]')].map(plain).join() === 'Item 1,Item 2,Item 1', 'each on its own');
  // Every pattern draws the parts its setup lists, and no other.
  for (const p of [...m.el.querySelectorAll('[data-model-cell$="|"]')].map((b) => b.dataset.modelCell.slice(0, -1))) {
    await tap(`[data-model-cell="${p}|"]`);
    await panel(/Parts/);
    const drawn = new Set([...m.el.querySelectorAll('[data-model-region]')].map((r) => r.dataset.modelRegion));
    const listed = new Set([...q('[data-model-panel]').querySelectorAll('[data-model-cell]')].map((b) => b.dataset.modelCell.split('|')[1]));
    assert.deepEqual([...drawn].sort(), [...listed].sort(), p);
  }
  // The grid: a cell picks a control in a pattern, and the pages follow.
  m.el.querySelector('[data-at="model-fig-grid"]').click();
  await tap('[data-model-cell="body:list-detail|frame:tabs"]');
  await panel(/Tabs in List and detail .* 1 of 1 pages and tabs .* Map: Set › One/);
  assert.equal(q('[data-model-cell="body:list-detail|part:strip"]'), null, 'no cell where the pattern lacks the part');
  // A row's name keeps the pattern that has the part, else goes to the first that has.
  await tap('[data-model-cell="|part:detail"]');
  assert.deepEqual([m.part.modelPattern, m.part.modelPart], ['body:list-detail', 'part:detail']);
  await tap('[data-model-cell="|part:reader"]');
  assert.deepEqual([m.part.modelPattern, m.part.modelPart], ['body:source-beside', 'part:reader']);
  await tap('[data-model-cell="body:list-detail|frame:tabs"]');
  await tap('[data-model-pages]');
  await until(() => m.frame.mapTab === 'units' && [...new Set([...m.el.querySelectorAll('[data-pat-card]')].map((c) => c.dataset.unit))].join() === 'web-tools:map/one', 'the page with both');
  m.done();
});
