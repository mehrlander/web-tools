// text-lab-variants.test.mjs: the central variant browser delegates to the
// same collection reader as the FAB, stays addressable (including by the
// pre-rename ?proposal= address), shows each file a variant is proposed for,
// and never claims an apply operation.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot as root, loadKit, makeWindow, RealGH } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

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
  window.GH = RealGH;
  const notes = [];
  window.__note = (e, about) => notes.push({ ...about, message: e.message });
  window.TextCollection = { ...REAL, load: async () => INDEX };
  const scrolls = [];
  const document = {
    addEventListener(_name, fn) { fn(); },
    getElementById(id) {
      if (!id.startsWith('variant-')) return null;
      return { scrollIntoView(options) { scrolls.push({ id, options }); } };
    },
    createElement: (tag) => dom.createElement(tag),
    querySelectorAll: (sel) => dom.querySelectorAll(sel),
    querySelector: () => null,
  };
  let factory = null;
  const Alpine = { data(name, fn) { assert.equal(name, 'textInstruments'); factory = fn; } };
  const params = new URLSearchParams(location.search);
  new Function('document', 'Alpine', 'window', 'params', 'location', 'history', 'gh', MODEL)(
    document, Alpine, window, params, location, history, gh);
  assert.equal(typeof factory, 'function', 'the inline model registered');
  const model = factory();
  model.$nextTick = fn => fn();
  model.$watch = () => {};
  return { model, window, location, history, loads, scrolls, notes, gh };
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
  h.model.variantOpen = 'audit-1';
  h.model.syncVariantAddress();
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

test('closing the deck on another variant returns the list to it', async () => {
  const h = harness('?pane=variants');
  let deck = null, top = null;
  h.window.scrollTo = (...at) => { top = at; };
  h.window.swipeDeck = { open: o => { deck = o; return { setTitle() {}, setSubtitle() {} }; }, h: () => ({}) };
  h.model.home = { repo: 'mehrlander/home', ref: 'main' };
  await h.model.loadVariants();
  const rows = h.model.variantRows;
  await h.model.openVariantDeck(rows, 0);
  deck.onSlide(0);
  deck.onClose();
  assert.equal(h.model.variantOpen, '', 'closing where it opened leaves the list alone');
  await h.model.openVariantDeck(rows, 0);
  deck.onSlide(2);
  deck.onClose();
  assert.equal(h.model.variantOpen, rows[2].id);
  assert.equal(h.scrolls.at(-1).id, `variant-${rows[2].id}`);
  assert.deepEqual(top, [0, 0], 'only the list scrolls, not the page with its heading');
  assert.equal(new URL(h.location.href).searchParams.get('variant'), rows[2].id);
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
      throw Object.assign(new Error('404'), { status: 404 });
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
      throw Object.assign(new Error('404'), { status: 404 });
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

// ── A reader's own words and votes ──────────────────────────────────────────
// The real client over a map of files, with the reader signed in.
const REVIEWS = 'projects/text/reviews.jsonl';
const review = (row) => JSON.stringify({ from: 'from-2', to: 'to-2', at: '2026-01-02T03:04:05Z', ...row }) + '\n';
function signedIn(files, answers = { '/user': { login: 'me' } }) {
  const h = harness('?pane=variants'), g = fakeGH({ files, answers });
  h.window.GH = g.GH;
  h.model.home = new g.GH({ token: 'made-up', repo: 'mehrlander/home', ref: 'main' });
  h.model.variantIndex = { ...INDEX, reviews: (files[REVIEWS] || '').split('\n').filter(Boolean).map((l) => JSON.parse(l)) };
  h.model.variantState = 'done';
  return { ...h, g, v: h.model.variantRows.find((r) => r.id === 'audit-1') };
}
const lines = (g) => g.files[REVIEWS].split('\n').filter(Boolean).map((l) => JSON.parse(l));

test('a vote keeps a line somebody else added while it was being saved', async () => {
  const other = review({ by: 'someone', note: 'a careful comment' });
  const files = { [REVIEWS]: review({ by: 'old', vote: 'up' }) };
  const { model, g, v } = signedIn(files);
  const req = g.GH.prototype.req;
  let landed = false;
  model.home.req = function (path, o) {
    if (o?.method === 'PUT' && !landed) { landed = true; g.files[REVIEWS] += other; }
    return req.call(this, path, o);
  };
  assert.equal(await model.review(v, { vote: 'up' }), true, model.reviewError);
  assert.deepEqual(lines(g).map((r) => [r.by, r.vote ?? r.note]), [['old', 'up'], ['someone', 'a careful comment'], ['me', 'up']]);
});

test('a first tap that finds the reader\'s own earlier vote leaves it standing, and a second takes it back', async () => {
  const { model, g, v } = signedIn({ [REVIEWS]: review({ by: 'me', vote: 'up' }) });
  await model.review(v, { vote: 'up' });
  assert.equal(model.reviewsOf(v).voteOf('me'), 'up', 'the page had not lit the thumb');
  assert.equal(g.writes.length, 0);
  await model.review(v, { vote: 'up' });
  assert.equal(lines(g).at(-1).vote, '');
});

test('a vote that cannot be cast says why, and a page with no token says that', async () => {
  const { model, v, notes } = signedIn({}, { '/user': 0 });
  await model.review(v, { vote: 'up' });
  assert.equal(model.reviewError, 'Not saved: GitHub did not answer');
  assert.equal(notes.at(-1).why, 'A review is not saved');
  const out = signedIn({});
  Object.defineProperty(out.model.home, 'headers', { get: () => ({}) });
  await out.model.review(out.v, { vote: 'up' });
  assert.match(out.model.reviewError, /needs a GitHub token/);
});

test('a comment being typed outlives its box, and goes once it is saved', async () => {
  const { model, g, v, window } = signedIn({ [REVIEWS]: '' });
  window.PanelTip = {};
  model.tipAt = () => ({});
  const button = { getBoundingClientRect: () => ({}) }, other = model.variantRows.find((r) => r.id !== v.id);
  model.$refs = {};
  await model.openTip('note', v, button);
  model.noteDraft = 'three sentences';
  model.closeTip();
  await model.openTip('note', other, button);
  assert.equal(model.noteDraft, '', 'another variant has its own');
  await model.openTip('note', v, button);
  assert.equal(model.noteDraft, 'three sentences');
  g.answers['PUT contents/**'] = 500;
  await model.saveNote(v);
  assert.equal(model.noteDraft, 'three sentences', 'a refused save keeps it');
  assert.match(model.noteError, /^Not saved/);
  await model.openTip('note', other, button);
  assert.equal(model.noteError, '', 'another variant\'s box does not show the failure');
  await model.openTip('note', v, button);
  delete g.answers['PUT contents/**'];
  await model.saveNote(v);
  assert.equal(model.noteDraft, '');
  assert.equal(lines(g)[0].note, 'three sentences');
});

// ── A read that fails ───────────────────────────────────────────────────────
const RUNS = 'projects/text/runs/runs.csv', PROBES = 'projects/text/probes/probes.csv';
const runsCsv = 'run,date,title,kind,method,thread,residue,deck,summary\nruns/2026-01-02-a,2026-01-02,Run A,study,script,t,files,files,s\n';
function reading(files, search = '') {
  const h = harness(search), g = fakeGH({ files, answers: { '/user': { login: 'me' } } });
  h.window.GH = g.GH;
  h.window.Csv = loadKit('csv.js').Csv;
  h.model.home = new g.GH({ token: 'made-up', repo: 'mehrlander/home', ref: 'main' });
  h.model.mountDetail = () => {};
  return { ...h, g };
}
const failed = 'GitHub had a fault of its own (500)';

test('a run list that cannot be read is said, and read again when asked', async () => {
  const { model, g, notes } = reading({ [RUNS]: 500 });
  await model.showPane('runs');
  assert.equal(model.errors.runs.says, 'The runs could not be read: ' + failed);
  assert.equal(model.runsAbsent, false, 'the listing of a ref with no registry stays away');
  assert.equal(notes.at(-1).why, 'The runs could not be read');
  g.files[RUNS] = runsCsv;
  await model.errors.runs.again();
  assert.equal(model.errors.runs, null);
  assert.deepEqual(model.runRows.map((r) => r.name), ['2026-01-02-a']);
});

test('the older probes file stands in only where there is no newer one', async () => {
  const old = { [PROBES.replace('.csv', '.json')]: { probes: [{ id: 'p1', date: '2026-01-02', concepts: [] }] } };
  const refused = reading({ ...old, [PROBES]: 500 });
  await refused.model.showPane('probes');
  assert.equal(refused.model.errors.probes.says, 'The probes could not be read: ' + failed);
  assert.equal(refused.model.probes.length, 0);
  const absent = reading(old);
  await absent.model.showPane('probes');
  assert.deepEqual(absent.model.probes.map((p) => p.id), ['p1']);
});

test('one tab\'s failure is its own, and goes when the tab is read', async () => {
  const at = 'projects/text/resources.csv';
  const { model, g } = reading({ [at]: 500, [PROBES]: 'probe,date\np1,2026-01-02\n' });
  await model.showPane('resources');
  assert.match(model.errors.resources.says, /could not be read/);
  await model.showPane('probes');
  assert.equal(model.errors.probes, null);
  g.files[at] = 'id,state\na,held\n';
  await model.showPane('resources');
  assert.equal(model.errors.resources, null);
  assert.equal(model.resources.length, 1);
});

test('a run whose documents did not read says so, and a second tap reads them', async () => {
  const at = 'projects/text/runs/2026-01-02-a/files.jsonl';
  const { model, g } = reading({ [RUNS]: runsCsv, [at]: 500 });
  const opened = [];
  model.openRunDeck = async (deck) => { opened.push(deck.name); };
  await model.loadRunRows();
  await model.openDeckFor(model.runRows[0]);
  assert.equal(model.errors.runs.says, 'The documents of "Run A" could not be read: ' + failed);
  g.files[at] = JSON.stringify({ repo: 'mehrlander/home', path: 'a.md', variants: 1 }) + '\n';
  await model.errors.runs.again();
  assert.deepEqual(opened, ['2026-01-02-a']);
  assert.equal(model.errors.runs, null);
});

test('an address that names no variant here keeps the name and says so', async () => {
  const h = harness('?variant=0123');
  h.model.home = { repo: 'mehrlander/home', ref: 'main' };
  await h.model.loadVariants();
  assert.equal(h.model.missedHere, 'There is no variant 0123 here.');
  assert.equal(new URL(h.location.href).searchParams.get('variant'), '0123');
  h.model.setVariantFilter('author', 'doc-audit');
  assert.equal(h.model.missedHere, '');
});

test('one search serves every place the template reads the rows', () => {
  const { model, window } = harness('?pane=variants');
  let searches = 0;
  window.TextCollection.search = (...a) => { searches++; return REAL.search(...a); };
  model.variantIndex = INDEX;
  model.variantRows; model.variantGroups(); model.variantDrawn;
  assert.equal(searches, 1);
  model.variantQ = 'families';
  assert.equal(model.variantRows.length, 1, 'and a new word is searched at once');
});
