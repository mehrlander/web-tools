// The floor panel's Questions page: the newest questions of
// lists/questions.json, newest first, each the question and its age, linking
// to the turn it was asked in, over the session it was asked in. Read on
// opening the page, at most once a minute, again on the bar's refresh, and
// not at all without a token.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/peek.js', 'lib/kits/swipe-deck.js',
  'lib/kits/repo-address.js', 'lib/kits/watch-feed.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/lists.js',
  'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
]);

const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const TURN = 'https://mehrlander.github.io/web-tools/pages/turn.html#id=aaaaaaaa&at=2026-12-08T20:00:00.000Z';
const ITEMS = [
  { id: 'q-old', text: 'Why is it slow?', cue: 'Why is it slow?', session: 'bbbbbbbb', created_at: ago(60 * 24 * 2),
    hits: [{ kind: 'session', url: 'https://claude.ai/code/session_2', title: 'Session bbbbbbbb' }] },
  { id: 'q-new', text: 'Did a repo move? Is that the problem?', cue: 'Did a repo move?', session: 'aaaaaaaa', created_at: ago(5),
    hits: [{ kind: 'session', url: 'https://claude.ai/code/session_1', title: 'Search standing session' },
           { kind: 'page', url: TURN, title: 'Turn 2026-12-08 20:00Z' }] },
  { id: 'q-blank', text: ' ', created_at: ago(1) },
];

const mount = async () => {
  const host = window.document.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  return { host, d: Alpine.$data(host.firstElementChild) };
};

test('the Questions page draws the newest questions, linking each to its turn', async () => {
  const { host, d } = await mount();
  try {
    let reads = 0;
    d._savedToken = () => 'token';
    window.GH = window.GH || function GH(o) { Object.assign(this, o); };
    d._age = () => '5m';
    window.Lists.read = async (reg, path) => { reads++; assert.equal(path, 'lists/questions.json'); return { header: {}, items: ITEMS }; };
    d.openFloor('questions');
    await tick(3); await new Promise(r => setTimeout(r, 30));
    assert.equal(reads, 1, 'read on opening: ' + d.floorQuestionsError);
    assert.ok(window.FabParts.floorViews.some(v => v.key === 'questions' && v.label === 'Questions'), 'a floor view');
    const page = host.querySelector('[data-fab-floor-page="questions"]');
    const rows = [...page.querySelectorAll('[data-fab-question]')];
    assert.deepEqual(rows.map(r => r.dataset.fabQuestion), ['q-new', 'q-old'], 'newest first, a blank question dropped');
    const link = rows[0].querySelector('[data-fab-question-link]');
    assert.equal(link.getAttribute('href'), TURN, 'the question links to its turn');
    assert.match(link.textContent, /Did a repo move\?/);
    assert.equal(link.querySelector('span').dataset.titleTip, 'Did a repo move? Is that the problem?', 'the whole text in a title-tip, not a native title (html-style rule 10)');
    assert.equal(link.querySelector('span').getAttribute('title'), null);
    const hits = [...rows[0].querySelectorAll('[data-fab-question-hit]')];
    assert.deepEqual(hits.map(h => h.dataset.kind), ['session'], 'the turn hit is the row link, not a row of its own');
    assert.match(hits[0].textContent, /Search standing session/);
    assert.match(rows[1].querySelector('[data-fab-question-link]').getAttribute('href'), /\/pages\/session\.html#id=bbbbbbbb$/, 'no turn hit: the session record');

    d.openFloor('calls'); await tick(2);
    d.openFloor('questions'); await tick(2);
    assert.equal(reads, 1, 'not again within the minute');
    d.floorRefresh(); await tick(2); await new Promise(r => setTimeout(r, 10));
    assert.equal(reads, 2, 'the refresh button reads again');
    assert.equal(d.floorRefreshTip, 'Read the questions again');
  } finally { host.remove(); }
});

test('without a token the Questions page says so and reads nothing', async () => {
  const { host, d } = await mount();
  try {
    let reads = 0;
    d._savedToken = () => '';
    window.Lists.read = async () => { reads++; return { items: [] }; };
    d.openFloor('questions');
    await tick(3);
    assert.equal(reads, 0);
    assert.match(host.querySelector('[data-fab-questions]').textContent, /Save a GitHub token to read the questions: they are in a private repository\./);
  } finally { host.remove(); }
});
