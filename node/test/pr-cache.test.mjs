// skills/hooks/pr_cache.py: shared PR lookup cache across doc-route.py and
// pr-conflict-hint.py, plus TTL expiration and corrupt-file tolerance.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { py } from './python.mjs';
import { GIT_ENV, scratch, scratchRepo } from './scratch-git.mjs';

const DOC_ROUTE = path.join(repoRoot, 'skills/hooks/doc-route.py');
const CONFLICT_HINT = path.join(repoRoot, 'skills/hooks/pr-conflict-hint.py');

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
  const box = scratch('pr-cache-test-');
  const repo = scratchRepo({ origin: true, files: { 'docs/guide.md': 'base\n' } }), work = repo.dir;
  repo.git('checkout', '-q', '-b', branch);
  repo.commit('edit', { 'docs/guide.md': 'staged\n' });
  repo.git('push', '-q', 'origin', branch);
  repo.git('remote', 'set-url', 'origin', 'https://github.com/mehrlander/web-tools.git');

  const cfg = path.join(box, 'gh-cfg.json');
  const log = path.join(box, 'gh-calls.log');
  const hookEnv = {
    ...GIT_ENV,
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
  return { work, cfg, runHook, calls };
}

test('doc-route.py populates pr_cache so pr-conflict-hint.py skips pulls?head=', () => {
  const s = setupRepo('docs/guide');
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
});

test('pr-conflict-hint.py negative cache prevents repeated pulls?head= in doc-route.py', () => {
  const s = setupRepo('docs/closed-branch');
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
});

// Lines run beside the cache, in a temporary folder of their own.
const cache = (code) => {
  const box = scratch('pr-cache-unit-');
  return py('skills/hooks/pr_cache.py', code, { env: { ...process.env, TMPDIR: box, TMP: box, TEMP: box, GH_PR_CACHE_TTL: '120' } });
};

test('pr_cache tolerates corrupt files and honors TTL=0', () => {
  cache(`
p = m._cache_file('o/r', 'b')
p.parent.mkdir(parents=True, exist_ok=True)
p.write_text('{bad json')
assert m.get('o/r', 'b') is None
m.put('o/r', 'b', is_open=True, number=12)
hit = m.get('o/r', 'b')
assert hit and hit['open'] is True and hit['number'] == 12
assert m.get('o/r', 'b', max_age=0) is None
os.environ['GH_PR_CACHE_TTL'] = '0'
assert m.get('o/r', 'b') is None
m.put('o/r', 'c', is_open=True, number=13)
assert not m._cache_file('o/r', 'c').exists()`);
});

test('pr_cache keeps "no open PR" for 30 s at most, so a freshly opened PR shows', () => {
  cache(`
import time
m.put('o/r', 'b', is_open=False)
assert m.get('o/r', 'b') is not None
p = m._cache_file('o/r', 'b')
d = json.loads(p.read_text()); d['checked_at'] = time.time() - 60; p.write_text(json.dumps(d))
assert m.get('o/r', 'b') is None
m.put('o/r', 'b', is_open=True, number=7)
d = json.loads(p.read_text()); d['checked_at'] = time.time() - 60; p.write_text(json.dumps(d))
assert m.get('o/r', 'b')['number'] == 7`);
});
