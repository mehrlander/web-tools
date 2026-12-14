// The floor panel's Search page: a query over the Search view's Names and
// Contents lanes, asked through the call the view makes (EstateSearch.files),
// over the app's estate repos, or every indexed repo off the app. A hit opens
// as a New row does (openRecentRow), at the ref it was found on ('' for the
// default branch); Show more raises the cap; the lane switch re-asks; the
// arrow carries the query to the Search view. EstateSearch is stubbed: the
// kit's own suite (estate-search.test.mjs) covers files().

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const doc = window.document;
const Alpine = await startAlpine(window, [
  'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/swipe-deck.js', 'lib/kits/repo-address.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
]);

let CALLS = [];
let ANSWER = { hits: [], total: 0, note: '' };
window.EstateSearch = {
  async files(a) { CALLS.push(a); return ANSWER; },
};
// Already loaded, as in the app's pre-build, so no self-load is attempted.
window.FileIndex = {}; window.SessionIndex = {}; window.ContentIndex = { SKIP: {} };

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
  await tick(3);
};

test('a floor view, on the track right after New, which follows the page pill', async () => {
  assert.equal(window.FabParts.floorViews.slice(0, 3).map(v => v.key).join(), 'branches,new,search');
});

test('in the app a query asks the estate repos, and a hit opens above as a New row does', async () => {
  window.__app = { estateRepos: [{ repo: 'me/a' }, { repo: 'me/b' }], REGISTRY_REPO: 'me/registry' };
  const { host, d } = await mount();
  const opened = [];
  d.openRecentRow = async (r) => { opened.push(r); };
  try {
    d.openFloor('search');
    await until(() => !!host.querySelector('[data-fab-search-form]'));
    assert.equal(host.querySelector('[data-fab-search-hint]').style.display, '', 'a hint before the first run');
    CALLS = [];
    ANSWER = { hits: [hit('me/a', 'docs/plan.md'), hit('me/b', 'README.md', 'dev')], total: 2, note: '' };
    await submit(host, 'plan');
    assert.equal(CALLS.length, 1);
    const a = CALLS[0];
    assert.equal(a.mode, 'names'); assert.equal(a.q, 'plan'); assert.equal(a.registry, 'me/registry'); assert.equal(a.token, 'tkn');
    assert.deepEqual([...a.repos], ['me/a', 'me/b']);
    await until(() => host.querySelectorAll('[data-fab-search-hit]').length === 2);
    const rows = [...host.querySelectorAll('[data-fab-search-hit]')];
    assert.match(rows[0].textContent, /plan\.md/); assert.match(rows[0].textContent, /docs/); assert.match(rows[0].textContent, /\ba\b/);
    rows[1].querySelector('button').click();
    await tick(2);
    assert.equal(opened.length, 1);
    assert.deepEqual({ ...opened[0] }, { key: 'search:me/b@dev:README.md', repo: 'me/b', branch: 'dev', path: 'README.md' });
    rows[0].querySelector('button').click();
    await tick(2);
    assert.equal(opened[1].branch, '', 'a default-branch hit opens at the default branch');
  } finally { host.remove(); delete window.__app; }
});

test('the lane switch re-asks, a note says what was not covered, and Show more raises the cap', async () => {
  window.__app = { estateRepos: [{ repo: 'me/a' }], REGISTRY_REPO: 'me/registry' };
  const { host, d } = await mount();
  try {
    d.openFloor('search');
    await until(() => !!host.querySelector('[data-fab-search-form]'));
    ANSWER = { hits: Array.from({ length: 50 }, (_, i) => hit('me/a', 'f' + i + '.md')), total: 70, note: '' };
    await submit(host, 'f');
    await until(() => host.querySelectorAll('[data-fab-search-hit]').length === 50);
    const more = host.querySelector('[data-fab-search-more]');
    assert.notEqual(more.style.display, 'none', 'more to show');
    CALLS = [];
    ANSWER = { hits: Array.from({ length: 70 }, (_, i) => hit('me/a', 'f' + i + '.md')), total: 70, note: '' };
    more.click();
    await until(() => host.querySelectorAll('[data-fab-search-hit]').length === 70);
    assert.equal(CALLS[0].cap, 100);
    CALLS = [];
    ANSWER = { hits: [], total: 0, note: 'Not indexed yet: b.' };
    host.querySelector('[data-fab-search-mode="contents"]').click();
    await tick(3);
    assert.equal(CALLS.length, 1); assert.equal(CALLS[0].mode, 'contents'); assert.equal(CALLS[0].cap, 50, 'a new lane starts at the first step');
    assert.equal(host.querySelector('[data-fab-search-note]').textContent, 'Not indexed yet: b.');
    await until(() => host.querySelector('[data-fab-search-empty]').style.display !== 'none', 'the empty line');
  } finally { host.remove(); delete window.__app; }
});

test('off the app every indexed repo is asked, and the arrow leaves for the Search view at the query', async () => {
  const { host, d } = await mount();
  try {
    d.openFloor('search');
    await until(() => !!host.querySelector('[data-fab-search-form]'));
    CALLS = [];
    ANSWER = { hits: [], total: 0, note: '' };
    await submit(host, 'design notes');
    assert.equal(CALLS[0].repos, null);
    d.floorSearchModeSet('contents');
    await tick(2);
    assert.equal(host.querySelector('[data-fab-search-view]').getAttribute('href'),
      'https://mehrlander.github.io/web-tools/app/?view=search&sq=design+notes&smode=contents');
  } finally { host.remove(); }
});

test('without a token the page says so and asks nothing', async () => {
  const { host, d } = await mount();
  d._savedToken = () => '';
  try {
    d.openFloor('search');
    await until(() => !!host.querySelector('[data-fab-search-form]'));
    CALLS = [];
    await submit(host, 'x');
    assert.equal(CALLS.length, 0);
    assert.match(host.querySelector('[data-fab-search-note]').textContent, /GitHub token/);
  } finally { host.remove(); }
});
