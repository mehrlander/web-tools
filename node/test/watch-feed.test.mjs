// kits/watch-feed.js, the data behind the FAB bottom panel's Calls and Topics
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

test('openCalls: open only, newest first', () => {
  const rows = W.openCalls([
    { id: 'a', open: true, created: '2026-12-01T00:00:00Z', question: 'Old?' },
    { id: 'b', open: false, created: '2026-12-03T00:00:00Z', question: 'Closed?' },
    { id: 'c', open: true, created: '2026-12-02T00:00:00Z', question: 'New?', kind: 'decision', session: 'cccccccc' },
  ]);
  assert.deepEqual(rows.map(r => r.id), ['c', 'a']);
  assert.equal(rows[0].kind, 'decision');
});
