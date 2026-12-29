// python/progress-digest.py — what moved in a day or a week, by program.
//
// Pinned here: the window is the owner's local day or ISO week; each source
// lands as its kinds; an item is attributed to a program by a watched path,
// by the program's standing session or a worker that names it, or by an
// inquiry's program key, with the reason kept beside it; and --write lays out
// progress/daily, progress/weekly and the index the Program view's Progress
// tab reads. The script is python3/stdlib and reads GitHub only without
// --prs, so this drives it on a fixture hub and registry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { py } from './python.mjs';
import { scratch } from './scratch-git.mjs';

const script = path.join(repoRoot, 'python/progress-digest.py');
const root = scratch('progress-digest-');
const hub = path.join(root, 'hub'), priv = path.join(root, 'private');
const put = (file, text) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, text); };

const STANDING = 'session_01AAAAAAAAAAAAAAAAAAAAAAAA', WORKER = 'session_01BBBBBBBBBBBBBBBBBBBBBBBB';
put(path.join(hub, '.web-tools.json'), JSON.stringify({ programs: [
  { name: 'sessions', label: 'Sessions', emoji: 'S', session: STANDING, path: 'programs/sessions', governs: ['docs/CONVERSATION.md', 'skills/hooks/'] },
  { name: 'testing', label: 'Testing', emoji: 'T', session: 'session_01CCCCCCCCCCCCCCCCCCCCCCCC', path: 'programs/testing', watches: ['node/test/'] },
] }));
// A worker whose opening ask names the Sessions standing session.
put(path.join(priv, 'sessions/2026/12/2026-12-02-abcd1234.json'), JSON.stringify({
  short: 'abcd1234', agent_session: 'https://claude.ai/code/' + WORKER,
  opening_ask: 'You are a worker session started by the Sessions standing session (' + STANDING + ').' }));
put(path.join(priv, 'tracker/tasks/t-one.md'), '---\nid: t-one\ntitle: Task one\nstatus: done\nopened: 2026-11-20\nclosed: 2026-12-02\nsession: ' + WORKER + '\n---\n# Task one\n\n## Progress log\n- 2026-12-02: Closed.\n- 2026-11-20: Filed.\n');
put(path.join(priv, 'inquiries/q-one.md'), '---\nid: q-one\ntitle: Inquiry one\nstatus: open\nopened: 2026-12-02\nprogram: testing\n---\n# Inquiry one\n\n## Progress log\n\n- 2026-12-02: Opened.\n- 2026-12-03: Later.\n');
put(path.join(priv, 'user-calls/abcd1234-wording.json'), JSON.stringify({ id: 'abcd1234-wording', kind: 'documentation', session: 'abcd1234',
  question: 'Keep the wording?', created: '2026-12-01T10:00:00+00:00', file: 'mehrlander/web-tools@b:docs/CONVERSATION.md',
  closed: { at: '2026-12-02T20:00:00+00:00', answer: 'Approved' } }));
put(path.join(priv, 'notes/notes.jsonl'), [
  { id: 'n1', at: '2026-12-02T18:00:00Z', author: 'claude/sessions-standing', about: 'mehrlander/web-tools:programs/sessions/README.md', text: 'A charter note.' },
  { id: 'n2', at: '2026-12-02T19:00:00Z', author: 'owner', about: 'mehrlander/home:README.md', text: 'Elsewhere.' },
  { id: 'n3', at: '2026-12-03T09:00:00Z', author: 'owner', about: 'mehrlander/web-tools:node/test/a.test.mjs', text: 'Past the window.' },
].map(n => JSON.stringify(n)).join('\n') + '\n');
// Midnight in Los Angeles at the end of 12/2: the first instant of the next day.
put(path.join(priv, 'user-calls/abcd1234-midnight.json'), JSON.stringify({ id: 'abcd1234-midnight', kind: 'decision', session: 'abcd1234',
  question: 'Filed at midnight?', created: '2026-12-03T08:00:00+00:00' }));
// A session nobody standing started, and a call it filed on 12/1.
put(path.join(priv, 'sessions/2026/12/2026-12-01-ef015678.json'), JSON.stringify({
  short: 'ef015678', agent_session: 'https://claude.ai/code/session_01DDDDDDDDDDDDDDDDDDDDDDDD', opening_ask: 'Look at the page.' }));
put(path.join(priv, 'user-calls/ef015678-own.json'), JSON.stringify({ id: 'ef015678-own', kind: 'decision', session: 'ef015678',
  question: 'Whose is this?', created: '2026-12-01T20:00:00+00:00' }));
const prs = path.join(root, 'prs.json');
put(prs, JSON.stringify([
  { repo: 'mehrlander/web-tools', number: 10, title: 'Hook change', url: 'https://github.com/mehrlander/web-tools/pull/10',
    created_at: '2026-12-01T10:00:00Z', merged_at: '2026-12-02T17:00:00Z', files: ['skills/hooks/a.py'], sessions: [] },
  { repo: 'mehrlander/web-tools', number: 11, title: 'Test only', url: 'https://github.com/mehrlander/web-tools/pull/11',
    created_at: '2026-12-02T16:00:00Z', merged_at: null, files: ['node/test/x.test.mjs'], sessions: [WORKER] },
  // 07:30Z on 12/3 is 11:30pm on 12/2 in Los Angeles.
  { repo: 'mehrlander/web-tools-private', number: 5, title: 'Late', url: 'https://github.com/example/private-repo/pull/5',
    created_at: '2026-12-03T07:30:00Z', merged_at: null, files: ['node/test/y.mjs'], sessions: [] },
]));
const run = (...args) => execFileSync('python3', [script, '--hub', hub, '--private', priv, '--prs', prs, ...args], { encoding: 'utf8' });

test('a day gathers every source as its kinds, in the owner\'s local day', () => {
  const d = JSON.parse(run('--day', '2026-12-02', '--json'));
  assert.equal(d.window.label, '2026-12-02');
  const kinds = d.items.map(i => i.kind + ':' + (i.ref || i.title));
  assert.deepEqual(kinds.sort(), ['call-answered:Keep the wording?', 'charter-note:mehrlander/web-tools:programs/sessions/README.md',
    'inquiry-log:Inquiry one', 'inquiry-opened:Inquiry one', 'note:mehrlander/home:README.md', 'pr-merged:web-tools#10',
    'pr-opened:web-tools#11', 'pr-opened:web-tools-private#5', 'task-closed:Task one', 'task-log:Task one'].sort(),
  'the call filed 12/1 and the note of 12/3 fall outside; a PR opened at 07:30Z on 12/3 is 12/2 in Los Angeles');
});

test('attribution: a watched path, a standing session\'s worker, a program key, a charter, with the reason kept', () => {
  const d = JSON.parse(run('--day', '2026-12-02', '--json'));
  const by = k => d.items.find(i => (i.kind + ':' + (i.ref || i.title)) === k);
  assert.deepEqual(by('pr-merged:web-tools#10').why, { sessions: ['watches skills/hooks/a.py'] });
  assert.deepEqual(by('pr-opened:web-tools#11').programs, ['sessions', 'testing'], 'its file is Testing\'s, its session a Sessions worker');
  assert.match(by('pr-opened:web-tools#11').why.sessions[0], /^worker of standing session /);
  assert.deepEqual(by('pr-opened:web-tools-private#5').programs, [], 'an unqualified watched path is in the declaring repository');
  assert.deepEqual(by('inquiry-opened:Inquiry one').why, { testing: ['program key'] });
  assert.deepEqual(by('task-closed:Task one').programs, ['sessions']);
  const call = by('call-answered:Keep the wording?').why;
  assert.deepEqual(Object.keys(call), ['sessions']);
  assert.equal(call.sessions.length, 2, 'its file, and its short id through the session record');
  assert.match(call.sessions.join('\n'), /^watches docs\/CONVERSATION\.md\nworker of standing session /);
  assert.equal(by('call-answered:Keep the wording?').answer, 'Approved');
  assert.deepEqual(by('charter-note:mehrlander/web-tools:programs/sessions/README.md').programs, ['sessions']);
  assert.deepEqual(by('note:mehrlander/home:README.md').programs, []);
  assert.equal(d.counts['(unattributed)']['pr-opened'], 1);
});

test('a session no standing session started belongs to no program', () => {
  const d = JSON.parse(run('--day', '2026-12-01', '--json'));
  const i = d.items.find(x => (x.ref || x.title) === 'Whose is this?');
  assert.ok(i, 'the call is listed');
  assert.deepEqual(i.programs, []);
});

test('--program narrows the items; Markdown marks each item with its programs', () => {
  const d = JSON.parse(run('--day', '2026-12-02', '--json', '--program', 'testing'));
  assert.deepEqual(d.items.map(i => i.kind).sort(), ['inquiry-log', 'inquiry-opened', 'pr-opened']);
  const md = run('--day', '2026-12-02');
  assert.match(md, /^# Progress, day 2026-12-02$/m);
  assert.match(md, /^\| sessions \| /m);
  assert.match(md, /^## Pull requests opened \(2\)$/m);
  assert.match(md, /\[web-tools#11\]\(https:\/\/github.com\/mehrlander\/web-tools\/pull\/11\) Test only ST$/m);
});

test('a week runs Monday to Sunday, and --write lays out the files and the index', () => {
  const w = JSON.parse(run('--week', '2026-W49', '--json'));
  assert.deepEqual([w.window.first, w.window.last], ['2026-11-30', '2026-12-06']);
  assert.ok(w.items.some(i => i.kind === 'inquiry-log' && i.text === 'Later.'), 'a log line later in the week');
  run('--day', '2026-12-02', '--write');
  run('--week', '2026-W49', '--write');
  for (const f of ['daily/2026-12-02.md', 'daily/2026-12-02.json', 'weekly/2026-W49.md', 'weekly/2026-W49.json'])
    assert.ok(existsSync(path.join(priv, 'progress', f)), f);
  const idx = JSON.parse(readFileSync(path.join(priv, 'progress/index.json'), 'utf8'));
  assert.deepEqual(idx.daily.map(r => [r.label, r.path]), [['2026-12-02', 'progress/daily/2026-12-02.json']]);
  assert.equal(idx.weekly[0].label, '2026-W49');
  assert.equal(idx.daily[0].counts.sessions, 6);
});

test('a program declared in web-tools-private attributes the web-tools files it watches, and its own charter notes', () => {
  const r2 = scratch('progress-digest-private-');
  const h2 = path.join(r2, 'hub'), p2 = path.join(r2, 'private');
  put(path.join(h2, '.web-tools.json'), '{}');
  put(path.join(p2, '.web-tools.json'), JSON.stringify({ programs: [
    { name: 'domain', label: 'Domain', path: 'programs/domain', repo: 'mehrlander/web-tools', watches: ['docs/APP.md', 'mehrlander/web-tools-private:lists/'] }] }));
  put(path.join(p2, 'notes/notes.jsonl'), JSON.stringify({ id: 'n1', at: '2026-12-02T18:00:00Z', author: 'owner',
    about: 'mehrlander/web-tools-private:programs/domain/README.md', text: 'A charter note.' }) + '\n');
  const prs2 = path.join(r2, 'prs.json');
  put(prs2, JSON.stringify([
    { repo: 'mehrlander/web-tools', number: 1, title: 'App doc', url: 'https://github.com/mehrlander/web-tools/pull/1',
      created_at: '2026-12-02T16:00:00Z', merged_at: null, files: ['docs/APP.md'], sessions: [] },
    { repo: 'mehrlander/web-tools-private', number: 2, title: 'A list', url: 'https://github.com/example/private-repo/pull/2',
      created_at: '2026-12-02T16:00:00Z', merged_at: null, files: ['lists/snag.json'], sessions: [] },
    { repo: 'mehrlander/web-tools-private', number: 3, title: 'Not watched', url: 'https://github.com/example/private-repo/pull/3',
      created_at: '2026-12-02T16:00:00Z', merged_at: null, files: ['docs/APP.md'], sessions: [] },
  ]));
  const d = JSON.parse(execFileSync('python3', [script, '--hub', h2, '--private', p2, '--prs', prs2, '--day', '2026-12-02', '--json'], { encoding: 'utf8' }));
  const by = k => d.items.find(i => (i.kind + ':' + (i.ref || i.title)) === k);
  assert.deepEqual(by('pr-opened:web-tools#1').why, { domain: ['watches docs/APP.md'] }, 'the declaration\'s repo is where an unqualified entry points');
  assert.deepEqual(by('pr-opened:web-tools-private#2').why, { domain: ['watches mehrlander/web-tools-private:lists/snag.json'] });
  assert.deepEqual(by('pr-opened:web-tools-private#3').programs, []);
  assert.deepEqual(by('charter-note:mehrlander/web-tools-private:programs/domain/README.md').programs, ['domain']);
});

test('a program declared in web-tools-private keeps the notes at its charter\'s old web-tools address and its former folder', () => {
  const r2 = scratch('progress-digest-moved-');
  const h2 = path.join(r2, 'hub'), p2 = path.join(r2, 'private');
  put(path.join(h2, '.web-tools.json'), '{}');
  put(path.join(p2, '.web-tools.json'), JSON.stringify({ programs: [
    { name: 'domain', path: 'programs/domain', formerly: ['programs/old'], repo: 'mehrlander/web-tools', watches: ['docs/APP.md'] }] }));
  const note = (id, about) => JSON.stringify({ id, at: '2026-12-02T18:00:00Z', author: 'owner', about, text: 'A note.' });
  put(path.join(p2, 'notes/notes.jsonl'), [
    note('old', 'mehrlander/web-tools:programs/domain/README.md'),
    note('former', 'mehrlander/web-tools:programs/old/README.md#scope'),
    note('new', 'mehrlander/web-tools-private:programs/domain/README.md'),
    note('other', 'mehrlander/web-tools:programs/other/README.md'),
  ].join('\n') + '\n');
  const d = JSON.parse(execFileSync('python3', [script, '--hub', h2, '--private', p2, '--offline', '--day', '2026-12-02', '--json'], { encoding: 'utf8' }));
  const by = id => d.items.find(i => i.note === id);
  assert.equal(by('old').kind, 'charter-note', 'the old public address is still the charter');
  assert.deepEqual(by('old').why, { domain: ['charter mehrlander/web-tools:programs/domain/README.md'] });
  assert.deepEqual(by('former').why, { domain: ['charter mehrlander/web-tools:programs/old/README.md'] }, 'a former folder, at a section');
  assert.equal(by('new').kind, 'charter-note');
  assert.deepEqual(by('new').why, { domain: ['watches mehrlander/web-tools-private:programs/domain/README.md'] }, 'the current address as before');
  assert.deepEqual(by('other').programs, [], 'another folder is not this charter');
});

// GitHub's lists, 100 at a time, from a stand-in for `gh`.
test('a pull request of more than 100 files is read whole, and one GitHub cuts off says so', () => {
  const [paged, item, md] = py('python/progress-digest.py', `
def fake(path):
    page = int(path.rsplit('=', 1)[1])
    if '/pulls?' in path:
        return [dict(number=1, title='Big', html_url='u', created_at='2026-12-02T17:00:00Z', updated_at='2026-12-02T17:00:00Z')] if 'web-tools-private' in path else []
    if '/files' in path: return [dict(filename=f'f{page}-{i}') for i in range(100 if page < args else 1)]
    return [dict(commit=dict(message='x session_' + str(page) * 24)) for i in range(100 if page < 3 else 1)]
m.gh = fake
def read():
    [pr] = m.fetch_prs(m.parse_at('2026-12-01'))
    return pr
pr = read()
args = 31
cut = read()
m.gather = lambda w, h, p, prs: ([], [dict(kind='pr-opened', at=cut['created_at'], title='Big', url='u', programs=[], why={}, ref='x#1')], {'notes': 2})
d = m.digest(m.day_window('2026-12-02'), None, None, [])
[[len(pr['files']), len(pr['sessions']), pr.get('files_cut')], cut['files_cut'], m.to_markdown(d)]`, { args: 3 });
  assert.deepEqual(paged, [201, 3, null]);
  assert.equal(item, true);
  assert.match(md, /Not read, since the JSON does not parse: 2 of the notes\./);
  const cut = path.join(root, 'cut.json');
  put(cut, JSON.stringify([{ ...JSON.parse(readFileSync(prs, 'utf8'))[0], files_cut: true }]));
  assert.match(run('--day', '2026-12-02', '--prs', cut), /Hook change: GitHub lists only its first 3000 files\./);
});

test('a dropped call is asked again, a refusal is not, and a read that fails ends the run in one line', () => {
  const bin = path.join(root, 'bin'), count = path.join(root, 'calls');
  put(path.join(bin, 'gh'), `#!/bin/sh\necho x >> ${count}\necho "gh: $SAID" >&2\nexit 1\n`);
  chmodSync(path.join(bin, 'gh'), 0o755);
  const go = SAID => {
    put(count, '');
    const r = spawnSync('python3', [script, '--hub', hub, '--private', priv, '--day', '2026-12-02', '--write'],
      { encoding: 'utf8', env: { ...process.env, PATH: bin + ':' + process.env.PATH, SAID } });
    assert.equal(r.status, 1);
    assert.doesNotMatch(r.stderr, /Traceback/);
    return [r.stderr.trim().split('\n').at(-1), readFileSync(count, 'utf8').trim().split('\n').length];
  };
  const [why, tries] = go('Bad gateway (HTTP 502)');
  assert.match(why, /^progress-digest: gh api repos\/.*HTTP 502/);
  assert.equal(tries, 3);
  assert.equal(go('Not Found (HTTP 404)')[1], 1);
});

test('what cannot be parsed is counted, and a broken manifest stops the digest', () => {
  const at = path.join(root, 'broken');
  put(path.join(at, 'user-calls/a.json'), '{bad');
  put(path.join(at, 'notes/notes.jsonl'), '{bad\n{bad\n');
  put(path.join(at, 'inquiries/q.md'), '---\ntitle: "Quoted: yes"\n---\n## Catalogue\n- 2026-12-02: no\n## Log\n- **2026-12-02:** bold\n- 2026-12-02: plain\n');
  put(path.join(at, 'inquiries/d.json'), JSON.stringify({ id: 'd', title: 'As data', log: [{ date: '2026-12-02', time: '10:00', text: 'read' }] }));
  put(path.join(at, 'inquiries/d.md'), '---\ntitle: As data\n---\n## Log\n- 2026-12-02: its older form\n');
  put(path.join(at, 'inquiries/e.json'), '{bad');
  const go = (h, ...more) => spawnSync('python3', [script, '--hub', h, '--private', at, '--prs', prs, '--day', '2026-12-02', ...more], { encoding: 'utf8' });
  const d = JSON.parse(go(hub, '--json').stdout);
  assert.deepEqual(d.unread, { inquiries: 1, 'user calls': 1, notes: 2 });
  assert.deepEqual(d.items.filter(i => i.kind === 'inquiry-log').map(i => [i.title, i.text]), [['As data', '10:00Z: read'], ['Quoted: yes', 'bold'], ['Quoted: yes', 'plain']]);
  const bad = path.join(root, 'bad-hub');
  put(path.join(bad, '.web-tools.json'), '{bad');
  const r = go(bad);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^progress-digest: mehrlander\/web-tools \.web-tools\.json does not parse/m);
  // The index names a day it leaves out and a day no run wrote.
  put(path.join(at, 'progress/daily/2026-11-29.json'), '{"window": {"label": "2026-11-29"}}');
  put(path.join(at, 'progress/daily/2026-12-01.json'), '{bad');
  const said = go(hub, '--write').stderr;
  assert.match(said, /daily\/2026-12-01\.json does not parse/);
  assert.match(said, /no digest for 2026-11-30, 2026-12-01;/);
});

test('--backfill 0 is refused in words', () => {
  const r = spawnSync('python3', [script, '--hub', hub, '--private', priv, '--prs', prs, '--backfill', '0'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /1 or more/);
});
