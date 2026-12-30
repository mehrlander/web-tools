// The Stop hook runs the store's tools from a copy of main's, and a copy can
// still be recording in the background when a newer one arrives. This pins that
// the copy a Stop ran from outlives that Stop, however old, and that an unused
// old copy goes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, utimesSync } from 'node:fs';
import path from 'node:path';
import { until } from './bootstrap.mjs';
import { GIT_ENV, git, scratch, scratchRepo } from './scratch-git.mjs';

const HOOK = path.resolve(import.meta.dirname, '../../skills/hooks/session-record.sh');
const tool = n => ({ 'sessions/tools/on-stop.sh': `# SESSIONS_CHECKOUT ${n}\n` });

test('a copy of the tools is kept while the Stop that used it may still be working', async () => {
  const root = scratch('record-copies-');
  const store = scratchRepo({ files: { '.web-tools.json': { sessions: 'sessions' }, ...tool(1) }, origin: true, at: path.join(root, 'store') });
  git(store.origin, 'config', 'uploadpack.allowFilter', 'true');
  git(store.origin, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
  const copies = path.join(store.dir, '.git/sessions-tools');
  const has = tree => existsSync(path.join(copies, tree));
  const tree = () => store.git('rev-parse', 'HEAD:sessions/tools');
  const release = n => { store.commit(`v${n}`, tool(n)); store.git('push', '-q', 'origin', 'main'); return tree(); };
  const stop = async want => {
    rmSync(path.join(copies, 'checked'), { force: true });
    execFileSync('bash', [HOOK], { env: { ...GIT_ENV, CLAUDE_PROJECT_DIR: root, SESSIONS_STORE: '' }, input: '{}' });
    await until(() => readFileSync(path.join(copies, 'current'), 'utf8').trim() === want && !has('lock'), 'the copy ' + want);
  };
  const age = t => { const d = new Date(Date.now() - 2 * 864e5); utimesSync(path.join(copies, t), d, d); };

  const one = tree();
  await stop(one);
  age(one);
  const two = release(2);
  await stop(two);                       // this Stop ran from `one`
  assert.ok(has(one), 'the copy this Stop ran from was deleted under it');
  age(one);
  const three = release(3);
  await stop(three);                     // this one ran from `two`
  assert.ok(!has(one), 'an unused copy older than a day was kept');
  assert.ok(has(two) && has(three));
});
