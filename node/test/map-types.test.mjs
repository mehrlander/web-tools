// The Types tab (lib/alpineComponents/map-types.js): what its search lists, what
// its numbers count, and what a near miss opens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, tick, mount, until, captureAlpineErrors } from './bootstrap.mjs';
import { mountMap } from './map-fixture.mjs';

const { window } = makeWindow({ url: 'https://localhost/app/?view=context&tab=types' });
const { document } = window;
const { default: Alpine } = await import('alpinejs/dist/module.esm.js');
captureAlpineErrors(Alpine);
window.Alpine = Alpine;
window.matchMedia ||= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
await mountMap(window, Alpine);
window.__app = Alpine.reactive({ mapTab: 'aims', docsTab: 'types', mapCtx: {}, _authState: 'public',
  hasToken: () => false, goMapTab() {}, goDocs() {}, setMapCtx() {} });

const doc = (repo, path, mark = '', files = 1) => {
  const parts = Array.from({ length: files }, (_, i) => ({ repo, path: i ? path + '.' + i : path, mark, note: '', headline: '', item: '' }));
  return { id: repo + ':' + path, repo, parts, path, mark, note: '', said: [], text: (repo + '/' + path).toLowerCase() };
};
const pane = document.createElement('div');
pane.dataset.pane = 'map';
document.body.append(pane);
const { el } = await mount(window, "map({ host: 'docs' })", { parent: pane });
const types = Alpine.$data(el.querySelector('[data-map-part="types"]'));
types.docTypes = {
  zones: [{ value: 'garden', label: 'Garden', gloss: 'g' }, { value: 'managed', label: 'Managed stream', gloss: 'm' }],
  kinds: [{ kind: 'policy', zone: 'garden', title: 'Policy', gloss: 'p' }, { kind: 'process', zone: 'managed', title: 'Process', gloss: 'c' }],
  types: [['rule', 'policy'], ['task', 'process'], ['errand', 'process'], ['submission', 'process']]
    .map(([type, kind]) => ({ type, kind, zone: '', title: type, gloss: '', properties: [] })),
};
types.dtRuled = new Set(['rule', 'task', 'errand']);
types.placed = { repos: ['a', 'b'],
  near: { policy: { example: 'x', near_miss: 'a dated entry (managed stream)' }, process: { example: 'y', near_miss: 'a rule kept (policy)' } },
  types: { rule: { docs: [doc('a', 'rule.md', '', 3), doc('b', 'house.md')] }, task: { docs: [doc('a', 'thumb.md', 'archived'), doc('a', 'live.md'), doc('b', 'thumb.md')] } } };
await tick();
const plain = x => JSON.parse(JSON.stringify(x));

test('a search lists the hits of every type, whatever is picked, and a pick cuts them to its own', async () => {
  assert.equal(types.dtSel, 'kind:policy');
  types.dtQ = 'thumb';
  assert.deepEqual(plain(types.dtGroups.map(g => [g.type, g.n])), [['task', 2]]);
  types.dtPick('type', 'rule');
  assert.equal(types.dtDocs.length, 0);
  types.dtQ = ''; types.dtOnly = '';
  assert.deepEqual(plain(types.dtGroups.map(g => g.type)), ['rule'], 'the earlier pick is there again');
});

test('a count is of live documents, the archived stand apart, and a type nothing sorts has none', () => {
  assert.equal(types.dtCount('task'), '2');
  assert.equal(types.dtOld('task'), 1);
  assert.equal(types.dtCount('errand'), '0', 'a rule names it and nothing matched');
  assert.equal(types.dtCount('submission'), '', 'no rule names it');
});

test('a repository cuts the list, and the header counts the files the reader pages through', () => {
  types.dtPick('type', 'rule');
  assert.deepEqual(plain(types.dtSum), { live: 2, old: 0, files: 4 });
  types.dtPick('type', 'rule', 'b');
  assert.deepEqual(plain(types.dtDocs.map(d => d.path)), ['house.md']);
  types.dtPick('kind', 'policy');
  assert.equal(types.dtRepo, '', 'the next pick starts from every repository');
});

test('a near miss leads to the zone or kind it names', () => {
  assert.deepEqual(plain(types.dtMiss), { text: 'a dated entry', title: 'Managed stream', at: ['zone', 'managed'] });
  types.dtPick('kind', 'process');
  assert.deepEqual(plain(types.dtMiss.at), ['kind', 'policy']);
});

test('the grid draws a control for every type', async () => {
  await tick();
  assert.equal(el.querySelectorAll('[data-at="document-grid"] [data-doc-type]').length, 4);
});

test('each repository wears its own mark in the grid, its glyph until the mark is read', async () => {
  let send;
  const read = new Promise(r => { send = r; });
  window.RepoMark = { of: repo => read.then(() => repo.endsWith('/c') && { mark: 'drawn ' + repo }), spec: (_, repo) => ({ mark: 'glyph ' + repo }), html: s => `<b>${s.mark}</b>` };
  const was = types.placed;
  types.placed = { ...was, repos: ['c', 'd'] };
  const marks = () => [...el.querySelectorAll('[data-at="document-grid"] b')].slice(0, 2).map(b => b.textContent);
  await until(() => marks().join() === 'glyph mehrlander/c,glyph mehrlander/d', 'the glyphs');
  send();
  await until(() => marks().join() === 'drawn mehrlander/c,glyph mehrlander/d', 'the mark of the one that has one');
  delete window.RepoMark;
  types.placed = was;
});

test('a file opens at its place among the files listed, each by its repository', () => {
  const frame = Alpine.$data(el), was = frame.openFileDeck;
  let deck;
  frame.openFileDeck = (files, at, o) => { deck = { paths: files.map(f => f.path), at, title: o.label(files[at]).title }; };
  types.dtPick('type', 'rule');
  types.dtOpen(types.dtDocs.flatMap(d => d.parts)[1]);
  frame.openFileDeck = was;
  assert.deepEqual(plain(deck), { paths: ['rule.md', 'rule.md.1', 'rule.md.2'].map(p => 'mehrlander/a@main:' + p).concat('mehrlander/b@main:house.md'), at: 1, title: 'a/rule.md.1' });
});
