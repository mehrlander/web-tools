// skills/inquiries/inquiry_check.py, the inquiries skill's check script, run
// over fixture trees, without GitHub: `state` names each fault of an open
// record, `related` ranks a record by a PR its Landing names, `state` lists draft records with their program and log age, and
// `pending` names the drafts a given session keeps as its program's standing
// session, whichever spelling of its id, and the open records whose current
// Next: names it.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { print, toData } from '../build/inquiry-data.mjs';
import { py } from './python.mjs';
import { scratch } from './scratch-git.mjs';

const script = path.join(repoRoot, 'skills', 'inquiries', 'inquiry_check.py');

const record = (id, status, program, logged, landing = '') => `---
id: ${id}
title: Question ${id}
status: ${status}
${program ? `program: ${program}\n` : ''}opened: 2026-11-20
---
# Question ${id}

Goal: a test record.
${landing ? `\n## Landing\n\n- ${landing}\n` : ''}
## Progress log

- ${logged}: Opened. Next: the ${program ? program[0].toUpperCase() + program.slice(1) : 'Nobody'} standing session takes it up.
`;
const PROGRAMS = [{ name: 'lead', session: 'session_01Lead' }, { name: 'else', session: 'session_02Else' }];
const fixture = () => {
  const root = scratch('inquiry-check-');
  const d = path.join(root, 'inquiries');
  mkdirSync(d, { recursive: true });
  const put = (id, ...a) => writeFileSync(path.join(d, `${id}.md`), record(id, ...a));
  writeFileSync(path.join(root, '.web-tools.json'), JSON.stringify({ programs: PROGRAMS }));
  put('mine-aaaaaa', 'draft', 'lead', '2026-11-28');
  put('other-bbbbbb', 'draft', 'else', '2026-12-01');
  put('taken-cccccc', 'open', 'lead', '2026-11-30', 'Landed in [web-tools#1564](https://github.com/mehrlander/web-tools/pull/1564).');
  return root;
};
const at = (root, ...args) => execFileSync('python3', [script, '--root', root, ...args], { encoding: 'utf8', env: { ...process.env, WEB_TOOLS_PROGRAMS: '' } }).replace(/\r\n/g, '\n');

test('current private program sessions take precedence over stale public declarations', () => {
  const estate = scratch('inquiry-check-program-move-');
  const publicRoot = path.join(estate, 'web-tools');
  const checker = path.join(publicRoot, 'skills', 'inquiries', 'inquiry_check.py');
  mkdirSync(path.dirname(checker), { recursive: true });
  for (const f of ['inquiry_check.py', 'inquiry_text.py']) writeFileSync(path.join(path.dirname(checker), f), readFileSync(path.join(path.dirname(script), f)));
  writeFileSync(path.join(publicRoot, '.web-tools.json'), JSON.stringify({ programs: [
    { name: 'fixture', session: 'session_01Old' }, { name: 'retired', session: 'session_02Retired' },
  ] }));
  const store = path.join(estate, 'web-tools-private', 'main');
  const dir = path.join(store, 'tracker', 'inquiries');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'current-aaaaaa.md'), record('current-aaaaaa', 'open', 'fixture', '2026-12-01'));
  writeFileSync(path.join(dir, 'retired-bbbbbb.md'), record('retired-bbbbbb', 'open', 'retired', '2026-12-01'));
  writeFileSync(path.join(store, '.web-tools.json'), JSON.stringify({ programs: [{ name: 'fixture', session: 'session_08Current' }] }));
  const read = session => JSON.parse(execFileSync('python3', [checker, '--root', store, '--json', 'pending', session], {
    cwd: publicRoot, encoding: 'utf8', env: { ...process.env, WEB_TOOLS_PROGRAMS: '' },
  }));
  assert.deepEqual(read('cse_08Current').next.map(row => row.id), ['current-aaaaaa']);
  assert.equal(py(checker, 'm.programs({"CLAUDE_PROJECT_DIR": args})[0]["session"]', { args: estate }), 'session_08Current', 'with no record root given');
  assert.deepEqual(read('cse_01Old').next, []);
  assert.deepEqual(read('cse_02Retired').next, [], 'a program omitted from the current collection stays retired');
});

test('state --offline reads every record and names each fault of an open one', () => {
  const root = fixture();
  writeFileSync(path.join(root, 'inquiries', 'faulty-dddddd.md'), record('faulty-dddddd', 'open', 'lead', '2026-11-20')
    .replace('Goal: a test record.', 'See [mine](mine-aaaaaa.md) and [gone](gone-zzzzzz.md).\n\n## Related\n\n- [mine](mine-aaaaaa.md)\n\n## Musings')
    .replace(/ Next: .*/, ''));
  assert.deepEqual(JSON.parse(at(root, '--json', 'state', '--offline', '--today', '2026-12-01')).problems, { 'faulty-dddddd': [
    "goal: no 'Goal:' above the first section",
    "heading: '## Musings' is not one of the skill's sections",
    'link: gone-zzzzzz.md is not among the inquiry records',
    "next: the last log entry has no 'Next:'",
    'reciprocal: mine-aaaaaa does not link back',
    'stale: last log entry 2026-11-20, over 3 days ago',
  ] });
  assert.match(at(root, 'state', '--offline', '--today', '2026-12-01'), /^2 open records, 1 with problems/);
});

test('a JSON record reads as its Markdown did, is counted once beside it, and a broken one is named and left out', () => {
  const root = fixture(), d = path.join(root, 'inquiries');
  const all = () => [['state', '--offline'], ['queue'], ['pending', '01Lead'], ['related', '1564']]
    .map((a) => JSON.parse(at(root, '--json', ...a, ...(a[0] === 'state' ? ['--today', '2026-12-02'] : []))
      .replaceAll('.json', '.md')));
  const before = all();
  for (const id of ['mine-aaaaaa', 'taken-cccccc']) {
    const md = path.join(d, `${id}.md`), text = readFileSync(md, 'utf8');
    writeFileSync(path.join(d, `${id}.json`), print(toData(text)));
    // The Markdown one stays for the first, stale, so that a reader of it shows.
    if (id === 'mine-aaaaaa') writeFileSync(md, text.replace('status: draft', 'status: open')); else rmSync(md);
  }
  assert.deepEqual(all(), before);
  writeFileSync(path.join(d, 'broken-dddddd.json'), '{bad');
  const r = spawnSync('python3', [script, '--root', root, '--json', 'state', '--offline', '--today', '2026-12-02'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /broken-dddddd\.json is left out/);
  assert.deepEqual(JSON.parse(r.stdout.replaceAll('.json', '.md')), before[0]);
});

test('related ranks a record whose Landing names the PR', () => {
  const root = fixture();
  // Earlier by id, and names the pull request only in its goal.
  writeFileSync(path.join(root, 'inquiries', 'again-dddddd.md'), record('again-dddddd', 'open', 'lead', '2026-11-30').replace('a test record', 'follow web-tools#1564'));
  const rows = JSON.parse(at(root, '--json', 'related', '1564'));
  assert.deepEqual(rows.map((r) => [r.id, r.score]), [['taken-cccccc', 3], ['again-dddddd', 1]]);
});

test('mint prints a fresh <slug>-<6 random [a-z0-9]> id', () => {
  const root = fixture();
  const id = at(root, 'mint', 'some-question').trim();
  assert.match(id, /^some-question-[0-9a-z]{6}$/);
});

test('state lists each draft record with its program and the age of its last log entry', () => {
  const root = fixture();
  const out = JSON.parse(at(root, '--json', 'state', '--offline', '--today', '2026-12-02'));
  assert.deepEqual(out.drafts.map((r) => [r.id, r.program, r.age]),
    [['mine-aaaaaa', 'lead', 4], ['other-bbbbbb', 'else', 1]]);
  assert.deepEqual(Object.keys(out.problems), [], 'a draft is not checked as an open record');
  const text = at(root, 'state', '--offline', '--today', '2026-12-02');
  assert.match(text, /2 draft records/);
  assert.match(text, /mine-aaaaaa\n  program: lead; last log entry 2026-11-28, 4 days ago/);
});

test('state lists each seed apart, and neither queue nor pending reads one', () => {
  const root = fixture();
  writeFileSync(path.join(root, 'inquiries', 'idea-dddddd.md'), record('idea-dddddd', 'seed', 'lead', '2026-11-30'));
  const out = JSON.parse(at(root, '--json', 'state', '--offline', '--today', '2026-12-02'));
  assert.deepEqual(out.seeds.map((r) => [r.id, r.age]), [['idea-dddddd', 2]]);
  assert.deepEqual(out.drafts.map((r) => r.id), ['mine-aaaaaa', 'other-bbbbbb']);
  assert.ok(!('idea-dddddd' in out.problems), 'a seed is not checked as an open record');
  assert.match(at(root, 'state', '--offline', '--today', '2026-12-02'), /1 seed, ideas not yet inquiries\nidea-dddddd: Question idea-dddddd\n/);
  assert.doesNotMatch(at(root, 'queue') + at(root, 'pending', 'session_01Lead'), /idea-dddddd/);
  assert.match(at(root, 'related', 'idea'), /idea-dddddd  \[seed\]/, 'and a session opening a record finds it');
});

test('pending names the drafts its program keeps and the open records whose Next: names it, under either id prefix', () => {
  const root = fixture();
  for (const sid of ['session_01Lead', 'cse_01Lead', '01Lead']) {
    assert.equal(at(root, 'pending', sid, '--today', '2026-12-02').trim(),
      'mine-aaaaaa: Question mine-aaaaaa (draft, last log entry 2026-11-28, 4 days ago)\n'
      + 'taken-cccccc: Question taken-cccccc (open, Next: the Lead standing session takes it up.)', sid);
  }
  assert.equal(at(root, 'pending', 'session_03None').trim(), '');
});

test('pending resolves a Next: that names a session by id, by link, or as its program\'s standing session', () => {
  const root = fixture();
  const d = path.join(root, 'inquiries');
  const next = (id, text) => writeFileSync(path.join(d, `${id}.md`),
    record(id, 'open', 'other', '2026-12-01').replace('Next: the Other standing session takes it up.', `Next: ${text}`));
  next('byid-dddddd', 'session_04Prog reviews the draft.');
  next('bylink-eeeeee', 'the owner answers; then https://claude.ai/code/session_04Prog applies it.');
  next('byprog-ffffff', 'the owner decides, and the Alpha standing session lands it.');
  next('bystep-gggggg', 'Alpha carries the answer onto the branch.');
  next('notmine-hhhhhh', 'the Beta standing session lands it; the owner logs it.');
  const programs = path.join(root, 'programs.json');
  writeFileSync(programs, JSON.stringify({ programs: [
    { name: 'alpha', session: 'session_04Prog' }, { name: 'beta', session: 'session_05Beta' }] }));
  const env = { ...process.env, WEB_TOOLS_PROGRAMS: programs };
  const rows = JSON.parse(execFileSync('python3', [script, '--root', root, '--json', 'pending', 'cse_04Prog'], { encoding: 'utf8', env }));
  assert.deepEqual(rows.drafts, []);
  assert.deepEqual(rows.next.map((r) => r.id), ['byid-dddddd', 'bylink-eeeeee', 'byprog-ffffff', 'bystep-gggggg']);
  assert.equal(rows.next[0].goal, 'a test record.');
  assert.equal(rows.next[0].next, 'session_04Prog reviews the draft.');
});

test('queue groups open records by the actor their last Next: names, following "unchanged" back', () => {
  const root = scratch('inquiry-queue-');
  const d = path.join(root, 'inquiries');
  mkdirSync(d, { recursive: true });
  const put = (id, log) => writeFileSync(path.join(d, `${id}.md`),
    `---\nid: ${id}\ntitle: Question ${id}\nstatus: open\nprogram: content\nopened: 2026-11-20\n---\n# Question ${id}\n\nGoal: a test record.\n\n## Progress log\n\n${log}\n`);
  put('owner-aaaaaa', '- 2026-12-01: Opened. Next: the owner answers the call; on Take, the Content standing session builds it.');
  put('again-bbbbbb', '- 2026-12-01: Opened. Next: session_01Abc drafts the change.\n- 2026-12-02: Linked a record. Next: unchanged.');
  const rows = JSON.parse(at(root, '--json', 'queue'));
  assert.deepEqual(rows['the owner'], [['owner-aaaaaa', 'the owner answers the call']]);
  assert.deepEqual(rows['Content standing session'], [['owner-aaaaaa', 'the Content standing session builds it']]);
  assert.deepEqual(rows['unnamed actor'], [['again-bbbbbb', 'session_01Abc drafts the change']]);
});

const run = (root, args, env = {}) => spawnSync('python3', [script, '--root', root, ...args], { encoding: 'utf8', env: { ...process.env, WEB_TOOLS_PROGRAMS: '', ...env } });
const open = (root, id, log, extra = '') => writeFileSync(path.join(root, 'inquiries', `${id}.md`),
  record(id, 'open', 'lead', '2026-12-01').replace(/- 2026-12-01: .*\n/, log + '\n') + extra);

test('a step that opens with a role names its holder, whatever list declares it', () => {
  const root = fixture();
  const both = { programs: [{ name: 'code', label: 'Code', session: 'session_10Code' }, { name: 'budget-drs', label: 'DRS budget', session: 'session_11Drs' }],
    standing: [{ name: 'feneon', label: 'Fénéon', session: 'session_12Fen' }, { name: 'bach', label: 'Bach', session: 'session_13Bach' }] };
  writeFileSync(path.join(root, '.web-tools.json'), JSON.stringify(both));
  open(root, 'fen-111111', '- 2026-12-01: Opened. Next: The Feneon standing session cuts it; the owner reads it.');
  open(root, 'bach-222222', '- 2026-12-01: Opened. Next: the owner decides; then Bach files it.');
  open(root, 'near-333333', '- 2026-12-01: Opened. Next: the owner reads what Bach filed.');
  open(root, 'drs-444444', '- 2026-12-01: Opened. Next: the DRS budget standing session adds it.');
  const named = (sid) => JSON.parse(at(root, '--json', 'pending', sid)).next.map((r) => r.id);
  assert.deepEqual([named('cse_12Fen'), named('cse_13Bach')], [['fen-111111'], ['bach-222222']]);
  const rows = JSON.parse(at(root, '--json', 'queue'));
  assert.deepEqual(['Fénéon', 'Bach', 'DRS budget'].map((n) => rows[n + ' standing session']?.map(([id]) => id)), [['fen-111111'], ['bach-222222'], ['drs-444444']]);
  assert.equal(rows['unnamed actor'], undefined);
});

test('an entry of several lines is read whole, and a date that is none is a problem, not the end of the report', () => {
  const root = fixture();
  open(root, 'long-111111', '- 2026-11-30: Opened. Next: the owner signs the old wording.\n- 2026-12-01: Moved on.\n  Next: the owner decides\n  proposition 15.');
  open(root, 'when-222222', '- 2026-02-30: Opened. Next: the owner reads it.');
  const { problems } = JSON.parse(at(root, '--json', 'state', '--offline', '--today', '2026-12-02'));
  assert.deepEqual(problems, { 'when-222222': ['date: 2026-02-30 is not a date'] });
  assert.ok(JSON.parse(at(root, '--json', 'queue'))['the owner'].some(([id, step]) => id === 'long-111111' && step === 'the owner decides proposition 15'));
  assert.equal(py('skills/inquiries/inquiry_check.py', '[m.front_value(v) for v in args]', { args: ['"Is C# in?"', 'open  # since May', "it's #1"] }).join('|'), 'Is C# in?|open|it\'s');
});

test('where GitHub cannot be read, state says so and calls no branch gone', () => {
  const root = fixture(), bin = scratch('gh-');
  open(root, 'branch-111111', '- 2026-12-01: Opened. Next: the owner reads it.');
  const f = path.join(root, 'inquiries', 'branch-111111.md');
  writeFileSync(f, readFileSync(f, 'utf8').replace('status: open', 'status: open\nbranch: claude/a-thing'));
  const gh = (said) => { writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\necho "${said}" >&2\nexit 1\n`); chmodSync(path.join(bin, 'gh'), 0o755);
    return run(root, ['state', '--today', '2026-12-02'], { PATH: bin + path.delimiter + process.env.PATH }); };
  const refused = gh('gh: Bad credentials (HTTP 401)');
  assert.equal(refused.status, 0, refused.stderr);
  assert.match(refused.stdout, /^2 open records, 0 with problems \(GitHub could not be read, so no pr or branch checks: gh: Bad credentials \(HTTP 401\)\)/);
  assert.match(gh('gh: Branch not found (HTTP 404)').stdout, /branch: claude\/a-thing is not on GitHub/);
  assert.match(py('skills/inquiries/inquiry_check.py', 'os.environ["PATH"] = "/none"\ntry: m.gh("x")\nexcept m.NoAnswer as e: said = str(e)\nsaid'), /no gh here/);
});

test('with no folder of records each command says so and exits 2, and mint says what it could not check', () => {
  const root = scratch('no-inquiries-');
  for (const args of [['related', 'caption'], ['state', '--offline'], ['queue'], ['pending', 'cse_01Lead']]) {
    const r = run(root, args);
    assert.deepEqual([r.status, r.stdout], [2, ''], args[0]);
    assert.match(r.stderr, /no inquiry records under .*; attach web-tools-private or pass --root/);
  }
  const id = run(root, ['mint', 'a-thing']);
  assert.equal(id.status, 0);
  assert.match(id.stdout, /^a-thing-[a-z0-9]{6}\n$/);
  assert.match(id.stderr, /compared with none/);
});
