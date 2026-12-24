// skills/programs/program.py report: the changes section counts the commits to
// the watched files since a date, a commit once for each watched entry it
// touched, a folder entry covering the files under it, and leaves out the
// commits that touch nothing watched. A watched registry whose every column
// is computed is left out and named, and a shallow checkout is deepened to
// the window, without blobs, before the count.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const SCRIPT = join(repoRoot, 'skills/programs/program.py');
const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };

test('the report counts watched commits per entry and lists the latest', () => {
  const base = mkdtempSync(join(tmpdir(), 'program-report-'));
  const origin = join(base, 'origin.git'), work = join(base, 'work');
  const envH = { ...env, PROGRAMS_HOME: basename(base) + '/origin' };
  const git = (...args) => spawnSync('git', args, { cwd: work, env, encoding: 'utf8' });
  try {
    spawnSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
    spawnSync('git', ['clone', '-q', origin, work]);
    const commit = (files, msg) => {
      for (const [p, text] of Object.entries(files)) {
        mkdirSync(join(work, dirname(p)), { recursive: true });
        writeFileSync(join(work, p), text);
      }
      git('add', '-A');
      git('commit', '-q', '--no-verify', '-m', msg);
    };
    commit({ '.web-tools.json': JSON.stringify({ programs: [{ name: 'demo', label: 'Demo', path: 'programs/demo',
      governs: ['docs/a.md', 'docs/forms/', 'docs/gen.csv', 'docs/mixed.csv'] }] }), 'programs/demo/README.md': '# Demo',
      'docs/registries.csv': 'id,path\ngen,docs/gen.csv\nmixed,docs/mixed.csv\n',
      'docs/properties.csv': 'registry,property,mode\ngen,n,computed\nmixed,n,computed\nmixed,why,recorded\n' }, 'declare');
    commit({ 'docs/a.md': '1' }, 'touch a');
    commit({ 'docs/forms/x.md': '1', 'docs/a.md': '2' }, 'touch a and a form');
    commit({ 'docs/other.md': '1', 'docs/forms-old.md': '1' }, 'touch nothing watched');
    commit({ 'docs/gen.csv': '1' }, 'regenerate a registry');
    commit({ 'docs/mixed.csv': '1' }, 'edit a registry with a recorded column');
    git('push', '-q', 'origin', 'HEAD:main');

    const r = spawnSync('python3', [SCRIPT, 'report', 'demo', '--since', '2000-01-01'], { cwd: work, env: envH, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^3 commits\./m);
    assert.match(r.stdout, /\| `docs\/mixed\.csv` \| 1 \|/);
    assert.doesNotMatch(r.stdout, /regenerate a registry/);
    assert.match(r.stdout, /^Not counted, as a generator writes each whole: `docs\/gen\.csv`\.$/m);
    assert.doesNotMatch(r.stdout, /history is shallow/);
    assert.match(r.stdout, /\| `docs\/a\.md` \| 2 \|/);
    assert.match(r.stdout, /\| `docs\/forms\/` \| 1 \|/);
    assert.match(r.stdout, /- \w+ \d{4}-\d{2}-\d{2} touch a and a form/);
    assert.doesNotMatch(r.stdout, /touch nothing watched/);

    // One commit touching two files under a folder entry raises its row by one.
    commit({ 'docs/forms/y.md': '1', 'docs/forms/z.md': '1' }, 'touch two forms');
    git('push', '-q', 'origin', 'HEAD:main');
    const two = spawnSync('python3', [SCRIPT, 'report', 'demo', '--since', '2000-01-01'], { cwd: work, env: envH, encoding: 'utf8' });
    assert.equal(two.status, 0, two.stderr);
    assert.match(two.stdout, /\| `docs\/forms\/` \| 2 \|/, 'a commit touching two files under one folder entry counts once for it');

    // A clone cut at its newest commit is deepened to the window, blobless.
    spawnSync('git', ['-C', origin, 'config', 'uploadpack.allowFilter', 'true']);
    const shallow = join(base, 'shallow');
    spawnSync('git', ['clone', '-q', '--depth', '1', 'file://' + origin, shallow]);
    const s = spawnSync('python3', [SCRIPT, 'report', 'demo', '--since', '2000-01-01'], { cwd: shallow, env: envH, encoding: 'utf8' });
    assert.equal(s.status, 0, s.stderr);
    assert.doesNotMatch(s.stdout, /history is shallow/);
    assert.match(s.stdout, /4 commits\./, 'the deepened clone counts the whole window');
    const promisor = spawnSync('git', ['-C', shallow, 'config', 'remote.origin.promisor'], { encoding: 'utf8' });
    assert.equal(promisor.stdout.trim(), 'true', 'the deepening fetch is blobless');
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('the report renders tabular and flat-object measures and lists the open inquiries of the program and its former name', () => {
  const base = mkdtempSync(join(tmpdir(), 'program-report-inquiries-'));
  const origin = join(base, 'origin.git'), work = join(base, 'work');
  const envH = { ...env, PROGRAMS_HOME: basename(base) + '/origin' };
  const git = (...args) => spawnSync('git', args, { cwd: work, env, encoding: 'utf8' });
  const inq = (id, status, program, title, next) => `---\nid: ${id}\ntitle: ${title}\nstatus: ${status}\nprogram: ${program}\n---\n# ${title}\n\n## Progress log\n\n- 2026-12-01: Opened.${next ? ' Next: ' + next + '.' : ''}\n`;
  try {
    spawnSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
    spawnSync('git', ['clone', '-q', origin, work]);
    const write = (files) => {
      for (const [p, text] of Object.entries(files)) {
        mkdirSync(join(work, dirname(p)), { recursive: true });
        writeFileSync(join(work, p), text);
      }
      git('add', '-A');
      git('commit', '-q', '--no-verify', '-m', 'seed');
    };
    write({
      '.web-tools.json': JSON.stringify({
        programs: [{
          name: 'demo', label: 'Demo', path: 'programs/demo',
          formerly: ['programs/legacy'],
          governs: ['docs/a.md', 'docs/forms/'],
          measures: ['state/tab.json', 'state/flat.json']
        }]
      }),
      'programs/demo/README.md': '# Demo\n',
      'docs/registries.csv': 'id,path\n',
      'docs/properties.csv': 'registry,property,mode\n',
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
      'inquiries/i-old-aaaaaa.md': inq('i-old-aaaaaa', 'draft', 'legacy', 'Former program name', ''),
      'inquiries/i-done-aaaaaa.md': inq('i-done-aaaaaa', 'closed', 'demo', 'Closed record', ''),
      'inquiries/i-other-aaaaaa.md': inq('i-other-aaaaaa', 'open', 'other', 'Another program', ''),
      'tracker/tasks/t-proj.md': '---\nid: t-proj\nstatus: backlog\nproject: demo\n---\nA retired task.\n'
    });
    git('push', '-q', 'origin', 'HEAD:main');

    const r = spawnSync('python3', [SCRIPT, 'report', 'demo', '--since', '2000-01-01'], { cwd: work, env: envH, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /### `state\/tab\.json` \(generated 2026-04-10\)/);
    assert.match(r.stdout, /\| week \| sessions \|\r?\n\| --- \| --- \|\r?\n\| 2026-W15 \| 2 \|/);
    assert.match(r.stdout, /- sample window/);
    assert.match(r.stdout, /### `state\/flat\.json` \(checked 2026-04-12T18:35Z\)/);
    assert.match(r.stdout, /\| files \| copies_edited \| sources_ahead \|\r?\n\| --- \| --- \| --- \|\r?\n\| 17 \| 4 \| 0 \|/);
    assert.match(r.stdout, /## Open inquiries/);
    assert.match(r.stdout, /\| i-open-aaaaaa \| open \| the owner answers a \/ b\. \| Open record \|/);
    assert.match(r.stdout, /\| i-old-aaaaaa \| draft \|  \| Former program name \|/);
    assert.doesNotMatch(r.stdout, /i-done|i-other|t-proj|Open tasks/);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('a measure on another branch is read from a single-branch shallow clone, and an unreadable one says why', () => {
  // A session's clone maps only main, so a fetch of another ref never makes
  // origin/<ref>; the report reads the ref's tip through its own side
  // repository instead, and names the reason when it cannot.
  const base = mkdtempSync(join(tmpdir(), 'program-report-measure-ref-'));
  const origin = join(base, 'origin.git'), seed = join(base, 'seed'), work = join(base, 'origin');
  const envH = { ...env, GIT_TERMINAL_PROMPT: '0', PROGRAMS_HOME: basename(base) + '/origin' };
  const git = (cwd, ...args) => spawnSync('git', args, { cwd, env, encoding: 'utf8' });
  const owner = basename(base) + '/origin';
  try {
    spawnSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
    git(origin, 'config', 'uploadpack.allowFilter', 'true');
    spawnSync('git', ['clone', '-q', origin, seed]);
    const write = (files, msg) => {
      for (const [p, text] of Object.entries(files)) {
        mkdirSync(join(seed, dirname(p)), { recursive: true });
        writeFileSync(join(seed, p), text);
      }
      git(seed, 'add', '-A');
      git(seed, 'commit', '-q', '--no-verify', '-m', msg);
    };
    write({ '.web-tools.json': JSON.stringify({ programs: [{ name: 'demo', label: 'Demo', path: 'programs/demo',
      watches: ['docs/a.md'], measures: [`${owner}@stats:data/daily.json`, `${owner}@stats:data/gone.json`, `${owner}@nope:data/daily.json`] }] }),
      'programs/demo/README.md': '# Demo\n', 'docs/a.md': 'a\n',
      'docs/registries.csv': 'id,path\n', 'docs/properties.csv': 'registry,property,mode\n' }, 'declare');
    git(seed, 'push', '-q', 'origin', 'HEAD:main');
    git(seed, 'checkout', '-q', '--orphan', 'stats');
    git(seed, 'rm', '-rfq', '.');
    write({ 'data/daily.json': JSON.stringify({ generated: '2026-12-17',
      summary: { columns: ['Day', 'Passed'], rows: [['2026-12-16', 61]] } }) }, 'stats');
    git(seed, 'push', '-q', 'origin', 'HEAD:stats');

    // The clone's directory name matches the declared owner's last segment,
    // and its refspec maps only main, as a session's clone does.
    spawnSync('git', ['clone', '-q', '--depth', '1', 'file://' + origin, work]);
    assert.equal(git(work, 'config', '--get-all', 'remote.origin.fetch').stdout.trim(), '+refs/heads/main:refs/remotes/origin/main');
    const r = spawnSync('python3', [SCRIPT, 'report', 'demo', '--since', '2000-01-01'], { cwd: work, env: envH, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /### `[^`]*@stats:data\/daily\.json` \(generated 2026-12-17\)/);
    assert.match(r.stdout, /\| Day \| Passed \|\r?\n\| --- \| --- \|\r?\n\| 2026-12-16 \| 61 \|/);
    assert.match(r.stdout, /@stats:data\/gone\.json`: not readable, `data\/gone\.json` is not on [^ ]+'s stats/);
    assert.match(r.stdout, /@nope:data\/daily\.json`: not readable, fetching nope from \S+ failed: /);
    assert.equal(git(work, 'branch', '-r').stdout.includes('origin/stats'), false, 'the checkout itself is left as it was');

    // A newer tip on the ref is read on the next run.
    write({ 'data/daily.json': JSON.stringify({ summary: { columns: ['Day', 'Passed'], rows: [['2026-12-17', 18]] } }) }, 'next day');
    git(seed, 'push', '-q', 'origin', 'HEAD:stats');
    const again = spawnSync('python3', [SCRIPT, 'report', 'demo', '--since', '2000-01-01'], { cwd: work, env: envH, encoding: 'utf8' });
    assert.equal(again.status, 0, again.stderr);
    assert.match(again.stdout, /\| 2026-12-17 \| 18 \|/);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('a program declared in one checkout reports the commits to the files it watches in a checkout beside it', () => {
  // The declaration's `repo` points its unqualified entries at the tools
  // repository; an owner/repo:path entry names its own; the charter stays in
  // the declaring repository. Each repository is read from its own checkout.
  const base = mkdtempSync(join(tmpdir(), 'program-report-pair-'));
  // The origins name github.com, which the script's fetch may not reach; it
  // must fail at once rather than ask for a password.
  const env2 = { ...env, GIT_TERMINAL_PROMPT: '0', PROGRAMS_HOME: 'acme/private' };
  const make = (name, files, msgs) => {
    const origin = join(base, name + '.git'), work = join(base, name);
    const git = (...args) => spawnSync('git', args, { cwd: work, env, encoding: 'utf8' });
    spawnSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
    spawnSync('git', ['clone', '-q', origin, work]);
    git('remote', 'set-url', 'origin', 'https://github.com/acme/' + name + '.git');
    git('config', 'remote.origin.pushurl', origin);
    for (const [i, batch] of files.entries()) {
      for (const [p, text] of Object.entries(batch)) {
        mkdirSync(join(work, dirname(p)), { recursive: true });
        writeFileSync(join(work, p), text);
      }
      git('add', '-A');
      git('commit', '-q', '--no-verify', '-m', msgs[i]);
    }
    git('push', '-q', 'origin', 'HEAD:main');
    git('update-ref', 'refs/remotes/origin/main', 'HEAD');
    return work;
  };
  try {
    make('tools', [{ 'docs/a.md': '1', 'docs/registries.csv': 'id,path\n', 'docs/properties.csv': 'registry,property,mode\n' },
                   { 'docs/a.md': '2' }, { 'docs/b.md': '1' }], ['seed tools', 'touch tools a', 'touch tools b']);
    const priv = make('private', [{ '.web-tools.json': JSON.stringify({ programs: [{ name: 'demo', label: 'Demo', path: 'programs/demo',
      repo: 'acme/tools', watches: ['docs/a.md', 'acme/private:notes/'] }] }), 'programs/demo/README.md': '# Demo',
      'docs/registries.csv': 'id,path\n', 'docs/properties.csv': 'registry,property,mode\n' },
      { 'notes/x.md': '1' }], ['declare', 'touch private notes']);
    const r = spawnSync('python3', [SCRIPT, 'report', 'demo', '--since', '2000-01-01'], { cwd: join(base, 'tools'), env: env2, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /Charter: `acme\/private:programs\/demo\/README\.md` · 2 watched paths/);
    assert.match(r.stdout, /^3 commits\./m);
    assert.match(r.stdout, /\| `acme\/tools:docs\/a\.md` \| 2 \|/);
    assert.match(r.stdout, /\| `notes\/` \| 1 \|/);
    assert.match(r.stdout, /acme\/tools \w+ \d{4}-\d{2}-\d{2} touch tools a/);
    assert.doesNotMatch(r.stdout, /touch tools b/);
    const list = spawnSync('python3', [SCRIPT, 'list'], { cwd: priv, env: env2, encoding: 'utf8' });
    assert.match(list.stdout, /^demo\tDemo\tprograms\/demo\t2 paths$/m);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});
