// The Map's two diagram tabs, Lenovo (lib/alpineComponents/lenovo-map.js) and
// Processes, drawn by one component, diagramMap
// (lib/alpineComponents/diagram-map.js), from two files its getters read off
// window: kits/programs.js (window.Programs) and
// kits/figure-lanes.js. window is not reactive, so the component's `kit` flag
// turning true in loadKit is what makes those getters run again.
//
// A reader who reaches a tab from another Map tab arrives with some kits
// already loaded. If `kit` started true with one of the two absent, loadKit
// would set it to the value it already has, and a getter that ran before the
// second arrived would keep its empty result: the diagram was missing by
// navigation and present by address.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeLayout, makeWindow, mount as mountIn, startAlpine, runLib, until, tick } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window } = makeWindow();
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/alpineComponents/diagram-map.js', 'lib/alpineComponents/lenovo-map.js']);

const mount = async (markup) => {
  const host = window.document.createElement('div');
  host.innerHTML = markup;
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  const el = (await until(() => host.querySelector('[data-diagram-map]'), 'the component')).closest('[x-data]'), data = Alpine.$data(el);
  if (data.authed) await until(() => data.error || (data.ready && host.querySelector('[data-diagram]')), 'the diagram, or its error');
  return { host, el, data, done() { Alpine.destroyTree(host); host.remove(); } };
};
const TABS = { Lenovo: '<div x-data="lenovoMap()"></div>', Processes: '<div x-data="diagramMap(\'session-flow\')"></div>' };

// No token below, so load() returns before it reads anything.
for (const [name, markup] of Object.entries(TABS)) {
  test(`the ${name} tab starts with kit false while a file its getters read is absent`, async () => {
    window.Diagram = {};
    delete window.Programs;
    delete window.FigureLanes;
    assert.equal((await mount(markup)).data.kit, false, 'kits/diagram.js alone, as another Map tab leaves it');
    window.Programs = {};
    assert.equal((await mount(markup)).data.kit, false, 'kits/figure-lanes.js still absent');
    delete window.Programs;
    window.FigureLanes = {};
    assert.equal((await mount(markup)).data.kit, false, 'kits/programs.js still absent');
  });
  test(`the ${name} tab starts with kit true once both are loaded`, async () => {
    window.Programs = {};
    window.FigureLanes = { usable: () => false };
    assert.equal((await mount(markup)).data.kit, true);
  });
}

// ── With a token: the declaration read, drawn and linked ───────────────────
const JOBS = 'id,label,starts,tick_order,call,trigger\npoller,Poller,tick,0,script,each minute\nstep1,Step 1,tick,1,text,\n';
const FLOW = 'id,stage,kind,lane,label,order,jobs,call\nrecord,record,lane,,The record,1,,\nrecord-1,record,field,record,prompts,1,,\ntopics,processing,lane,,Topics,1,step1,\ntopics-step,processing,step,topics,Two calls,1,,text\n';
const DIAGRAMS = [
  { key: 'gemini', label: 'Lenovo jobs', nodes: 'jobs.csv', edges: 'jobs-e.csv', layout: 'lanes', lanes: { by: 'starts', rows: [{ key: 'tick', label: 'Each tick' }] } },
  { key: 'session-flow', label: 'Session processing', nodes: 'flow.csv', edges: 'flow-e.csv', layout: 'stages', stages: { by: 'stage', rows: [{ key: 'record', label: 'Record' }, { key: 'processing', label: 'Processing' }] } },
];
const FILES = { 'jobs.csv': JOBS, 'jobs-e.csv': 'from,to\npoller,step1\n', 'flow.csv': FLOW, 'flow-e.csv': 'from,to\nrecord,topics\n' };
let manifest;
const went = [], stamped = [];
const signIn = () => {
  window.__app = Alpine.reactive({ hasToken: () => true, mapCtx: { job: '', lane: '' },
    setMapCtx(s) { stamped.push(JSON.stringify(s)); this.mapCtx = { ...this.mapCtx, ...s }; }, goMapItem: (tab, id) => went.push(tab + ':' + id) });
  window.GH = class { async get(f) { const text = f === '.web-tools.json' ? JSON.stringify(manifest) : FILES[f]; if (text === undefined) throw new Error('Not found: ' + f); return { text }; } };
  delete window.Programs; delete window.FigureLanes;
  window.gh = { load: async f => { if (/kits\/programs\.js|figure-lanes\.js/.test(f)) runLib(window, 'lib/' + f); } };
};

test('an absent `diagrams` field is named in the error, with the file it belongs in', async () => {
  signIn();
  manifest = { programs: [] };
  const m = await mount(TABS.Processes);
  assert.match(m.data.error, /mehrlander\/web-tools-private:\.web-tools\.json has no `diagrams` field/);
  assert.match(m.host.querySelector('[role="alert"]').textContent, /diagrams/);
  m.done();
});

test('each tab draws its own diagram once the kits arrive, its compact form first, and a chip opens the other tab', async () => {
  signIn();
  manifest = { programs: [], diagrams: DIAGRAMS };
  const flow = await mount(TABS.Processes);
  assert.equal(flow.data.error, '');
  const drawn = [...flow.host.querySelectorAll('[data-diagram]')].map(n => n.dataset.diagram);
  assert.deepEqual(drawn, ['program-figure-stages-compact', 'program-figure-stages']);
  assert.equal(flow.data.pick, 'record', 'the first card is open');
  assert.deepEqual(stamped, [], 'and the address does not name it until a reader picks');
  flow.host.querySelector('[data-part="compact"] [data-node="topics"]').click();
  await tick(3);
  assert.equal(flow.data.pick, 'topics');
  assert.deepEqual(stamped, ['{"lane":"topics"}']);
  assert.ok([...flow.host.querySelectorAll('[data-node="topics"]')].every(n => n.getAttribute('aria-selected') === 'true'), 'marked in both drawings');
  flow.host.querySelector('[data-fig-link="gemini"]').click();
  assert.deepEqual(went, ['lenovo:step1']);
  flow.done();
  const jobs = await mount(TABS.Lenovo);
  assert.deepEqual([...jobs.host.querySelectorAll('[data-diagram]')].map(n => n.dataset.diagram), ['program-figure-compact', 'program-figure-lanes']);
  assert.equal(jobs.host.querySelector('[role="tab"]'), null, 'one diagram, no strip of them');
  assert.ok(jobs.host.querySelector('[data-lenovo-place="Background program"]'));
  jobs.host.querySelector('[data-fig-link="session-flow"]').click();
  assert.deepEqual(went, ['lenovo:step1', 'processes:topics']);
  window.__app.mapCtx = { job: 'step1', lane: '' };
  await tick(3);
  assert.equal(jobs.data.pick, 'step1', 'a restored address moves the pick');
  jobs.done();
});

test('a plain click on a place the app holds takes the app there, and a click for a new tab is the browser\'s', async () => {
  signIn();
  runLib(window, 'lib/kits/repo-address.js', 'lib/kits/link-route.js');
  const routed = [];
  Object.assign(window.__app, { linkRoute: href => ({ kind: 'app', here: /view=/.test(href), href }), openLinkRoute: r => routed.push(new URL(r.href).search) });
  const m = await mount(TABS.Lenovo), place = await until(() => m.host.querySelector('[data-lenovo-place="Local sessions"]'), 'the places');
  const click = o => { const e = new window.MouseEvent('click', { bubbles: true, cancelable: true, ...o }); place.dispatchEvent(e); return e.defaultPrevented; };
  assert.equal(click({ ctrlKey: true }), false);
  assert.equal(click({ metaKey: true }), false);
  assert.deepEqual(routed, []);
  assert.equal(click({}), true);
  assert.deepEqual(routed, ['?view=sessions&tab=local']);
  m.done();
});

test('a diagram whose rows did not load is read again on the next visit', async () => {
  // The set is kept once per page, so this component starts from its own copy.
  const w = makeWindow({ html: '<!doctype html><html><body></body></html>' }).window, noted = [];
  w.__note = (e, o) => noted.push(o.why);
  const A = await startAlpine(w, ['lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/figure-lanes.js', 'lib/alpineComponents/diagram-map.js']);
  w.Programs = {}; w.gh = { load: async () => {} };
  w.__app = A.reactive({ hasToken: () => true, mapCtx: {}, setMapCtx() {} });
  const gh = fakeGH({ files: { '.web-tools.json': { diagrams: DIAGRAMS }, ...FILES, 'flow.csv': 502 } });
  w.GH = gh.GH;
  const visit = async () => {
    const { data, done } = await mountIn(w, TABS.Processes);
    await until(() => data.error || data.ready, 'the diagram, or its error');
    const said = data.error;
    done();
    return said;
  };
  assert.match(await visit(), /Session processing did not load: GitHub had a fault/);
  assert.ok(noted.includes('Session processing is left out'));
  Object.assign(gh.files, FILES);
  assert.equal(await visit(), '');
});

test('an address opens its card, full screen starts at it, and the scheduler says how many jobs are on', async () => {
  const w = makeWindow({ url: 'https://localhost/app/?view=map&use=claude/x', html: '<!doctype html><html><body></body></html>' }).window;
  fakeLayout(w, { width: 900 });
  const A = await startAlpine(w, ['lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/programs.js', 'lib/kits/figure-lanes.js', 'lib/kits/swipe-deck.js', 'lib/kits/linked-swiper.js', 'lib/alpineComponents/diagram-map.js', 'lib/alpineComponents/lenovo-map.js']);
  w.gh = { load: async () => {} };
  w.__app = A.reactive({ hasToken: () => true, mapCtx: { job: 'step1' }, setMapCtx(s) { this.mapCtx = { ...this.mapCtx, ...s }; } });
  w.GH = fakeGH({ files: { '.web-tools.json': { diagrams: DIAGRAMS }, ...FILES, 'jobs.csv': JOBS + 'schedule-runner,Scheduler,tick,2,script,each minute\n',
    'data/design/scheduled-tasks.csv': 'id,runner,status\na,daemon,on\nb,daemon,off\nc,cloud,on\nd,daemon,on\n' } }).GH;
  const m = await mountIn(w, TABS.Lenovo), text = (e) => e?.textContent.replace(/\s+/g, ' ').trim();
  await until(() => /Step 1/.test(text(m.el.querySelector('[data-ls="head"]'))), 'the card the address names');
  assert.ok([...m.el.querySelectorAll('[data-node="step1"]')].every((n) => n.getAttribute('aria-selected') === 'true'), 'marked in both drawings');
  await until(() => /0 of 2 rows/.test(text(m.el)), 'the jobs the daemon runs that are on');
  m.el.querySelector('[data-swipe-cards]').click();
  const head = await until(() => text([...w.document.querySelectorAll('.sd-header')].at(-1)), 'the cards full screen');
  assert.match(head, /^Lenovo jobs ?2 ?\/ ?3/);
  // The strip has a track too; the last one is the full screen deck's.
  const slide = () => [...w.document.querySelectorAll('.sd-track')].at(-1).children[1];
  await until(() => /From ?Poller ?Also in ?Session processing$/.test(text(slide())), 'the job the poller starts, and the other diagram that shows it');
  assert.match(slide().querySelector('[data-fig-link]').getAttribute('href'), /tab=session-processing&lane=topics/);
  // The link on a full screen card closes the cards, then opens the other diagram.
  const went = [];
  w.__app.goMapItem = (tab, id) => went.push(tab + ':' + id + ' under ' + w.swipeDeck.stack.length);
  slide().querySelector('[data-fig-link]').click();
  await until(() => went.length, 'the other diagram');
  assert.deepEqual(went, ['session-processing:topics under 0']);
  const kept = [...m.el.querySelectorAll('[data-lenovo-place]')].map((a) => a.getAttribute('href')).filter((h) => /view=/.test(h));
  assert.ok(kept.length > 3 && kept.every((h) => new URL(h, w.location.href).searchParams.get('use') === 'claude/x'), 'its places open in the build that is open: ' + kept.join(' '));
  m.done();
});

// ── A diagram with a series: the overview, its decks and the lanes ─────────
const mark = '<rect x="0" y="0" width="9" height="9"/><text x="0" y="20">1</text>';
const SERIES = { read: '2026-12-24', overview: { title: 'From talk to thread', rows: [{ deck: 'record', title: 'A record', h: 100, svg: mark }, { deck: 'threads', title: 'Threads', h: 100, svg: mark }] },
  decks: [{ key: 'record', title: 'A record', chips: ['one run'], cards: [{ id: 'record-1', n: 1, title: 'Writers', h: 50, svg: mark }, { id: 'record-see', title: 'You see it in', h: 50, svg: mark }] },
    { key: 'threads', title: 'Threads', chips: [], cards: [{ id: 'threads-1', n: 1, title: 'Inputs', when: 'by hand', h: 50, svg: mark, fault: { label: 'Open: question 6', href: 'https://example.test/q' } }] }] };

test('the series kit draws marks only, and the last card of a deck names the next diagram', () => {
  runLib(window, 'lib/kits/diagram-series.js');
  const D = window.DiagramSeries, bad = svg => D.usable({ ...SERIES, overview: { ...SERIES.overview, rows: [{ ...SERIES.overview.rows[0], svg }] } });
  assert.equal(D.usable(SERIES), true);
  for (const svg of ['<script>1</script>', '<g onload="x()"/>', '<image href="x"/>', '<foreignObject/>', undefined]) assert.equal(bad(svg), false, String(svg));
  assert.equal(D.usable({}), false);
  assert.deepEqual([D.find(SERIES, 'threads').i, D.find(SERIES, 'record-see').i, D.find(SERIES, 'topics')], [0, 1, null]);
  assert.match(D.cardHtml(SERIES, SERIES.decks[0], 1, { next: true }), /data-series-next="threads"/);
  assert.doesNotMatch(D.cardHtml(SERIES, SERIES.decks[0], 1), /data-series-next/, 'in the panel a swipe goes on, so no button does');
  assert.doesNotMatch(D.cardHtml(SERIES, SERIES.decks[0], 0, { next: true }), /data-series-next|data-series-fault/);
  assert.match(D.cardHtml(SERIES, SERIES.decks[1], 0), /data-series-fault/);
  const [deck] = SERIES.decks.slice(1), faultAfterDrawing = below => {
    const html = D.cardHtml(SERIES, { ...deck, cards: [{ ...deck.cards[0], fault: { ...deck.cards[0].fault, below } }] }, 0);
    return html.indexOf('data-series-fault') > html.indexOf('<svg');
  };
  assert.equal(faultAfterDrawing(false), false);
  assert.equal(faultAfterDrawing(true), true);
});

// The same series as a wide pane reads it: headings, a step fed by another than
// the one before it, and a part whose title is its heading's own.
const WIDE = { ...SERIES, zones: [{ key: 'made', icon: 'ph-gear-six', title: 'How it is made' }, { key: 'see', icon: 'ph-device-mobile', title: 'You see it in' }],
  overview: { title: 'From talk to thread', rows: [...SERIES.overview.rows.map((r, i) => i ? { ...r, from: 'record' } : r), { deck: 'lists', title: 'Lists', h: 48, svg: mark, from: 'record', waits: [{ label: 'each reading' }, { label: 'by hand', slow: true, icon: 'ph-hand-tap' }], flow: { w: 226, h: 25, svg: mark } }] },
  decks: [{ ...SERIES.decks[0], cards: [{ ...SERIES.decks[0].cards[1], zone: 'see' }, { ...SERIES.decks[0].cards[0], zone: 'made' }] }, SERIES.decks[1], { key: 'lists', title: 'Lists', cards: [{ id: 'lists-1', n: 1, title: 'Four counts', zone: 'made', h: 50, svg: mark }] }] };

test('a step fed by another than the one before it names that step, stacked and across', () => {
  runLib(window, 'lib/kits/diagram-series.js');
  const D = window.DiagramSeries;
  assert.equal(D.usable(WIDE), true);
  assert.equal(D.usable({ ...WIDE, overview: { ...WIDE.overview, rows: WIDE.overview.rows.map(r => r.flow ? { ...r, flow: { ...r.flow, svg: '<image href="x"/>' } } : r) } }), false, 'a flow holds marks only too');
  const across = D.listHtml(WIDE, true);
  assert.equal(across.match(/data-series-from/g).length, 1, 'an arrow is enough for the step after its feeder');
  assert.match(across.slice(across.indexOf('data-series-from')), /from step 1/);
  assert.match(D.listHtml(WIDE).split('data-series-deck').at(-1), /from step 1/);
  assert.match(across, /each reading[\s\S]*ph-hand-tap[\s\S]*by hand/, 'a step that starts two ways shows both');
});

test('the wide form\'s columns fit the pane at the largest size, keep the parts in order, and give a pane too short the least to scroll', () => {
  runLib(window, 'lib/kits/diagram-series.js');
  const C = window.DiagramSeries.columns, parts = [486, 488, 152, 348, 88, 106].map(h => ({ h }));
  for (const [W, H] of [[2324, 900], [1584, 540], [1024, 470], [700, 500]]) {
    const a = C(parts, W, H);
    assert.equal([...a.cols].flat().join(), '0,1,2,3,4,5');
    assert.ok(a.ws.reduce((x, w) => x + w, 0) + 28 * (a.cols.length - 1) <= W, W + ' wide');
    assert.ok(a.ws.every(w => w >= 358 * .86 - 1), 'no drawing under .86 of its size');
  }
  assert.ok(C(parts, 2324, 900).high <= 901);
  // Of two columns and three on a pane too short, three scroll less.
  const short = C(parts, 1024, 470);
  assert.equal(short.cols.length, 3);
  assert.ok(short.high > 471 && short.high < C(parts, 700, 470).high);
  assert.ok(Math.min(...C(parts, 2324, 900).ws) > 358 * 1.2, 'room is used to enlarge the drawings');
});

test('on a wide pane every part of the selected step stands under its heading, with no part tabs, and a click on a step redraws it', async () => {
  const w = makeWindow({ html: '<!doctype html><html><body><div id="x"></div></body></html>' }).window;
  runLib(w, 'lib/vanilla-bundle.js', 'lib/kits/linked-swiper.js', 'lib/kits/diagram-series.js');
  Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { get: () => 1600 });
  Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', { get: () => 700 });
  w.HTMLElement.prototype.scrollIntoView = () => {};
  const root = w.document.getElementById('x'), picks = [], opened = [];
  w.swipeDeck = { open: o => { opened.push(o); return { close() {}, drop() {} }; } };
  const kit = w.DiagramSeries.attach(root, WIDE, { onPick: id => picks.push(id) }), flow = root.querySelector('[data-series-whole]');
  const cards = () => [...flow.querySelectorAll('[data-series-card]')].map(x => x.dataset.seriesCard), heads = () => [...flow.querySelectorAll('h3')].map(x => x.textContent);
  assert.deepEqual([cards(), heads()], [['record-1', 'record-see'], ['How it is made', 'You see it in']], 'in the headings\' order, not the file\'s');
  assert.doesNotMatch(flow.textContent, /You see it in.*You see it in/s, 'a title that repeats its heading is left out');
  assert.ok(root.querySelector('[data-series-panel]').hidden, 'the panel with part tabs is away');
  root.querySelector('[data-series-deck="lists"]').click();
  assert.deepEqual([cards(), picks], [['lists-1'], ['lists-1']]);
  kit.show('record-1');
  assert.ok(flow.querySelector('[data-series-card="record-1"]').classList.contains('outline-2'), 'a part an address names is outlined');
  root.querySelector('[data-series-full]').click();
  assert.equal(opened[0].start, 1, 'full screen opens at that part');
  opened[0].onClose();
  flow.querySelector('[data-series-card="record-see"] svg').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  assert.equal(opened[1].start, 0, 'a click on a part opens that part');
  const slide = w.document.createElement('div');
  opened[1].render(0, slide);
  assert.deepEqual([slide.querySelector('[data-series-card]').dataset.seriesCard, [...slide.querySelectorAll('[data-series-go]')].map(b => b.dataset.seriesGo)], ['record-see', ['1']], 'with the part after it at its side');
  kit.destroy();
  // A long title takes its room from its drawing, so both still fit the pane.
  const width = title => {
    const deck = { ...WIDE.decks[0], cards: WIDE.decks[0].cards.slice(0, 1).map(c => ({ ...c, title, h: 600 })) };
    const k = w.DiagramSeries.attach(root, { ...WIDE, decks: [deck] }), at = parseInt(root.querySelector('[data-series-whole] [style^="width:"]').style.width);
    k.destroy();
    return at;
  };
  assert.ok(width('A title of many words '.repeat(6)) < width('Short') - 20);
});

test('a tab whose diagram names a series opens on its steps over the first one\'s parts; the takeover is opened from the panel, and an address naming a lane opens the lanes', async () => {
  // The set is read once per page, so this component starts from its own copy.
  const w = makeWindow({ html: '<!doctype html><html><body></body></html>' }).window;
  runLib(w, 'lib/vanilla-bundle.js', 'lib/kits/csv.js');
  const A = await startAlpine(w, ['lib/alpineComponents/diagram-map.js']);
  const opened = [];
  w.swipeDeck = { open: o => { const h = { o, close: () => o.onClose(), drop: () => o.onClose() }; opened.push(h); o.onSlide(o.start); return h; } };
  w.__app = A.reactive({ hasToken: () => true, mapCtx: { lane: '' }, setMapCtx(s) { this.mapCtx = { ...this.mapCtx, ...s }; }, goMapItem() {} });
  const files = { ...FILES, 'series.json': JSON.stringify(SERIES), '.web-tools.json': JSON.stringify({ diagrams: [DIAGRAMS[0], { ...DIAGRAMS[1], series: 'series.json' }] }) };
  w.GH = class { async get(f) { return { text: files[f] }; } };
  w.gh = { load: async f => { if (/kits\/programs\.js|figure-lanes\.js|diagram-series\.js|linked-swiper\.js/.test(f)) runLib(w, 'lib/' + f); } };
  const host = w.document.createElement('div');
  host.innerHTML = TABS.Processes;
  w.document.body.appendChild(host);
  A.initTree(host);
  for (let i = 0; i < 12; i++) await tick(3);
  const ids = () => [...host.querySelectorAll('[data-diagram]')].map(n => n.dataset.diagram);
  const on = q => host.querySelector(q + '[aria-selected="true"]')?.dataset, row = () => on('[data-series-deck]')?.seriesDeck, part = () => { const at = w.DiagramSeries.find(SERIES, w.__app.mapCtx.lane || 'record'), name = host.querySelector('[data-ls="head"] h3').textContent; return at.deck.cards[at.i].title === name ? at.deck.cards[at.i].id : name; };
  const settle = async () => { await tick(3); await new Promise(r => setTimeout(r, 90)); await tick(3); };
  assert.deepEqual([row(), part()], ['record', 'record-1'], 'the first step is selected before any tap');
  assert.equal(w.__app.mapCtx.lane, '', 'which the address does not claim as a pick');
  assert.equal(host.querySelectorAll('[data-ls="head"] button').length, 1, 'the head holds no control but the takeover\'s');
  assert.equal(host.querySelector('[data-series-dots]').children.length, 2, 'a dot per part of the step');
  assert.match(host.querySelector('[data-ls="head"]').textContent, /Writers/, 'the selected part is named over the strip');
  host.querySelector('[data-series-deck="threads"]').click();
  await tick(3);
  assert.equal(opened.length, 0, 'a row opens no takeover');
  assert.deepEqual([row(), part(), w.__app.mapCtx.lane], ['threads', 'threads-1', 'threads-1']);
  assert.equal(host.querySelectorAll('[data-series-deck]').length, 2, 'the list stays');
  w.__app.mapCtx = { lane: 'record-1' };
  await tick(3);
  assert.deepEqual([row(), part()], ['record', 'record-1'], 'an address naming a part selects it');
  w.__app.mapCtx = { lane: 'record-see' };
  await tick(3);
  assert.equal(host.querySelector('[data-series-dots]').getAttribute('aria-label'), 'Part 2 of 2');
  host.querySelector('[data-swipe-cards]').click();
  assert.deepEqual([opened[0].o.count, opened[0].o.start, opened[0].o.title], [2, 1, 'From talk to thread'], 'the takeover opens at the part shown');
  const slide = w.document.createElement('div');
  opened[0].o.render(1, slide);
  slide.querySelector('[data-series-next]').click();
  await tick(3);
  assert.equal(opened[1].o.replace, true, 'the next step takes the deck\'s place');
  assert.equal(part(), 'threads-1', 'and the panel follows it');
  opened[1].close();
  await settle();
  assert.deepEqual([part(), w.__app.mapCtx.lane], ['threads-1', 'threads-1'], 'closing leaves the last part selected');
  w.__app.mapCtx = { lane: 'topics' };
  for (let i = 0; i < 4; i++) await tick(3);
  assert.deepEqual(ids().slice(-2), ['program-figure-stages-compact', 'program-figure-stages'], 'an address naming a lane opens the lanes');
});

// Series of a facts file: one part to a heading, sentences behind each part.
const FACTS = key => ({ read: '2026-12-25', zones: [{ key: 'made', icon: 'ph-gear-six', title: 'How it is made' }, { key: 'checked', icon: 'ph-seal-check', title: 'Who checked it' }],
  overview: { title: 'How ' + key + ' is processed', rows: [{ deck: key + '-fetch', title: 'Fetch', h: 32, svg: mark, waits: [{ label: 'to 1', icon: 'ph-arrow-u-up-left', back: true }] }] },
  decks: [{ key: key + '-fetch', title: 'Fetch', cards: ['made', 'checked'].map(zone => ({ id: key + '-fetch-' + zone, zone, icon: 'ph-dot', title: zone === 'made' ? 'How it is made' : 'Who checked it', h: 90, svg: mark, notes: [{ head: 'Checked by', text: 'No one <yet>' }] })) }] });

test('a part to each heading keeps the headings in equal columns, a loop is marked on its step, and the notes show in full screen only', () => {
  runLib(window, 'lib/kits/diagram-series.js');
  const D = window.DiagramSeries, s = FACTS('bill'), five = [500, 40, 300, 150, 90].map(h => ({ h })), zone = i => i;
  const a = D.columns(five, 2200, 900, { zone, equal: true });
  assert.deepEqual([a.cols.length, new Set(a.ws).size], [5, 1]);
  assert.ok(D.columns(five, 1000, 400, { zone, equal: true }).cols.length < 5, 'a pane too narrow for five folds them');
  assert.match(D.listHtml(s, true), /data-series-back/);
  assert.doesNotMatch(D.cardHtml(s, s.decks[0], 1), /Checked by/);
});

test('a diagram with several series picks among them, holding the heading, and an address opens the series that has its part', async () => {
  const w = makeWindow({ html: '<!doctype html><html><body></body></html>' }).window;
  runLib(w, 'lib/vanilla-bundle.js', 'lib/kits/csv.js');
  const A = await startAlpine(w, ['lib/alpineComponents/diagram-map.js']), opened = [];
  w.swipeDeck = { open: o => { opened.push(o); return { close() {}, drop() {} }; } };
  w.__app = A.reactive({ hasToken: () => true, mapCtx: { lane: '' }, setMapCtx(s) { this.mapCtx = { ...this.mapCtx, ...s }; }, goMapItem() {} });
  const series = [{ label: 'Bills', file: 'b.json' }, { label: 'Notes', file: 'n.json' }, { label: 'Lost', file: 'gone.json' }];
  const files = { ...FILES, 'b.json': JSON.stringify(FACTS('bill')), 'n.json': JSON.stringify(FACTS('note')), 'gone.json': 404, '.web-tools.json': JSON.stringify({ diagrams: [DIAGRAMS[0], { ...DIAGRAMS[1], series }] }) };
  const gh = fakeGH({ files });
  w.GH = gh.GH;
  w.GH.refFor = () => 'claude/x';
  w.gh = { load: async f => { if (/programs\.js|figure-lanes\.js|diagram-series\.js|linked-swiper\.js/.test(f)) runLib(w, 'lib/' + f); } };
  const { el: host } = await mountIn(w, TABS.Processes);
  const picked = () => host.querySelector('[role="radio"][aria-checked="true"]')?.textContent, step = () => host.querySelector('[data-series-deck][aria-selected="true"]')?.dataset.seriesDeck, part = () => host.querySelector('[data-ls="head"] h3')?.textContent;
  const shows = (process, name) => until(() => picked() === process && part() === name, process + ', ' + name);
  await shows('Bills', 'How it is made');
  assert.ok(gh.requests.length && gh.requests.every(r => /claude\/x/.test(JSON.stringify(r))), 'read at the ref the page selects for the registry');
  assert.match(host.textContent, /gone\.json did not load/, 'a series that does not load is named, and the others draw');
  w.__app.mapCtx = { lane: 'bill-fetch-checked' };
  await shows('Bills', 'Who checked it');
  host.querySelector('[data-series-among="1"]').click();
  await shows('Notes', 'Who checked it');
  assert.deepEqual([step(), w.__app.mapCtx.lane], ['note-fetch', 'note-fetch-checked']);
  assert.equal(host.querySelector('[data-series-action]'), null, 'the lanes belong to the first series');
  host.querySelector('[data-swipe-cards]').click();
  const slide = w.document.createElement('div');
  opened[0].render(1, slide);
  assert.match(slide.querySelector('[data-series-notes]').textContent, /No one <yet>/, 'notes are text');
  w.__app.mapCtx = { lane: 'bill-fetch-made' };
  await shows('Bills', 'How it is made');
});
