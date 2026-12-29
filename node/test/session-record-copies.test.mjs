// The Stop hook runs the store's tools from a copy of main's, and a copy can
// still be recording in the background when a newer one arrives. This pins that
// the copy a Stop ran from outlives that Stop, however old, and that an unused
// old copy goes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const HOOK = resolve(import.meta.dirname, '../../skills/hooks/session-record.sh');
const pause = ms => new Promise(r => setTimeout(r, ms));

test('a copy of the tools is kept while the Stop that used it may still be working', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'record-copies-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t',
    GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
  const git = (cwd, ...a) => execFileSync('git', a, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const src = join(dir, 'src'), origin = join(dir, 'origin.git'), root = join(dir, 'work'), store = join(root, 'store');
  mkdirSync(join(src, 'sessions/tools'), { recursive: true });
  mkdirSync(root);
  git(dir, 'init', '-q', '-b', 'main', src);
  writeFileSync(join(src, '.web-tools.json'), '{"sessions": "sessions"}');
  const release = n => {
    writeFileSync(join(src, 'sessions/tools/on-stop.sh'), `# SESSIONS_CHECKOUT ${n}\n`);
    git(src, 'add', '-A'); git(src, 'commit', '-qm', `v${n}`);
    if (n > 1) git(src, 'push', '-q', origin, 'main');
    return git(src, 'rev-parse', 'main:sessions/tools');
  };
  const one = release(1);
  git(dir, 'clone', '-q', '--bare', src, origin);
  git(origin, 'config', 'uploadpack.allowFilter', 'true');
  git(origin, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
  git(root, 'clone', '-q', origin, 'store');
  const copies = join(store, '.git/sessions-tools');
  const stop = async want => {
    rmSync(join(copies, 'checked'), { force: true });
    execFileSync('bash', [HOOK], { env: { ...env, CLAUDE_PROJECT_DIR: root, SESSIONS_STORE: '' }, input: '{}' });
    for (let i = 0; i < 100; i++) {
      const at = join(copies, 'current');
      if (existsSync(at) && readFileSync(at, 'utf8').trim() === want && !existsSync(join(copies, 'lock'))) return;
      await pause(100);
    }
    assert.fail(`the copy ${want} never arrived`);
  };
  const age = tree => { const d = new Date(Date.now() - 2 * 864e5); utimesSync(join(copies, tree), d, d); };

  await stop(one);
  age(one);
  const two = release(2);
  await stop(two);                       // this Stop ran from `one`
  assert.ok(existsSync(join(copies, one)), 'the copy this Stop ran from was deleted under it');
  age(one);
  const three = release(3);
  await stop(three);                     // this one ran from `two`
  assert.ok(!existsSync(join(copies, one)), 'an unused copy older than a day was kept');
  assert.ok(existsSync(join(copies, two)) && existsSync(join(copies, three)));
});
