// The floor panel's Search page, the one place search results are listed
// (inquiry floor-consolidation-i43015, question 2): one pill per search group
// (kits/search-groups.js), a coverage line under them, and a list whose taps
// open above. Files asks the file names and the words together and marks each
// row by what matched; a scoped repo with no query lists its folder; a file
// row's tree button opens the Files view where the file sits. EstateSearch is
// stubbed: the kit's own suite (estate-search.test.mjs) covers its calls.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const doc = window.document;
const Alpine = await startAlpine(window, [
  'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/swipe-deck.js', 'lib/kits/repo-address.js', 'lib/kits/search-groups.js',
  'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
]);

let CALLS = [];
let NAMES = { hits: [], total: 0, note: '' };
let TEXT = { hits: [], total: 0, note: '', indexed: true, exts: ['md'], at: '' };
window.EstateSearch = {
  async files(a) { CALLS.push(a); return a.mode === 'contents' ? TEXT : NAMES; },
  async snippet({ path }) { return 'a line of ' + path; },
  async level(a) { CALLS.push({ level: a }); return { dirs: [{ name: 'docs', path: 'docs', n: 3 }], files: [{ path: 'README.md', size: 10 }], truncated: false }; },
  async sessions(a) { CALLS.push({ sessions: a }); return { hits: [{ id: 'abc12345', day: '2026-12-01', title: 'Floor work', frag: 'the floor panel' }], indexed: true, missing: [], searched: 1 }; },
  async chats(a) { CALLS.push({ chats: a }); return { hits: [{ url: 'u1', open: 'https://claude.ai/chat/u1', title: 'A chat', date: '2026-11-02', provider: 'Claude', frag: 'about floors' }], total: 1, months: 3, of: 40, missing: [] }; },
  async policies() { return [{ id: 'salt', names: ['salt'], title: 'Salt the hash', group: 'Writing' }, { id: 'other', names: ['other'], title: 'Something', group: '' }]; },
};
// Already loaded, as in the app's pre-build, so no self-load is attempted.
window.FileIndex = {}; window.SessionIndex = {}; window.ContentIndex = { SKIP: {} }; window.chatArchive = {};

const mount = async () => {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="app/index.html"></div>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const d = Alpine.$data(host.querySelector('[data-fab-wrap]'));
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

test('a floor view, second on the track, after New', async () => {
  assert.equal(window.FabParts.floorViews.slice(0, 2).map(v => v.key).join(), 'new,search');
});

test('one pill per search group, from the shared table, each with its coverage', async () => {
  const { host, d } = await mount();
  try {
    d.openFloor('search');
    await until(() => host.querySelectorAll('[data-fab-search-group]').length > 0);
    const keys = [...host.querySelectorAll('[data-fab-search-group]')].map(b => b.dataset.fabSearchGroup);
    assert.deepEqual(keys, [...window.SearchGroups.GROUPS].map(g => g.key));
    assert.deepEqual(keys, ['files', 'sessions', 'chats', 'policies', 'lists', 'prs']);
    assert.match(host.querySelector('[data-fab-search-covers]').textContent, /File names in every estate repo/);
    host.querySelector('[data-fab-search-group="chats"]').click();
    await tick(2);
    assert.match(host.querySelector('[data-fab-search-covers]').textContent, /not their full text/);
  } finally { host.remove(); }
});

test('Files asks names and words together, marks each row, quotes text hits, and a tap opens above', async () => {
  reset();
  window.__app = { estateRepos: [{ repo: 'me/a' }, { repo: 'me/b' }], REGISTRY_REPO: 'me/registry' };
  const { host, d } = await mount();
  const opened = [];
  d.openRecentRow = async (r) => { opened.push(r); };
  try {
    d.openFloor('search');
    await until(() => !!host.querySelector('[data-fab-search-form]'));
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
    assert.match(host.querySelector('[data-fab-search-covers]').textContent, /content index holds default branches only/);
    assert.notEqual(host.querySelector('[data-fab-search-scope]').style.display, 'none', 'the scope row shows while scoped');
  } finally { host.remove(); }
});

test('a scoped repo with no query lists its folder, and a folder row walks in', async () => {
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
  } finally { host.remove(); }
});

test('a file row shows where it sits: the Files view at its folder, the file selected', async () => {
  reset();
  const pushed = [];
  window.__app = { estateRepos: [{ repo: 'me/a' }], REGISTRY_REPO: 'me/registry', DEFAULT_REPO: 'mehrlander/web-tools',
                   linkRoute() { return null; }, openLinkRoute() {}, floorParams(p) { p.set('floor', 'search'); return p; },
                   restoreFromUrl() { pushed.push(window.location.search); } };
  const { host, d } = await mount();
  try {
    d.openFloor('search');
    await until(() => !!host.querySelector('[data-fab-search-form]'));
    NAMES = { hits: [hit('me/a', 'docs/plan.md')], total: 1, note: '', indexed: ['me/a'] };
    await submit(host, 'plan');
    await until(() => host.querySelector('[data-fab-search-where]'));
    host.querySelector('[data-fab-search-where]').click();
    await tick(2);
    const q = new URLSearchParams(pushed[0]);
    assert.equal(q.get('repo'), 'me/a'); assert.equal(q.get('file'), 'docs/plan.md'); assert.equal(q.get('floor'), 'search');
  } finally { host.remove(); delete window.__app; }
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

test('the address keys follow the ran search', async () => {
  reset();
  const { host, d } = await mount();
  try {
    await d.floorSearchOpen({ q: 'plan', repo: 'me/a', path: 'docs' });
    await until(() => !d.floorSearchBusy);
    assert.equal(JSON.stringify(d.floorSearchSpec), JSON.stringify({ q: 'plan', group: 'files', repo: 'me/a', ref: '', path: 'docs' }));
    const p = window.SearchGroups.floorParams(new URLSearchParams('floor=search'), d.floorSearchSpec);
    assert.equal(p.toString(), 'floor=search&floor.q=plan&floor.repo=me%2Fa&floor.path=docs');
    assert.equal(JSON.stringify(window.SearchGroups.floorSpecOf(p)), JSON.stringify({ q: 'plan', group: 'files', repo: 'me/a', ref: '', path: 'docs' }));
  } finally { host.remove(); }
});

test('without a token the page says so and asks nothing', async () => {
  reset();
  const { host, d } = await mount();
  d._savedToken = () => '';
  try {
    d.openFloor('search');
    await until(() => !!host.querySelector('[data-fab-search-form]'));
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
    assert.match(host.querySelector('[data-fab-search-covers]').textContent, /words in Markdown and plain text files \(code and data not yet searched\)/);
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
