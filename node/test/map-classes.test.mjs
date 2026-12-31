// The Classes tab (lib/alpineComponents/map-classes.js): what its search lists, what
// its numbers count, and what a near miss opens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, tick, mount, until, captureAlpineErrors } from './bootstrap.mjs';
import { mountMap } from './map-fixture.mjs';

const { window } = makeWindow({ url: 'https://localhost/app/?view=context&tab=classes' });
const { document } = window;
const { default: Alpine } = await import('alpinejs/dist/module.esm.js');
captureAlpineErrors(Alpine);
window.Alpine = Alpine;
window.matchMedia ||= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
await mountMap(window, Alpine);
window.__app = Alpine.reactive({ mapTab: 'aims', docsTab: 'classes', mapCtx: {}, _authState: 'public',
  hasToken: () => false, goMapTab() {}, goDocs() {}, setMapCtx() {} });

const doc = (repo, path, mark = '', files = 1) => {
  const parts = Array.from({ length: files }, (_, i) => ({ repo, path: i ? path + '.' + i : path, mark, note: '', headline: '', item: '' }));
  return { id: repo + ':' + path, repo, parts, path, mark, note: '', said: [], text: (repo + '/' + path).toLowerCase() };
};
const pane = document.createElement('div');
pane.dataset.pane = 'map';
document.body.append(pane);
const { el } = await mount(window, "map({ host: 'docs' })", { parent: pane });
const classes = Alpine.$data(el.querySelector('[data-map-part="classes"]'));
classes.docClasses = {
  zones: [{ value: 'garden', label: 'Garden', gloss: 'g' }, { value: 'managed', label: 'Managed stream', gloss: 'm' }],
  families: [{ family: 'policy', zone: 'garden', title: 'Policy', gloss: 'p' }, { family: 'process', zone: 'managed', title: 'Process', gloss: 'c' }],
  classes: [['rule', 'policy'], ['task', 'process'], ['errand', 'process'], ['submission', 'process']]
    .map(([id, family]) => ({ class: id, family, zone: '', title: id, gloss: '', properties: [], sections: [] })),
};
classes.dtRuled = new Set(['rule', 'task', 'errand']);
classes.placed = { repos: ['a', 'b'],
  near: { policy: { example: 'x', near_miss: 'a dated entry (managed stream)' }, process: { example: 'y', near_miss: 'a rule kept (policy)' } },
  classes: { rule: { docs: [doc('a', 'rule.md', '', 3), doc('b', 'house.md')] }, task: { docs: [doc('a', 'thumb.md', 'archived'), doc('a', 'live.md'), doc('b', 'thumb.md')] } } };
await tick();
const plain = x => JSON.parse(JSON.stringify(x));

test('a search lists the hits of every class, whatever is picked, and a pick cuts them to its own', async () => {
  assert.equal(classes.dtSel, 'family:policy');
  classes.dtQ = 'thumb';
  assert.deepEqual(plain(classes.dtGroups.map(g => [g.class, g.n])), [['task', 2]]);
  classes.dtPick('class', 'rule');
  assert.equal(classes.dtDocs.length, 0);
  classes.dtQ = ''; classes.dtOnly = '';
  assert.deepEqual(plain(classes.dtGroups.map(g => g.class)), ['rule'], 'the earlier pick is there again');
});

test('a count is of live documents, the archived stand apart, and a class nothing sorts has none', () => {
  assert.equal(classes.dtCount('task'), '2');
  assert.equal(classes.dtOld('task'), 1);
  assert.equal(classes.dtCount('errand'), '0', 'a rule names it and nothing matched');
  assert.equal(classes.dtCount('submission'), '', 'no rule names it');
});

test('a repository cuts the list, and the header counts the files the reader pages through', () => {
  classes.dtPick('class', 'rule');
  assert.deepEqual(plain(classes.dtSum), { live: 2, old: 0, files: 4 });
  classes.dtPick('class', 'rule', 'b');
  assert.deepEqual(plain(classes.dtDocs.map(d => d.path)), ['house.md']);
  classes.dtPick('family', 'policy');
  assert.equal(classes.dtRepo, '', 'the next pick starts from every repository');
});

test('a near miss leads to the zone or family it names', () => {
  assert.deepEqual(plain(classes.dtMiss), { text: 'a dated entry', title: 'Managed stream', at: ['zone', 'managed'] });
  classes.dtPick('family', 'process');
  assert.deepEqual(plain(classes.dtMiss.at), ['family', 'policy']);
});

test('the grid draws a control for every class', async () => {
  await tick();
  assert.equal(el.querySelectorAll('[data-at="document-grid"] [data-doc-class]').length, 4);
});

test('each repository wears its own mark in the grid, its glyph until the mark is read', async () => {
  let send;
  const read = new Promise(r => { send = r; });
  window.RepoMark = { of: repo => read.then(() => repo.endsWith('/c') && { mark: 'drawn ' + repo }), spec: (_, repo) => ({ mark: 'glyph ' + repo }), html: s => `<b>${s.mark}</b>` };
  const was = classes.placed;
  classes.placed = { ...was, repos: ['c', 'd'] };
  const marks = () => [...el.querySelectorAll('[data-at="document-grid"] b')].slice(0, 2).map(b => b.textContent);
  await until(() => marks().join() === 'glyph mehrlander/c,glyph mehrlander/d', 'the glyphs');
  send();
  await until(() => marks().join() === 'drawn mehrlander/c,glyph mehrlander/d', 'the mark of the one that has one');
  delete window.RepoMark;
  classes.placed = was;
});

test('a file opens at its place among the files listed, each by its repository', () => {
  const frame = Alpine.$data(el), was = frame.openFileDeck;
  let deck;
  frame.openFileDeck = (files, at, o) => { deck = { paths: files.map(f => f.path), at, title: o.label(files[at]).title }; };
  classes.dtPick('class', 'rule');
  classes.dtOpen(classes.dtDocs.flatMap(d => d.parts)[1]);
  frame.openFileDeck = was;
  assert.deepEqual(plain(deck), { paths: ['rule.md', 'rule.md.1', 'rule.md.2'].map(p => 'mehrlander/a@main:' + p).concat('mehrlander/b@main:house.md'), at: 1, title: 'a/rule.md.1' });
});
