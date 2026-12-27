// python/doc-reads.py --keep: what the read counts keep of sessions whose
// records have left the store, and --restore, which brings back an earlier output.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { GIT_ENV, put, scratchRepo } from './scratch-git.mjs';

const REPO = 'mehrlander/fixture', BG = 'refs/heads/background';
const LEDGER = 'state/measure-sessions/doc-reads.json';

// A session that read `files` with the Read tool, and `shell` with cat.
const record = (id, day, files, shell = []) => ({
  session_id: id, day,
  calls: [...files.map(f => ({ name: 'Read', at: day + 'T10:00:00Z', input: { file_path: '/home/user/fixture/' + f } })),
    ...shell.map(f => ({ name: 'Bash', at: day + 'T10:00:00Z', input: { command: 'cat /home/user/fixture/' + f } }))],
  startup_context: [{ path: 'fixture/a.md', basis: 'receipt' }],
});

function store() {
  const repo = scratchRepo({ files: { 'a.md': 'a.md', 'b.md': 'b.md', '.gitignore': 'out/\n', 'out/state/.keep': '' } });
  const { dir, git } = repo, out = path.join(dir, 'out/state/doc-reads.json');
  const run = (...a) => spawnSync('python3', [path.join(repoRoot, 'python/doc-reads.py'), dir, '-o', out, ...a], { encoding: 'utf8', env: GIT_ENV });
  const read = p => JSON.parse(readFileSync(path.join(dir, 'out', p), 'utf8'));
  return {
    dir, git, run, read,
    // Replace the records main holds.
    records(...recs) {
      repo.put({ sessions: null });
      repo.commit('records', Object.fromEntries(recs.map(r => [`sessions/${r.day.slice(0, 4)}/${r.day.slice(5, 7)}/${r.day}-${r.session_id}.json`, r])));
    },
    // Put files on the background branch, as the daemon does; returns the commit.
    publish(docs) {
      const tree = Object.entries(docs).reduce((base, [p, doc]) => {
        const env = { ...GIT_ENV, GIT_INDEX_FILE: path.join(dir, '.git/bg-index') };
        const g = (args, input) => execFileSync('git', ['-C', dir, ...args], { env, input, encoding: 'utf8' }).trim();
        g(['read-tree', ...(base ? [base] : ['--empty'])]);
        g(['update-index', '--add', '--cacheinfo', `100644,${g(['hash-object', '-w', '--stdin'], JSON.stringify(doc))},${p}`]);
        return g(['write-tree']);
      }, '');
      const c = git('commit-tree', tree, '-m', 'bg');
      git('update-ref', BG, c);
      return c;
    },
    count(...extra) {
      const r = run('--ref', 'main', '--repo', `${REPO}=${dir}`, '--keep', BG, ...extra);
      assert.equal(r.status, 0, r.stderr);
      return read('state/doc-reads.json');
    },
  };
}

const A = record('a', '2026-10-01', ['a.md', 'b.md']), B = record('b', '2026-10-01', ['a.md'], ['b.md']), C = record('c', '2026-10-03', ['a.md']);
const bare = doc => ({ ...doc, generated: 0, kept: 0 });

test('a session whose record left the store keeps what it opened, once', () => {
  const s = store();
  s.publish({ 'x.json': {} });
  s.records(A, B);
  const full = s.count();
  assert.equal(full.sessions, 2);
  assert.equal(full.kept, undefined);
  s.publish({ 'state/doc-reads.json': full, [LEDGER]: s.read(LEDGER) });
  s.records(B);
  const after = s.count();
  assert.deepEqual(bare(after), bare(full), 'the counts hold');
  assert.deepEqual(after.kept, { sessions_off_main: 1, files: 0, sessions_exact: true, as_of: [] });
  s.publish({ 'state/doc-reads.json': after, [LEDGER]: s.read(LEDGER) });
  s.records(A, B, C);
  const back = s.count();
  assert.equal(back.sessions, 3, 'a record that came back is not counted twice');
  assert.deepEqual(back.repos[REPO]['a.md'], { opened: [0, 0, 2], context: [0, 0, 2], via: { tool: 3 }, basis: { receipt: 3 } });
});

test('an output from before the sessions were kept is a floor, never a sum', () => {
  const s = store();
  s.publish({ 'x.json': {} });
  s.records(A, B);
  const old = { ...s.count(), generated: '2026-10-02' };
  s.publish({ 'state/doc-reads.json': old });
  s.records(B, C);
  const doc = s.count(), a = doc.repos[REPO]['a.md'];
  assert.deepEqual(a.opened, [0, 0, 2], 'the archived day keeps its two sessions, and the later session adds one');
  assert.deepEqual(a.via, { tool: 3 });
  assert.equal(a.kept, true);
  assert.equal(doc.sessions, 3);
  assert.deepEqual(doc.kept, { sessions_off_main: 0, files: 2, sessions_exact: false, as_of: ['2026-10-02'] });
  assert.deepEqual(s.read(LEDGER).totals, [old]);
  // A later run still finds the total, and still does not add to it.
  s.publish({ 'state/doc-reads.json': doc, [LEDGER]: s.read(LEDGER) });
  s.records(C);
  assert.deepEqual(bare(s.count()), bare(doc));
});

test('--restore brings back an earlier output without reading records', () => {
  const s = store();
  s.publish({ 'x.json': {} });
  s.records(A, B);
  const old = { ...s.count(), generated: '2026-10-02' };
  const commit = s.publish({ 'state/doc-reads.json': old });
  s.publish({ 'x.json': {} });
  s.records(B, C);
  const now = { ...s.count(), generated: '2026-10-04' };
  s.publish({ 'state/doc-reads.json': now });
  assert.deepEqual(now.repos[REPO]['a.md'].opened, [0, 2], 'the shrunk output');
  const r = s.run('--keep', BG, '--restore', commit);
  assert.equal(r.status, 0, r.stderr);
  const doc = s.read('state/doc-reads.json');
  assert.deepEqual(doc.repos[REPO]['a.md'].opened, [0, 0, 2]);
  assert.deepEqual(doc.repos[REPO]['a.md'].via, { tool: 2, unknown: 1 }, 'the route the totals cannot give is said to be unknown');
  assert.deepEqual(s.read(LEDGER).totals, [old, now]);
  // The next run recounts what the store holds, so the unknown is resolved.
  s.publish({ 'state/doc-reads.json': doc, [LEDGER]: s.read(LEDGER) });
  const next = s.count();
  assert.deepEqual(next.repos[REPO]['a.md'].via, { tool: 3 });
  assert.equal(next.sessions, 3);
});

test('a run that cannot read its past, or finds no records, writes nothing', () => {
  const s = store();
  s.records(A);
  let r = s.run('--ref', 'main', '--repo', `${REPO}=${s.dir}`, '--keep', 'refs/heads/missing');
  assert.notEqual(r.status, 0);
  s.publish({ 'x.json': {} });
  s.records();
  r = s.run('--ref', 'main', '--repo', `${REPO}=${s.dir}`, '--keep', BG);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /no session records/);
  assert.throws(() => s.read('state/doc-reads.json'));
});

test('a record that cannot be read is counted in the output and on stdout', () => {
  const s = store();
  s.publish({ 'x.json': {} });
  s.records(A, B);
  assert.equal('skipped' in s.count(), false);
  put(s.dir, { 'sessions/2026/10/2026-10-02-bad.json': '{bad' });
  s.git('add', '-A'); s.git('commit', '-qm', 'bad');
  const r = s.run('--ref', 'main', '--repo', `${REPO}=${s.dir}`, '--keep', BG);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^1 record\(s\) could not be read/m);
  assert.doesNotMatch(r.stdout, /2026-10-02-bad/);
  const doc = s.read('state/doc-reads.json');
  assert.deepEqual([doc.sessions, doc.skipped], [2, 1]);
});
