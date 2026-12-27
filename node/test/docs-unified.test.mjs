// alpineComponents/docs-held.js as the Context view's Documents: every
// document the index holds is a row, as main holds it; one with a held edit
// carries a mark that opens it in Activity's Props (2026-12-24, when the held
// edits left this list); the list draws a page at a time; and a document an
// address selects opens its repo's documents.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, until } from './bootstrap.mjs';

const CALLS = [{ id: 'c1', kind: 'documentation', open: true, file: 'mehrlander/web-tools@docs/docs.forms:docs/forms/README.md',
  base: 'main', question: 'Apply?', created: '2026-11-30T09:00:00Z', edits: [{ from: 'a b', to: 'a b c' }] }];
// The crawled index: the hub's own entry adds what docs/docs.csv does not list.
const many = Object.fromEntries(Array.from({ length: 250 }, (_, i) => ['n' + String(i).padStart(3, '0') + '.md', [10, 'x']]));
const INDEX = { repos: {
  'mehrlander/web-tools': { dirs: { docs: { 'crawled-only.md': [5, 'x'] } } },
  'mehrlander/home': { dirs: { '': { 'README.md': [40, 'x'] }, notes: many } },
} };
const CSV = 'path,subject,words\ndocs/forms/README.md,"forms, the README",120\ndocs/APP.md,the app,1694\n';

const { window } = makeWindow({ html: `<!doctype html><html><body><div id="d" x-data="docsHeld(window.cfg)"></div></body></html>` });
window.TOKEN = 'tkn';
let selected = '';
window.cfg = { list: 'docs', registry: () => 'me/store', select: () => {}, selected: () => selected };
window.UserCalls = { list: async () => CALLS, href: (c) => 'page#' + c.id };
// The held edits are doc-release records (kits/doc-releases.js).
window.DocReleases = { list: async () => CALLS, href: (c) => 'page#' + c.id };
// A resolver fixture: these contributors come from indexed file evidence,
// independently of the open call and its filing session.
window.DocAuthors = { resolve: (_index, repo, path) => {
  const authors = repo === 'mehrlander/web-tools' && path === 'docs/APP.md' ? ['codex', 'gemini']
    : repo === 'mehrlander/web-tools' && path === 'docs/forms/README.md' ? ['claude'] : ['unknown'];
  return { authors, complete: !authors.includes('unknown'), tip: 'Indexed file contributors: ' + authors.join(', ') };
} };
window.GH = class {
  static FRESH = {};
  static ago = () => '1d ago';
  constructor(o) { this.repo = o.repo; }
  async get(path) {
    if (path === 'state/docs.json') return { text: JSON.stringify(INDEX) };
    if (this.repo === 'mehrlander/web-tools' && path === 'docs/docs.csv') return { text: CSV };
    throw Object.assign(new Error('no'), { status: 404 });
  }
  async req() { throw new Error('no'); }
};
window.RepoAddress = { github: { pull: (r, n) => 'pr', blob: (r, ref, p) => 'https://github.com/' + r + '/blob/' + ref + '/' + p } };
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/kits/list-facets.js', 'lib/kits/pill-drag.js',
  'lib/kits/claude-mark.js', 'lib/kits/assistant-mark.js', 'lib/kits/csv.js', 'lib/kits/call-answer.js', 'lib/alpineComponents/docs-held.js']);
const el = window.document.getElementById('d');
const data = Alpine.$data(el);
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 100 && (data.loading || !data.docRows.length); i++) await tick();

test('every indexed document is a row, the hub\'s from docs/docs.csv, a held one as main holds it', () => {
  const ids = data.rows.map((r) => r.id);
  assert.ok(!ids.includes('c1'), 'no row is drawn from a hold');
  assert.ok(ids.includes('doc:mehrlander/web-tools:docs/forms/README.md'), 'the held document is a document');
  assert.ok(ids.includes('doc:mehrlander/web-tools:docs/APP.md'), 'the hub\'s registry, quoted commas and all');
  assert.ok(ids.includes('doc:mehrlander/web-tools:docs/crawled-only.md'), 'a hub document the registry does not list');
  assert.ok(ids.includes('doc:mehrlander/home:README.md'));
  assert.equal(data.rows.find((r) => r.id === 'doc:mehrlander/web-tools:docs/APP.md').words, 1694);
  assert.ok(data.rows.every((r) => !r.held));
});

test('it opens by repo and folder, and offers no facet of the holding', () => {
  assert.equal(data.group, 'repo,folder');
  assert.deepEqual(Array.from(data.groupable), ['repo', 'program', 'author', 'folder', 'top']);
});

test('a document with a held edit carries a mark that opens it in Props', async () => {
  const mark = (id) => el.querySelector('[data-docs-row="doc:mehrlander/web-tools:' + id + '"] [data-docs-held-mark]');
  assert.notEqual(mark('docs/forms/README.md').style.display, 'none');
  assert.equal(mark('docs/APP.md').style.display, 'none');
  const opened = [];
  window.__app = { goProps: (o) => opened.push(o.item) };
  mark('docs/forms/README.md').click();
  delete window.__app;
  assert.deepEqual(opened, ['c1']);
});

test('the list draws a page at a time, rows by name and word count', async () => {
  assert.equal(data.shown.length, 254);
  // A screenful first, the rest of the page after it (growRows).
  await until(() => data.order.length >= 200, 'the page is drawn');
  assert.equal(data.order.length, 200);
  assert.equal(data.more, 54);
  const row = el.querySelector('[data-docs-row="doc:mehrlander/web-tools:docs/APP.md"]');
  assert.ok(row, 'the row is drawn');
  assert.equal(row.dataset.held, 'no');
  const size = row.querySelector('[data-docs-size]');
  assert.equal(size.getAttribute('data-title-tip'), '1,694 words on main', 'the word count in the size bar\'s tip');
  assert.match(size.textContent, /1\.7k/, 'and beside it, in a few characters');
  el.querySelector('[data-docs-more]').click();
  await tick();
  assert.equal(data.order.length, 254);
  assert.equal(data.more, 0);
});

test('a document an address selects opens its repo\'s documents and is drawn', async () => {
  data.setPick('repo', 'mehrlander/web-tools');
  data.setPick('author', 'codex');
  await tick();
  selected = 'doc:mehrlander/home:notes/n249.md';
  data.reveal();
  await tick();
  assert.equal(data.picks.repo, 'mehrlander/home', 'the pick moves to its repo');
  assert.equal(data.picks.author, '', 'a conflicting contributor pick cannot hide the addressed document');
  assert.ok(data.order.includes(selected), 'the selected row is drawn past the page');
  data.setPick('repo', '');
  data.reveal();
  assert.equal(data.picks.repo, '', 'where no pick hides it, none is set');
});

test('Author is independent of holders, counts overlapping membership once, and combines with the other filters', async () => {
  selected = '';
  data.setPick('repo', ''); data.setPick('author', '');
  await tick();
  const author = data.filterRows.find((f) => f.key === 'author');
  assert.equal(author.total, 254, 'All counts rows, not the 255 contributor memberships');
  assert.deepEqual(Array.from(author.options, (o) => [o.label, o.n]).sort(),
    [['ChatGPT', 1], ['Claude Code', 1], ['Gemini', 1], ['Unknown', 252]]);
  const doc = data.rows.find((r) => r.path === 'docs/APP.md');
  assert.equal(doc.held, false);
  assert.equal(doc.sessions.length, 0);
  const marks = el.querySelector('[data-docs-row="' + doc.id + '"] [data-docs-authors]');
  assert.equal(marks.querySelectorAll('svg').length, 2, 'a holderless document keeps both contributor marks');
  assert.match(marks.getAttribute('aria-label'), /Indexed file contributors/);
  assert.equal(marks.parentElement.querySelector('[data-docs-name]') != null, true, 'contributor marks are on the document line');
  data.setPick('author', 'codex');
  await tick();
  assert.deepEqual(Array.from(data.shown, (r) => r.id), [doc.id]);
  assert.equal(data.barMax, 1694, 'the size scale follows the author-filtered rows');
  data.setPick('author', 'gemini');
  assert.deepEqual(Array.from(data.shown, (r) => r.id), [doc.id], 'the same document belongs to each contributor');
  data.setPick('repo', 'mehrlander/home');
  assert.equal(data.shown.length, 0);
  const narrowed = data.filterRows.find((f) => f.key === 'author');
  assert.equal(narrowed.total, 251);
  assert.equal(narrowed.options.find((o) => o.value === 'gemini').n, 0, 'a picked value survives with zero matches');
  data.setPick('repo', ''); data.setPick('author', '');
  assert.ok(data.filterRows.some((f) => f.key === 'author'), 'Author stays visible with no contributor picked');
});

test('multi-contributor grouping repeats membership but the review strip visits every row only once', () => {
  data.setBy(['author']);
  data.limit = 500; // past the largest group, so every group is drawn
  const app = data.rows.find((r) => r.path === 'docs/APP.md');
  const groups = data.groups.filter((g) => g.rows.some((r) => r.id === app.id));
  assert.deepEqual(Array.from(groups, (g) => g.label), ['ChatGPT', 'Gemini']);
  assert.equal(data.order.filter((id) => id === app.id).length, 1);
  assert.equal(data.order.length, data.shown.length);
  data.setBy(['repo', 'folder']);
});

test('the documents are drawn while the held records are still being read, and only then not loading', async () => {
  const list = window.DocReleases.list;
  let land;
  data.limit = 5;   // what is drawn is not this case's, and 250 rows take jsdom seconds
  window.DocReleases.list = () => new Promise((r) => { land = () => r(CALLS); });
  data.docRows = [];
  try {
    const read = data.load(true);
    await until(() => data.docRows.length, 'the documents');
    await until(() => !data.loading, 'the spinner to go');
    land();
    await read;
    assert.equal(data.calls.length, CALLS.length);
  } finally { window.DocReleases.list = list; }
});
