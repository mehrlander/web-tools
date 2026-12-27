// skills/user-calls/answered-relay.py: the hourly user-call relay's plan. It
// reads `user-call.py answered` over a scratch store, groups the events by the
// session that filed each call, resolves that session's short id to its full
// id through the session archive, and keeps its window in state/.
import { test } from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const RELAY = path.join(repoRoot, 'skills/user-calls/answered-relay.py');
const FULL = 'session_01AbcDefGhiJklMnoPqrStu';

const ENV = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env: ENV, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });

// A store as user-call-answered.test.mjs makes one: a bare origin and a clone
// parked on another branch, since user-call.py reads origin's main. Each run
// first pushes what the test wrote.
function store() {
  const tmp = mkdtempSync(path.join(tmpdir(), 'answered-relay-'));
  git(tmp, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
  git(tmp, 'clone', '-q', 'origin.git', 'store');
  const root = path.join(tmp, 'store');
  writeFileSync(path.join(root, '.web-tools.json'), '{"user-calls": "user-calls"}\n');
  mkdirSync(path.join(root, 'user-calls'));
  mkdirSync(path.join(root, 'sessions/2026/12'), { recursive: true });
  const call = (id, fields) => writeFileSync(path.join(root, 'user-calls', `${id}.json`), JSON.stringify({
    schema: 'user-call/1', id, session: id.split('-')[0], slug: id.split('-')[1], kind: 'decision', status: 'open',
    question: `Question ${id}?`, recommend: 'Take', ...fields }) + '\n');
  writeFileSync(path.join(root, 'sessions/2026/12/2026-12-01-abcd1234.json'),
    JSON.stringify({ session_id: 'abcd1234-0000', agent_session: `https://claude.ai/code/${FULL}` }));
  const run = (...args) => {
    git(root, 'checkout', '-q', '-B', 'main');
    git(root, 'add', '-A'); git(root, 'commit', '-q', '--allow-empty', '-m', 'state');
    git(root, 'push', '-q', 'origin', 'main');
    git(root, 'checkout', '-q', '-B', 'claude/elsewhere');
    return execFileSync('python3', [RELAY, ...args, '--store', root], { env: ENV, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  };
  return { root, call, run, done: () => rmSync(tmp, { recursive: true, force: true }) };
}

const closed = (at, by, answer = 'Yes') => ({ status: 'closed', closed: { at, by, answer, note: 'Done.' } });

test('one message per filing session, resolved to its full id; the rest unresolved', () => {
  const s = store();
  try {
    s.call('abcd1234-first', closed('2026-12-16T01:00:00Z', 'owner', 'Go'));
    s.call('abcd1234-second', closed('2026-12-16T01:30:00Z', 'claude:99aa9a2b'));
    s.call('abcd1234-self', closed('2026-12-16T01:40:00Z', 'claude:abcd1234'));
    s.call('abcd1234-old', closed('2026-12-15T20:00:00Z', 'owner'));
    s.call('abcd1234-open', { status: 'open' });
    s.call('ffff0000-other', closed('2026-12-16T01:10:00Z', 'owner'));
    const plan = JSON.parse(s.run('plan', '--json', '--since', '2026-12-16T00:00:00Z', '--now', '2026-12-16T02:00:00Z'));
    assert.equal(plan.since, '2026-12-16T00:00:00Z');
    assert.equal(plan.until, '2026-12-16T02:00:00Z');
    assert.equal(plan.events, 3, 'a close by the filer, one before the window and an open call are left out');
    assert.equal(plan.messages.length, 1);
    const [m] = plan.messages;
    assert.equal(m.session_id, FULL);
    assert.deepEqual(m.calls.sort(), ['abcd1234-first', 'abcd1234-second']);
    assert.match(m.text, /^⚖️ User calls of yours moved since 2026-12-16T00:00:00Z/);
    assert.match(m.text, /\n- abcd1234-first: “Question abcd1234-first\?” closed “Go” by owner at 2026-12-16T01:00:00Z\. Note: Done\. Page: /);
    assert.deepEqual(plan.unresolved, [{ short: 'ffff0000', calls: ['ffff0000-other'] }]);
  } finally { s.done(); }
});

test('a close signed with the filer\'s full session id is the filer\'s own, and is not sent back', () => {
  const s = store();
  try {
    s.call('abcd1234-own', closed('2026-12-16T01:00:00Z', FULL));
    s.call('abcd1234-told', closed('2026-12-16T01:10:00Z', 'owner'));
    const plan = JSON.parse(s.run('plan', '--json', '--since', '2026-12-16T00:00:00Z', '--now', '2026-12-16T02:00:00Z'));
    assert.deepEqual(plan.messages.map(m => m.calls), [['abcd1234-told']]);
    assert.deepEqual(plan.own, ['abcd1234-own']);
  } finally { s.done(); }
});

test('the window starts where the last run advanced it, else two hours back, and ends at the run', () => {
  const s = store();
  try {
    s.call('abcd1234-early', closed('2026-12-16T00:30:00Z', 'owner'));
    s.call('abcd1234-late', closed('2026-12-16T02:30:00Z', 'owner'));
    const first = JSON.parse(s.run('plan', '--json', '--now', '2026-12-16T02:00:00Z'));
    assert.equal(first.since, '2026-12-16T00:00:00Z', 'no state: two hours back');
    assert.deepEqual(first.messages[0].calls, ['abcd1234-early'], 'an event after the run waits for the next');
    s.run('advance', first.until);
    assert.deepEqual(JSON.parse(readFileSync(path.join(s.root, 'state/answered-relay.json'), 'utf8')), { since: '2026-12-16T02:00:00Z' });
    const next = JSON.parse(s.run('plan', '--json', '--now', '2026-12-16T03:00:00Z'));
    assert.equal(next.since, '2026-12-16T02:00:00Z');
    assert.deepEqual(next.messages[0].calls, ['abcd1234-late'], 'each event is told once');
    const quiet = JSON.parse(s.run('plan', '--json', '--since', '2026-12-16T03:00:00Z', '--now', '2026-12-16T04:00:00Z'));
    assert.deepEqual([quiet.events, quiet.messages, quiet.unresolved], [0, [], []], 'a quiet hour sends nothing');
  } finally { s.done(); }
});

test('the stored prompt sends only the planned messages and advances after them', () => {
  const prompt = execFileSync('python3', [RELAY, 'prompt'], { encoding: 'utf8' });
  assert.match(prompt, /answered-relay\.py plan --json/);
  assert.match(prompt, /send_message once with its `session_id` and exactly its `text`/);
  assert.ok(prompt.indexOf('send_message') < prompt.indexOf('advance <until>'), 'the window moves only after sending');
  assert.match(prompt, /open no pull request, and change no other file/);
  assert.doesNotMatch(prompt, /—/, 'no em dash');
});
