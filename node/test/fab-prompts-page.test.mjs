// The floor panel's Prompts page (lib/alpineComponents/floor-prompts.js,
// whose header states the behavior): row order, the turn link, the exact
// question join, the approximate find placement, the panel-tip, the reads
// and the no-token case.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/peek.js', 'lib/kits/swipe-deck.js',
  'lib/kits/repo-address.js', 'lib/kits/watch-feed.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/lists.js', 'lib/kits/panel-tip.js',
  'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js', 'lib/alpineComponents/floor-prompts.js',
]);

const SITE = 'https://mehrlander.github.io/web-tools/';
const PROMPTS = [
  { session: 'aaaaaaaa', created_at: '2026-12-20T10:00:00.000Z', text: 'Why is the floor slow? Add a tab.', questions: ['q-aaaaaaaa-20261220-100000'] },
  { session: 'aaaaaaaa', created_at: '2026-12-20T09:00:00.000Z', text: 'Find the session about acronyms.' },
  { session: 'bbbbbbbb', created_at: '2026-12-20T11:00:00.000Z', text: 'Go ahead.' },
  { session: 'aaaaaaaa', created_at: '2026-12-19T08:00:00.000Z', text: 'Older prompt.', questions: ['q-missing'] },
];
const QUESTIONS = [
  { id: 'q-aaaaaaaa-20261220-100000', text: 'Why is the floor slow?', cue: 'Why is the floor slow?', session: 'aaaaaaaa',
    created_at: '2026-12-20T10:00:00.000Z', hits: [{ kind: 'page', url: SITE + 'pages/turn.html#id=aaaaaaaa&at=2026-12-20T10:00:00.000Z', title: 'Turn' }] },
];
const FINDS = [
  { id: 'f-acronyms', cue: 'The **acronyms** session', session: 'aaaaaaaa', created_at: '2026-12-20T09:01:00Z' },
  { id: 'f-early', cue: 'Before every prompt', session: 'aaaaaaaa', created_at: '2026-12-01T00:00:00Z' },
  { id: 'f-elsewhere', cue: 'Another session', session: 'cccccccc', created_at: '2026-12-20T09:30:00Z' },
];

const mount = async () => {
  const host = window.document.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  return { host, d: Alpine.$data(host.firstElementChild) };
};
const tab = (host) => { const el = host.querySelector('[data-fab-floor-part="prompts"]'); return el ? Alpine.$data(el) : {}; };

test('the Prompts page draws one row per prompt, newest first, with question and find marks', async () => {
  const { host, d } = await mount();
  try {
    const reads = [];
    d._savedToken = () => 'token';
    window.GH = window.GH || function GH(o) { Object.assign(this, o); };
    d._age = () => '5m';
    d._findSeats = async () => ({});
    window.Lists.read = async (reg, path) => {
      reads.push(path);
      if (path === 'lists/prompts.json') return { header: { window: { oldest: '2026-12-19T08:00:00.000Z' } }, items: PROMPTS };
      if (path === 'lists/questions.json') return { header: {}, items: QUESTIONS };
      if (path === 'lists/finds.json') return { header: {}, items: FINDS };
      throw new Error('unexpected ' + path);
    };
    d.openFloor('prompts');
    await tick(3); await new Promise(r => setTimeout(r, 30));
    assert.deepEqual(reads.sort(), ['lists/finds.json', 'lists/prompts.json', 'lists/questions.json'], 'read on opening: ' + tab(host).floorPromptsError);
    assert.ok(window.FabParts.floorViews.some(v => v.key === 'prompts' && v.label === 'Prompts'), 'a floor view');
    const page = host.querySelector('[data-fab-floor-page="prompts"]');
    const rows = [...page.querySelectorAll('[data-fab-prompt]')];
    assert.deepEqual(rows.map(r => r.dataset.fabPrompt), ['bbbbbbbb@2026-12-20T11:00:00.000Z', 'aaaaaaaa@2026-12-20T10:00:00.000Z',
                                                          'aaaaaaaa@2026-12-20T09:00:00.000Z', 'aaaaaaaa@2026-12-19T08:00:00.000Z'], 'newest first');
    const link = rows[1].querySelector('[data-fab-prompt-link]');
    assert.equal(link.getAttribute('href').endsWith('pages/turn.html#id=aaaaaaaa&at=2026-12-20T10%3A00%3A00.000Z'), true, 'links to its turn: ' + link.getAttribute('href'));
    assert.match(link.textContent, /Why is the floor slow\?/);
    assert.equal(rows[1].querySelector('[data-fab-prompt-session]').textContent, d._sessionEmoji('aaaaaaaa'), "the session's emoji");
    const shown = (row, sel) => { const m = row.querySelector(sel); return m.style.display === 'none' ? '' : m.textContent.trim(); };
    assert.equal(shown(rows[1], '[data-fab-prompt-questions]'), '1', 'one question, joined by id');
    assert.equal(shown(rows[3], '[data-fab-prompt-questions]'), '', 'an id the questions list lacks draws no mark');
    assert.equal(shown(rows[2], '[data-fab-prompt-finds]'), '~1', 'the find filed after this prompt and before the next, marked approximate');
    assert.equal(shown(rows[1], '[data-fab-prompt-finds]'), '', 'no find near the later prompt');
    const placed = tab(host).floorPrompts.flatMap(r => r.finds.map(f => f.key));
    assert.deepEqual(placed, ['f-acronyms'], 'a find older than every prompt of its session, or of a session not listed, is left off');
    assert.equal(page.querySelectorAll('[title]').length, 0, 'no native title on the page');

    rows[2].querySelector('[data-fab-prompt-finds]').click();
    await tick(3); await new Promise(r => setTimeout(r, 20)); await tick(2);
    const tip = window.document.querySelector('[data-fab-prompts-tip]');
    assert.ok(tab(host).promptsTip, 'the panel-tip opens');
    assert.match(tip.textContent, /A find near this prompt/);
    assert.match(tip.textContent, /Approximate/);
    assert.match(tip.textContent, /The acronyms session/, 'the cue without its bold marks');
    rows[2].querySelector('[data-fab-prompt-finds]').click(); await tick(2);
    assert.equal(tab(host).promptsTip, null, 'a second tap closes it');

    d.openFloor('branches'); await tick(2);
    d.openFloor('prompts'); await tick(2);
    assert.equal(reads.length, 3, 'not again within the minute');
    d.floorRefresh(); await tick(2); await new Promise(r => setTimeout(r, 10));
    assert.equal(reads.length, 6, 'the refresh button reads again');
    assert.equal(d.floorRefreshTip, 'Read the prompts again');
  } finally { host.remove(); }
});

test('without a token the Prompts page says so and reads nothing', async () => {
  const { host, d } = await mount();
  try {
    let reads = 0;
    d._savedToken = () => '';
    window.Lists.read = async () => { reads++; return { items: [] }; };
    d.openFloor('prompts');
    await tick(3);
    assert.equal(reads, 0);
    assert.match(host.querySelector('[data-fab-prompts]').textContent, /Save a GitHub token to read the prompts: they are in a private repository\./);
  } finally { host.remove(); }
});

test('Finds and Questions are lists of the Prompts tab, and their old addresses open them', async () => {
  const { host, d } = await mount();
  try {
    d._savedToken = () => '';
    assert.equal(window.FabParts.floorViews.map(v => v.key).filter(k => ['prompts', 'finds', 'questions'].includes(k)).join(), 'prompts', 'one pill');
    d.floorAddress({ tab: 'finds', find: 'f-acronyms' }); await tick(3); await new Promise(r => setTimeout(r, 60));
    assert.deepEqual([d.bottom, d.floorList, d.floorShown], ['prompts', 'finds', 'finds']);
    const lists = () => [...host.querySelectorAll('[data-fab-floor-list]')].filter(e => e.style.display !== 'none').map(e => e.dataset.fabFloorList);
    assert.deepEqual(lists(), ['finds'], 'one list shows');
    host.querySelector('[data-fab-floor-list-pick="questions"]').click(); await tick(3); await new Promise(r => setTimeout(r, 60));
    assert.deepEqual([d.bottom, d.floorShown, ...lists()], ['prompts', 'questions', 'questions']);
    d.openFloor('new'); await tick(2);
    assert.equal(d.floorShown, 'new');
  } finally { host.remove(); }
});
