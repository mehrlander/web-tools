// skills/hooks/role-errands.py: the hook that shows the holder of a standing
// role each open errand left for that role. Driven as a subprocess over a
// scratch web-tools-private: an origin whose `background` holds the errand
// files, and a checkout that points at it. The clock is fixed through
// ROLE_ERRANDS_NOW, and TMPDIR is the scratch folder, so each test keeps its
// own state and mirror.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { GIT_ENV, scratch, scratchRepo } from './scratch-git.mjs';

const HOOK = path.join(repoRoot, 'skills/hooks/role-errands.py');
const request = (id, to, extra = {}) => ({ [`errands/requests/${id}.json`]: {
  id, title: `Title ${id}`, createdAt: `2026-12-31T0${id.slice(-1)}:00:00Z`, ...(to ? { to } : {}), ...extra } });

function setting(files) {
  const dir = scratch('role-errands-');
  const origin = path.join(dir, 'origin');
  const repo = scratchRepo({ files: { 'errands/results/old.json': {}, ...files }, at: origin });
  repo.git('branch', '-M', 'background');
  repo.git('config', 'uploadpack.allowFilter', 'true');
  repo.git('config', 'uploadpack.allowAnySHA1InWant', 'true');
  const root = path.join(dir, 'work'), store = path.join(root, 'web-tools-private');
  scratchRepo({ files: { '.web-tools.json': { sessions: 'sessions' }, 'sessions/tools/on-stop.sh': '' }, at: store })
    .git('remote', 'add', 'origin', 'file://' + origin);
  const programs = path.join(dir, 'programs.json');
  const hold = (session, past = []) => writeFileSync(programs, JSON.stringify({
    programs: [{ name: 'content', label: 'Content', emoji: '🌱', session, past }, { name: 'code', session: 'session_01Code' }] }));
  hold('session_01Content');
  const run = (at = 0, session = 'cse_01Content', payload = {}) => execFileSync('python3', [HOOK], {
    input: JSON.stringify({ hook_event_name: 'UserPromptSubmit', ...payload }), encoding: 'utf8',
    env: { ...GIT_ENV, TMPDIR: dir, CLAUDE_PROJECT_DIR: root, SESSIONS_STORE: '', WEB_TOOLS_PROGRAMS: programs,
      CLAUDE_CODE_REMOTE_SESSION_ID: session, ROLE_ERRANDS_NOW: String(1_800_000_000 + at) },
  }).replace(/\r\n/g, '\n').trim();
  const change = (files) => repo.commit('change', files);
  return { run, change, hold, script: path.join(store, 'sessions', 'tools', 'agent_errand.py'),
    unplug: () => renameSync(origin, origin + '.away') };
}

test('the holder sees each open errand for its role, oldest first, and no other', () => {
  const s = setting({ ...request('claude-b2', 'content'), ...request('claude-a1', 'content'), ...request('claude-c3', 'code'), ...request('claude-d4') });
  const out = s.run().split('\n');
  assert.equal(out.length, 2);
  assert.match(out[0], /^Errand left for 🌱 Content, filed 2026-12-31T01:00:00Z: "Title claude-a1" \(claude-a1\)\./);
  assert.ok(out[0].includes(`python3 ${s.script} --agent claude take claude-a1`));
  assert.match(out[1], /claude-b2/);
  assert.equal(s.run(0, 'cse_01Nobody'), '', 'a session with no role');
  assert.equal(s.run(0, ''), '', 'no cloud session');
  assert.equal(s.run(0, 'cse_01Content', { agent_id: 'x' }), '', 'a subagent');
});

test('it shows at every prompt while live, says when this session has claimed it, and stops once closed or once another session claims it', () => {
  const s = setting(request('claude-a1', 'content'));
  const claim = (session) => s.change({ 'errands/claims/claude-a1.json': { id: 'claude-a1', by: 'host', session: `https://claude.ai/code/${session}` } });
  const first = s.run();
  assert.equal(s.run(30), first, 'repeated within the minute');
  claim('session_01Content');
  assert.equal(s.run(50), first, 'no second look within the minute');
  assert.match(s.run(70), /^Errand you claimed for 🌱 Content, not closed yet.* close claude-a1 /);
  claim('session_01Other');
  assert.equal(s.run(140), '', 'claimed by a session that never held the role');
  claim('session_01Content');
  assert.match(s.run(210), /claimed for/);
  s.change({ 'errands/results/claude-a1.json': { ok: true } });
  assert.equal(s.run(280), '');
});

test('it follows the role to a new holder, with a claim the earlier one left', () => {
  const s = setting(request('claude-a1', 'content'));
  assert.match(s.run(), /claude-a1/);
  s.hold('session_01Next', [{ session: 'session_01Content', to: '2026-12-31' }]);
  assert.equal(s.run(70), '', 'the earlier holder');
  assert.match(s.run(70, 'cse_01Next'), /^Errand left for 🌱 Content, filed/);
  s.change({ 'errands/claims/claude-a1.json': { session: 'https://claude.ai/code/session_01Content' } });
  assert.match(s.run(140, 'cse_01Next'), /claimed by its earlier holder https:\/\/claude\.ai\/code\/session_01Content .* release claude-a1/);
});

test('an errand stays shown when the store does not answer', () => {
  const s = setting(request('claude-a1', 'content'));
  const first = s.run();
  s.unplug();
  assert.equal(s.run(70), first);
});

test('more than five fold into a count', () => {
  const s = setting(Object.assign({}, ...[1, 2, 3, 4, 5, 6, 7].map((n) => request(`claude-a${n}`, 'content'))));
  const out = s.run().split('\n');
  assert.equal(out.length, 6);
  assert.match(out[5], /^\+2 more: .* list$/);
});

test('it is registered at start, resume, compaction and every prompt', () => {
  const { hooks } = JSON.parse(readFileSync(path.join(repoRoot, 'skills/hooks/hooks.json'), 'utf8'));
  const at = (event) => hooks[event].filter((e) => e.hooks.some((h) => h.command.includes('role-errands.py'))).map((e) => e.matcher);
  assert.deepEqual(at('SessionStart'), ['startup|resume|compact']);
  assert.deepEqual(at('UserPromptSubmit'), ['']);
});
