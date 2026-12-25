// The floor panel's Prompts page (lib/alpineComponents/floor-prompts.js,
// whose header states the behavior): row order, the turn link, the exact
// question join, the approximate find placement, the panel-tip, the reads,
// the no-token case, and the rows of a later visit, shown from the device's
// copy (lib/kits/kept-files.js, whose own test is kept-files.test.mjs).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/peek.js', 'lib/kits/swipe-deck.js',
  'lib/kits/repo-address.js', 'lib/kits/watch-feed.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/lists.js', 'lib/kits/user-calls.js', 'lib/kits/kept-files.js', 'lib/kits/panel-tip.js',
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

// GitHub as the tab reads it: the three lists by path, their folder's tree and
// their blobs, each read counted. `down`, a status, refuses every read.
const files = (lists) => Object.fromEntries(Object.entries(lists).map(([k, l]) => ['lists/' + k + '.json', JSON.stringify(l)]));
const github = (texts) => {
  const g = { texts, reads: [], down: null };
  const sha = (t) => createHash('sha1').update(t).digest('hex'), enc = (t) => new TextEncoder().encode(t);
  const asked = async (what, answer) => {
    if (!/lists|blob/.test(what)) throw Object.assign(new Error('GitHub Error 404'), { status: 404 });   // another tab's
    g.reads.push(what);
    await g.wait;
    if (g.down != null) throw Object.assign(new Error('GitHub Error ' + g.down), { status: g.down });
    return answer();
  };
  window.GH = class GH {
    static FRESH = { cache: 'no-store' };
    static ago = () => '2h ago';
    constructor(o) { Object.assign(this, o); }
    get headers() { return { Authorization: 'Bearer ' + this.token }; }
    readRef() { return this.ref; }
    bytes(path) { return asked(path, () => { const b = enc(g.texts[path]); return { bytes: b, size: b.length, sha: sha(g.texts[path]) }; }); }
    req(path) { return asked(path, () => ({ tree: Object.entries(g.texts).map(([p, t]) => ({ path: p.slice(6), type: 'blob', sha: sha(t), size: enc(t).length })) })); }
    _blobBytes(s) { return asked('blob', () => enc(Object.values(g.texts).find(t => sha(t) === s))); }
  };
  return g;
};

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
    const { reads } = github(files({ prompts: { window: { oldest: '2026-12-19T08:00:00.000Z' }, items: PROMPTS }, questions: { items: QUESTIONS }, finds: { items: FINDS } }));
    d._savedToken = () => 'token';
    d._age = () => '5m';
    d._findSeats = async () => ({});
    d.openFloor('prompts');
    await tick(3); await new Promise(r => setTimeout(r, 30));
    assert.deepEqual([...reads].sort(), ['lists/finds.json', 'lists/prompts.json', 'lists/questions.json'], 'read on opening: ' + tab(host).floorPromptsError);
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
    const placed = [...tab(host).floorPrompts].flatMap(r => [...r.finds].map(f => f.key));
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
    assert.deepEqual(reads.slice(3), ['git/trees/main:lists'], 'the refresh button reads again, one read while nothing has moved');
    assert.equal(d.floorRefreshTip, 'Read the prompts again');
  } finally { host.remove(); }
});

test('without a token the Prompts page says so and reads nothing', async () => {
  const { host, d } = await mount();
  try {
    const { reads } = github({});
    d._savedToken = () => '';
    d.openFloor('prompts');
    await tick(3);
    assert.equal(reads.length, 0);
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

// ── A later visit ───────────────────────────────────────────────────────────
// Each mount is a visit over what the last one kept.
const visit = async () => {
  const { host, d } = await mount();
  d._savedToken = () => 'token';
  d._findSeats = async () => ({});
  d.openFloor('prompts');
  await until(() => host.querySelector('[data-fab-floor-part="prompts"]'), 'the tab');
  const q = (sel) => host.querySelector(sel), shown = (el) => !!el && el.style.display !== 'none';
  return { host, d, note: () => { const n = q('[data-fab-floor-note]'); return shown(n) ? n.textContent : ''; }, rows: () => [...host.querySelectorAll('[data-fab-prompt]')],
           body: () => [...q('[data-fab-prompts] [data-fab-floor-part]').querySelectorAll('.text-sm.px-1')].filter(shown).map(e => e.textContent).join(), // The read over, and what x-show puts off by a timer drawn.
           quiet: async () => { await tick(2); await until(() => d.floorShown === 'prompts' && !d.floorLoading, 'the read'); await new Promise(r => setTimeout(r, 30)); } };
};
const held = () => { let go; const wait = new Promise(r => { go = r; }); return { wait, go }; };
const kept = async (lists = { prompts: { items: PROMPTS }, questions: { items: QUESTIONS }, finds: { items: FINDS } }) => {
  window.localStorage.clear();
  const g = github(files(lists)), v = await visit();
  await v.quiet(); v.host.remove(); await tick(2);
  g.reads.length = 0;
  return g;
};

test('a later visit shows the rows at once with their age, and drops the age when GitHub says nothing moved', async () => {
  const g = await kept(), gate = held();
  g.wait = gate.wait;
  const v = await visit();
  try {
    await until(() => v.rows().length === 4 && v.note(), 'the kept rows');
    assert.equal(v.note(), 'as of 2h ago');
    assert.equal(v.d.floorLoading, true, 'while the ring says a read is under way');
    const was = v.rows();
    gate.go(); await v.quiet();
    assert.equal(v.note(), '');
    assert.deepEqual(v.rows(), was, 'the same rows');
    assert.deepEqual(g.reads, ['git/trees/main:lists']);
  } finally { v.host.remove(); }
});

test('what is new is drawn among the rows already there, and an open panel-tip and its row stay', async () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ session: 'aaaaaaaa', created_at: new Date(Date.UTC(2026, 11, 20) - i * 3600000).toISOString(), text: 'Prompt ' + i, questions: ['q' + i] }));
  const questions = { items: many.map((p, i) => ({ id: 'q' + i, text: 'Question ' + i, session: 'aaaaaaaa', created_at: p.created_at, hits: [] })) };
  const g = await kept({ prompts: { items: many }, questions, finds: { items: [] } }), gate = held();
  g.wait = gate.wait;
  const v = await visit();
  try {
    await until(() => v.rows().length === 20 && v.note(), 'the kept rows');
    const was = v.rows();
    await until(() => was[19].querySelector('[data-fab-prompt-questions]').textContent.trim() === '1', 'its mark');
    was[19].querySelector('[data-fab-prompt-questions]').click();
    await until(() => tab(v.host).promptsTip, 'the panel-tip');
    g.texts['lists/prompts.json'] = JSON.stringify({ items: [{ session: 'bbbbbbbb', created_at: '2026-12-21T00:00:00.000Z', text: 'New' }, { ...many[0], text: 'Edited' }, ...many.slice(1)] });
    gate.go(); await v.quiet();
    const now = v.rows();
    assert.equal(now.length, 21, 'the twenty and the new one');
    assert.deepEqual(now.slice(1), was, 'each row that was there is the same element');
    assert.match(now[0].textContent, /New/);
    assert.match(now[1].textContent, /Edited/);
    assert.match(tab(v.host).promptsTip.key, /^questions:/);
    assert.deepEqual(g.reads, ['git/trees/main:lists', 'blob'], 'one file moved, one file read');
  } finally { v.host.remove(); }
});

test('a refresh that fails keeps the rows, their age and the reason on screen, and the next one clears them', async () => {
  const g = await kept();
  g.down = 0;
  const v = await visit();
  try {
    await v.quiet();
    assert.equal(v.rows().length, 4);
    assert.equal(v.note(), 'as of 2h ago. Could not refresh: GitHub did not answer');
    assert.equal(v.body(), '', 'said once');
    g.down = null; v.d.floorRefresh(); await v.quiet();
    assert.equal(v.note(), '');
    g.down = 403; v.d.floorRefresh(); await v.quiet();
    assert.match(v.note(), /^as of 2h ago\. Could not refresh: GitHub refused the read \(403\)$/, 'rows read on this page have an age too, once a read of them fails');
  } finally { v.host.remove(); }
});

test('a first read that fails and a list with no prompt do not look alike', async () => {
  window.localStorage.clear();
  const g = github(files({ prompts: { items: [] }, questions: { items: [] }, finds: { items: [] } }));
  g.down = 404;
  const v = await visit();
  try {
    await v.quiet();
    assert.equal(v.body(), 'Could not read the prompts: GitHub has no such file, or this token cannot see it (404)');
    assert.equal(v.note(), '');
    g.down = null; v.d.floorRefresh(); await v.quiet();
    assert.equal(v.body(), 'No prompt is indexed.');
  } finally { v.host.remove(); }
});

test('a list beside the prompts that does not read leaves the prompts current and says which it was', async () => {
  window.localStorage.clear();
  const g = github(files({ prompts: { items: PROMPTS }, questions: { items: QUESTIONS }, finds: { items: FINDS } }));
  delete g.texts['lists/questions.json'];
  const bytes = window.GH.prototype.bytes;
  window.GH.prototype.bytes = function (p) { return p in g.texts ? bytes.call(this, p) : Promise.reject(Object.assign(new Error('GitHub Error 500'), { status: 500 })); };
  const v = await visit();
  try {
    await v.quiet();
    assert.equal(v.rows().length, 4);
    assert.equal(v.note(), 'Could not read the questions: GitHub Error 500');
    assert.equal(tab(v.host).floorPrompts[1].questions[0].label, 'Could not read the question');
  } finally { v.host.remove(); }
});
