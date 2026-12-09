// A user call's inquiry_record, the inquiry record and questions it answers:
// the form user-call.py's `check` holds it to, `add` refusing a record or a
// question the store's inquiries/ does not hold, `brief` grouping open
// calls by record with the caption hook's ✍️ figure, and inquiry_check.py
// `state` naming an open call its record's Decisions section does not list.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const SCRIPT = path.join(repoRoot, 'skills', 'user-calls', 'user-call.py');
const CHECK = path.join(repoRoot, 'skills', 'inquiries', 'inquiry_check.py');
const ENV = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const HARNESS = `import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("user_call", sys.argv[1])
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
print(json.dumps([getattr(m, fn)(*a) for fn, a in json.loads(sys.argv[2])]))`;
const py = (fn, ...args) => {
  const r = spawnSync('python3', ['-B', '-c', HARNESS, SCRIPT, JSON.stringify([[fn, args]])], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout)[0];
};
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env: ENV, encoding: 'utf8' });

const RID = 'call-shape-abc123';
const RECORD = `---
id: ${RID}
title: How a call is shaped
status: open
opened: 2026-12-01
---
# How a call is shaped

Goal: a test record.

## Questions

1. **Kind.** Which kind?
   1. A nested item is not a question.
2. **Link.** Which key?

## Decisions

- \`a710e806-listed\`: filed.

## Progress log

- 2026-12-01: Opened. Next: the lead takes it up.
`;
const call = (slug, extra = {}) => ({
  session: 'a710e806', slug, kind: 'decision', question: `Settle ${slug}?`, brief: 'What is at stake.',
  recommend: 'Take it', ...extra,
});

// A store repo: the record in the older tracker/inquiries/ layout, which the
// script still reads, and `calls` in user-calls/ on main, its clone parked on
// another branch.
function store(calls = {}) {
  const tmp = mkdtempSync(path.join(tmpdir(), 'inquiry-record-'));
  git(tmp, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
  git(tmp, 'clone', '-q', 'origin.git', 'store');
  const dir = path.join(tmp, 'store');
  writeFileSync(path.join(dir, '.web-tools.json'), '{"user-calls": "user-calls"}\n');
  mkdirSync(path.join(dir, 'user-calls'));
  mkdirSync(path.join(dir, 'tracker', 'inquiries'), { recursive: true });
  writeFileSync(path.join(dir, 'tracker', 'inquiries', `${RID}.md`), RECORD);
  for (const [slug, c] of Object.entries(calls)) {
    writeFileSync(path.join(dir, 'user-calls', `a710e806-${slug}.json`),
      JSON.stringify({ id: `a710e806-${slug}`, status: 'open', created: '2026-12-02T00:00:00Z', ...c }));
  }
  writeFileSync(path.join(dir, 'user-calls', '.keep'), '');
  git(dir, 'add', '.');
  git(dir, 'commit', '-qm', 'init');
  git(dir, 'push', '-q', 'origin', 'main');
  git(dir, 'checkout', '-qb', 'claude/elsewhere');
  return dir;
}
const run = (dir, args, input) => spawnSync('python3', ['-B', SCRIPT, ...args, '--store', path.join(dir, 'user-calls')],
  { env: { ...ENV, CLAUDE_PROJECT_DIR: dir, CLAUDE_CODE_SESSION_ID: '' }, encoding: 'utf8', input });

test('check takes a record id with an optional list of question numbers, and nothing else', () => {
  for (const ok of [RID, `${RID}#2`, `${RID}#1,2`]) assert.deepEqual(py('check', call('x', { inquiry_record: ok })), [], ok);
  for (const bad of ['call-shape', `${RID}#`, `${RID}#one`, `${RID}#1;2`, `https://x/${RID}.md`]) {
    assert.ok(py('check', call('x', { inquiry_record: bad })).some((e) => e.includes('inquiry_record')), bad);
  }
});

test('the questions are the numbered items at the margin of ## Questions', () => {
  assert.deepEqual(py('record_questions', RECORD), [1, 2]);
  assert.deepEqual(py('record_questions', '# No questions here\n\n1. A list item.\n'), []);
});

test('add refuses a record not on main or a question it does not hold, and files one it does', () => {
  const dir = store();
  let r = run(dir, ['add'], JSON.stringify(call('gone', { inquiry_record: 'call-shape-zzz999' })));
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /no record inquiries\/call-shape-zzz999\.md on main/);
  r = run(dir, ['add'], JSON.stringify(call('third', { inquiry_record: `${RID}#2,3` })));
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /has no question 3 under ## Questions/);
  r = run(dir, ['add'], JSON.stringify(call('fine', { inquiry_record: `${RID}#1,2` })));
  assert.equal(r.status, 0, r.stderr);
  assert.match(git(dir, 'show', 'origin/main:user-calls/a710e806-fine.json'), /"inquiry_record": "call-shape-abc123#1,2"/);
});

test('brief prints one block per record, then the calls naming none, after the ✍️ figure', () => {
  const dir = store({
    listed: call('listed', { inquiry_record: `${RID}#1` }),
    loose: call('loose'),
    doc: { ...call('doc', { kind: 'documentation' }), file: 'o/r@claude/x:docs/a.md' },
    done: { ...call('done', { inquiry_record: RID }), status: 'closed' },
  });
  const r = run(dir, ['brief', 'a710e806']);
  assert.equal(r.status, 0, r.stderr);
  const out = r.stdout.trim().split('\n');
  assert.equal(out[0], '✍️ 1 document waiting on sign-off');
  const record = out.findIndex((l) => l.startsWith(`**[${RID}]`));
  const none = out.indexOf('**No inquiry**');
  assert.ok(record > 0 && none > record, r.stdout);
  assert.match(out[record], /: How a call is shaped$/);
  assert.match(out[record + 1], /Settle listed\?.*`decision` \(question 1\)$/);
  assert.equal(out.slice(none + 1).length, 2);
  assert.ok(!r.stdout.includes('Settle done?'), 'a closed call is left out');
});

test('state names an open call whose record does not list it under Decisions', () => {
  const dir = store({
    listed: call('listed', { inquiry_record: `${RID}#1` }),
    missing: call('missing', { inquiry_record: RID }),
  });
  const out = JSON.parse(execFileSync('python3', ['-B', CHECK, '--root', dir, '--json', 'state', '--offline', '--today', '2026-12-02'],
    { encoding: 'utf8' })).problems[RID] || [];
  assert.ok(out.some((p) => p.startsWith('call: open user call a710e806-missing')), JSON.stringify(out));
  assert.ok(!out.some((p) => p.includes('a710e806-listed')), JSON.stringify(out));
});
