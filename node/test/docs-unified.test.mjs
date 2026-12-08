// alpineComponents/docs-held.js as the Docs view's one list (2026-12-06):
// every document the index holds is a row, a held one drawn from its call
// and the rest by name; Held is a filter picked by default while anything is
// held; the list draws a page at a time; and a document an address selects
// opens its repo's documents.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine } from './bootstrap.mjs';

const CALLS = [{ id: 'c1', kind: 'documentation', open: true, file: 'mehrlander/web-tools@docs/docs.forms:docs/forms/README.md',
  base: 'main', question: 'Apply?', created: '2026-11-30T09:00:00Z', edits: [{ from: 'a b', to: 'a b c' }] }];
// The crawled index: the hub's own entry is set aside for docs/docs.csv.
const many = Object.fromEntries(Array.from({ length: 250 }, (_, i) => ['n' + String(i).padStart(3, '0') + '.md', [10, 'x']]));
const INDEX = { repos: {
  'mehrlander/web-tools': { dirs: { docs: { 'crawled-only.md': [5, 'x'] } } },
  'mehrlander/home': { dirs: { '': { 'README.md': [40, 'x'] }, notes: many } },
} };
const CSV = 'path,subject,words\ndocs/forms/README.md,"forms, the README",120\ndocs/APP.md,the app,1694\n';

const { window } = makeWindow({ html: `<!doctype html><html><body><div id="d" x-data="docsHeld(window.cfg)"></div></body></html>` });
window.TOKEN = 'tkn';
let selected = '';
window.cfg = { activity: () => ({}), registry: () => 'me/store', selected: () => selected };
window.UserCalls = { list: async () => CALLS, href: (c) => 'page#' + c.id };
window.GH = class {
  static FRESH = {};
  constructor(o) { this.repo = o.repo; }
  async get(path) {
    if (path === 'state/docs.json') return { text: JSON.stringify(INDEX) };
    if (this.repo === 'mehrlander/web-tools' && path === 'docs/docs.csv') return { text: CSV };
    throw Object.assign(new Error('no'), { status: 404 });
  }
  async req() { throw new Error('no'); }
};
window.RepoAddress = { github: { pull: (r, n) => 'pr', blob: (r, ref, p) => 'https://github.com/' + r + '/blob/' + ref + '/' + p } };
const Alpine = await startAlpine(window, ['lib/alpine-bundle.js', 'lib/kits/list-facets.js', 'lib/kits/pill-drag.js', 'lib/alpineComponents/docs-held.js']);
const el = window.document.getElementById('d');
const data = Alpine.$data(el);
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 100 && (data.loading || !data.docRows.length); i++) await tick();

test('every indexed document is a row, the hub\'s from docs/docs.csv, a held one once', () => {
  const ids = data.rows.map((r) => r.id);
  assert.ok(ids.includes('c1'), 'the held document is its call');
  assert.ok(!ids.includes('doc:mehrlander/web-tools:docs/forms/README.md'), 'and not a second, unheld row');
  assert.ok(ids.includes('doc:mehrlander/web-tools:docs/APP.md'), 'the hub\'s registry, quoted commas and all');
  assert.ok(!ids.includes('doc:mehrlander/web-tools:docs/crawled-only.md'), 'the crawl does not speak for the hub');
  assert.ok(ids.includes('doc:mehrlander/home:README.md'));
  assert.equal(data.rows.find((r) => r.id === 'doc:mehrlander/web-tools:docs/APP.md').words, 1694);
});

test('Held is picked by default, so the list opens as Held did', async () => {
  assert.equal(data.picks.held, 'held');
  assert.deepEqual(Array.from(data.shown, (r) => r.id), ['c1']);
  const held = Array.from(data.filterRows).find((f) => f.key === 'held');
  assert.deepEqual(Array.from(held.options, (o) => o.label + ' ' + o.n), ['Held 1', 'Not held 252']);
});

test('All shows every document a page at a time, unheld rows by name and word count', async () => {
  data.setPick('held', '');
  await tick();
  assert.equal(data.shown.length, 253);
  assert.equal(data.visible.length, 200);
  assert.equal(data.more, 53);
  const row = el.querySelector('[data-docs-row="doc:mehrlander/web-tools:docs/APP.md"]');
  assert.ok(row, 'an unheld row is drawn');
  assert.equal(row.dataset.held, 'no');
  const size = row.querySelector('[data-docs-size]');
  assert.equal(size.getAttribute('data-title-tip'), '1,694 words on main', 'the word count in the size bar\'s tip');
  assert.match(size.textContent, /1\.7k/, 'and beside it, in a few characters');
  el.querySelector('[data-docs-more]').click();
  await tick();
  assert.equal(data.visible.length, 253);
  assert.equal(data.more, 0);
});

test('a document an address selects opens its repo\'s documents and is drawn', async () => {
  data.setPick('held', 'held');
  await tick();
  selected = 'doc:mehrlander/home:notes/n249.md';
  data.reveal();
  await tick();
  assert.equal(data.picks.held, '');
  assert.equal(data.picks.repo, 'mehrlander/home');
  assert.ok(data.visible.some((r) => r.id === selected), 'the selected row is drawn past the page');
});
