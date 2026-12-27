// The floor panel's Questions page: the newest questions of
// lists/questions.json, one row per question however often it was asked
// (items sharing a `repeat` id), newest first, each the newest asking's words
// and age, linking to the turn it was asked in, with one emoji per session it
// was asked in and a count where it was asked there more than once. A mark
// opens the shared panel-tip on that session's askings. Read on opening the
// page, at most once a minute, again on the bar's refresh, and not at all
// without a token. A later visit shows this device's copy first, with its age
// (kits/fab-finds.js _listRead, whose Prompts cases are in
// fab-prompts-page.test.mjs).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { makeWindow, startAlpine, mount as mountOn, tick, until } from './bootstrap.mjs';
import { files, github, later } from './lists-github.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/peek.js', 'lib/kits/swipe-deck.js',
  'lib/kits/repo-address.js', 'lib/kits/watch-feed.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/lists.js', 'lib/kits/user-calls.js', 'lib/kits/kept-files.js', 'lib/kits/panel-tip.js',
  'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js', 'lib/alpineComponents/floor-questions.js',
]);

const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const TURN = 'https://mehrlander.github.io/web-tools/pages/turn.html#id=aaaaaaaa&at=2026-12-08T20:00:00.000Z';
const turn = (short, at) => ({ kind: 'page', url: `https://mehrlander.github.io/web-tools/pages/turn.html#id=${short}&at=${at}`, title: 'Turn' });
const ITEMS = [
  { id: 'q-old', text: 'Why is it slow?', cue: 'Why is it slow?', session: 'bbbbbbbb', created_at: ago(60 * 24 * 2),
    hits: [{ kind: 'session', url: 'https://claude.ai/code/session_2', title: 'Session bbbbbbbb' }] },
  { id: 'q-new', text: 'Did a repo move? Is that the problem?', cue: 'Did a repo move?', session: 'aaaaaaaa', created_at: ago(5), asked: { standing: 'Search' },
    hits: [{ kind: 'session', url: 'https://claude.ai/code/session_1', title: 'Search standing session' },
           { kind: 'page', url: TURN, title: 'Turn 2026-12-08 20:00Z' }] },
  { id: 'q-blank', text: ' ', created_at: ago(1) },
  // One question asked five times: twice in Search, once in Content, once each
  // in two sessions that are not standing.
  { id: 'q-sub1', text: 'How do sub sessions work compared to subagents?', cue: 'How do sub sessions work compared to subagents?', session: 'aaaaaaaa',
    created_at: ago(60 * 24 * 5), asked: { standing: 'Search' }, repeat: 'r-sub', hits: [turn('aaaaaaaa', 's1')] },
  { id: 'q-sub2', text: 'Where are we on sub sessions versus sub agents?', cue: 'Where are we on sub sessions versus sub agents?', session: 'aaaaaaaa',
    created_at: ago(60 * 24 * 3), asked: { standing: 'Search' }, repeat: 'r-sub', hits: [turn('aaaaaaaa', 's2')] },
  { id: 'q-sub3', text: 'Sub sessions or subagents, which?', cue: 'Sub sessions or subagents, which?', session: 'cccccccc',
    created_at: ago(60 * 24 * 4), asked: { title: 'Cross-repo cleanup' }, repeat: 'r-sub', hits: [turn('cccccccc', 's3')] },
  { id: 'q-sub4', text: 'Remind me how subagents and sub sessions differ?', cue: 'Remind me how subagents and sub sessions differ?', session: 'dddddddd',
    created_at: ago(60), asked: { standing: 'Content' }, repeat: 'r-sub', hits: [turn('dddddddd', 's4')] },
  { id: 'q-sub5', text: 'What is a sub session?', cue: 'What is a sub session?', session: 'eeeeeeee',
    created_at: ago(60 * 24 * 6), asked: { title: 'House Policies' }, repeat: 'r-sub', hits: [turn('eeeeeeee', 's5')] },
];

const mount = async () => {
  const { el: host, data: d } = await mountOn(window, '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>');
  return { host, d };
};
// The tab's own state lives in its component (floor-questions.js), mounted
// in the page box once the tab is shown.
const tab = (host) => { const el = host.querySelector('[data-fab-floor-part="questions"]'); return el ? Alpine.$data(el) : {}; };

test('the Questions page draws one row per question, its sessions as emoji flair', async () => {
  const { host, d } = await mount();
  try {
    const { reads } = github(window, files({ questions: { items: ITEMS } }));
    d._savedToken = () => 'token';
    d._age = () => '5m';
    d._findSeats = async () => ({ search: '🔎', content: '📚' });
    // The rollup's titles, for a session whose item stores none (q-old's).
    window.RepoSessionsCache.readSlimTopics = async (gh) => { assert.equal(gh.ref, 'background'); return { doc: { sessions: { bbbbbbbb: { title: 'Slow boot' } } } }; };
    d.openFloor('questions');
    await until(() => host.querySelector('[data-fab-question="q-old"] [aria-label="Asked in Slow boot"]') && !d.floorLoading, 'the rows, and the title the rollup holds');
    assert.deepEqual(reads, ['lists/questions.json'], 'read on opening: ' + tab(host).floorQuestionsError);
    assert.equal(d.floorShown, 'questions', 'a list of the Prompts tab');
    const page = host.querySelector('[data-fab-floor-list="questions"]');
    const rows = [...page.querySelectorAll('[data-fab-question]')];
    assert.deepEqual(rows.map(r => r.dataset.fabQuestion), ['q-new', 'r-sub', 'q-old'], 'newest first, a repeat as one row, a blank question dropped');
    const link = rows[0].querySelector('[data-fab-question-link]');
    assert.equal(link.getAttribute('href'), TURN, 'the question links to its turn');
    assert.match(link.textContent, /Did a repo move\?/);
    assert.equal(link.getAttribute('aria-label'), 'Did a repo move? Is that the problem?', 'the whole text for a screen reader');
    assert.equal(rows[0].querySelectorAll('a').length, 1, 'and nothing else in the row does: the flair carries the session');
    assert.match(rows[2].querySelector('a').getAttribute('href'), /pages\/session\.html#id=bbbbbbbb$/, 'one whose turn is not known links to its session');
    assert.equal(page.querySelectorAll('[title]').length, 0, 'no native title on the page');

    const marks = (row) => [...row.querySelectorAll('[data-fab-question-session]')].map(m => {
      const [emoji, , count] = m.querySelectorAll('span, i');
      return emoji.textContent + (count.style.display === 'none' ? '' : count.textContent);
    });
    assert.deepEqual(marks(rows[0]), ['🔎'], "a standing session's seat emoji, no count when asked once");
    const sub = rows[1];
    assert.equal(sub.dataset.times, '5');
    assert.match(sub.querySelector('[data-fab-question-link]').textContent, /Remind me how subagents/, "the newest asking's words lead");
    assert.deepEqual(marks(sub), ['📚', '🔎2', '⛺', '⛺'], 'one emoji per session, newest first, with a count where asked more than once');
    assert.deepEqual(marks(rows[2]), ['⛺'], 'a session that is not standing takes the tent');
    assert.equal(page.querySelector('[data-fab-question="q-old"] [data-fab-question-session]').getAttribute('aria-label'), 'Asked in Slow boot',
      'with no title on the item, the one the rollup holds');
    assert.deepEqual([...sub.querySelectorAll('[data-fab-question-session]')].slice(2).map(m => m.getAttribute('aria-label')),
      ['Asked in Cross-repo cleanup', 'Asked in House Policies'], 'and each tent names its own session');
    const em = sub.querySelector('[data-fab-question-session] span');
    assert.match(em.className, /text-\[13px\]/, "the emoji at the Sessions view's emoji size");
    sub.querySelector('[data-fab-question-session="aaaaaaaa"]').click();
    const tip = window.document.querySelector('[data-fab-find-tip]');
    await until(() => tip.querySelector('[data-part="ask"]'), 'the askings');
    assert.equal(d.findTip && d.findTip.list, 'questions');
    assert.equal(d.findTip.kind, 'aaaaaaaa');
    const asks = [...tip.querySelectorAll('[data-part="ask"]')];
    assert.deepEqual(asks.map(a => a.getAttribute('href')), ['s2', 's1'].map(at => turn('aaaaaaaa', at).url), "that session's askings, newest first, each to its turn");
    assert.match(asks[0].textContent, /“Where are we on sub sessions versus sub agents\?”/);
    assert.match(tip.querySelector('[data-part="asks-head"]').textContent, /Asked in Search, 2 times/);
    sub.querySelector('[data-fab-question-session="aaaaaaaa"]').click(); await tick(2);
    assert.equal(d.findTip, null, 'a second tap closes it');

    sub.querySelector('[data-fab-question-session="eeeeeeee"]').click();
    const head = await until(() => { const h = tip.querySelector('[data-part="asks-head"]'); return /House Policies/.test(h?.textContent) && h; }, 'the session\'s title');
    assert.equal(head.textContent.replace(/\s+/g, ' ').trim(), '⛺ Asked in House Policies', "a tent opens its session's title");
    assert.match(head.getAttribute('href'), /pages\/session\.html#id=eeeeeeee$/, 'which links the session');
    d.findTipShut(); await tick(2);

    d.findTipToggle(tab(host).floorQuestions.find(q => q.id === 'r-sub'), sub);
    const named = () => [...tip.querySelectorAll('[data-part="ask-session"]')];
    const who = await until(() => named().length === 5 && named(), 'every asking');
    assert.deepEqual(who.map(a => a.textContent.replace(/\s+/g, ' ').trim()),
      ['📚 Content', '🔎 Search', '⛺ Cross-repo cleanup', '🔎 Search', '⛺ House Policies'], 'from the words, each asking names its session');
    assert.match(who[2].getAttribute('href'), /pages\/session\.html#id=cccccccc$/, 'and links it');
    d.findTipShut(); await tick(2);

    d.openFloor('branches'); await tick(2);
    d.openFloor('questions'); await tick(2);
    assert.equal(reads.length, 1, 'not again within the minute');
    d.floorRefresh(); await until(() => reads.length > 1 && !d.floorLoading, 'the refresh');
    assert.deepEqual(reads.slice(1), ['git/trees/main:lists'], 'the refresh button reads again');
    assert.equal(d.floorRefreshTip, 'Read the questions again');
  } finally { host.remove(); }
});

test('without a token the Questions page says so and reads nothing', async () => {
  const { host, d } = await mount();
  try {
    const { reads } = github(window, {});
    d._savedToken = () => '';
    d.openFloor('questions');
    await tick(3);
    assert.equal(reads.length, 0);
    assert.match(host.querySelector('[data-fab-questions]').textContent, /Save a GitHub token to read the questions: they are in a private repository\./);
  } finally { host.remove(); }
});

test('a restated question leads its row, over the owner\'s words in the panel-tip', async () => {
  window.localStorage.clear();
  const { host, d } = await mount();
  try {
    const RESTATED = 'Do you see the naming work Gemini says it added to main?';
    github(window, files({ questions: { items: [
      { id: 'q-see', text: 'Do you see?', cue: 'Do you see?', restated: RESTATED, session: 'aaaaaaaa', created_at: ago(5), hits: [turn('aaaaaaaa', 'r1')] },
      { id: 'q-bare', text: 'Can you see? Is it on?', cue: 'Can you see?', session: 'bbbbbbbb', created_at: ago(6), hits: [turn('bbbbbbbb', 'r2')] },
      // "" says the conversation does not settle what is meant.
      { id: 'q-unsettled', text: 'Is that right?', cue: 'Is that right?', restated: '', session: 'cccccccc', created_at: ago(7), hits: [turn('cccccccc', 'r3')] },
    ] } }));
    d._savedToken = () => 'token';
    d._findSeats = async () => ({});
    d._askedTitles = async () => false;
    d.openFloor('questions');
    await until(() => host.querySelectorAll('[data-fab-question]').length === 3 && !d.floorLoading, 'the rows');
    const link = (id) => host.querySelector(`[data-fab-question="${id}"] [data-fab-question-link]`);
    assert.equal(link('q-see').textContent, RESTATED);
    assert.equal(link('q-see').getAttribute('aria-label'), RESTATED);
    assert.equal(link('q-see').getAttribute('href'), turn('aaaaaaaa', 'r1').url, 'still linking to its turn');
    assert.match(link('q-see').className, /line-clamp-3/);
    for (const [id, cue, text] of [['q-bare', 'Can you see?', 'Can you see? Is it on?'], ['q-unsettled', 'Is that right?', 'Is that right?']]) {
      assert.equal(link(id).textContent, cue, id + ' shows its cue');
      assert.equal(link(id).getAttribute('aria-label'), text);
      assert.match(link(id).className, /truncate/, id + ' keeps its one line');
    }

    const open = async (id, words) => {
      host.querySelector(`[data-fab-question="${id}"] [data-fab-question-session]`).click();
      const tip = window.document.querySelector('[data-fab-find-tip]');
      const ask = await until(() => { const a = tip.querySelector('[data-part="ask"]'); return a?.textContent.includes(words) && a; }, 'the asking');
      const restated = tip.querySelector('[data-part="restated"]');
      return { restated: restated.style.display === 'none' ? null : restated.textContent, ask: ask.textContent };
    };
    const see = await open('q-see', 'Do you see');
    assert.equal(see.restated, RESTATED);
    assert.match(see.ask, /“Do you see\?”/, "the owner's words, one tap from the row");
    d.findTipShut(); await tick(2);
    const bare = await open('q-bare', 'Can you see');
    assert.equal(bare.restated, null, 'no restated line where the item has none');
    d.findTipShut();
  } finally { host.remove(); }
});

test('?questions= names a list among an inquiry\'s materials, and no other file', () => {
  const src = readFileSync(join(repoRoot, 'lib/alpineComponents/floor-questions.js'), 'utf8');
  const at = (search) => new Function('location', src.match(/const LIST_AT = [\s\S]*?\n\}\)\(\);/)[0] + ' return LIST_AT;')({ search });
  const sample = 'inquiries/materials/an-inquiry-abc123/2026-12-27-sample.json';
  assert.equal(at('?floor=questions&questions=' + sample), sample);
  for (const s of ['', '?questions=', '?questions=state/sessions.json', '?questions=inquiries/materials/../../state/x.json', '?questions=inquiries/materials/a/b.md'])
    assert.equal(at(s), 'lists/questions.json', s);
});

// ── A later visit ───────────────────────────────────────────────────────────
const visit = async () => {
  const { host, d } = await mount();
  d._savedToken = () => 'token';
  d._findSeats = async () => ({});
  d._askedTitles = async () => false;
  d.openFloor('questions');
  await until(() => host.querySelector('[data-fab-floor-part="questions"]'), 'the tab');
  return { host, d, rows: () => [...host.querySelectorAll('[data-fab-question]')],
           note: () => { const n = host.querySelector('[data-fab-floor-note]'); return n.style.display === 'none' ? '' : n.textContent; },
           // The read over, and the frame x-show hides the age on.
           quiet: async () => { await tick(2); await until(() => !d.floorLoading, 'the read'); await new Promise(r => window.requestAnimationFrame(r)); await tick(1); } };
};

test('a later visit shows the questions at once with their age, and draws only the one that is new', async () => {
  window.localStorage.clear();
  const g = github(window, files({ questions: { items: ITEMS } })), first = await visit();
  await first.quiet(); first.host.remove(); await tick(2);
  const gate = later();
  g.wait = gate.wait; g.reads.length = 0;
  const v = await visit();
  try {
    await until(() => v.rows().length === 3 && v.note(), 'the kept rows');
    assert.equal(v.note(), 'as of 2h ago');
    assert.equal(v.d.floorLoading, true);
    const was = v.rows();
    was[1].querySelector('[data-fab-question-session="aaaaaaaa"]').click();
    await until(() => v.d.findTip, 'the panel-tip');
    g.texts['lists/questions.json'] = JSON.stringify({ items: [...ITEMS, { id: 'q-newest', text: 'A new one?', session: 'aaaaaaaa', created_at: ago(0), hits: [] }] });
    gate.go(); await v.quiet();
    assert.equal(v.note(), '');
    assert.equal(v.rows()[0].dataset.fabQuestion, 'q-newest');
    assert.deepEqual(v.rows().slice(1), was, 'the same rows under it');
    assert.equal(v.d.findTip?.kind, 'aaaaaaaa', 'the panel-tip stays');
    assert.deepEqual(g.reads, ['git/trees/main:lists', 'blob']);
    v.d.findTipShut();
    g.down = 0; v.d.floorRefresh();
    await until(() => v.note() === 'as of 2h ago. Could not refresh: GitHub did not answer', 'the reason, with the age');
    assert.equal(v.rows().length, 4);
  } finally { v.host.remove(); }
});

test('a first read that fails and a list with no question do not look alike', async () => {
  window.localStorage.clear();
  const g = github(window, files({ questions: { items: [] } }));
  g.down = 500;
  const v = await visit();
  const says = () => [...v.host.querySelectorAll('[data-fab-questions] .text-sm.px-1')].filter(e => e.style.display !== 'none').map(e => e.textContent).join();
  try {
    await until(() => says() === 'Could not read the questions: GitHub had a fault of its own (500)', 'the reason');
    g.down = null; v.d.floorRefresh();
    await until(() => says() === 'No question is logged.', 'the empty list');
  } finally { v.host.remove(); }
});
