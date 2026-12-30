// docs/outposts.csv, docs/account-skills.csv and skills/hooks/account-skills.py:
// the outposts registry, the account outpost's declaration, and the check that
// compares the account with it. The check is run against a fixture account
// and a fixture plugin, so nothing here reads the account of whoever runs the
// suite.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync, writeFileSync, mkdirSync, existsSync, chmodSync, readdirSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';
import { py } from './python.mjs';

const TOOL = path.join(repoRoot, 'skills/hooks/account-skills.py');
const HOOKS = JSON.parse(readFileSync(path.join(repoRoot, 'skills/hooks/hooks.json'), 'utf8')).hooks;
const read = (f) => parseCsv(readFileSync(path.join(repoRoot, 'docs', f), 'utf8'));
const outposts = read('outposts.csv');
const declared = read('account-skills.csv');

function withFixture(fn) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'outposts-'));
  const put = (rel, text) => {
    mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    writeFileSync(path.join(dir, rel), text);
  };
  try { return fn(dir, put); } finally { rmSync(dir, { recursive: true, force: true }); }
}
// An account of three skills: an upload matching its plugin twin, an upload
// that has drifted, and one of Anthropic's with a vendored copy that matches.
function account(put, extra = []) {
  const skills = [
    { name: 'alpha', source: 'plugin', updatedAt: '2026-07-01T00:00:00Z' },
    { name: 'beta', source: 'plugin', updatedAt: '2026-07-01T00:00:00Z' },
    { name: 'pdf', source: 'anthropic', updatedAt: '2026-09-01T00:00:00Z' },
    ...extra,
  ];
  put('synced/manifest.json', JSON.stringify({ skills }));
  put('synced/alpha/SKILL.md', 'alpha\n');
  put('synced/beta/SKILL.md', 'beta, as uploaded in July\n');
  put('synced/pdf/SKILL.md', 'pdf\n');
  for (const s of extra) put(`synced/${s.name}/SKILL.md`, `${s.name}\n`);
  put('plugin/alpha/SKILL.md', 'alpha\n');
  put('plugin/beta/SKILL.md', 'beta, edited since\n');
  put('plugin/pdf/SKILL.md', 'pdf\n');
}
const decl = (rows) => 'name,want,twin,note\n' + rows.map(r => r.join(',')).join('\n') + '\n';
const run = (dir, args, declaration) => {
  if (declaration !== undefined) writeFileSync(path.join(dir, 'declared.csv'), declaration);
  return execFileSync('python3', [TOOL, '--synced', path.join(dir, 'synced'), '--plugin', path.join(dir, 'plugin'),
    '--declared', path.join(dir, 'declared.csv'), ...args], { input: '{}', encoding: 'utf8' }).trim();
};
const BASE = [['alpha', 'on', 'alpha', ''], ['beta', 'on', 'beta', ''], ['pdf', 'on', 'pdf', '']];

// The hook on a clock of its own: each sleep moves it on, so a wait costs no
// time. `finish` ({ at, text }) writes the manifest that many seconds in.
const hook = (dir, args = [], { finish = null, env = process.env } = {}) => py('skills/hooks/account-skills.py', `
import contextlib, io, types
argv, manifest, finish = args
now = [0.0]
def sleep(seconds):
    now[0] += seconds
    if finish and now[0] >= finish['at']:
        with open(manifest, 'w', encoding='utf-8') as f: f.write(finish['text'])
m.time = types.SimpleNamespace(monotonic=lambda: now[0], sleep=sleep)
sys.stdin, out = io.StringIO('{}'), io.StringIO()
with contextlib.redirect_stdout(out): status = m.main(['--hook', *argv])
{'status': status, 'out': out.getvalue(), 'waited': now[0]}`, { args: [args, path.join(dir, 'synced/manifest.json'), finish], env });
const folders = (dir) => ['--synced', path.join(dir, 'synced'), '--plugin', path.join(dir, 'plugin'), '--declared', path.join(dir, 'declared.csv')];

test('the hook is silent where no account has synced, and waits no more than five seconds to say so', () => {
  withFixture((home) => {
    assert.deepEqual(hook(home, [], { env: { ...process.env, HOME: home, USERPROFILE: home } }), { status: 0, out: '', waited: 5 },
      'a session with no account sync pays the appear wait, not the full one');
  });
});

// Claude Code's sync writes this before downloading anything (see the
// script's WHEN IT READS): no skills yet, one claim per download in flight.
const INTERIM = (names) => JSON.stringify({ lastUpdated: 0, skills: [], pendingClaims: names.map(n => `4242:proc/${n}`) });

test('a sync still running when the wait ends is reported as running, never as missing skills', () => {
  withFixture((dir, put) => {
    account(put);
    put('synced/manifest.json', INTERIM(['alpha', 'beta', 'pdf']));
    const out = run(dir, ['--hook', '--wait', '0'], decl(BASE));
    assert.match(out, /still downloading after 0s \(3 skills pending\), so nothing was compared/);
    assert.doesNotMatch(out, /not on the account/);
    const obs = path.join(dir, 'obs.csv');
    assert.throws(() => run(dir, ['--write', obs]), 'an interim manifest is not an observation');
    assert.ok(!existsSync(obs));
  });
});

test('the hook waits out the interim manifest and reports the finished one', () => {
  withFixture((dir, put) => {
    account(put);
    const text = readFileSync(path.join(dir, 'synced/manifest.json'), 'utf8');
    put('synced/manifest.json', INTERIM(['alpha', 'beta', 'pdf']));
    put('declared.csv', decl(BASE));
    const r = hook(dir, [...folders(dir), '--wait', '10'], { finish: { at: 7, text } });
    assert.deepEqual([r.status, r.waited], [0, 7]);
    assert.match(r.out, /1 upload differs from the plugin \(beta\)/);
    assert.doesNotMatch(r.out, /not on the account|still downloading/);
  });
});

test('the hook waits for a manifest that has not appeared yet', () => {
  withFixture((dir, put) => {
    account(put);
    const manifest = path.join(dir, 'synced/manifest.json'), text = readFileSync(manifest, 'utf8');
    rmSync(manifest);
    put('declared.csv', decl(BASE));
    const r = hook(dir, folders(dir), { finish: { at: 4, text } });
    assert.deepEqual([r.status, r.waited], [0, 4]);
    assert.match(r.out, /1 upload differs from the plugin \(beta\)/);
  });
});

test('a check that could not run says so, and a manifest caught half written is read once it is whole', () => {
  withFixture((dir, put) => {
    account(put);
    assert.match(run(dir, ['--hook'], 'skill,want,twin\nalpha,on,alpha\n'),
      /^Outpost check, claude\.ai account skills: could not run \(KeyError: 'name'\)\. Details: python3 /);
    const text = readFileSync(path.join(dir, 'synced/manifest.json'), 'utf8');
    put('synced/manifest.json', text.slice(0, 60));
    put('declared.csv', decl(BASE));
    const r = hook(dir, folders(dir), { finish: { at: 1, text } });
    assert.deepEqual([r.status, r.waited], [0, 1]);
    assert.match(r.out, /1 upload differs from the plugin \(beta\)/);
    put('synced/manifest.json', text.slice(0, 60));
    assert.match(run(dir, ['--hook', '--wait', '0']), /could not run \(JSONDecodeError: /);
  });
});

test('by hand, an account with no skills and a declaration with no rows is said to be empty', () => {
  withFixture((dir, put) => {
    put('synced/manifest.json', '{"skills": []}');
    put('plugin/x', '');
    assert.match(run(dir, [], decl([]).trim() + '\n'), /\nno skills on the account$/);
  });
});

test('the hook is silent when the account matches its declaration and the plugin', () => {
  withFixture((dir, put) => {
    account(put);
    put('synced/beta/SKILL.md', 'beta, edited since\n');
    assert.equal(run(dir, ['--hook'], decl(BASE)), '');
  });
});

test('the hook names a drifted upload and a skill declared off, in one line', () => {
  withFixture((dir, put) => {
    account(put, [{ name: 'retired', source: 'plugin', updatedAt: '2026-06-01T00:00:00Z' }]);
    const out = run(dir, ['--hook'], decl([...BASE, ['retired', 'off', '', 'gone']]));
    assert.equal(out.split('\n').length, 1);
    assert.match(out, /1 skill declared off is still on \(retired\)/);
    assert.match(out, /1 upload differs from the plugin \(beta\)/);
    assert.doesNotMatch(out, /alpha|pdf/, 'matching skills are not reported');
  });
});

test('an account skill nobody declared is reported, and a declared one that is absent', () => {
  withFixture((dir, put) => {
    account(put, [{ name: 'stray', source: 'plugin', updatedAt: '2026-06-01T00:00:00Z' }]);
    put('synced/beta/SKILL.md', 'beta, edited since\n');
    const out = run(dir, ['--hook'], decl([...BASE, ['wanted', 'on', '', '']]));
    assert.match(out, /1 skill on the account is not declared \(stray\)/);
    assert.match(out, /1 declared skill is not on the account \(wanted\)/);
  });
});

test("for Anthropic's skills the account is the reference, and the label says the plugin's copy differs", () => {
  withFixture((dir, put) => {
    account(put);
    put('synced/beta/SKILL.md', 'beta, edited since\n');
    put('synced/pdf/SKILL.md', 'pdf, as Anthropic now ships it\n');
    const out = run(dir, ['--hook'], decl(BASE));
    assert.match(out, /1 plugin copy differs from Anthropic's \(pdf\)/);
    assert.doesNotMatch(out, /upload/);
  });
});

test('the comparison covers the whole folder, not only SKILL.md', () => {
  withFixture((dir, put) => {
    account(put);
    put('synced/beta/SKILL.md', 'beta, edited since\n');
    put('plugin/alpha/references/extra.md', 'added in the plugin\n');
    const table = run(dir, [], decl(BASE));
    assert.match(table, /alpha\s+upload\s+upload differs from the plugin's copy\s+\[1 only in the plugin\]/);
  });
});

test('a file only on the account makes the upload differ, and the row says so', () => {
  withFixture((dir, put) => {
    account(put);
    put('synced/beta/SKILL.md', 'beta, edited since\n');
    put('synced/alpha/references/extra.md', 'only uploaded\n');
    const table = run(dir, [], decl(BASE));
    assert.match(table, /alpha\s+upload\s+upload differs from the plugin's copy\s+\[1 only on the account\]/);
  });
});

test('--write records one row per skill with its state, and --zip packs the plugin copy under its folder name', () => {
  withFixture((dir, put) => {
    account(put);
    const csvPath = path.join(dir, 'out', 'observed.csv');
    run(dir, ['--write', csvPath, '--zip', path.join(dir, 'zips')], decl(BASE));
    const rows = parseCsv(readFileSync(csvPath, 'utf8'));
    assert.deepEqual(Object.keys(rows[0]), ['name', 'source', 'updated', 'files', 'digest', 'twin', 'state', 'label', 'attention', 'detail', 'observed']);
    assert.deepEqual(rows.map(r => r.attention), ['', 'yes', ''], 'only the drifted upload needs attention');
    assert.deepEqual(rows.map(r => `${r.name}:${r.state}`), ['alpha:matches', 'beta:upload-differs', 'pdf:anthropic-same']);
    const zip = path.join(dir, 'zips', 'beta.zip');
    assert.ok(existsSync(zip), 'only the upload that differs gets a zip');
    assert.ok(!existsSync(path.join(dir, 'zips', 'alpha.zip')));
    const listing = execFileSync('python3', ['-c', 'import sys,zipfile;print("\\n".join(zipfile.ZipFile(sys.argv[1]).namelist()))', zip], { encoding: 'utf8' });
    assert.equal(listing.trim(), 'beta/SKILL.md', 'claude.ai looks for <skill-name>/SKILL.md');
  });
});

test('--zip also packs a declared skill that has never been uploaded, from its twin', () => {
  withFixture((dir, put) => {
    account(put);
    put('plugin/fresh/SKILL.md', 'fresh, not yet uploaded\n');
    run(dir, ['--zip', path.join(dir, 'zips')], decl([...BASE, ['fresh', 'on', 'fresh', ''], ['ghost', 'on', '', '']]));
    assert.ok(existsSync(path.join(dir, 'zips', 'fresh.zip')), 'a first upload gets a zip');
    assert.ok(!existsSync(path.join(dir, 'zips', 'ghost.zip')), 'a missing skill with no twin has nothing to pack');
  });
});

test('the check is registered once at session start, in its own entry', () => {
  const entries = HOOKS.SessionStart.filter(e => e.hooks.some(h => h.command.includes('account-skills.py')));
  assert.equal(entries.length, 1);
  assert.equal(entries[0].hooks.length, 1);
  assert.match(entries[0].hooks[0].command, /--hook$/);
});

test('the declaration names each skill once, says on or off, and points every twin at a folder under skills/', () => {
  const names = declared.map(r => r.name);
  assert.equal(new Set(names).size, names.length, 'a skill is declared twice');
  for (const r of declared) {
    assert.ok(['on', 'off'].includes(r.want), `${r.name}: want is ${r.want}`);
    if (r.twin) assert.ok(existsSync(path.join(repoRoot, 'skills', r.twin, 'SKILL.md')), `${r.name}: twin skills/${r.twin} is not a skill`);
  }
});

test('every outpost declares each part, and every locator into this repo resolves', () => {
  const ids = outposts.map(r => r.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const r of outposts) {
    for (const k of ['title', 'gloss', 'declared', 'observed', 'reports', 'cadence', 'check', 'outpost_protocol', 'upkeep', 'doc']) {
      assert.ok(r[k], `${r.id}: ${k} is blank`);
    }
    assert.ok(['owner', 'outpost'].includes(r.reports), `${r.id}: reports is ${r.reports}`);
    for (const k of ['declared', 'observed', 'check', 'record', 'doc']) {
      const m = (r[k] || '').match(/^mehrlander\/web-tools:(.+)$/);
      if (m) assert.ok(existsSync(path.join(repoRoot, m[1].replace(/#.*$/, ''))), `${r.id}: ${k} ${r[k]} does not exist`);
    }
  }
});

// ── Upstreams: the reverse direction ──────────────────────────────────────
// docs/upstream-skills.csv and python/upstream-skills.py. The check fetches
// over the network by default; --from points it at a local folder instead, so
// these tests never leave the machine.

const UPSTREAM = path.join(repoRoot, 'python/upstream-skills.py');
const upstreams = read('upstream-skills.csv');
const STATUSES = ['watching', 'studied', 'held', 'vendored', 'adapted', 'referenced', 'declined'];

test('every upstream row has a known status, and every copy it names is where it says', () => {
  const ids = upstreams.map(r => r.id);
  assert.equal(new Set(ids).size, ids.length, 'an upstream is listed twice');
  for (const r of upstreams) {
    assert.ok(STATUSES.includes(r.status), `${r.id}: status ${r.status}`);
    assert.ok(/^[\w.-]+\/[\w.-]+:.+$/.test(r.upstream) || /^https:\/\//.test(r.upstream), `${r.id}: upstream ${r.upstream}`);
    if (['vendored', 'adapted'].includes(r.status))
      assert.ok(r.ours && existsSync(path.join(repoRoot, r.ours, 'SKILL.md')), `${r.id}: a ${r.status} skill names its copy under skills/`);
    if (r.status === 'held')
      assert.ok(r.held?.startsWith('outside/') && existsSync(path.join(repoRoot, r.held, 'SKILL.md')), `${r.id}: a held skill names its copy under outside/`);
    if (r.pinned) assert.ok(r.digest, `${r.id}: a pinned commit without the fingerprint it describes`);
  }
});

test('every held and vendored copy still matches its pin', () => {
  const out = execFileSync('python3', [UPSTREAM, '--offline'], { encoding: 'utf8' });
  assert.doesNotMatch(out, /!/, out);
});

test('the check tells a moved upstream from an unchanged one, and says less where no commit was recorded', () => {
  withFixture((dir, put) => {
    put('up/skills/a/SKILL.md', 'a, as pinned\n');
    put('up/skills/b/SKILL.md', 'b, edited upstream since\n');
    put('up/skills/c/SKILL.md', 'c upstream\n');
    const fp = (rel, text) => execFileSync('python3', ['-c',
      `import importlib.util,sys;s=importlib.util.spec_from_file_location('u',sys.argv[1]);u=importlib.util.module_from_spec(s);s.loader.exec_module(u);print(u.digest({sys.argv[2]:__import__('hashlib').sha256(sys.argv[3].encode()).hexdigest()}))`,
      UPSTREAM, rel, text], { encoding: 'utf8' }).trim();
    const reg = 'id,author,upstream,status,pinned,digest,rationale,seen,ours,held\n' +
      `x/a,X,x/up:skills/a,studied,aaaaaaaaaaaa,${fp('SKILL.md', 'a, as pinned\n')},r,2026-10-02,,\n` +
      `x/b,X,x/up:skills/b,studied,bbbbbbbbbbbb,${fp('SKILL.md', 'b, as pinned\n')},r,2026-10-02,,\n` +
      `x/c,X,x/up:skills/c,studied,,${fp('SKILL.md', 'c, as pinned\n')},r,2026-10-02,,\n` +
      'x/d,X,https://example.org/d,watching,,,r,2026-10-02,,\n';
    writeFileSync(path.join(dir, 'reg.csv'), reg);
    const out = execFileSync('python3', [UPSTREAM, '--registry', path.join(dir, 'reg.csv'), '--from', 'x/up=' + path.join(dir, 'up')], { encoding: 'utf8' });
    assert.match(out, /x\/a\s+studied\s+unchanged since the pin/);
    assert.match(out, /x\/b\s+studied\s+upstream moved since the pin \(bbbbbbbbbbbb → local\)/);
    assert.match(out, /x\/c\s+studied\s+upstream differs from the pinned copy \(no commit recorded/);
    assert.match(out, /x\/d\s+watching\s*$/m);
  });
});

test('a pin is refused for a folder that is gone or has no commit, and an unreachable upstream has its own exit code', () => {
  withFixture((dir, put) => {
    put('up/skills/a/SKILL.md', 'a\n');
    const reg = path.join(dir, 'reg.csv'), rows = 'id,author,upstream,status,pinned,digest,rationale,seen,ours,held\n' +
      'x/a,X,x/up:skills/a,studied,,,r,2026-10-02,,\nx/z,X,x/up:skills/z,studied,,,r,2026-10-02,,\n';
    writeFileSync(reg, rows);
    const go = (...args) => spawnSync('python3', [UPSTREAM, '--registry', reg, ...args], { encoding: 'utf8' });
    for (const [id, why] of [['x/z', /upstream folder is gone/], ['x/a', /no commit to record/]]) {
      const r = go('--pin', id, '--write', '--from', 'x/up=' + path.join(dir, 'up'));
      assert.equal(r.status, 1, id);
      assert.match(r.stderr, why);
    }
    assert.equal(readFileSync(reg, 'utf8'), rows);
    // A git that never answers from the network: the clone fails, and its folder goes with the run.
    put('bin/git', '#!/bin/sh\necho "Cloning" >&2\necho "fatal: no such host" >&2\nexit 128\n');
    chmodSync(path.join(dir, 'bin/git'), 0o755);
    put('tmp/.keep', '');
    const lost = spawnSync('python3', [UPSTREAM, '--registry', reg], { encoding: 'utf8',
      env: { ...process.env, PATH: path.join(dir, 'bin') + ':' + process.env.PATH, TMPDIR: path.join(dir, 'tmp') } });
    assert.equal(lost.status, 2, lost.stdout + lost.stderr);
    assert.match(lost.stdout, /unreachable.*no such host/);
    assert.deepEqual(readdirSync(path.join(dir, 'tmp')), ['.keep']);
  });
});
