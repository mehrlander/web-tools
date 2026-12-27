// The Map's Structure, Contents and Diagrams tabs: what a box, a tile and a picture say, and where each leads.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readerSees, runLib, tick, until } from './bootstrap.mjs';
import { committed, HUB, mapPage, REGISTRY } from './map-page.mjs';

const { window, gh, notes, problems, shown, open } = await mapPage();
const { document } = window;
const HOME = 'mehrlander/home';
const row = (...cells) => cells.map((c) => /[",]/.test(c) ? '"' + c.replaceAll('"', '""') + '"' : c).join(',') + '\n';

// ── Structure ──────────────────────────────────────────────────────────────
const ROUTES = 'key,address,label,stop,group,what,files,note,tabs,reads,lands\n'
  + row('shell', '', 'Shell', '', 'shell', 'Holds the `router`.', 'app/index.html', '', '', 'files', '')
  + row('project', '?view=project[&path=<path>]', 'Project', 'Projects', 'repo', 'One folder of a repo.', 'lib/one.js', '', 'overview;files', '', '')
  + row('map', '?view=map', 'Map', 'Map', 'estate', 'The app and its parts.', 'lib/one.js;lib/two.js', '', '', 'configs;registries', '')
  + row('lists', '?view=lists', 'Lists', 'Work', 'estate', 'The lists.', '', '', '', '', '')
  + row('board', '?view=board', 'Board', 'Work', 'estate', 'The tasks.', '', '', '', '', '')
  + row('files', '?view=files', 'Files', 'Files', 'repo', 'The tree.', '', '', 'list;tree', '', '')
  + row('home', '?view=home', 'Home', 'Home', 'shell', 'The front.', '', '', '', '', '');
const SIGNALS = 'key,facet,part,label,icon,tone,when,gloss,note,status\n'
  + row('t', 'version', 'tint', 'Off-branch', '', 'warning', 'another branch is shown', '', '', 'live') + row('g', 'version', 'glyph', 'Branch mark', 'ph-git-branch', '', 'a branch is named', '', '', 'live')
  + row('b', 'work', 'dot', 'Unread', '', '', 'a note waits', '', '', 'live') + row('p', 'work', 'dot', 'Someday', '', '', 'never', '', '', 'planned');
const STRUCTURE = { ...committed('data/ui-units/dimensions.csv', 'data/ui-units/codes.csv', 'data/ui-units/parts.csv'), [HUB + ':docs/app-routes.csv']: ROUTES, [HUB + ':docs/fab-signals.csv']: SIGNALS,
  [HUB + ':docs/components.csv']: 'name,path,lines,gloss\nthree,lib/three.js,5,Three\none,lib/one.js,1200,Draws one thing\n',
  [HUB + ':docs/figures.csv']: 'id,file,function,view,gloss,source,layout,interactive,drawn,name,phone\n' + row('lit', 'f', 'g', '?view=map&tab=model', 'A drawing.', '', 'tree', 'yes', 'yes', 'Lit', 'no'),
  [HUB + ':data/ui-units/units.csv']: 'unit,at,repo,app_ring,host,kind,view,label,address,files\nweb-tools:map/one,a,web-tools,0,app,tab,map,Map: One,,\nweb-tools:shell,a,web-tools,0,app,shell,shell,The shell,,\nweb-tools:shell/dock,a,web-tools,0,app,shell,,The dock,,\nweb-tools:fab,a,web-tools,0,app,shell,fab,The FAB,,\n',
  [HUB + ':data/ui-units/coded.csv']: 'unit,frame,body,phone\nweb-tools:map/one,tabs,list,same\nweb-tools:shell,,host,\nweb-tools:shell/dock,,,\nweb-tools:fab,,tool,\n', [HUB + ':data/ui-units/instances.csv']: 'unit\n',
  [REGISTRY + ':state/configs.json']: { repos: { [HOME]: { config: { estate: true, projects: [{ path: 'budget', label: 'Budget' }, 'plans/road'],
    research: [{ path: 'budget/why.md', label: 'Why budgets', kind: 'probe' }, { path: 'budget/look.md', label: 'A look', kind: 'exploration' }, { path: 'loose.md', label: 'Loose end', kind: 'probe' }] } } } } };

// What a reader reads of an element, without the names of its icons.
const words = (el) => el ? readerSees(el).replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim() : '';

test('each box of Structure says what it is and what it holds, and leads to it', async () => {
  runLib(window, 'lib/alpineComponents/fab.js');
  const went = [];
  const m = await open('structure', { host: '', token: true, files: STRUCTURE, app: { goMapTab(t) { this.mapTab = t; went.push('map ' + t); }, routeFromUrl(p) { went.push(JSON.stringify(p)); },
    estateNav: [{ label: 'Map' }, { label: 'Work' }], DOCKS: { a: { title: 'Notes dock', icon: 'ph-note' }, b: {} } } });
  await until(() => m.part.structureTree && m.part.componentsReg && m.part.patReg && m.part.figuresReg && m.frame.workSources?.length > 1, 'the chart');
  const box = (key) => m.el.querySelector(`[data-at="structure-list"] [data-node="${key}"]`);
  await until(() => box('fab:dock'), 'the list');
  assert.deepEqual([...m.el.querySelectorAll('[data-at="structure-list"] [data-node]')].map(words), ['Web Tools app 4', 'Shell 1', 'Home', 'Repo 2', 'Project 1', 'home 2', 'Budget', 'road',
    'Files', 'Estate 2', 'Map', 'Work 2', 'Lists', 'Board', 'FAB 4', 'Ring', 'Sidebar', 'Floor panel', 'Dock']);
  const detail = () => m.el.querySelector('[data-at="structure-detail-phone"]');
  // What the detail of a box says, a line for each of its sections.
  const said = async (key) => {
    m.part.figPick('structure', ''); await until(() => !m.part.structureDetail, 'the list again');
    box(key).click();
    await until(() => m.part.structureDetail?.key === key && detail().querySelector('p, code, [data-structure-section]'), key);
    await tick(2);
    return [...detail().querySelectorAll('[data-structure-section]')].map(words).filter(Boolean);
  };
  assert.deepEqual(await said('app'), ['Groups 4 Shell Repo Estate FAB', 'Files 1 app/ index.html', 'Coded as 1 The shell Body: Host', 'About Holds the router .']);
  assert.equal(detail().querySelector('[data-structure-section="About"] code').textContent, 'router');
  assert.deepEqual(await said('group:estate'), ['Views 2 Map Work', "About Above any repo: the view's subject is the estate (docs/subjects.csv), the constellation read as one thing."]);
  assert.deepEqual(await said('stop:Work'), ['Views 2 Lists Board']);
  assert.deepEqual(await said('project'), ['Tabs 2 Overview Files', 'Files 1 lib/ one.js Draws one thing 1,200 lines', 'Projects 1 home', 'Activity 1 Last change and open work Map › Browser › Views', 'About One folder of a repo.']);
  assert.deepEqual((await said('map')).filter((s) => !/^Tabs/.test(s)), ['Files 2 lib/ one.js Draws one thing 1,200 lines two.js', 'Coded as 1 Map: One Body: List · Phone: Same · Frame: Tabs',
    'Diagrams 1 lit A drawing.', 'Reads 2 configs registries', 'Activity 1 Last change and open work Map › Browser › Views', 'About The app and its parts.']);
  assert.deepEqual(await said('repo:' + HOME), ['Projects 2 Budget road', 'Research at its root 1 Loose end loose.md']);
  assert.deepEqual(await said('project:' + HOME + ':budget'), ['Research 2 Why budgets budget/why.md A look budget/look.md']);
  assert.deepEqual(await said('fab'), ['Parts 4 Ring Sidebar Floor panel Dock', 'Files 1 lib/alpineComponents/ fab.js', 'Coded as 1 The FAB Body: Tool']);
  assert.deepEqual(await said('fab:ring'), ['Colour 1 Off-branch another branch is shown', 'Glyph 1 Branch mark a branch is named', 'Badge 1 Unread a note waits']);
  assert.match((await said('fab:sidebar')).join(), /^Tabs \d+ Render Inspect/);
  assert.match((await said('fab:floor')).join(), /^Views \d+ Page .*,Tools \d+ Console/);
  assert.deepEqual(await said('fab:dock'), ['Docks 1 Notes dock', 'Coded as 1 The dock']);
  // The wide chart writes the same on its boxes.
  const chart = m.el.querySelector('[data-structure="wide"]').textContent;
  for (const w of ['2 research accounts', '3 research accounts', 'Overview · Files', 'Notes dock', 'Badge: Unread', 'Render · Inspect', 'Page · New', 'Tools: Console · ']) assert.ok(chart.includes(w), w);
  // An item with a box of its own picks it; one with an address goes there.
  const tap = (text) => [...detail().querySelectorAll('button')].find((b) => words(b) === text).click();
  await said('group:estate'); tap('Work');
  await until(() => m.part.structureDetail?.key === 'stop:Work', 'the box picked');
  await said('files'); tap('Tree'); tap('Open');
  await said('map'); tap('lit');
  assert.deepEqual(went, ['{"view":"files","tab":"tree"}', '{"view":"files"}', 'map model']);
  m.done();
});

test('beside a wide chart, the detail opens on the Map once', async () => {
  const m = await open('structure', { host: '', files: STRUCTURE });
  await until(() => m.part.structureTree, 'the chart');
  assert.equal(m.part.structureDetail, null);
  m.part.figW = { structure: 900 };
  await until(() => m.part.structureDetail?.title === 'Map', 'the Map');
  m.part.figPick('structure', '');
  m.part.figW = { structure: 1000 };
  await tick(2);
  assert.equal(m.part.structureDetail, null, 'closed, it stays closed');
  m.done();
});

// ── Contents ───────────────────────────────────────────────────────────────
test('a search in Contents fades the tiles it leaves out, and pointing at a tab marks it in the chart and the list', async () => {
  const m = await open('overview', { host: '' });
  const tile = (k) => m.el.querySelector(`[data-at="diagram-map-contents-tree"] [data-node="${k}"]`), item = (k) => m.el.querySelector(`[data-map-row="${k}"]`);
  await until(() => tile('tests') && item('tests'), 'the chart and the list');
  const lit = () => [...m.el.querySelectorAll('[data-map-overview] [data-lit]')].map((e) => e.dataset.node ? 'tile ' + e.dataset.node : 'row ' + e.dataset.mapRow).filter((k, i, a) => a.indexOf(k) === i);
  item('tests').querySelector('button').dispatchEvent(new window.Event('mouseover', { bubbles: true }));
  assert.deepEqual(lit(), ['tile tests', 'row tests']);
  tile('model').dispatchEvent(new window.Event('mouseover', { bubbles: true }));
  assert.deepEqual(lit(), ['tile model', 'row model']);
  m.el.querySelector('[data-map-overview]').dispatchEvent(new window.Event('mouseleave'));
  assert.deepEqual(lit(), []);
  // The head of a tab's tiles, a tile under it, and the one the search keeps.
  const drawn = () => ['model', 'kits', 'tests'].map((k) => tile(k).outerHTML), full = drawn();
  m.part.overviewQ = 'docs/tests.csv';
  await until(() => !item('kits') && /docs\/tests\.csv/.test(words(item('tests'))), 'what the search leaves');
  await until(() => tile('kits').outerHTML !== full[1], 'the tiles');
  assert.deepEqual(drawn().map((h, i) => h !== full[i]), [true, true, false], 'faded, faded, as it was');
  m.done();
});

test('a tile of Contents opens its tab', async () => {
  const m = await open('overview', { host: '', app: { goMapTab(k) { this.mapTab = k; } } });
  const tile = await until(() => m.el.querySelector('[data-at="diagram-map-contents-tree"] [data-node="kits"]'), 'the chart');
  tile.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await until(() => window.__app.mapTab === 'kits', 'the tab of the tile');
  m.done();
});

// ── Diagrams ───────────────────────────────────────────────────────────────
const SHOTS = REGISTRY + ':thumbs/' + HUB + '/diagrams/';
const FIGURES = 'id,file,function,view,gloss,source,layout,interactive,drawn,name,phone\n'
  + row('grow', 'lib/kits/grow.js', 'Grow.draw', '?view=map&tab=forms', 'How docs grew.', 'docs/a.csv;home:data/b.json;live reads', 'scatter', 'yes', 'yes', 'Growth: bubbles', 'yes')
  + row('grow-two', 'lib/kits/grow.js', 'Grow.two', '?view=map&tab=forms&mode=two', 'Again.', '', 'line', 'no', 'yes', 'Growth: lines', 'no')
  + row('runs', 'lib/runs.js', 'runs', '?view=sessions&kind=runs', 'Runs a day.', '', 'bars', 'no', 'yes', 'Runs', 'no')
  + row('lost', 'lib/lost.js', 'lost', '?view=sessions', 'No longer drawn.', '', 'tree', 'no', 'no', 'Lost', 'no');
const DRAWN = { [HUB + ':docs/figures.csv']: FIGURES, [SHOTS + 'diagram-shots.json']: { grow: { file: 'grow.png', w: 800, h: 700, phone: { file: 'grow.phone.png', w: 390, h: 600 } }, 'grow-two': { file: 'two.png', w: 800, h: 300 }, runs: { file: '', why: 'Its view asks for a password.' } },
  [SHOTS + 'grow.png']: 'png', [SHOTS + 'grow.phone.png']: 'png', [SHOTS + 'two.png']: 500 };
let blobs = 0;
window.URL.createObjectURL = () => 'blob:shot-' + ++blobs;
window.URL.revokeObjectURL = () => {};

test('a tile of the tree says how its tab meets a diagram, opens the tab, and brings its cards into view', async () => {
  const went = [];
  const loaders = row('map-kits-loaders', 'lib/k.js', 'k', '?view=map&tab=kits', 'What loads what.', '', 'bars', 'no', 'yes', 'Kits: loaders', 'no');
  const m = await open('diagrams', { host: '', files: { ...DRAWN, [HUB + ':docs/figures.csv']: FIGURES + loaders }, app: { goMapTab(t) { went.push(t); }, goDocs(s) { went.push('context ' + s); } } });
  const tile = (k) => m.el.querySelector(`[data-at="diagram-map-diagrams-tree"] [data-node="${k}"]`), tip = () => words(m.el.querySelector('[data-map-node-tip]'));
  const tap = async (k, re) => { (await until(() => tile(k), k)).dispatchEvent(new window.Event('click', { bubbles: true })); await until(() => re.test(tip()), re).catch(() => assert.match(tip(), re)); };
  const press = (re) => [...m.el.querySelectorAll('[data-map-node-tip] button')].find((b) => re.test(b.textContent)).click();
  await until(() => m.part.figuresReg && m.el.querySelectorAll('[data-figure]').length === 5, 'the cards');
  await tap('kits', /^Kits Opens with the diagram Kits: loaders .*Open Kits Its card$/);
  press(/Open Kits/);
  assert.equal(m.frame.mapTab, 'kits');
  m.frame.mapTab = 'diagrams';
  await tap('forms', /^Forms Holds the diagrams Growth: bubbles, Growth: lines, further in .*Open Forms Its 2 cards$/);
  shown.length = 0;
  press(/Its 2 cards/);
  const ringed = () => [...m.el.querySelectorAll('[data-map-figures] [data-lit]')].map((e) => e.dataset.figure);
  assert.deepEqual(ringed(), ['grow', 'grow-two']);
  assert.deepEqual(shown.map((e) => e.dataset.figure), ['grow']);
  await tap('estate', /^\S+ No diagram .*Open \S+$/);
  tile('group:docs').click();
  assert.deepEqual(went, ['kits', 'context documents']);
  // Under a finger a head opens the tip its tiles open.
  const media = window.matchMedia;
  window.matchMedia = () => ({ matches: true });
  try { await tap('group:docs', /Open \S+$/); } finally { window.matchMedia = media; }
  assert.equal(went.length, 2);
  // A view outside the Map has a tile too, so the tiles add to the gallery.
  const others = m.part.diagramsTree.tree.children.at(-1);
  assert.equal(others.title + ': ' + others.children.map((l) => l.key + ' ' + l.count).join(), 'Other views: view:sessions 1');
  // Its tone is its own, and the legend counts every tile once.
  const states = [...m.el.querySelectorAll('[data-at="diagram-map-diagrams-tree"] [data-state]')].map((e) => [e.dataset.state, +e.textContent]);
  assert.deepEqual(states.at(-1), ['view', 1]);
  assert.equal(states.reduce((n, s) => n + s[1], 0), m.part.diagramsTree.tree.children.flatMap((g) => g.children).length);
  assert.equal(others.children[0].tone, 'plain');
  await tap('view:sessions', /Runs Its card$/);
  m.done();
});

test('a picture is read as its tile nears the screen, and its card shows it, what it reads and the way to the diagram', async () => {
  let near;
  window.IntersectionObserver = class { constructor(fn) { near = (els) => fn(els.map((target) => ({ target, isIntersecting: true }))); this.seen = new Set(); } observe(el) { this.seen.add(el); } unobserve(el) { this.seen.delete(el); } disconnect() {} };
  const went = [];
  const m = await open('diagrams', { host: '', token: true, files: DRAWN, app: { routeFromUrl(p) { went.push(p); window.history.replaceState(null, '', '?' + new URLSearchParams(p)); }, goMapTab(t) { went.push(t); } } });
  const card = (id) => m.el.querySelector(`[data-figure="${id}"]`);
  await until(() => near && card('grow-two') && m.part.diagramShots, 'the cards');
  assert.deepEqual(gh.requests.filter((r) => /\.png$/.test(r.path)).length, 0);
  near([card('grow'), card('grow-two')]);
  await until(() => card('grow').querySelector('img').src.startsWith('blob:'), 'the picture');
  await until(() => /Its picture did not load/.test(words(card('grow-two'))), 'why there is none');
  assert.ok(notes.includes('The picture of grow-two is left out'), notes.join());
  card('grow').click();
  const deck = () => m.frame.deckAt('diagram'), slide = () => deck()?.deck.track.children[deck().deck.active()];
  const wide = () => slide()?.querySelector('[data-diagram-shot]'), phone = () => slide()?.querySelector('[data-diagram-shot-phone]');
  await until(() => phone()?.src.startsWith('blob:'), 'both pictures');
  assert.equal(wide().src, card('grow').querySelector('img').src);
  assert.notEqual(wide().src, phone().src);
  assert.deepEqual([wide().width, wide().height, phone().width, phone().height], [800, 700, 390, 600]);
  assert.equal(words(slide()), 'Open the diagram Growth: bubbles Map › Browser How docs grew. Reads docs/a.csv · data/b.json · live reads Drawn by lib/kits/grow.js Grow.draw');
  assert.deepEqual([...slide().querySelectorAll('a')].map((a) => a.href.replace('https://github.com/', '')), [HUB + '/blob/main/docs/a.csv', HOME + '/blob/main/data/b.json', HUB + '/blob/main/lib/kits/grow.js']);
  assert.equal(window.__app.mapCtx.diagram, 'grow', 'the address names the card');
  const go = async (i, id) => { deck().deck.go(i); await until(() => window.__app.mapCtx.diagram === id && slide().querySelector('[data-diagram-card]')?.dataset.diagramCard === id, id); };
  await go(3, 'lost');
  assert.match(words(slide()), /No view draws it: its function has no caller in the app/);
  assert.equal(slide().querySelector('[data-diagram-open]').disabled, true);
  await go(2, 'runs');
  document.querySelector('.sd-header [data-title-tip="Contents"]').click();
  assert.equal(words(document.querySelector('.sd-index')), '1 Growth: bubbles Map › Browser 2 Growth: lines Map › Browser 3 Runs Sessions 4 Lost Sessions');
  assert.match(words(slide()), /Runs Sessions Its view asks for a password\. Runs a day\./);
  slide().querySelector('[data-diagram-open]').click();
  await until(() => went.length, 'the way there');
  assert.deepEqual(went.map((p) => ({ ...p })), [{ view: 'sessions', kind: 'runs' }]);
  await until(() => !deck() && window.__app.mapCtx.diagram === '', 'the card to close');
  // An address the app could not reach in place is loaded outright.
  window.history.replaceState(null, '', '?view=map&tab=diagrams');
  card('grow').click();
  await until(() => slide()?.querySelector('[data-diagram-open]'), 'the card');
  problems.splice(0);
  slide().querySelector('[data-diagram-open]').click();
  await until(() => problems.length, 'the load');
  assert.deepEqual([went[1], problems.splice(0).map(([, text]) => text)], ['forms', ['Not implemented: navigation to another Document']]);
  m.done();
});
