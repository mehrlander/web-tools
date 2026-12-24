// The floor panel's Questions page: the newest questions of
// lists/questions.json, one row per question however often it was asked
// (items sharing a `repeat` id), newest first, each the newest asking's words
// and age, linking to the turn it was asked in, with one emoji per session it
// was asked in and a count where it was asked there more than once. A mark
// opens the shared panel-tip on that session's askings. Read on opening the
// page, at most once a minute, again on the bar's refresh, and not at all
// without a token.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/peek.js', 'lib/kits/swipe-deck.js',
  'lib/kits/repo-address.js', 'lib/kits/watch-feed.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/lists.js', 'lib/kits/panel-tip.js',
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
  const host = window.document.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  return { host, d: Alpine.$data(host.firstElementChild) };
};
// The tab's own state lives in its component (floor-questions.js), mounted
// in the page box once the tab is shown.
const tab = (host) => { const el = host.querySelector('[data-fab-floor-part="questions"]'); return el ? Alpine.$data(el) : {}; };

test('the Questions page draws one row per question, its sessions as emoji flair', async () => {
  const { host, d } = await mount();
  try {
    let reads = 0;
    d._savedToken = () => 'token';
    window.GH = window.GH || function GH(o) { Object.assign(this, o); };
    d._age = () => '5m';
    d._findSeats = async () => ({ search: '🔎', content: '📚' });
    window.Lists.read = async (reg, path) => { reads++; assert.equal(path, 'lists/questions.json'); return { header: {}, items: ITEMS }; };
    // The rollup's titles, for a session whose item stores none (q-old's).
    window.RepoSessionsCache.readSlimTopics = async (gh) => { assert.equal(gh.ref, 'background'); return { doc: { sessions: { bbbbbbbb: { title: 'Slow boot' } } } }; };
    d.openFloor('questions');
    await tick(3); await new Promise(r => setTimeout(r, 30));
    assert.equal(reads, 1, 'read on opening: ' + tab(host).floorQuestionsError);
    assert.equal(d.floorShown, 'questions', 'a list of the Prompts tab');
    const page = host.querySelector('[data-fab-floor-list="questions"]');
    const rows = [...page.querySelectorAll('[data-fab-question]')];
    assert.deepEqual(rows.map(r => r.dataset.fabQuestion), ['q-new', 'r-sub', 'q-old'], 'newest first, a repeat as one row, a blank question dropped');
    const link = rows[0].querySelector('[data-fab-question-link]');
    assert.equal(link.getAttribute('href'), TURN, 'the question links to its turn');
    assert.match(link.textContent, /Did a repo move\?/);
    assert.equal(link.getAttribute('aria-label'), 'Did a repo move? Is that the problem?', 'the whole text for a screen reader');
    assert.equal(rows[0].querySelectorAll('[data-fab-question-hit]').length, 0, 'no hit rows: the flair carries the session');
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
    await tick(3); await new Promise(r => setTimeout(r, 20)); await tick(2);
    assert.equal(d.findTip && d.findTip.list, 'questions');
    assert.equal(d.findTip.kind, 'aaaaaaaa');
    const tip = window.document.querySelector('[data-fab-find-tip]');
    const asks = [...tip.querySelectorAll('[data-part="ask"]')];
    assert.deepEqual(asks.map(a => a.getAttribute('href')), ['s2', 's1'].map(at => turn('aaaaaaaa', at).url), "that session's askings, newest first, each to its turn");
    assert.match(asks[0].textContent, /“Where are we on sub sessions versus sub agents\?”/);
    assert.match(tip.querySelector('[data-part="asks-head"]').textContent, /Asked in Search, 2 times/);
    sub.querySelector('[data-fab-question-session="aaaaaaaa"]').click(); await tick(2);
    assert.equal(d.findTip, null, 'a second tap closes it');

    sub.querySelector('[data-fab-question-session="eeeeeeee"]').click();
    await tick(3); await new Promise(r => setTimeout(r, 20)); await tick(2);
    const head = tip.querySelector('[data-part="asks-head"]');
    assert.equal(head.textContent.replace(/\s+/g, ' ').trim(), '⛺ Asked in House Policies', "a tent opens its session's title");
    assert.match(head.getAttribute('href'), /pages\/session\.html#id=eeeeeeee$/, 'which links the session');
    d.findTipShut(); await tick(2);

    d.findTipToggle(tab(host).floorQuestions.find(q => q.id === 'r-sub'), sub);
    await tick(3); await new Promise(r => setTimeout(r, 20)); await tick(2);
    const who = [...tip.querySelectorAll('[data-part="ask-session"]')];
    assert.deepEqual(who.map(a => a.textContent.replace(/\s+/g, ' ').trim()),
      ['📚 Content', '🔎 Search', '⛺ Cross-repo cleanup', '🔎 Search', '⛺ House Policies'], 'from the words, each asking names its session');
    assert.match(who[2].getAttribute('href'), /pages\/session\.html#id=cccccccc$/, 'and links it');
    d.findTipShut(); await tick(2);

    d.openFloor('branches'); await tick(2);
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

test('a restated question leads its row, over the owner\'s words in the panel-tip', async () => {
  const { host, d } = await mount();
  try {
    const RESTATED = 'Do you see the naming work Gemini says it added to main?';
    const items = [
      { id: 'q-see', text: 'Do you see?', cue: 'Do you see?', restated: RESTATED, session: 'aaaaaaaa', created_at: ago(5), hits: [turn('aaaaaaaa', 'r1')] },
      { id: 'q-bare', text: 'Can you see? Is it on?', cue: 'Can you see?', session: 'bbbbbbbb', created_at: ago(6), hits: [turn('bbbbbbbb', 'r2')] },
      // questions.py writes "" where the conversation does not settle what is meant.
      { id: 'q-unsettled', text: 'Is that right?', cue: 'Is that right?', restated: '', session: 'cccccccc', created_at: ago(7), hits: [turn('cccccccc', 'r3')] },
    ];
    d._savedToken = () => 'token';
    window.GH = window.GH || function GH(o) { Object.assign(this, o); };
    d._age = () => '5m';
    d._findSeats = async () => ({});
    window.Lists.read = async () => ({ header: {}, items });
    window.RepoSessionsCache.readSlimTopics = async () => ({ doc: { sessions: {} } });
    d.openFloor('questions');
    await tick(3); await new Promise(r => setTimeout(r, 30));
    const page = host.querySelector('[data-fab-floor-list="questions"]');
    const link = (id) => page.querySelector(`[data-fab-question="${id}"] [data-fab-question-link]`);
    assert.equal(link('q-see').textContent, RESTATED);
    assert.equal(link('q-see').getAttribute('aria-label'), RESTATED);
    assert.equal(link('q-see').getAttribute('href'), turn('aaaaaaaa', 'r1').url, 'still linking to its turn');
    assert.match(link('q-see').className, /line-clamp-3/);
    for (const [id, cue, text] of [['q-bare', 'Can you see?', 'Can you see? Is it on?'], ['q-unsettled', 'Is that right?', 'Is that right?']]) {
      assert.equal(link(id).textContent, cue, id + ' shows its cue');
      assert.equal(link(id).getAttribute('aria-label'), text);
      assert.match(link(id).className, /truncate/, id + ' keeps its one line');
    }

    const open = async (id) => {
      page.querySelector(`[data-fab-question="${id}"] [data-fab-question-session]`).click();
      await tick(3); await new Promise(r => setTimeout(r, 20)); await tick(2);
      const tip = window.document.querySelector('[data-fab-find-tip]');
      const restated = tip.querySelector('[data-part="restated"]');
      return { restated: restated.style.display === 'none' ? null : restated.textContent, ask: tip.querySelector('[data-part="ask"]').textContent };
    };
    const see = await open('q-see');
    assert.equal(see.restated, RESTATED);
    assert.match(see.ask, /“Do you see\?”/, "the owner's words, one tap from the row");
    d.findTipShut(); await tick(2);
    const bare = await open('q-bare');
    assert.equal(bare.restated, null, 'no restated line where the item has none');
    assert.match(bare.ask, /“Can you see\? Is it on\?”/);
  } finally { host.remove(); }
});
