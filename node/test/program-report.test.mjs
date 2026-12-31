// skills/programs/program.py report: the changes section counts the commits to
// the watched files since a date, a commit once for each watched entry it
// touched, a folder entry covering the files under it, and leaves out the
// commits that touch nothing watched. A watched registry whose every column
// is computed is left out and named, and a shallow checkout is left as it is
// while its main is read elsewhere, back to the window, without blobs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { renameSync } from 'node:fs';
import { join, basename } from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { GIT_ENV, git, scratch, scratchRepo } from './scratch-git.mjs';
import { print, toData } from '../build/inquiry-data.mjs';

const SCRIPT = join(repoRoot, 'skills/programs/program.py');
// The registry tables every reporting repository holds.
const TABLES = { 'docs/registries.csv': 'id,path\n', 'docs/properties.csv': 'registry,property,mode\n' };
// Git may fetch from a folder and from nowhere else, so an origin on github.com fails at once.
const program = (home, cwd, ...args) => {
  const r = spawnSync('python3', [SCRIPT, ...args], { cwd, env: { ...GIT_ENV, GIT_ALLOW_PROTOCOL: 'file', PROGRAMS_HOME: home }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};
const report = (home, cwd) => program(home, cwd, 'report', 'demo', '--since', '2000-01-01');

test('the report counts watched commits per entry and lists the latest', () => {
  const base = scratch('program-report-'), home = basename(base) + '/work';
  const { dir: work, origin, commit, git: inWork } = scratchRepo({ at: join(base, 'work'), origin: true, files: {
    '.web-tools.json': { programs: [{ name: 'demo', label: 'Demo', path: 'programs/demo',
      governs: ['docs/a.md', 'docs/forms/', 'docs/gen.csv', 'docs/mixed.csv'] }] },
    'programs/demo/README.md': '# Demo',
    'docs/registries.csv': 'id,path\ngen,docs/gen.csv\nmixed,docs/mixed.csv\n',
    'docs/properties.csv': 'registry,property,mode\ngen,n,computed\nmixed,n,computed\nmixed,why,recorded\n' } });
  commit('touch a', { 'docs/a.md': '1' });
  commit('touch a and a form', { 'docs/forms/x.md': '1', 'docs/a.md': '2' });
  commit('touch nothing watched', { 'docs/other.md': '1', 'docs/forms-old.md': '1' });
  commit('regenerate a registry', { 'docs/gen.csv': '1' });
  commit('edit a registry with a recorded column', { 'docs/mixed.csv': '1' });
  inWork('push', '-q', 'origin', 'HEAD:main');

  const out = report(home, work);
  assert.match(out, /^3 commits\./m);
  assert.match(out, /\| `docs\/mixed\.csv` \| 1 \|/);
  assert.doesNotMatch(out, /regenerate a registry/);
  assert.match(out, /^Not counted, as a generator writes each whole: `docs\/gen\.csv`\.$/m);
  assert.doesNotMatch(out, /history is shallow/);
  assert.match(out, /\| `docs\/a\.md` \| 2 \|/);
  assert.match(out, /\| `docs\/forms\/` \| 1 \|/);
  assert.match(out, /- \w+ \d{4}-\d{2}-\d{2} touch a and a form/);
  assert.doesNotMatch(out, /touch nothing watched/);

  // One commit touching two files under a folder entry raises its row by one.
  commit('touch two forms', { 'docs/forms/y.md': '1', 'docs/forms/z.md': '1' });
  inWork('push', '-q', 'origin', 'HEAD:main');
  assert.match(report(home, work), /\| `docs\/forms\/` \| 2 \|/, 'a commit touching two files under one folder entry counts once for it');

  // A clone cut at its newest commit has the whole window counted, and is left as it was.
  git(origin, 'config', 'uploadpack.allowFilter', 'true');
  const shallow = join(base, 'shallow');
  git(base, 'clone', '-q', '--depth', '1', 'file://' + origin, shallow);
  const deepened = report(home, shallow);
  assert.doesNotMatch(deepened, /history is shallow/);
  assert.match(deepened, /4 commits\./, 'the whole window is counted');
  assert.equal(git(shallow, 'rev-list', '--count', 'origin/main'), '1');
  assert.equal(git(shallow, 'config', '--default', 'none', 'remote.origin.promisor'), 'none', 'the checkout still fetches whole files');
});

test('the report renders tabular and flat-object measures and lists the open inquiries of the program and its former name', () => {
  const base = scratch('program-report-inquiries-'), data = (md) => print(toData(md));
  const inq = (id, status, program, title, next) => `---\nid: ${id}\ntitle: ${title}\nstatus: ${status}\nprogram: ${program}\n---\n# ${title}\n\n## Progress log\n\n- 2026-12-01: Opened.${next ? ' Next: ' + next + '.' : ''}\n`;
  const { dir: work } = scratchRepo({ at: join(base, 'work'), origin: true, files: {
    'notes/notes.jsonl': ['docs/forms/x.md', 'docs/other.md'].map((p) => JSON.stringify({ at: '2026-12-02T00:00:00Z', author: 'me', about: `${basename(base)}/work:${p}`, text: 'On ' + p })).join('\n'),
    '.web-tools.json': JSON.stringify({
      notes: 'notes',
      programs: [{
        name: 'demo', label: 'Demo', path: 'programs/demo',
        formerly: ['programs/legacy'],
        governs: ['docs/a.md', 'docs/forms/'],
        measures: ['state/tab.json', 'state/flat.json']
      }]
    }),
    'programs/demo/README.md': '# Demo\n',
    ...TABLES,
    'docs/a.md': 'a\n',
    'docs/forms/x.md': 'x\n',
    'state/tab.json': JSON.stringify({
      generated: '2026-04-10',
      summary: { columns: ['week', 'sessions'], rows: [['2026-W15', 2]] },
      caveats: ['sample window']
    }),
    'state/flat.json': JSON.stringify({
      checked_at: '2026-04-12T18:35Z',
      summary: { files: 17, copies_edited: 4, sources_ahead: 0 }
    }),
    'inquiries/i-open-aaaaaa.md': inq('i-open-aaaaaa', 'open', 'demo', 'Open record', 'the owner answers a | b'),
    'inquiries/i-old-aaaaaa.md': inq('i-old-aaaaaa', 'open', 'legacy', 'Former program name', ''),
    'inquiries/i-seed-aaaaaa.md': inq('i-seed-aaaaaa', 'seed', 'demo', 'Seed idea', ''),
    'inquiries/i-data-aaaaaa.json': data(inq('i-data-aaaaaa', 'open', 'demo', 'Kept as data', 'the owner reads it')),
    'inquiries/i-data-aaaaaa.md': inq('i-data-aaaaaa', 'open', 'demo', 'Its older form', ''),
    'inquiries/i-done-aaaaaa.md': inq('i-done-aaaaaa', 'closed', 'demo', 'Closed record', ''),
    'inquiries/i-other-aaaaaa.md': inq('i-other-aaaaaa', 'open', 'other', 'Another program', ''),
    'tracker/tasks/t-proj.md': '---\nid: t-proj\nstatus: backlog\nproject: demo\n---\nA retired task.\n'
  } });

  const out = report(basename(base) + '/work', work);
  assert.match(out, /### `state\/tab\.json` \(generated 2026-04-10\)/);
  assert.match(out, /\| week \| sessions \|\r?\n\| --- \| --- \|\r?\n\| 2026-W15 \| 2 \|/);
  assert.match(out, /- sample window/);
  assert.match(out, /### `state\/flat\.json` \(checked 2026-04-12T18:35Z\)/);
  assert.match(out, /\| files \| copies_edited \| sources_ahead \|\r?\n\| --- \| --- \| --- \|\r?\n\| 17 \| 4 \| 0 \|/);
  assert.match(out, /## Open inquiries/);
  assert.match(out, /\| i-open-aaaaaa \| open \| the owner answers a \/ b\. \| Open record \|/);
  assert.match(out, /\| i-data-aaaaaa \| open \| the owner reads it\. \| Kept as data \|/);
  assert.doesNotMatch(out, /Its older form/);
  assert.match(out, /\| i-old-aaaaaa \| open \|  \| Former program name \|/);
  assert.match(out, / · On docs\/forms\/x\.md/, 'a note on a file under a watched folder');
  assert.doesNotMatch(out, /i-done|i-other|i-seed|t-proj|Open tasks|On docs\/other/);
});

test('a measure on another branch is read from a single-branch shallow clone, and an unreadable one says why', () => {
  // A session's clone maps only main, so a fetch of another ref never makes
  // origin/<ref>; the report reads the ref's tip through its own side
  // repository instead, and names the reason when it cannot.
  const base = scratch('program-report-measure-ref-'), home = basename(base) + '/seed', work = join(base, 'clone/seed');
  const seed = scratchRepo({ at: join(base, 'seed'), origin: true, files: { ...TABLES,
    '.web-tools.json': { programs: [{ name: 'demo', label: 'Demo', path: 'programs/demo',
      watches: ['docs/a.md'], measures: [`${home}@stats:data/daily.json`, `${home}@stats:data/gone.json`, `${home}@nope:data/daily.json`] }] },
    'programs/demo/README.md': '# Demo\n', 'docs/a.md': 'a\n' } });
  git(seed.origin, 'config', 'uploadpack.allowFilter', 'true');
  const daily = (message, row) => {
    seed.commit(message, { 'data/daily.json': { generated: '2026-12-17', summary: { columns: ['Day', 'Passed'], rows: [row] } } });
    seed.git('push', '-q', 'origin', 'HEAD:stats');
  };
  seed.git('checkout', '-q', '--orphan', 'stats');
  seed.git('rm', '-rfq', '.');
  daily('stats', ['2026-12-16', 61]);

  // The clone's directory name matches the declared owner's last segment,
  // and its refspec maps only main, as a session's clone does.
  git(base, 'clone', '-q', '--depth', '1', 'file://' + seed.origin, work);
  assert.equal(git(work, 'config', '--get-all', 'remote.origin.fetch'), '+refs/heads/main:refs/remotes/origin/main');
  const out = report(home, work);
  assert.match(out, /### `[^`]*@stats:data\/daily\.json` \(generated 2026-12-17\)/);
  assert.match(out, /\| Day \| Passed \|\r?\n\| --- \| --- \|\r?\n\| 2026-12-16 \| 61 \|/);
  assert.match(out, /@stats:data\/gone\.json`: not readable, `data\/gone\.json` is not on [^ ]+'s stats/);
  assert.match(out, /@nope:data\/daily\.json`: not readable, fetching nope from \S+ failed: /);
  assert.equal(git(work, 'branch', '-r').includes('origin/stats'), false, 'the checkout itself is left as it was');

  // A newer tip on the ref is read on the next run.
  daily('next day', ['2026-12-17', 18]);
  assert.match(report(home, work), /\| 2026-12-17 \| 18 \|/);
});

test('a program declared in one checkout reports the commits to the files it watches in a checkout beside it', () => {
  // The declaration's `repo` points its unqualified entries at the tools
  // repository; an owner/repo:path entry names its own; the charter stays in
  // the declaring repository. Each repository is read from its own checkout.
  const base = scratch('program-report-pair-');
  const make = (name, files, ...more) => {
    const repo = scratchRepo({ at: join(base, name), origin: true, files });
    for (const [message, next] of more) repo.commit(message, next);
    repo.git('remote', 'set-url', 'origin', 'https://github.com/acme/' + name + '.git');
    repo.git('update-ref', 'refs/remotes/origin/main', 'HEAD');
    return repo.dir;
  };
  const tools = make('tools', { ...TABLES, 'docs/a.md': '1' }, ['touch tools a', { 'docs/a.md': '2' }], ['touch tools b', { 'docs/b.md': '1' }]);
  const priv = make('private', { ...TABLES, '.web-tools.json': { programs: [{ name: 'demo', label: 'Demo', path: 'programs/demo',
    repo: 'acme/tools', watches: ['docs/a.md', 'acme/private:notes/'] }] }, 'programs/demo/README.md': '# Demo' }, ['touch private notes', { 'notes/x.md': '1' }]);
  const out = report('acme/private', tools);
  assert.match(out, /Charter: `acme\/private:programs\/demo\/README\.md` · 2 watched paths/);
  assert.match(out, /^3 commits\./m);
  assert.match(out, /\| `acme\/tools:docs\/a\.md` \| 2 \|/);
  assert.match(out, /\| `notes\/` \| 1 \|/);
  assert.match(out, /acme\/tools \w+ \d{4}-\d{2}-\d{2} touch tools a/);
  assert.doesNotMatch(out, /touch tools b/);
  assert.match(program('acme/private', priv, 'list'), /^demo\tDemo\tprograms\/demo\t2 paths$/m);
});

test('in a shallow checkout the commits of the last note\'s own day are counted, and a branch keeps its place on main', () => {
  const base = scratch('program-report-shallow-'), home = basename(base) + '/work';
  const note = (at, i = 0) => JSON.stringify({ id: 'n' + i, at, author: 'me', about: `${home}:programs/demo/README.md`, text: 'Run ' + i });
  const iso = (hours) => new Date(Date.now() - hours * 3_600_000).toISOString().replace(/\.\d+/, '');
  const { origin, commit, git: inWork } = scratchRepo({ at: join(base, 'work'), origin: true, files: { ...TABLES, 'docs/a.md': 'a\n',
    '.web-tools.json': { notes: 'notes', programs: [{ name: 'demo', label: 'Demo', path: 'programs/demo', watches: ['docs/a.md'] }] },
    'programs/demo/README.md': '# Demo' } });
  git(origin, 'config', 'uploadpack.allowFilter', 'true');
  commit('long before', { 'docs/a.md': '1' }, iso(300));
  commit('before', { 'docs/a.md': '2', 'notes/notes.jsonl': Array.from({ length: 12 }, (_, i) => note(iso(30 - i / 10), i)).join('\n') + '\n' }, iso(29));
  commit('soon after', { 'docs/a.md': '3' }, iso(28));
  commit('and today', { 'docs/a.md': '4' }, iso(1));
  inWork('push', '-q', 'origin', 'HEAD:main');
  const shallow = join(base, 'clone/work');
  git(base, 'clone', '-q', '--depth', '3', 'file://' + origin, shallow);
  git(shallow, 'checkout', '-q', '-b', 'mine', 'HEAD~2');
  const out = program(home, shallow, 'report', 'demo');
  assert.match(out, /^2 commits\./m, 'both commits after the last note, 28.9 hours ago');
  assert.equal(git(shallow, 'merge-base', 'mine', 'origin/main'), git(shallow, 'rev-parse', 'mine'));
  assert.match(out, /## Notes\n\nLast 10 of 12:\n\n- /);
});

test('a main that could not be fetched is counted as it was last read, and the report says so', () => {
  const base = scratch('program-report-stale-'), home = basename(base) + '/work';
  const { dir, origin, commit, git: inWork } = scratchRepo({ at: join(base, 'work'), origin: true, files: { ...TABLES, 'docs/a.md': 'a\n',
    '.web-tools.json': { programs: [{ name: 'demo', label: 'Demo', path: 'programs/demo', watches: ['docs/a.md'] }] }, 'programs/demo/README.md': '# Demo' } });
  commit('one', { 'docs/a.md': '1' });
  inWork('push', '-q', 'origin', 'HEAD:main');
  const at = inWork('rev-parse', '--short', 'origin/main');
  renameSync(origin, origin + '.gone');
  const out = report(home, dir);
  assert.match(out, new RegExp(`^Not up to date: ${home} \\([^\\n]+\\); read at ${at}, \\d{4}-\\d\\d-\\d\\d\\.\\n\\n2 commits\\.`, 'm'));
  inWork('update-ref', '-d', 'refs/remotes/origin/main');
  const none = report(home, dir);
  assert.match(none, /\nUnavailable: `[^`]+` \([^\n]+\)\.\n\nNone in the repositories that were read\./);
  assert.match(none, /## Open inquiries\n\nUnavailable\./);
});
