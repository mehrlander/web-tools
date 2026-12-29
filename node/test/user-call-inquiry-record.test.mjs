// A user call's inquiry_record, the inquiry record and questions it answers:
// the form user-call.py's `check` holds it to, `add` refusing a record or a
// question the store's inquiries/ does not hold, `brief` grouping open
// calls by record with the caption hook's 🗳️ figure, and inquiry_check.py
// `state` naming an open call its record's Decisions section does not list.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { runLib } from './bootstrap.mjs';
import { py as python } from './python.mjs';
import { GIT_ENV, git, put, scratchRepo } from './scratch-git.mjs';
import { print, toData } from '../build/inquiry-data.mjs';

const SCRIPT = path.join(repoRoot, 'skills', 'user-calls', 'user-call.py');
const CHECK = path.join(repoRoot, 'skills', 'inquiries', 'inquiry_check.py');
const py = (fn, ...args) => python(SCRIPT, [[fn, ...args]])[0];

const RID = 'call-shape-abc123';
const RECORD = `---
id: ${RID}
title: How a call is shaped
status: open
program: content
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
function store(calls = {}, { record = RECORD, files = { [`tracker/inquiries/${RID}.md`]: record }, programs = [{ name: 'content' }, { name: 'alignment' }] } = {}) {
  const repo = scratchRepo({ origin: true, files: {
    '.web-tools.json': { 'user-calls': 'user-calls', programs },
    ...files,
    'user-calls/.keep': '',
    ...Object.fromEntries(Object.entries(calls).map(([slug, c]) => [`user-calls/a710e806-${slug}.json`,
      { id: `a710e806-${slug}`, status: 'open', created: '2026-12-02T00:00:00Z', ...c }])),
  } });
  repo.git('checkout', '-qb', 'claude/elsewhere');
  return repo.dir;
}
const run = (dir, args, input) => spawnSync('python3', ['-B', SCRIPT, ...args, '--store', path.join(dir, 'user-calls')],
  { env: { ...GIT_ENV, CLAUDE_PROJECT_DIR: dir, CLAUDE_CODE_SESSION_ID: '' }, encoding: 'utf8', input });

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

test('program references use the inquiry reader\'s frontmatter values', () => {
  const { front } = runLib({}, 'lib/kits/repo-address.js', 'lib/kits/inquiry-records.js').InquiryRecords;
  const linked = call('x', { inquiry_record: RID });
  const errors = (record, program) => py('grounding_errors', linked, record, [program]);
  const lines = (value) => RECORD.replace('program: content', value);
  for (const [record, program] of [
    [RECORD.replace(/\n/g, '\r\n'), 'content'],
    [lines('program: unknown\nprogram: content'), 'content'],
    [lines('program: "content"'), 'content'],
    [lines("program: 'content'"), 'content'],
    [lines('program: "content" or so'), '"content" or so'],
    [lines('program: content # a comment'), 'content # a comment'],
  ]) {
    assert.equal(front(record).program, program, 'as the reader has it');
    assert.deepEqual(errors(record, program), [], program);
    if (program !== 'content') assert.ok(errors(record, 'content').some((e) => e.includes('not a programs[] name')), program);
  }
});

test('add refuses a record not on main or a question it does not hold, and files one it does', () => {
  const dir = store();
  let r = run(dir, ['add'], JSON.stringify(call('gone', { inquiry_record: 'call-shape-zzz999' })));
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /no record inquiries\/call-shape-zzz999, \.json or \.md, on main/);
  r = run(dir, ['add'], JSON.stringify(call('third', { inquiry_record: `${RID}#2,3` })));
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /has no question 3 under ## Questions/);
  r = run(dir, ['add'], JSON.stringify(call('fine', { inquiry_record: `${RID}#1,2` })));
  assert.equal(r.status, 0, r.stderr);
  assert.match(git(dir, 'show', 'origin/main:user-calls/a710e806-fine.json'), /"inquiry_record": "call-shape-abc123#1,2"/);
  assert.equal('program' in JSON.parse(git(dir, 'show', 'origin/main:user-calls/a710e806-fine.json')), false,
    'the inquiry program is derived, not copied into the call');
});

test('a record kept as data serves add and brief as its Markdown does, and one that does not parse is named', () => {
  const data = (text) => ({ files: { [`inquiries/${RID}.json`]: text, [`inquiries/${RID}.md`]: '---\nid: old\n---\n' } });
  let dir = store({}, data(print(toData(RECORD))));
  let r = run(dir, ['add'], JSON.stringify(call('third', { inquiry_record: `${RID}#3` })));
  assert.match(r.stderr, /has no question 3 under ## Questions/);
  r = run(dir, ['add'], JSON.stringify(call('fine', { inquiry_record: `${RID}#1,2` })));
  assert.equal(r.status, 0, r.stderr);
  const brief = run(dir, ['brief']).stdout;
  assert.ok(brief.includes(`**[${RID}](https://mehrlander.github.io/web-tools/pages/inquiry.html#id=${RID})**: How a call is shaped`), brief);
  dir = store({}, data('{bad'));
  r = run(dir, ['add'], JSON.stringify(call('fine', { inquiry_record: RID })));
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /call-shape-abc123\.json on main could not be read/);
});

test('add requires a canonical program directly or through the inquiry', () => {
  const dir = store();
  const missing = run(dir, ['add'], JSON.stringify(call('ungrounded')));
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /needs an inquiry_record or an explicit program/);
  for (const program of ['unknown', '', null, 7]) {
    const bad = run(dir, ['add'], JSON.stringify(call('unknown', { program })));
    assert.notEqual(bad.status, 0);
    assert.match(bad.stderr, /not a programs\[\] name/);
  }
  const direct = run(dir, ['add'], JSON.stringify(call('direct', { program: 'content' })));
  assert.equal(direct.status, 0, direct.stderr);
  assert.equal(JSON.parse(git(dir, 'show', 'origin/main:user-calls/a710e806-direct.json')).program, 'content');
  const conflict = run(dir, ['add'], JSON.stringify(call('conflict', { inquiry_record: RID, program: 'alignment' })));
  assert.notEqual(conflict.status, 0);
  assert.match(conflict.stderr, /conflicts with inquiry_record.*whose program is 'content'/);
  const agrees = run(dir, ['add'], JSON.stringify(call('agrees', { inquiry_record: RID, program: 'content' })));
  assert.equal(agrees.status, 0, agrees.stderr);
});

test('add refuses a missing or undeclared inquiry program', () => {
  for (const [record, error] of [
    [RECORD.replace('program: content\n', ''), /record has no program/],
    [RECORD.replace('program: content', 'program: unknown'), /program 'unknown' is not a programs\[\] name/],
  ]) {
    const dir = store({}, { record });
    const r = run(dir, ['add'], JSON.stringify(call('inquiry', { inquiry_record: RID })));
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, error);
  }
});

test('add reads program declarations from the store main, not the caller or working branch', () => {
  const dir = store();
  put(dir, { '.web-tools.json': { programs: [{ name: 'unpublished' }] } });
  const unknown = run(dir, ['add'], JSON.stringify(call('branch-program', { program: 'unpublished' })));
  assert.notEqual(unknown.status, 0);
  assert.match(unknown.stderr, /not a programs\[\] name/);
  const current = run(dir, ['add'], JSON.stringify(call('main-program', { program: 'content' })));
  assert.equal(current.status, 0, current.stderr);
  const noPrograms = store({}, { programs: null });
  const absent = run(noPrograms, ['add'], JSON.stringify(call('missing-registry', { program: 'content' })));
  assert.notEqual(absent.status, 0);
  assert.match(absent.stderr, /no program declarations.*store's .web-tools.json on main/);
});

test('pick filing uses the same grounding rule and documentation review is exempt', () => {
  const dir = store();
  const pick = { ...call('pick', { kind: 'pick', board: { q: ['gem'] } }), recommend: undefined };
  const missing = run(dir, ['add'], JSON.stringify(pick));
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /needs an inquiry_record or an explicit program/);
  const filed = run(dir, ['add'], JSON.stringify({ ...pick, program: 'content' }));
  assert.equal(filed.status, 0, filed.stderr);
  assert.deepEqual(py('grounding_errors', { kind: 'documentation' }, null, null), [],
    'documentation creation needs no call program or canonical program read');
});

test('legacy ungrounded calls remain readable and can be closed without a new assignment', () => {
  const dir = store({ legacy: call('legacy') }, { programs: null });
  const listed = run(dir, ['list']);
  assert.equal(listed.status, 0, listed.stderr);
  assert.match(listed.stdout, /a710e806-legacy: Settle legacy\?/);
  const link = run(dir, ['link', 'a710e806-legacy']);
  assert.equal(link.status, 0, link.stderr);
  assert.match(link.stdout, /a710e806-legacy.json/);
  const closed = run(dir, ['close', 'a710e806-legacy', 'Done']);
  assert.equal(closed.status, 0, closed.stderr);
});

test('brief prints one block per record, then the calls naming none, after the 🗳️ figure', () => {
  const dir = store({
    listed: call('listed', { inquiry_record: `${RID}#1` }),
    loose: call('loose'),
    doc: { ...call('doc', { kind: 'documentation' }), file: 'o/r@claude/x:docs/b.md' },
    done: { ...call('done', { inquiry_record: RID }), status: 'closed' },
  });
  // The 🗳️ figure counts the propositions on the store's origin/main; a
  // documentation call in the user-call store is listed but not counted.
  put(dir, { 'propositions/1.json': { schema: 'proposition/1', n: 1, title: 'T', why: 'W', pairs: [], status: 'open', documents: [
    { status: 'held', draft: 1, session: 'a710e806', slug: 'doc', file: 'o/r:docs/a.md', edits: [{ from: 'a', to: 'b' }] }] } });
  const git = (...a) => execFileSync('git', a, { cwd: dir, env: GIT_ENV });
  git('add', '-A'); git('commit', '-q', '-m', 'file'); git('push', '-q', 'origin', 'HEAD:main'); git('fetch', '-q', 'origin');
  const r = run(dir, ['brief', 'a710e806']);
  assert.equal(r.status, 0, r.stderr);
  const out = r.stdout.trim().split('\n');
  assert.equal(out[0], '🗳️ 1 proposition waiting on the owner');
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
