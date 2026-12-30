// A Map tab opens in time for a reader on a slow phone only while it builds its
// lists for a drawing and not for a row, and draws no tab but the one opened.
// Types built its count of 6,700 documents 680 times to fill a grid, two
// seconds of work; Units drew Dimensions, Forms and Patterns out of sight.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { readerSettles, repoRoot, runLib, until } from './bootstrap.mjs';
import { committed, HUB, mapPage, REGISTRY } from './map-page.mjs';

const { window, Alpine, open } = await mapPage({ answers: { 'commits/*': { commit: { committer: { date: '2026-10-02T00:00:00Z' } } } } });   // Patterns dates its check by its commits
window.markdownHtml.load = async () => {};   // Forms draws the README's words, and marked is on the network
window.FabParts = { sidebar: [], floorViews: [], floorTools: [] };   // Structure waits three seconds for fab.js

// Every getter of the Map's parts, watched: `built` counts, for one that gives a
// list or a table of 20 or more, or a tree, how often it gave a new one.
const built = new Map(), register = Alpine.data;
const many = (v) => v instanceof Map ? v.size >= 20 : Array.isArray(v) ? v.length >= 20 : !!v && typeof v === 'object' && !v.nodeType && (Object.keys(v).length >= 20 || Array.isArray(v.children));
Alpine.data = (name, make) => register(name, function (...a) {
  const own = make.apply(this, a);
  for (const [k, d] of Object.entries(Object.getOwnPropertyDescriptors(own))) if (d.get) {
    const seen = new WeakSet();
    Object.defineProperty(own, k, { ...d, get() {
      const v = d.get.call(this);
      if (many(v) && !seen.has(v)) { seen.add(v); built.set(k, (built.get(k) || 0) + 1); }
      return v;
    } });
  }
  return own;
});
for (const f of readdirSync(path.join(repoRoot, 'lib/alpineComponents')).filter((f) => /^map-/.test(f))) runLib(window, 'lib/alpineComponents/' + f);
Alpine.data = register;

const UI = committed(...['dimensions', 'codes', 'units', 'coded', 'parts', 'instances'].map((n) => 'data/ui-units/' + n + '.csv'));
const FILES = { ...UI, ...committed('docs/tests.csv', 'docs/tests-authored.csv', 'data/checks-reading/explanations.csv', 'docs/harness.csv', 'docs/commit-rules.csv',
  'docs/hook-events.csv', 'skills/hooks/hooks.json', 'data/csv-census.csv', 'docs/docs.csv', 'pages/pages.csv', 'docs/tools.csv', 'docs/kits.csv', 'docs/components.csv',
  'docs/figures.csv', 'docs/app-routes.csv', 'docs/fab-signals.csv', 'skills/peeves/peeves.csv', 'lists/peeves.json', 'skills/manifest.csv', 'docs/upstream-skills.csv',
  'archive/skills/archive.csv', 'skills/default/SKILL.md', 'docs/document-classes.csv', 'docs/document-families.csv', 'docs/icon-families.csv', 'docs/machines.csv', 'docs/forms/README.md', 'docs/subjects.csv') };
// Two documents of every class, in two repositories, one of each archived.
const TREE = { repos: ['one', 'two'], classes: Object.fromEntries(FILES['mehrlander/web-tools:docs/document-classes.csv'].split('\n').slice(1).filter(Boolean).map((l) => l.split(',')[0])
  .map((t) => [t, { docs: [[0, [['a/' + t + '.md', '', '', '', t + ' said']]], [1, [['b/' + t + '.md', 'archived', '', '', '']]]] }])) };
// A scan of the public repository: 300 files in 30 folders, 200 addresses at 40 domains.
const MARKS = [{ key: 'email', label: 'Emails' }, { key: 'repo', label: 'Repositories' }], day = new Date().toISOString();
const WATCH = { [REGISTRY + ':data/design/triggers.csv']: 'id,machine,path,starts,response,worst\n' + Array.from({ length: 30 }, (_, i) => `t${i},lenovo,Path ${i},A tick,,\n`).join(''),
  [REGISTRY + ':state/watch.json']: { built: day, sources: {}, marks: MARKS,
    public: { repo: HUB, files: Array.from({ length: 300 }, (_, i) => ({ path: `f${i % 30}/n${i}.md`, folder: 'f' + i % 30, date: day, marks: { email: { n: 1, hits: [[1, 'me@example.com']] } } })) },
    names: { 'web-tools': Array.from({ length: 200 }, (_, i) => ({ path: `f${i % 30}/n${i}.md`, line: i, text: `p${i}@d${i % 40}.example`, domain: `d${i % 40}.example` })) } } };
const SIGNED_IN = new Set(['classes', 'watch', 'public', 'names']);
const PRIVATE = { ...WATCH, [REGISTRY + ':data/documents/tree.json']: TREE, [REGISTRY + ':data/documents/paths.csv']: 'class,path\n' };
const item = (m) => m.el.querySelector('[data-map-part] [data-part="item"], [data-map-part] [data-row]');

test('no tab builds a long list for each of its rows', async () => {
  const over = [];
  for (const [tab, host, ready] of [['tests'], ['harness'], ['events'], ['data'], ['structure'], ['units'], ['dimensions'], ['patterns'], ['forms'], ['kits'], ['components'], ['peeves'],
    ['skills', 'docs'], ['classes', 'docs', '[data-doc-class]'], ['watch'], ['public'], ['names'], ['icons']]) {
    built.clear();
    const m = await open(tab, { host: host || '', files: { ...FILES, ...PRIVATE }, token: SIGNED_IN.has(tab) });
    await until(() => ready ? m.el.querySelector(ready) : item(m), tab + ' to draw a row');
    await readerSettles(m.el, { quiet: 60 });
    for (const [k, n] of built) if (n > 40) over.push(`${tab}: ${k} was built ${n} times`);
    m.done();
  }
  assert.deepEqual(over, [], 'keep it with memo() (lib/kits/map-ui.js), or ask it once before the rows');
});

test('Classes counts its documents once a search, for the grid and the list alike', async () => {
  const m = await open('classes', { files: { ...FILES, ...PRIVATE }, token: true });
  try {
    const cells = () => [...m.el.querySelectorAll('[aria-label*=" in one: "]')].map((b) => b.textContent);
    await until(() => cells().length > 20 && cells().every((t) => t === '1'), 'the grid');
    const own = Alpine.raw(m.part.$root._x_dataStack[0]), was = own.dtCounted;
    let calls = 0;
    own.dtCounted = function () { calls++; return was.call(this); };
    m.part.dtQ = 'memory said';
    await until(() => cells().filter((t) => t === '1').length < 3, 'the search');
    assert.equal(calls, 1);
    m.part.dtQ = '';
    await until(() => cells().every((t) => t === '1'), 'every count back');
  } finally { m.done(); }
});

test('a tab draws its own list, and the others of its file when they are opened', async () => {
  const has = (m, sel) => !!m.el.querySelector(sel);
  const go = async (m, tab, sel) => { window.__app.mapTab = tab; await until(() => has(m, sel), tab); };
  const CASES = {
    units: { units: '[data-pat-card]', dimensions: '[data-at^="dim-"][aria-pressed]', patterns: '[data-pat-page]', forms: '[data-form-list] [data-row]' },
    harness: { harness: '[data-map-item]', events: '[data-event-kind]' },
    structure: { structure: '[data-structure="wide"]', overview: '[data-map-row]', diagrams: '[data-diagram-group]' },
  };
  for (const [first, marks] of Object.entries(CASES)) for (const start of [first, Object.keys(marks).at(-1)]) {
    const m = await open(start, { host: '', files: FILES });
    try {
      await until(() => has(m, marks[start]), start);
      await readerSettles(m.el, { quiet: 60 });
      for (const [tab, sel] of Object.entries(marks)) if (tab !== start) assert.equal(has(m, sel), false, `${start} opened, and ${tab} is drawn`);
      for (const [tab, sel] of Object.entries(marks)) if (tab !== start) await go(m, tab, sel);
      assert.ok(has(m, marks[start]), start + ' stays as it was');
    } finally { m.done(); }
  }
});

test('Tables draws its list once its three reads are in, and then only for a new question', async () => {
  let answer;
  const census = FILES['mehrlander/web-tools:data/csv-census.csv'];
  const m = await open('data', { host: '', files: { ...FILES, 'mehrlander/web-tools:data/csv-census.csv': () => new Promise((r) => { answer = () => r(census); }) } });
  try {
    const rows = () => m.el.querySelectorAll('[data-table]').length;
    await until(() => m.part.propsReg && answer, 'the registries');
    await readerSettles(m.el, { quiet: 60 });
    assert.equal(rows(), 0, 'the registries alone would be drawn over again');
    answer();
    await until(rows, 'the tables');
    const all = rows();
    m.part.dataQ = 'commit-rules';
    await until(() => rows() && rows() < all, 'the search');
    m.part.dataQ = '';
    await until(() => rows() === all, 'every table back');
    assert.equal(m.el.querySelector('[data-at="registry-figure"]'), null);
    m.el.querySelector('[data-at="registry-figure-toggle"]').click();
    await until(() => m.el.querySelector('[data-at="registry-figure"] [data-reg-part]'), 'the figure, once it is opened');
  } finally { m.done(); }
});

test('Structure makes its tree and detail once a change, and the detail follows a pick', async () => {
  const m = await open('structure', { host: '', files: FILES });
  try {
    await until(() => m.part.structureTree && m.part.structureReg && m.part.componentsReg && m.part.patReg, 'the chart');
    await readerSettles(m.el, { quiet: 60 });
    const own = Alpine.raw(m.part.$root._x_dataStack[0]), was = own.structureEvery;
    let calls = 0;
    own.structureEvery = function () { calls++; return was.call(this); };
    built.clear();
    window.__app.mapCtx = { ...window.__app.mapCtx, node: 'view:none' };
    await readerSettles(m.el, { quiet: 60 });
    assert.equal(m.part.structureDetail, null, 'no box of that name');
    window.__app.mapCtx = { ...window.__app.mapCtx, node: 'map' };
    await until(() => m.part.structureDetail?.title === 'Map', 'the detail');
    calls += built.get('structureTree') || 0;
    assert.ok(calls <= 2, `${calls} trees for two picks`);
    assert.match(m.el.querySelector('[data-at="structure-detail"]').textContent, /Map/);
  } finally { m.done(); }
});

test('a test file\'s row reads the file from its name, and its count opens one panel', async () => {
  const m = await open('tests', { host: '', files: FILES });
  try {
    const row = () => m.el.querySelector('[data-test-row="node/test/map-draws-once.test.mjs"]');
    const lit = () => [...m.el.querySelectorAll('[data-test-count][aria-expanded="true"]')].map((b) => b.dataset.testCount);
    await until(row, 'the rows');
    assert.match(row().textContent, /map-draws-once/);
    row().querySelector('[data-test-count] span').click();
    await until(() => m.frame.testTip || m.part.testTip, 'the panel');
    await until(() => lit().length, 'its count to say so');
    assert.deepEqual(lit(), ['node/test/map-draws-once.test.mjs']);
    assert.match(m.el.querySelector('[data-test-tip-panel]').textContent, /Dimensions marks the picked code/);
    row().querySelector('[data-test-count]').click();
    await until(() => !lit().length, 'a second press to close it');
    let read = null;
    Alpine.raw(m.part.$root._x_dataStack[0]).openTestDeck = (t) => { read = t.path; };
    row().querySelector('[data-part="title"]').click();
    assert.equal(read, 'node/test/map-draws-once.test.mjs');
    row().querySelector('[data-part="summary"]').click();
    assert.equal(m.part.testTip, null, 'the rest of a row does nothing');
    const all = m.el.querySelectorAll('[data-test-row]').length;
    m.part.toggleDim('kind', 'gate');
    await until(() => m.el.querySelectorAll('[data-test-row]').length < all, 'the filter');
    assert.ok([...m.el.querySelectorAll('[data-test-row] .badge')].every((b) => /gate|smoke/.test(b.textContent)));
  } finally { m.done(); }
});

test('a tab opened by a link is scrolled into view once its strip is shown, however soon it was drawn', async () => {
  const m = await open('peeves', { host: '', files: FILES });
  let shown = null, over = 0;
  const had = window.ResizeObserver;
  try {
    const strip = m.el.querySelector('[data-slot="frame:tabs"]'), tab = await until(() => strip.querySelector('[aria-selected="true"]'), 'the open tab');
    const place = (el, box) => { el.getBoundingClientRect = () => ({ left: 0, right: 0, width: 0, ...box }); };
    window.ResizeObserver = class { constructor(tell) { this.tell = tell; } observe() { shown = () => this.tell([], this); } disconnect() { over++; } };
    strip.scrollLeft = 0; place(strip); place(tab);
    m.frame.revealTab(tab);
    assert.equal(strip.scrollLeft, 0, 'nothing has a place while the view is hidden');
    place(strip, { right: 300, width: 300 }); place(tab, { left: 400, right: 480, width: 80 });
    shown();
    assert.equal(strip.scrollLeft, 188);
    assert.equal(over, 1, 'and it is not asked again');
  } finally { window.ResizeObserver = had; m.done(); }
});
