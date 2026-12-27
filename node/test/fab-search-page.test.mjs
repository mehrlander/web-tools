// The floor panel's Files page, Files and Search in one (inquiry
// floor-consolidation-i43015, questions 1 and 2; one page since 2026-12-16):
// a group select (kits/search-groups.js) beside one search box, the Files
// scope (repo, branch, folder crumb) under them, a coverage line, and a list
// whose taps open above. With the box empty the list is the scope's folder;
// typed, Files asks the file names and the words together within the scope
// and marks each row by what matched; a hit's tree button lists its folder,
// the file ringed. The per-kind table (FLOOR_HOMES) is tested here too, on
// the same stubs. EstateSearch is
// stubbed: the kit's own suite (estate-search.test.mjs) covers its calls.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, mount as mountOn, runLib, tick, until } from './bootstrap.mjs';
// Objects made in the jsdom window, compared as plain data.
const plain = (o) => JSON.parse(JSON.stringify(o));

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const doc = window.document;
await startAlpine(window, [
  'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/swipe-deck.js', 'lib/kits/repo-address.js', 'lib/kits/search-groups.js',
  'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
]);

let CALLS = [];
// EstateSearch.sessions answers months (months of talk read) beside
// searched (sessions searched); the coverage line counts months.
let SESSION_MONTHS = 1;
let NAMES = { hits: [], total: 0, note: '' };
let TEXT = { hits: [], total: 0, note: '', indexed: true, exts: ['md'], at: '' };
window.EstateSearch = {
  async files(a) { CALLS.push(a); return a.mode === 'contents' ? TEXT : NAMES; },
  async snippet({ path }) { return 'a line of ' + path; },
  async level(a) { CALLS.push({ level: a }); return { dirs: [{ name: 'docs', path: 'docs', n: 3 }], files: [{ path: 'README.md', size: 10 }], truncated: false }; },
  async sessions(a) { CALLS.push({ sessions: a }); return { hits: [{ id: 'abc12345', day: '2026-12-01', title: 'Floor work', frag: 'the floor panel' }], indexed: true, missing: [], months: SESSION_MONTHS, searched: 574 }; },
  async chats(a) { CALLS.push({ chats: a }); return { hits: [{ url: 'u1', open: 'https://claude.ai/chat/u1', title: 'A chat', date: '2026-11-02', provider: 'Claude', frag: 'about floors' }], total: 1, months: 3, of: 40, missing: [] }; },
  async policies() { return [{ id: 'salt', names: ['salt'], title: 'Salt the hash', group: 'Writing' }, { id: 'other', names: ['other'], title: 'Something', group: '' }]; },
};
// Already loaded, as in the app's pre-build, so no self-load is attempted.
window.FileIndex = {}; window.SessionIndex = {}; window.ContentIndex = { SKIP: {} }; window.chatArchive = {};

const mount = async () => {
  const { el: host, data: d } = await mountOn(window, '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="app/index.html"></div>');
  d._savedToken = () => 'tkn';
  return { host, d };
};
const hit = (repo, path, ref = '') => ({ repo, ref, path });
const submit = async (host, q) => {
  const input = host.querySelector('[data-fab-search-q]');
  input.value = q; input.dispatchEvent(new window.Event('input'));
  host.querySelector('[data-fab-search-form]').dispatchEvent(new window.Event('submit', { cancelable: true }));
  await tick(4);
};
const reset = () => { CALLS = []; NAMES = { hits: [], total: 0, note: '' }; TEXT = { hits: [], total: 0, note: '', indexed: true, exts: ['md'], at: '' }; };

test('a floor view, on the track right after New, which follows the page pill', async () => {
  assert.equal(window.FabParts.floorViews.slice(0, 3).map(v => v.key).join(), 'branches,new,search');
});

test('one option per search group, from the shared table, each with its coverage; another group hides the scope', async () => {
  reset();
  const { host, d } = await mount();
  try {
    d.openFloor('search');
    await until(() => host.querySelectorAll('[data-fab-search-group]').length > 0);
    const keys = [...host.querySelectorAll('[data-fab-search-group]')].map(b => b.dataset.fabSearchGroup);
    assert.deepEqual(keys, [...window.SearchGroups.GROUPS].map(g => g.key));
    assert.deepEqual(keys, ['files', 'sessions', 'chats', 'policies', 'lists', 'prs']);
    await until(() => !d.floorSearchBusy && d.floorSearchRan);
    assert.equal(d.floorSearchRepo, 'mehrlander/web-tools', 'opened bare, the page\'s own repo is the scope');
    assert.notEqual(host.querySelector('[data-fab-search-scope]').style.display, 'none');
    const sel = host.querySelector('[data-fab-search-group-select]');
    sel.value = 'chats'; sel.dispatchEvent(new window.Event('change'));
    await tick(2);
    assert.equal(d.floorSearchGroup, 'chats');
    assert.match(host.querySelector('[data-fab-search-covers]').textContent, /not their full text/);
    // Alpine hides an x-show in the next frame, so wait on the frame, not a tick count.
    const hidden = await until(() => host.querySelector('[data-fab-search-scope]').style.display === 'none' && 'none');
    assert.equal(hidden, 'none', 'the scope is Files\' alone');
  } finally { host.remove(); }
});

test('Files asks names and words together, marks each row, quotes text hits, and a tap opens above', async () => {
  reset();
  window.__app = { estateRepos: [{ repo: 'me/a' }, { repo: 'me/b' }], REGISTRY_REPO: 'me/registry' };
  const { host, d } = await mount();
  const opened = [];
  d.openRecentRow = async (r) => { opened.push(r); };
  try {
    await d.floorSearchOpen({ q: '', repo: '' });
    d.floorSearchRepoSet('');
    await until(() => !!host.querySelector('[data-fab-search-form]'));
    CALLS = [];
    NAMES = { hits: [hit('me/a', 'docs/plan.md'), hit('me/b', 'README.md', 'dev')], total: 2, note: '', indexed: ['me/a', 'me/b'], at: '' };
    TEXT = { hits: [hit('me/a', 'docs/plan.md'), hit('me/b', 'notes/floor.md')], total: 2, note: '', indexed: true, at: '',
             coverage: { statement: 'Searches the words in Markdown and HTML files.', kinds: { md: 'Markdown', html: 'HTML' }, byKind: { md: 5, html: 9 } } };
    await submit(host, 'plan');
    const modes = CALLS.map(c => c.mode).sort();
    assert.deepEqual(modes, ['contents', 'names']);
    const a = CALLS.find(c => c.mode === 'names');
    assert.equal(a.q, 'plan'); assert.equal(a.registry, 'me/registry'); assert.equal(a.token, 'tkn');
    assert.deepEqual([...a.repos], ['me/a', 'me/b']);
    await until(() => host.querySelectorAll('[data-fab-search-hit]').length === 3);
    const rows = [...host.querySelectorAll('[data-fab-search-hit]')];
    assert.deepEqual(rows.map(r => r.querySelector('[data-fab-search-match]').textContent), ['name + text', 'name', 'text']);
    assert.match(rows[2].textContent, /floor\.md/);
    await until(() => /a line of notes\/floor\.md/.test(rows[2].querySelector('[data-fab-search-quote]').textContent), 'the text hit quotes its line');
    assert.match(host.querySelector('[data-fab-search-covers]').textContent, /words in HTML, Markdown files/);
    assert.match(host.querySelector('[data-fab-search-statement]').textContent, /Searches the words in Markdown and HTML files/);
    rows[1].querySelector('button').click();
    await tick(2);
    assert.deepEqual({ ...opened[0] }, { key: 'search:me/b@dev:README.md', repo: 'me/b', branch: 'dev', path: 'README.md' });
  } finally { host.remove(); delete window.__app; }
});

test('a scope naming a branch asks the names alone, and says why', async () => {
  reset();
  const { host, d } = await mount();
  try {
    await d.floorSearchOpen({ q: 'x', repo: 'me/a', ref: 'dev' });
    await until(() => !d.floorSearchBusy);
    assert.deepEqual(CALLS.map(c => c.mode), ['names']);
    assert.equal(CALLS[0].repo, 'me/a'); assert.equal(CALLS[0].ref, 'dev');
    const covers = await until(() => host.querySelector('[data-fab-search-covers]'), 'the page');
    assert.match(covers.textContent, /content index holds default branches only/);
    assert.notEqual(host.querySelector('[data-fab-search-scope]').style.display, 'none', 'the scope row shows while scoped');
  } finally { host.remove(); }
});

test('a scoped repo with an empty box lists its folder, a folder row walks in, and a search stays in that folder', async () => {
  reset();
  const { host, d } = await mount();
  try {
    await d.floorSearchOpen({ repo: 'me/a' });
    await until(() => host.querySelectorAll('[data-fab-search-hit]').length === 2);
    assert.equal(CALLS[0].level.repo, 'me/a'); assert.equal(CALLS[0].level.under, '');
    const dir = host.querySelector('[data-fab-search-hit][data-kind="dir"] button');
    dir.click();
    await until(() => CALLS.length === 2);
    assert.equal(CALLS[1].level.under, 'docs');
    assert.equal(d.floorSearchPath, 'docs');
    await until(() => host.querySelector('[data-fab-search-hit][data-key="up"]'), 'a way back up');
    assert.deepEqual([...host.querySelectorAll('[data-fab-search-crumb]')].map(b => b.dataset.fabSearchCrumb), ['', 'docs']);
    assert.match(host.querySelector('[data-fab-search-q]').placeholder, /^Search docs\/…$/);
    NAMES = { hits: [hit('me/a', 'docs/plan.md')], total: 1, note: '' };
    await submit(host, 'plan');
    const names = CALLS.find(c => c.mode === 'names');
    assert.equal(names.repo, 'me/a'); assert.equal(names.under, 'docs', 'the search is the folder\'s');
    await until(() => host.querySelectorAll('[data-fab-search-hit]').length === 1);
    // The box emptied lists the folder again.
    const input = host.querySelector('[data-fab-search-q]');
    CALLS = [];
    input.value = ''; input.dispatchEvent(new window.Event('input'));
    await until(() => CALLS.some(c => c.level) && !d.floorSearchBusy);
    assert.equal(CALLS.find(c => c.level).level.under, 'docs');
    assert.equal(d.floorSearchBrowsing, true);
  } finally { host.remove(); }
});

test('a hit shows where it sits: the box emptied, its folder listed, the file ringed', async () => {
  reset();
  window.__app = { estateRepos: [{ repo: 'me/a' }], REGISTRY_REPO: 'me/registry', DEFAULT_REPO: 'mehrlander/web-tools' };
  const { host, d } = await mount();
  try {
    d.openFloor('search');
    await until(() => !!host.querySelector('[data-fab-search-form]'));
    NAMES = { hits: [hit('me/a', 'docs/plan.md')], total: 1, note: '', indexed: ['me/a'] };
    await submit(host, 'plan');
    await until(() => host.querySelector('[data-fab-search-where]'));
    host.querySelector('[data-fab-search-where]').click();
    await until(() => d.floorSearchBrowsing && d.floorSearchRan && !d.floorSearchBusy);
    assert.equal(d.bottom, 'search');
    assert.deepEqual(plain(CALLS.at(-1).level), { repo: 'me/a', ref: '', under: 'docs', token: d._savedToken() });
    assert.deepEqual(plain(d.floorSearchSpec), { q: '', group: 'files', repo: 'me/a', ref: '', path: 'docs', file: 'docs/plan.md' });
    assert.equal(d.floorSearchQ, '');
  } finally { host.remove(); delete window.__app; }
});

// The listing (inquiry floor-consolidation-i43015, question 1): one folder
// of one repository, a crumb back up, a folder row walking in and a file row
// opening above by its kind (FLOOR_HOMES), the row then ringed. ?floor=files
// is an alias of the page.
test('the empty box lists a folder, walks in and out, and opens a file above by its kind', async () => {
  reset();
  window.__app = { estateRepos: [{ repo: 'me/a' }], REGISTRY_REPO: 'me/registry', DEFAULT_REPO: 'mehrlander/web-tools' };
  const { host, d } = await mount();
  const opened = [];
  d.openRecentRow = async (r) => { opened.push(r); };
  try {
    await d.floorFilesOpen({ repo: 'me/a' });
    assert.equal(d.bottom, 'search');
    await until(() => host.querySelectorAll('[data-fab-search-hit]').length === 2);
    const rows = () => [...host.querySelectorAll('[data-fab-search-hit]')];
    assert.deepEqual(rows().map(r => r.dataset.kind), ['dir', 'file']);
    assert.equal(rows()[1].querySelector('[data-fab-search-home]').textContent, 'doc', 'a Markdown file is marked as a document');
    assert.match(host.querySelector('[data-fab-search-covers]').textContent, /^a:\/ · 1 folder, 1 file, read live/);
    rows()[0].querySelector('button').click();
    await until(() => d.floorSearchPath === 'docs' && !d.floorSearchBusy);
    assert.equal(CALLS.at(-1).level.under, 'docs');
    await until(() => rows()[0]?.dataset.kind === 'dir' && rows()[0].dataset.key === 'up');
    host.querySelector('[data-fab-search-crumb=""]').click();
    await until(() => d.floorSearchPath === '' && !d.floorSearchBusy);
    await until(() => rows().length === 2 && rows()[1].dataset.kind === 'file');
    rows()[1].querySelector('button').click();
    await until(() => opened.length === 1);
    assert.deepEqual(plain(opened[0]), { key: 'search:me/a@:README.md', repo: 'me/a', branch: '', path: 'README.md' });
    assert.equal(d.floorSearchSel, 'README.md');
    assert.equal(d.FLOOR_SUBJECTS.includes('files'), false, 'one page, not two');
    d.openFloor('files');
    assert.equal(d.bottom, 'search', '?floor=files lands on the page');
  } finally { host.remove(); delete window.__app; }
});

test('the per-kind table gives each kind one home, and the viewer\'s kinds', () => {
  const { homes, homeOf } = window.FabParts;
  assert.equal(homeOf('a/b.html').home, 'render');
  assert.equal(homeOf('README.md').home, 'docs');
  assert.equal(homeOf('t.csv').view, 'table');
  assert.equal(homeOf('pic.PNG').kind, 'image');
  assert.equal(homeOf('book.xlsx').kind, 'workbook');
  assert.equal(homeOf('archive.zip').kind, 'code', 'any other file reads in the viewer');
  assert.equal(homeOf('Makefile').kind, 'code');
  const exts = homes.flatMap(h => h.ext);
  assert.equal(new Set(exts).size, exts.length, 'an extension has one row');
  // Each kind and resting view is the shared viewer's (viewer.js KIND_VIEW).
  runLib(window, 'lib/alpineComponents/viewer.js');
  const { KIND_VIEW: kv, IMAGE_MIME } = window.ViewRegistry;
  for (const h of homes) {
    if (h.kind === 'records') { assert.equal(kv.records, 'table'); assert.equal(kv.tree, 'tree'); continue; }
    assert.ok(h.kind in kv, h.kind + ' is a viewer kind');
    if (h.home === 'file') assert.equal(h.view, kv[h.kind], h.kind + ' rests in the viewer\'s view');
  }
  assert.deepEqual(plain(homes.find(h => h.kind === 'image').ext).sort(), Object.keys(IMAGE_MIME).sort());
});

test('Sessions, Chats and Policies answer under their own pills', async () => {
  reset();
  const { host, d } = await mount();
  try {
    await d.floorSearchOpen({ q: 'floor', group: 'sessions' });
    await until(() => host.querySelector('[data-fab-search-hit][data-kind="session"]'));
    assert.equal(CALLS[0].sessions.recent, 1, 'the newest month until Search older');
    assert.match(host.querySelector('[data-fab-search-hit]').textContent, /Floor work/);
    assert.match(host.querySelector('[data-fab-search-reach]').textContent, /older/);
    const covers = () => host.querySelector('[data-fab-search-covers]').textContent;
    assert.match(covers(), /the newest month of captured talk/);
    assert.doesNotMatch(covers(), /574/, 'the count of sessions searched is not a count of months');
    SESSION_MONTHS = 3;
    await d.floorSearchOpen({ q: 'floors', group: 'sessions' });
    await until(() => /newest 3 months of captured talk/.test(covers()));
    SESSION_MONTHS = 1;
    d.floorSearchGroupSet('chats');
    await until(() => host.querySelector('[data-fab-search-hit][data-kind="chat"]'));
    assert.equal(CALLS.at(-1).chats.months, 3);
    assert.match(host.querySelector('[data-fab-search-covers]').textContent, /newest 3 of 40 months/);
    d.floorSearchQ = 'salt';
    d.floorSearchGroupSet('policies');
    await until(() => host.querySelector('[data-fab-search-hit][data-kind="policy"]'));
    assert.equal(host.querySelectorAll('[data-fab-search-hit]').length, 1);
    assert.match(host.querySelector('[data-fab-search-hit]').textContent, /h:salt/);
  } finally { host.remove(); }
});

test('Lists: a list or a folder of them that does not read is named above the results, and an empty answer is not "none found"', async () => {
  reset();
  runLib(window, 'lib/kits/lists.js');
  const { host, d } = await mount(), GH = window.GH;
  const files = { 'lists/jot.json': { items: [{ id: 'j1', text: 'a floor plan' }] }, 'lists/a.json': { title: 'Floors', items: [] }, 'lists/b.json': { title: 'Bricks', items: [] } };
  let refuse = (p) => p === 'lists/b.json';
  window.GH = class {
    constructor(o) { this.repo = o.repo; }
    async get(p) {
      if (refuse(p)) throw Object.assign(new Error('403: API rate limit exceeded'), { status: 403 });
      if (this.repo !== 'mehrlander/web-tools' && files[p]) return { text: JSON.stringify(files[p]), sha: p };
      throw Object.assign(new Error('404'), { status: 404 });
    }
    async req(p) {
      if (refuse(p)) throw new TypeError('Load failed');
      if (this.repo === 'mehrlander/web-tools') throw Object.assign(new Error('404'), { status: 404 });
      return ['a.json', 'b.json'].map(name => ({ type: 'file', name }));
    }
  };
  const note = () => host.querySelector('[data-fab-search-note]'), labels = () => plain(d.floorSearchHits.map(h => h.label));
  try {
    await d.floorSearchOpen({ q: 'floor', group: 'lists' });
    await until(() => note()?.textContent);
    assert.deepEqual(labels(), ['Floors', 'a floor plan']);
    assert.equal(note().textContent, 'Could not be read: b.json');
    assert.equal(note().dataset.titleTip, 'lists/b.json: GitHub refused the read (403)');
    refuse = (p) => p === 'contents/lists';
    d._floorListsAt = 0;
    await d.floorSearchOpen({ q: 'brick', group: 'lists' });
    await until(() => d.floorSearchRan && !d.floorSearchBusy && d.floorSearchRanQ === 'brick' && /lists in/.test(note().textContent));
    assert.match(note().textContent, /^Could not be read: lists in \S+, lists in web-tools$/);
    assert.equal(host.querySelector('[data-fab-search-empty]').style.display, 'none');
    refuse = () => false;
    d._floorListsAt = 0;
    await d.floorSearchOpen({ q: 'bricks', group: 'lists' });
    await until(() => d.floorSearchRan && !d.floorSearchBusy && d.floorSearchRanQ === 'bricks' && !note().textContent);
    assert.deepEqual([labels(), note().textContent, note().hasAttribute('data-title-tip')], [['Bricks'], '', false]);
  } finally { window.GH = GH; host.remove(); }
});

test('Lists: a prompt opens at its turn in its session, and the Prompts list here in the panel', async () => {
  reset();
  runLib(window, 'lib/kits/lists.js');
  const { host, d } = await mount(), all = window.Lists.all, went = [];
  window.Lists.all = async () => [{ path: 'lists/prompts.json', repo: 'me/r', title: 'Prompts', icon: 'chat-text', builtIn: false,
    items: [{ session: 'd2c10576', created_at: '2026-12-26T23:57:12.221Z', text: 'the prompts I sent' }] }];
  d._floorSearchApp = (q) => went.push(q);
  d.openFloor = (tab) => went.push(tab);
  try {
    const { rows } = await d._fsLists('prompts', 20, 'tkn');
    for (const h of rows) await d.floorSearchGo(h);
    assert.deepEqual(plain(went), ['prompts', { view: 'sessions', item: 'd2c10576', itemtab: 'turns', at: '2026-12-26T23:57:12.221Z' }]);
  } finally { window.Lists.all = all; host.remove(); }
});

test('a Sessions search hands over the hidden repositories, from the app or the registry\'s config', async () => {
  reset();
  const { host, d } = await mount();
  const gh = window.GH, notes = [];
  try {
    window.__app = { estateHiddenReady: true, estateHidden: ['me/veiled'] };
    await d.floorSearchOpen({ q: 'floor', group: 'sessions' });
    await until(() => CALLS.length);
    assert.deepEqual(plain(await CALLS[0].sessions.hidden), ['me/veiled']);
    // Off the app, or before it has read its list: the config, read once.
    window.__app = undefined;
    const reads = [];
    window.GH = class { async get(p) { reads.push(p); return { text: '{"hidden":["me/other"]}' }; } };
    assert.deepEqual(plain(await d._fsHidden('tkn')), ['me/other']);
    assert.deepEqual(plain(await d._fsHidden('tkn')), ['me/other']);
    assert.deepEqual(reads, ['.web-tools.json']);
    // A config that does not read costs the search nothing, and is on record.
    d._fsHiddenRead = null;
    window.__note = (e, about) => notes.push(about.why);
    window.GH = class { async get() { throw Object.assign(new Error('no'), { status: 0 }); } };
    assert.deepEqual(plain(await d._fsHidden('tkn')), []);
    assert.equal(notes.length, 1);
  } finally { window.GH = gh; delete window.__app; delete window.__note; host.remove(); }
});

test('the address keys follow the ran search', async () => {
  reset();
  const { host, d } = await mount();
  try {
    await d.floorSearchOpen({ q: 'plan', repo: 'me/a', path: 'docs' });
    await until(() => !d.floorSearchBusy);
    d.floorSearchQ = 'typed, not run';
    assert.equal(JSON.stringify(d.floorSearchSpec), JSON.stringify({ q: 'plan', group: 'files', repo: 'me/a', ref: '', path: 'docs', file: '' }));
    const p = window.SearchGroups.floorParams(new URLSearchParams('floor=search'), d.floorSearchSpec);
    assert.equal(p.toString(), 'floor=search&floor.q=plan&floor.repo=me%2Fa&floor.path=docs');
    assert.equal(JSON.stringify(window.SearchGroups.floorSpecOf(p)), JSON.stringify({ q: 'plan', group: 'files', repo: 'me/a', ref: '', path: 'docs', file: '' }));
  } finally { host.remove(); }
});

test('without a token a folder still lists, and a search says why it asks nothing', async () => {
  reset();
  const { host, d } = await mount();
  d._savedToken = () => '';
  try {
    d.openFloor('search');
    await until(() => !!host.querySelector('[data-fab-search-form]'));
    await until(() => d.floorSearchRan && !d.floorSearchBusy);
    assert.deepEqual(CALLS.map(c => !!c.level), [true], 'the folder is read live, token or not');
    CALLS = [];
    await submit(host, 'x');
    assert.equal(CALLS.length, 0);
    assert.match(host.querySelector('[data-fab-search-note]').textContent, /GitHub token/);
  } finally { host.remove(); }
});

test('words are searched in prose first, and in code and data once asked', async () => {
  reset();
  const held = window.ContentIndex;
  window.ContentIndex = { SKIP: {}, KINDS: { md: { label: 'Markdown', group: 'prose' }, txt: { label: 'plain text', group: 'prose' }, js: { label: 'JavaScript', group: 'code' } } };
  const { host, d } = await mount();
  try {
    await d.floorSearchOpen({ q: 'plan' });
    await until(() => !d.floorSearchBusy);
    const first = CALLS.find(c => c.mode === 'contents');
    assert.equal(JSON.stringify(first.kinds), JSON.stringify(['md', 'txt']));
    const covers = await until(() => host.querySelector('[data-fab-search-covers]'), 'the page');
    assert.match(covers.textContent, /words in Markdown and plain text files \(code and data not yet searched\)/);
    assert.equal(d.floorSearchWiden, 'Search the words in code and data files too');
    await until(() => host.querySelector('[data-fab-search-widen]').style.display !== 'none', 'the widen row shows');
    const widen = host.querySelector('[data-fab-search-widen]');
    CALLS = [];
    widen.click();
    await until(() => CALLS.some(c => c.mode === 'contents') && !d.floorSearchBusy);
    assert.equal(CALLS.find(c => c.mode === 'contents').kinds, null);
    assert.equal(d.floorSearchWiden, '', 'nothing left to widen');
    await until(() => host.querySelector('[data-fab-search-widen]').style.display === 'none', 'the widen row goes');
  } finally { host.remove(); window.ContentIndex = held; }
});

// Enter on the Activity view's Sessions pane hands its scope over (estate.js
// openSessionResults, through the app's goSearch): the Sessions group keeps
// only the sessions that pane showed, in its order, says so over the list,
// and widens to every session on a tap; the address keys carry the scope.
test('Sessions keeps the Activity pane\'s scope, marks it, and widens to every session', async () => {
  reset();
  const was = window.EstateSearch.sessions;
  window.EstateSearch.sessions = async (a) => {
    CALLS.push({ sessions: a });
    return { hits: ['aaaa1111', 'bbbb2222', 'cccc3333', 'dddd4444'].map((id, i) => ({ id, day: '2026-12-1' + i, title: 'Session ' + id, frag: '', onActivity: id === 'dddd4444' })),
             indexed: true, missing: [], searched: 1 };
  };
  const { host, d } = await mount();
  const marker = () => host.querySelector('[data-fab-search-session-scope]');
  const ids = () => [...host.querySelectorAll('[data-fab-search-hit]')].map(el => el.dataset.key);
  try {
    await d.floorSearchOpen({ q: 'floor', group: 'sessions', sessionIds: ['cccc3333', 'aaaa1111', 'eeee5555'], sessionScope: 'Day · web-tools', sessionExtraIds: ['dddd4444'] });
    await until(() => ids().length === 2);
    assert.deepEqual(ids(), ['s:cccc3333', 's:aaaa1111'], 'only the pane\'s sessions, in its order');
    assert.deepEqual(plain(CALLS[0].sessions.includeIds), ['dddd4444'], 'the pane\'s branch-name matches ride along');
    await until(() => marker().style.display !== 'none');
    assert.match(marker().textContent, /Only these 3 sessions/);
    assert.match(host.querySelector('[data-fab-search-session-scope-words]').textContent, /^Activity · Day · web-tools$/);
    assert.equal(JSON.stringify(d.floorSearchSpec), JSON.stringify({ q: 'floor', group: 'sessions', repo: '', ref: '', path: '', file: '',
      sessionIds: ['cccc3333', 'aaaa1111', 'eeee5555'], sessionScope: 'Day · web-tools', sessionExtraIds: ['dddd4444'] }));
    // The widen: every session, the branch-name matches kept.
    host.querySelector('[data-fab-search-session-widen]').click();
    await until(() => ids().length === 4);
    assert.deepEqual(plain(CALLS.at(-1).sessions.includeIds), ['dddd4444']);
    assert.match(host.querySelector('[data-fab-search-hit][data-key="s:dddd4444"]').textContent, /branch name matched/);
    await until(() => marker().style.display === 'none');
    assert.equal('sessionIds' in d.floorSearchSpec, false);
    // A new word drops the branch-name matches, gathered for the old one.
    await submit(host, 'other');
    await until(() => !d.floorSearchBusy);
    assert.deepEqual(plain(CALLS.at(-1).sessions.includeIds), []);
    // An opening without a scope asks every session; another group drops it.
    await d.floorSearchOpen({ q: 'floor', group: 'sessions', sessionIds: ['aaaa1111'] });
    await until(() => ids().length === 1);
    await d.floorSearchOpen({ q: 'floor', group: 'sessions' });
    await until(() => ids().length === 4);
    await d.floorSearchOpen({ q: 'floor', group: 'sessions', sessionIds: [] });
    await until(() => d.floorSearchRan && !d.floorSearchBusy);
    assert.deepEqual(ids(), [], 'a scope that showed no session answers none');
    assert.match(marker().textContent, /Only these 0 sessions/);
    d.floorSearchGroupSet('chats');
    assert.equal(d.floorSearchSessionIds, null);
  } finally { window.EstateSearch.sessions = was; host.remove(); }
});
