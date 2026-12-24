// skills/hooks/pr_cache.py: shared PR lookup cache across doc-route.py and
// pr-conflict-hint.py, plus TTL expiration and corrupt-file tolerance.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const DOC_ROUTE = path.join(repoRoot, 'skills/hooks/doc-route.py');
const CONFLICT_HINT = path.join(repoRoot, 'skills/hooks/pr-conflict-hint.py');
const PR_CACHE_PY = path.join(repoRoot, 'skills/hooks/pr_cache.py');

const RUNNER = `
import io, json, os, runpy, subprocess, sys
orig_run = subprocess.run
def fake_run(cmd, *a, **kw):
    exe = os.path.basename(cmd[0]).lower() if isinstance(cmd, (list, tuple)) and cmd else ''
    if exe in ('gh', 'gh.exe', 'gh.cmd'):
        ep = cmd[2]
        with open(os.environ['GH_LOG'], 'a', encoding='utf-8') as fh:
            fh.write(ep + '\\n')
        cfg = json.load(open(os.environ['GH_CFG'], encoding='utf-8'))
        if '/pulls?' in ep:
            out = (str(cfg['number']) if cfg.get('open') else '') if '--jq' in cmd else json.dumps(
                [{'number': cfg['number'], 'state': 'open'}] if cfg.get('open') else []
            )
        else:
            out = json.dumps([cfg.get('state', 'dirty'), cfg.get('sha', 'a' * 40)])
        return subprocess.CompletedProcess(cmd, 0, stdout=out + '\\n', stderr='')
    return orig_run(cmd, *a, **kw)
subprocess.run = fake_run
spec = json.loads(os.environ['HOOK_CALL'])
sys.argv = [spec['script'], *spec['args']]
if spec.get('stdin') is not None:
    sys.stdin = io.StringIO(spec['stdin'])
try:
    runpy.run_path(spec['script'], run_name='__main__')
except SystemExit as e:
    sys.exit(e.code)
`;

function setupRepo(branch = 'docs/guide') {
  const box = mkdtempSync(path.join(tmpdir(), 'pr-cache-test-'));
  const origin = path.join(box, 'o', 'r.git');
  const work = path.join(box, 'work');
  mkdirSync(origin, { recursive: true });
  const env = {
    ...process.env,
    GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t',
    GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t',
    GIT_CONFIG_GLOBAL: '/dev/null',
  };
  const g = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env });
  g(origin, 'init', '-q', '--bare', '-b', 'main');
  execFileSync('git', ['-C', box, 'clone', '-q', origin, work], { encoding: 'utf8', env });
  g(work, 'checkout', '-q', '-b', 'main');
  mkdirSync(path.join(work, 'docs'), { recursive: true });
  writeFileSync(path.join(work, 'docs/guide.md'), 'base\n');
  g(work, 'add', '-A');
  g(work, 'commit', '-qm', 'seed');
  g(work, 'push', '-q', 'origin', 'main');
  g(work, 'checkout', '-q', '-b', branch);
  writeFileSync(path.join(work, 'docs/guide.md'), 'staged\n');
  g(work, 'commit', '-qam', 'edit');
  g(work, 'push', '-q', 'origin', branch);
  g(work, 'checkout', '-q', branch);
  g(work, 'remote', 'set-url', 'origin', 'https://github.com/mehrlander/web-tools.git');

  const cfg = path.join(box, 'gh-cfg.json');
  const log = path.join(box, 'gh-calls.log');
  const hookEnv = {
    ...env,
    TMPDIR: box,
    TMP: box,
    TEMP: box,
    CLAUDE_PROJECT_DIR: work,
    GH_CFG: cfg,
    GH_LOG: log,
    GH_PR_CACHE_TTL: '120',
    PR_CONFLICT_HINT_INTERVAL: '300',
  };
  const runHook = (script, args = [], stdin = null) => spawnSync('python3', ['-c', RUNNER], {
    cwd: work,
    env: { ...hookEnv, HOOK_CALL: JSON.stringify({ script, args, stdin }) },
    encoding: 'utf8',
  });
  const calls = () => {
    try { return readFileSync(log, 'utf8').trim().split('\n').filter(Boolean); }
    catch { return []; }
  };
  return { box, work, cfg, runHook, calls, done: () => rmSync(box, { recursive: true, force: true }) };
}

test('doc-route.py populates pr_cache so pr-conflict-hint.py skips pulls?head=', () => {
  const s = setupRepo('docs/guide');
  try {
    writeFileSync(s.cfg, JSON.stringify({ open: true, number: 77, state: 'dirty', sha: 'b'.repeat(40) }));
    const dr = s.runHook(DOC_ROUTE, ['docs/guide.md', '--branch', 'claude/other']);
    assert.equal(dr.status, 1);
    assert.equal(s.calls().filter(c => c.includes('/pulls?')).length, 1);

    const hint = s.runHook(
      CONFLICT_HINT, [],
      JSON.stringify({ hook_event_name: 'UserPromptSubmit', cwd: s.work }),
    );
    assert.equal(hint.status, 0);
    assert.match(hint.stdout.trim(), /PR #77/);
    assert.equal(s.calls().filter(c => c.includes('/pulls?')).length, 1, 'no second pulls?head= call');
    assert.equal(s.calls().filter(c => c.endsWith('/pulls/77')).length, 1, 'still checks mergeable_state by PR number');
  } finally { s.done(); }
});

test('pr-conflict-hint.py negative cache prevents repeated pulls?head= in doc-route.py', () => {
  const s = setupRepo('docs/closed-branch');
  try {
    writeFileSync(s.cfg, JSON.stringify({ open: false }));
    const hint = s.runHook(
      CONFLICT_HINT, [],
      JSON.stringify({ hook_event_name: 'UserPromptSubmit', cwd: s.work }),
    );
    assert.equal(hint.status, 0);
    assert.equal(hint.stdout.trim(), '');
    assert.equal(s.calls().length, 1);

    const dr = s.runHook(DOC_ROUTE, ['docs/guide.md', '--branch', 'claude/other']);
    assert.equal(dr.status, 1);
    assert.equal(s.calls().length, 1, 'doc-route.py reuses negative cache entry');
  } finally { s.done(); }
});

test('pr_cache tolerates corrupt files and honors TTL=0', () => {
  const box = mkdtempSync(path.join(tmpdir(), 'pr-cache-unit-'));
  try {
    const py = `
import json, pathlib, sys
sys.path.insert(0, ${JSON.stringify(path.dirname(PR_CACHE_PY))})
import pr_cache
p = pr_cache._cache_file('o/r', 'b')
p.parent.mkdir(parents=True, exist_ok=True)
p.write_text('{bad json')
assert pr_cache.get('o/r', 'b') is None
pr_cache.put('o/r', 'b', is_open=True, number=12)
hit = pr_cache.get('o/r', 'b')
assert hit and hit['open'] is True and hit['number'] == 12
assert pr_cache.get('o/r', 'b', max_age=0) is None
print('ok')
`;
    const out = execFileSync('python3', ['-c', py], {
      env: { ...process.env, TMPDIR: box, TMP: box, TEMP: box },
      encoding: 'utf8',
    }).trim();
    assert.equal(out, 'ok');
  } finally {
    rmSync(box, { recursive: true, force: true });
  }
});

test('pr_cache keeps "no open PR" for 30 s at most, so a freshly opened PR shows', () => {
  const box = mkdtempSync(path.join(tmpdir(), 'pr-cache-neg-'));
  try {
    const py = `
import json, sys, time
sys.path.insert(0, ${JSON.stringify(path.dirname(PR_CACHE_PY))})
import pr_cache
pr_cache.put('o/r', 'b', is_open=False)
assert pr_cache.get('o/r', 'b') is not None
p = pr_cache._cache_file('o/r', 'b')
d = json.loads(p.read_text()); d['checked_at'] = time.time() - 60; p.write_text(json.dumps(d))
assert pr_cache.get('o/r', 'b') is None
pr_cache.put('o/r', 'b', is_open=True, number=7)
d = json.loads(p.read_text()); d['checked_at'] = time.time() - 60; p.write_text(json.dumps(d))
assert pr_cache.get('o/r', 'b')['number'] == 7
print('ok')
`;
    const out = execFileSync('python3', ['-c', py], {
      env: { ...process.env, TMPDIR: box, TMP: box, TEMP: box, GH_PR_CACHE_TTL: '120' },
      encoding: 'utf8',
    }).trim();
    assert.equal(out, 'ok');
  } finally {
    rmSync(box, { recursive: true, force: true });
  }
});
