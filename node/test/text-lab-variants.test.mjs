// text-lab-variants.test.mjs: the central variant browser delegates to the
// same collection reader as the FAB, stays addressable (including by the
// pre-rename ?proposal= address), shows each file a variant is proposed for,
// and never claims an apply operation.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot as root, loadKit, makeWindow } from './bootstrap.mjs';

const SRC = readFileSync(path.join(root, 'pages/text-lab.html'), 'utf8');

// Exercise the real inline Alpine model without booting the page or reaching a
// network. The module has one alpine:init registration block between these two
// stable statements; its closure takes only the objects supplied below.
const start = SRC.indexOf("document.addEventListener('alpine:init'");
const stop = SRC.indexOf("await gh.load('alpine-bundle.js')", start);
assert.ok(start >= 0 && stop > start, 'the Text Lab Alpine model is extractable');
const MODEL = SRC.slice(start, stop);

// The real reader's search and view over an index already read.
const REAL = loadKit('text-collection.js').TextCollection;
const { window: { document: dom } } = makeWindow();
const plain = value => JSON.parse(JSON.stringify(value));
const PASSAGES = {
  'from-1': 'families', 'to-1': 'bill-section families',
  'from-2': 'converting to and from', 'to-2': 'converting text to and from compressed form',
  'from-3': 'A long paragraph.', 'to-3': 'A paragraph.',
};
const INDEX = {
  passages: PASSAGES,
  variants: [
    { id: 'phrase-1', from: 'from-1', to: 'to-1', author: 'guarded editorial pass', purpose: 'qualify' },
    { id: 'audit-1', from: 'from-2', to: 'to-2', author: 'doc-audit', purpose: 'repair' },
    { id: 'grok-1', from: 'from-3', to: 'to-3', author: 'Chief of Staff (Grok)', purpose: 'half-length' },
  ],
  proposals: [
    { from: 'from-1', to: 'to-1', repo: 'mehrlander/web-tools', path: 'docs/text-tools.md', basis: 'https://github.com/mehrlander/web-tools/pull/1' },
    { from: 'from-1', to: 'to-1', repo: 'mehrlander/web-tools', path: 'docs/b.md', basis: 'javascript:alert(1)' },
  ],
  summary: {
    passages: 6,
    variants: 3,
    proposals: 2,
    by_author: { 'guarded editorial pass': 1, 'doc-audit': 1, 'Chief of Staff (Grok)': 1 },
    by_purpose: { qualify: 1, repair: 1, 'half-length': 1 },
  },
};

function harness(search = '') {
  const address = new URL(`https://example.test/pages/text-lab.html${search}`);
  const location = { href: address.href, search: address.search, hostname: address.hostname };
  const history = {
    writes: [],
    replaceState(_state, _title, value) {
      location.href = String(value);
      location.search = new URL(location.href).search;
      this.writes.push(location.href);
    },
  };
  const loads = [];
  const gh = { load: async name => { loads.push(name); } };
  const window = {};
  window.self = window;
  window.top = window;
  window.TOKEN = '';
  window.TextCollection = { ...REAL, load: async () => INDEX };
  const scrolls = [];
  const document = {
    addEventListener(_name, fn) { fn(); },
    getElementById(id) {
      if (!id.startsWith('variant-')) return null;
      return { scrollIntoView(options) { scrolls.push({ id, options }); } };
    },
    createElement: (tag) => dom.createElement(tag),
  };
  let factory = null;
  const Alpine = { data(name, fn) { assert.equal(name, 'textInstruments'); factory = fn; } };
  const params = new URLSearchParams(location.search);
  new Function('document', 'Alpine', 'window', 'params', 'location', 'history', 'gh', MODEL)(
    document, Alpine, window, params, location, history, gh);
  assert.equal(typeof factory, 'function', 'the inline model registered');
  const model = factory();
  model.$nextTick = fn => fn();
  return { model, window, location, history, loads, scrolls };
}

test('variants is visible without changing the Probes landing', () => {
  const plain = harness().model;
  assert.equal(plain.pane, 'probes');
  assert.equal([...plain.PANES].join(','), 'probes,variants,instruments,resources,runs');
  assert.equal(harness('?exemplar=fixture').model.pane, 'probes', 'the exemplars are Skill Lab\'s now: an old ?exemplar= lands on the default pane');
  const linked = harness('?variant=audit-1').model;
  assert.equal(linked.pane, 'variants', 'a variant id is the stronger pane address');
  assert.equal(linked.variantOpen, 'audit-1');
});

test('the pre-rename ?proposal= and ?pane=proposals addresses open the same row and are rewritten', () => {
  const h = harness('?use=branch&proposal=audit-1&q=converting');
  assert.equal(h.model.pane, 'variants');
  assert.equal(h.model.variantOpen, 'audit-1');
  h.model.migrateLegacyAddress();
  const url = new URL(h.location.href);
  assert.equal(url.searchParams.get('variant'), 'audit-1');
  assert.equal(url.searchParams.has('proposal'), false);
  assert.equal(url.searchParams.get('pane'), 'variants');
  assert.equal(url.searchParams.get('use'), 'branch', 'other params ride through');
  assert.equal(url.searchParams.get('q'), 'converting');
  const pane = harness('?pane=proposals');
  assert.equal(pane.model.pane, 'variants');
  pane.model.migrateLegacyAddress();
  assert.equal(new URL(pane.location.href).searchParams.get('pane'), 'variants');
  const current = harness('?variant=audit-1');
  current.model.migrateLegacyAddress();
  assert.equal(current.history.writes.length, 0, 'a current address is left alone');
});

test('the pane loads the collection reader once, and nothing else', async () => {
  const h = harness('?pane=variants');
  h.model.home = { repo: 'mehrlander/home', ref: 'main' };
  await h.model.loadVariants();
  await h.model.loadVariants();
  assert.equal(h.loads.join(','), 'kits/text-collection.js');
  assert.equal(h.model.variantState, 'done');
  assert.equal(h.model.variantTotal, 3);
});

test('search and facets are delegated, grouped by purpose, and deep links stay visible', () => {
  const h = harness('?pane=variants&q=families&author=guarded%20editorial%20pass&purpose=qualify');
  h.model.variantIndex = INDEX;
  h.model.variantState = 'done';
  assert.equal(h.model.variantRows.map(row => row.id).join(','), 'phrase-1');
  assert.equal(h.model.variantGroups().map(group => group.purpose).join(','), 'qualify');
  assert.deepEqual(h.model.variantFacet('purpose').map(row => row.key), ['half-length', 'qualify', 'repair'],
    'facets are the collection\'s own values, counted');
  h.model.variantQ = 'nothing matches';
  h.model.variantOpen = 'audit-1';
  assert.equal(h.model.variantRows[0].id, 'audit-1', 'the exact variant address wins over stale search filters');
});

test('a variant deep link scrolls its expanded row into view after loading', async () => {
  const h = harness('?variant=audit-1');
  h.model.home = { repo: 'mehrlander/home', ref: 'main' };
  await h.model.loadVariants();
  assert.deepEqual(h.scrolls, [{ id: 'variant-audit-1', options: { block: 'start' } }]);
});

test('variant state round-trips through the address', () => {
  const h = harness('?use=branch&data=home-branch');
  h.model.pane = 'variants';
  h.model.variantQ = 'families';
  h.model.variantAuthor = 'doc-audit';
  h.model.variantPurpose = 'repair';
  h.model.toggleVariant('audit-1');
  const url = new URL(h.location.href);
  assert.equal(url.searchParams.get('use'), 'branch');
  assert.equal(url.searchParams.get('data'), 'home-branch');
  assert.equal(url.searchParams.get('pane'), 'variants');
  assert.equal(url.searchParams.get('q'), 'families');
  assert.equal(url.searchParams.get('author'), 'doc-audit');
  assert.equal(url.searchParams.get('purpose'), 'repair');
  assert.equal(url.searchParams.get('variant'), 'audit-1');
  h.model.setVariantFilter('purpose', 'qualify');
  const filtered = new URL(h.location.href);
  assert.equal(filtered.searchParams.get('purpose'), 'qualify');
  assert.equal(filtered.searchParams.has('variant'), false,
    'changing the result set closes a detail that may no longer belong to it');
});

test('a facet the collection does not hold is dropped once the collection is read', async () => {
  const h = harness('?pane=variants&author=nobody&purpose=impossible');
  h.model.normalizeVariantParams();
  assert.equal(h.model.variantAuthor, 'nobody', 'before the load nothing is known to be invalid');
  h.model.home = { repo: 'mehrlander/home', ref: 'main' };
  await h.model.loadVariants();
  assert.equal(h.model.variantAuthor, '');
  assert.equal(h.model.variantPurpose, '');
  const url = new URL(h.location.href);
  assert.equal(url.searchParams.has('author'), false);
  assert.equal(url.searchParams.has('purpose'), false);
});

test('a row names its variant\'s purpose, author and length, and its buttons never offer Apply', () => {
  const { model } = harness();
  assert.deepEqual(plain(model.variantRows), [], 'expressions drawn before the collection is read find no rows');
  model.variantIndex = INDEX;
  const foot = model.variantFoot(model.variantRows[1], { deckAt: 1 });
  assert.deepEqual([...foot.querySelectorAll(':scope > span')].slice(0, 3).map(s => s.textContent), ['repair', 'doc-audit', '4 → 7 words']);
  assert.deepEqual([...foot.querySelectorAll('button')].map(b => b.getAttribute('aria-label')),
    ['Vote up', 'Vote down', 'Comment', 'Details', 'Read from here, one at a time']);
  assert.match(SRC, /x-show="pane === 'variants'"/);
  assert.match(SRC, /Search variants/);
  assert.match(SRC, /x-init="lazyPair\(\$el, p\)"/, 'each row is the pair itself, drawn as it nears the viewport');
  assert.match(SRC, /x-text="tip\.v\.purpose"/, 'the details panel-tip names the purpose');
  assert.match(SRC, /x-text="' · ' \+ tip\.v\.author"/, 'and the author');
  assert.match(SRC, /:id="'variant-' \+ p\.id"/, 'each stable variant address resolves to a DOM target');
  assert.doesNotMatch(SRC, />\s*apply\s*</i);
  assert.doesNotMatch(SRC, /lane|Provenance|Relocation|Evidence/, 'nothing the collection does not carry is drawn');
  assert.match(SRC, /const pane = this\.PANES\.includes\(name\)/,
    'async pane work keeps the pane that initiated it instead of rereading mutable state');
});

test('a variant with proposals shows a chip per target path, linking the basis', () => {
  assert.match(SRC, /data-variant-proposals/);
  const { model } = harness();
  model.variantIndex = INDEX;
  const chips = v => [...model.variantFoot(v).querySelectorAll('a')].map(a => [a.textContent, a.getAttribute('href')]);
  assert.deepEqual(chips(model.variantRows[0]), [
    ['docs/text-tools.md', 'https://github.com/mehrlander/web-tools/pull/1'],
    ['docs/b.md', ''],
  ], 'a basis that is not a web address gets no link');
  assert.deepEqual(chips(model.variantRows[1]), []);
});

test('the variants deck reads the filtered rows and keeps its place in the address', async () => {
  const h = harness('?pane=variants&purpose=repair&deck=variants&at=4');
  const opened = [], heads = [];
  h.window.swipeDeck = { open: o => { opened.push(o); return { setTitle: t => heads.push(t), setSubtitle: () => {} }; }, h: () => ({}) };
  h.model.home = { repo: 'mehrlander/home', ref: 'main' };
  await h.model.loadVariants();
  await new Promise(r => setTimeout(r, 0));
  assert.equal(opened.length, 1, 'an addressed deck reopens once the collection is read');
  assert.equal(opened[0].count, 1, 'the deck holds the filtered rows, not the collection');
  assert.equal(opened[0].start, 0, 'a slide past the end is clamped to the last one');
  assert.equal(opened[0].subtitle, 'repair', 'the header names the slide\'s purpose under its author');
  assert.notEqual(opened[0].title, 'Variants', 'and the slide\'s author, not a fixed title');
  assert.ok(h.loads.includes('kits/swipe-deck.js'));
  opened[0].onSlide(0);
  assert.deepEqual(heads, [opened[0].title], 'the header follows the reader to each slide');
  assert.equal(new URL(h.location.href).searchParams.get('deck'), 'variants');
  opened[0].onClose();
  const closed = new URL(h.location.href);
  assert.equal(closed.searchParams.has('deck'), false);
  assert.equal(closed.searchParams.has('at'), false);
  assert.equal(closed.searchParams.get('purpose'), 'repair', 'closing the deck keeps the filters');
});

test('text runs are the run folders that declare their files, newest first', async () => {
  const h = harness('?pane=runs');
  const files = [
    { repo: 'mehrlander/web-tools', path: 'CLAUDE.md', words_before: 10, words_after: 8, variants: 3 },
    { repo: 'mehrlander/home', path: 'CLAUDE.md', words_before: 20, words_after: 15, variants: 4 },
  ];
  h.model.home = {
    req: async () => [
      { type: 'dir', name: '2026-09-16-import' },
      { type: 'dir', name: '2026-09-27-behavior-trim' },
      { type: 'dir', name: '2026-09-28-second-pass' },
      { type: 'file', name: 'README.md' },
    ],
    get: async p => {
      if (p.endsWith('2026-09-27-behavior-trim/files.jsonl')) return { text: files.map(f => JSON.stringify(f)).join('\n') + '\n' };
      if (p.endsWith('2026-09-28-second-pass/files.jsonl')) return { text: JSON.stringify(files[0]) + '\n' };
      if (p.endsWith('2026-09-27-behavior-trim/README.md')) return { text: '# Behavior trim, 2026-09-27\n\nbody' };
      throw new Error('404');
    },
  };
  await h.model.loadTextRuns();
  assert.deepEqual(h.model.textRuns.map(r => r.name), ['2026-09-28-second-pass', '2026-09-27-behavior-trim'],
    'a folder without files.jsonl is a run of another kind');
  const run = h.model.textRuns[1];
  assert.equal(run.title, 'Behavior trim, 2026-09-27');
  assert.equal(run.date, '2026-09-27');
  assert.equal(run.variants, 7);
  assert.equal(run.files.length, 2);
});

test('the markup offers the deck door on the list, each group, and each text run, and a row opens it at itself', async () => {
  assert.match(SRC, /@click="openVariantDeck\(variantRows\)"/);
  assert.match(SRC, /@click="openVariantDeck\(g\.all, 0, /);
  assert.match(SRC, /@click="openRunDeck\(r\)"/);
  assert.match(SRC, /variantFoot\(p, \{ deckAt: variantPlace\(p\) \}\)/, 'a row opens the deck at itself');
  const { model } = harness();
  model.variantIndex = INDEX;
  model.variantGroups();
  assert.deepEqual(model.variantRows.map(r => model.variantPlace(r)), [0, 1, 2], 'its place is its index in the filtered list');
});

test('a run the collection\'s proposals cite is listed from them, and ?run= marks it', async () => {
  const h = harness('?run=2026-09-27-doc-simplification');
  assert.equal(h.model.pane, 'runs', '?run= implies the runs pane');
  h.model.home = {
    req: async () => [{ type: 'dir', name: '2026-09-27-doc-simplification' }, { type: 'dir', name: '2026-09-27-behavior-trim' }],
    get: async p => {
      if (p.endsWith('behavior-trim/files.jsonl')) return { text: JSON.stringify({ repo: 'mehrlander/home', path: 'CLAUDE.md', variants: 2 }) + '\n' };
      if (p.endsWith('doc-simplification/README.md')) return { text: '# Doc simplification, 2026-09-27\n' };
      throw new Error('404');
    },
  };
  const cite = (run) => ({ run, date: run.slice(0, 10), proposals: 3,
    files: [{ repo: 'mehrlander/web-tools', path: 'docs/a.md', proposals: 2 }, { repo: 'mehrlander/home', path: 'b.md', proposals: 1 }] });
  h.window.TextCollection.bases = () => new Map([
    ['run-readme', cite('2026-09-27-doc-simplification')],
    ['gone', cite('2026-09-01-not-a-folder')],
    ['pr', { run: '', date: '', proposals: 1, files: [] }],
  ]);
  await h.model.loadTextRuns();
  assert.deepEqual(h.model.textRuns.map(r => r.name), ['2026-09-27-doc-simplification', '2026-09-27-behavior-trim'],
    'a cited run is listed beside the declared ones, and a citation with no folder is not');
  const cited = h.model.textRuns[0];
  assert.equal(cited.title, 'Doc simplification, 2026-09-27');
  assert.equal(cited.unit, 'proposals');
  assert.deepEqual(cited.files.map(f => [f.path, f.variants]), [['docs/a.md', 2], ['b.md', 1]]);
  assert.match(SRC, /:id="'run-' \+ r\.name"/, 'each run row is addressable');
});

test('an explicit ?variant= wins over a legacy ?proposal= in the open row and the rewritten address', () => {
  const h = harness('?variant=audit-1&proposal=phrase-1');
  assert.equal(h.model.variantOpen, 'audit-1');
  h.model.migrateLegacyAddress();
  const u = new URL(h.location.href);
  assert.equal(u.searchParams.get('variant'), 'audit-1');
  assert.equal(u.searchParams.has('proposal'), false);
});
