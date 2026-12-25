// kits/watch-feed.js, the data behind the Sessions view's Gemini tab and the
// FAB floor panel's Standing page and Recent cards: open calls newest first;
// the companions the background branch's commit messages name, newest first and each once; and a companion's
// headlines, waiting lines, last closing state and flagged preferences.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const win = {};
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/watch-feed.js'), 'utf8'))(win);
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/closing-state.js'), 'utf8'))(win);
const W = win.WatchFeed;

const commit = (sha, message, date) => ({ sha, commit: { message, committer: { date } } });

test('topicNames: newest first, each companion once, corrections skipped, "+N more" kept for a file read', () => {
  const { names, partial } = W.topicNames([
    commit('c5', 'topics: 2026-12-03-aaaaaaaa via Gemini daemon', '2026-12-04T10:00:00Z'),
    commit('c4', 'topics: correction to 2026-12-01-dddddddd (status, claude:dddddddd)', '2026-12-04T09:00:00Z'),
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

// ── The standing sessions ──────────────────────────────────────────────────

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
  assert.equal(s[1].row, rows[1], 'with its own record');
  assert.deepEqual(s[1].workers, [{ id: 'session_W', title: 'Content worker: x', at: '2026-12-03T00:00:00Z', row: rows[2] }]);
  assert.deepEqual([s[0].row, s[0].workers], [null, []]);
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

test('current: the later of the index\'s state and the companion\'s closing line', () => {
  const row = { state: 'pending', ended: '2026-12-24T23:00:00Z' };
  const last = (glyph, name, at) => ({ glyph, name, at, line: glyph + ' ' + name + ': see [the *draft*](https://x.y/z).' });
  // Said after the index's last Stop: the companion's state holds.
  assert.deepEqual(W.current(row, last('⚖', 'Choice needed', '2026-12-25T01:00:00Z')),
    { key: 'choice', lead: 'Choice needed', line: 'see the draft.', at: '2026-12-25T01:00:00Z' });
  // Said before it, and another state: the index's stands, with no line.
  assert.deepEqual(W.current(row, last('🟣', 'Merged', '2026-12-24T22:00:00Z')),
    { key: 'pending', lead: 'Pending', line: '', at: '' });
  // The same state: the line is the session's own sentence for it.
  assert.equal(W.current(row, last('🟡', 'Pending', '2026-12-24T22:59:00Z')).line, 'see the draft.');
  assert.deepEqual(W.current(null, null), { key: '', lead: '', line: '', at: '' });
});

// The Sessions view's Gemini tab states the reading the session-start hook
// gives as "Gemini is behind ..." (skills/hooks/topic-context.py): records
// waiting an hour or more after the last topic write, and whether the daemon
// did other work since (its topic reader stuck) or nothing (the daemon stopped).
test('geminiHealth: the hook\'s behind reading, from three commit lists', () => {
  const now = Date.parse('2026-12-17T20:00:00Z');
  const topicCommits = [
    commit('t2', 'topics: correction to 2026-12-17-aaaaaaaa (status, claude:aaaaaaaa)', '2026-12-17T19:00:00Z'),
    commit('t1', 'topics: 2026-12-17-bbbbbbbb (+1 more) via Gemini daemon', '2026-12-17T17:00:00Z'),
  ];
  const topics = W.lastTopicWrite(topicCommits);
  assert.equal(topics, '2026-12-17T17:00:00Z', 'a correction is not a topic write');
  const records = ['2026-12-17T19:30:00Z', '2026-12-17T18:10:00Z', '2026-12-17T16:00:00Z'];

  const idle = W.daemonCommit([commit('d1', 'Merge main', '2026-12-17T19:50:00Z'),
                               commit('d0', 'topics: 2026-12-17-bbbbbbbb (+1 more) via Gemini daemon', '2026-12-17T17:00:00Z')]);
  const stopped = W.geminiHealth({ topics, records, alive: idle, now });
  assert.equal(stopped.behind, true);
  assert.equal(stopped.stuck, false, 'no daemon commit since the topic write: the daemon stopped');
  assert.equal(stopped.waiting, 2, 'only records newer than the last topic write wait');
  assert.equal(stopped.waitingSince, '2026-12-17T18:10:00.000Z');

  const busy = W.daemonCommit([commit('d2', 'errands: lenovo-sweep via Gemini daemon', '2026-12-17T19:40:00Z')]);
  assert.deepEqual(busy, { at: '2026-12-17T19:40:00Z', what: 'errands: lenovo-sweep' });
  assert.equal(W.geminiHealth({ topics, records, alive: busy, now }).stuck, true, 'other daemon work since: the topic reader is stuck');

  const fresh = W.geminiHealth({ topics, records: ['2026-12-17T19:30:00Z'], alive: busy, now });
  assert.equal(fresh.behind, false, 'a record waiting under an hour is not behind');
  assert.equal(fresh.waiting, 1);
  assert.equal(W.geminiHealth({ topics, records: [], now }).behind, false);
});
