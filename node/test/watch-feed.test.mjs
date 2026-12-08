// kits/watch-feed.js, the data behind the FAB floor panel's Calls, Topics and Front
// tabs: open calls newest first; the companions the background branch's
// commit messages name, newest first and each once; and a companion's
// headlines, waiting lines, last closing state and flagged preferences.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const win = {};
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/watch-feed.js'), 'utf8'))(win);
const W = win.WatchFeed;

const commit = (sha, message, date) => ({ sha, commit: { message, committer: { date } } });

test('topicNames: newest first, each companion once, corrections skipped, "+N more" kept for a file read', () => {
  const { names, partial } = W.topicNames([
    commit('c5', 'topics: 2026-12-03-aaaaaaaa via Gemini daemon', '2026-12-04T10:00:00Z'),
    commit('c4', 'topics: correction to 2026-12-02-bbbbbbbb (status, claude:bbbbbbbb)', '2026-12-04T09:00:00Z'),
    commit('c3', 'topics: 2026-12-02-bbbbbbbb (+2 more) via Gemini daemon', '2026-12-04T08:00:00Z'),
    commit('c2', 'topics: 2026-12-03-aaaaaaaa via Gemini daemon', '2026-12-04T07:00:00Z'),
    commit('c1', 'Merge branch main', '2026-12-04T06:00:00Z'),
  ]);
  assert.deepEqual(names.map(n => n.name), ['2026-12-03-aaaaaaaa', '2026-12-02-bbbbbbbb']);
  assert.equal(names[1].path, 'sessions/topics/2026/12/2026-12-02-bbbbbbbb.json');
  assert.equal(names[1].short, 'bbbbbbbb');
  assert.deepEqual(partial, [{ sha: 'c3', at: '2026-12-04T08:00:00Z' }]);
  assert.deepEqual(W.pathsIn([{ filename: 'state/session-topics.json' },
    { filename: 'sessions/topics/2026/12/2026-12-01-cccccccc.json' },
    { filename: 'sessions/topics/2026/12/2026-12-01-cccccccc.corrections.jsonl' }]),
    ['sessions/topics/2026/12/2026-12-01-cccccccc.json']);
});

test('session: newest headlines first, open topics only, the latest closing state, flags newest first', () => {
  const doc = {
    day: '2026-12-03', short_id: 'aaaaaaaa', prs: { 'web-tools#12': { turns: [0] } }, title: 'A session', analyzed_at: '2026-12-04T10:00:00Z',
    agenda: [
      { topic: 'one', state: { glyph: '🟢', name: 'Ready to continue', line: '🟢 later', at: '2026-12-03T12:00:00Z' } },
      { topic: 'two', state: { glyph: '✍', name: 'Sign-off needed', line: '✍️ newest', at: '2026-12-03T15:00:00Z' } },
      { topic: 'three', state: null },
    ],
    topic_status: [
      { topic: 'one', status: 'done' },
      { topic: 'two', status: 'open', waits_on: 'owner', waiting: 'approval of the rule' },
    ],
    turns: [
      { turn: 0, at: '2026-12-03T10:00:00Z', headline: 'first', flags: [{ quote: 'No em dashes.', stance: 'dislike', about: 'em dashes' }] },
      { turn: 1, at: '2026-12-03T11:00:00Z', headline: null, flags: [] },
      { turn: 2, at: '2026-12-03T12:00:00Z', headline: 'third', flags: [{ quote: 'Keep it tight.', stance: 'like', about: 'tight prose' }] },
    ],
  };
  const s = W.session(doc, { turns: 3 });
  assert.equal(s.short, 'aaaaaaaa');
  assert.deepEqual(s.headlines.map(h => h.turn), [2, 0]);
  assert.deepEqual(s.waiting, [{ topic: 'two', waitsOn: 'owner', waiting: 'approval of the rule' }]);
  assert.equal(s.state.line, '✍️ newest');
  assert.deepEqual(s.flags.map(f => f.turn), [2, 0]);
  assert.deepEqual(s.prs, ['web-tools#12']);
  assert.equal(W.prKey('mehrlander/web-tools', 12), 'web-tools#12');
  const feed = W.flagFeed([s]);
  assert.equal(feed[0].short, 'aaaaaaaa');
  assert.equal(feed[0].title, 'A session');
  assert.equal(W.turnPage('aaaaaaaa', 2), 'pages/session.html#id=aaaaaaaa&turn=3');
  assert.equal(W.turnPage('aaaaaaaa'), 'pages/session.html#id=aaaaaaaa');
});

test('flagGroups: one quote leads once, its stances under it, in feed order', () => {
  const q = 'catching process faults in testing, not cluttering the UI with flags';
  const g = W.flagGroups([
    { short: 'aaaaaaaa', title: 'A', turn: 4, at: '2026-12-07T10:00:00Z', quote: q, stance: 'like', about: 'catching process faults in testing' },
    { short: 'aaaaaaaa', title: 'A', turn: 4, at: '2026-12-07T10:00:00Z', quote: q, stance: 'dislike', about: 'cluttering UI with process-fault flags' },
    { short: 'aaaaaaaa', title: 'A', turn: 4, at: '2026-12-07T10:00:00Z', quote: q, stance: 'like', about: 'catching process faults in testing' },
    { short: 'bbbbbbbb', title: 'B', turn: 1, at: '2026-12-06T10:00:00Z', quote: 'keep it short', stance: 'like', about: 'short rows' },
  ]);
  assert.equal(g.map(x => x.short + ':' + x.stances.map(s => s.stance).join('+')).join(), 'aaaaaaaa:like+dislike,bbbbbbbb:like');
  assert.equal(g[0].quote, q);
  assert.equal(g[0].turn, 4);
});

test('openCalls: open only, newest first', () => {
  const rows = W.openCalls([
    { id: 'a', open: true, created: '2026-12-01T00:00:00Z', question: 'Old?' },
    { id: 'b', open: false, created: '2026-12-03T00:00:00Z', question: 'Closed?' },
    { id: 'c', open: true, created: '2026-12-02T00:00:00Z', question: 'New?', kind: 'decision', session: 'cccccccc' },
  ]);
  assert.deepEqual(rows.map(r => r.id), ['c', 'a']);
  assert.equal(rows[0].kind, 'decision');
});

// ── The Front tab ──────────────────────────────────────────────────────────

test('callGroups: documentation calls apart from every other kind, order kept', () => {
  const g = W.callGroups([{ id: 'a', kind: 'decision' }, { id: 'b', kind: 'documentation' }, { id: 'c', kind: 'merge' }, { id: 'd', kind: 'documentation' }]);
  assert.deepEqual(g.decide.map(r => r.id), ['a', 'c']);
  assert.deepEqual(g.docs.map(r => r.id), ['b', 'd']);
});

test('renderItems: one row per file, pages apart from documents and data, each group capped', () => {
  const cards = [
    { key: 'k1', updatedAt: '2', seen: false, files: ['pages/a.html', 'docs/a.md', 'data/a.csv'] },
    { key: 'k2', updatedAt: '1', seen: true, files: ['pages/b.html', 'pages/c.html'] },
  ];
  const g = W.renderItems(cards, { cap: 2 });
  assert.deepEqual(g.pages.map(i => i.path), ['pages/a.html', 'pages/b.html']);
  assert.deepEqual(g.docs.map(i => [i.path, i.kind]), [['docs/a.md', 'doc'], ['data/a.csv', 'data']]);
  assert.equal(g.pages[1].seen, true);
  assert.equal(g.pages[0].key, 'k1:pages/a.html');
});

test('standing: the program-session entries any row spawned, started order, with their own and their workers\' branches', () => {
  const rows = [
    { id: 'p0000000', agent: 'https://claude.ai/code/session_P', spawned: [
      ['session_B', '🌱 Content', ['program-session', 'program:content'], '2026-12-02T00:00:00Z'],
      ['session_A', '🎙️ Sessions', ['program-session', 'program:sessions'], '2026-12-01T00:00:00Z'],
      ['session_X', 'worker: something', [], '2026-12-01T00:00:00Z'],
    ] },
    { id: 'bbbbbbbb', day: '2026-12-02', agent: 'https://claude.ai/code/session_B', state: 'look', ended: '2026-12-04T10:00:00Z',
      branches: ['claude/content'], spawned: [['session_W', 'Content worker: x', [], '2026-12-03T00:00:00Z']] },
    { id: 'wwwwwwww', agent: 'https://claude.ai/code/session_W', branches: ['claude/worker-x'] },
    { id: 'p2', agent: 'https://claude.ai/code/session_Q', spawned: [['session_B', '🌱 Content', ['program-session'], '2026-12-02T00:00:00Z']] },
  ];
  const s = W.standing(rows);
  assert.deepEqual(s.map(p => p.name), ['Sessions', 'Content']);
  assert.equal(s[1].icon, '🌱');
  assert.equal(s[1].program, 'content');
  assert.equal(s[1].short, 'bbbbbbbb');
  assert.equal(s[1].state, 'look');
  assert.deepEqual(s[1].branches, ['claude/content', 'claude/worker-x']);
  assert.equal(s[0].short, '', 'a standing session without a record of its own keeps its name');
});

test('ask: what a closing state asks of the owner', () => {
  assert.equal(W.ask('choice', 'Choice needed'), 'answer');
  assert.equal(W.ask('signoff', ''), 'answer');
  assert.equal(W.ask('look', ''), 'look');
  assert.equal(W.ask('ready', 'Ready to merge'), 'merge');
  assert.equal(W.ask('ready', 'Ready to continue'), 'working');
  assert.equal(W.ask('merged', ''), 'quiet');
  assert.equal(W.ask('', ''), 'quiet');
  assert.deepEqual(W.ASKS, ['answer', 'look', 'merge', 'working', 'quiet']);
});
