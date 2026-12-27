// node/sibling-checkout.mjs: another repository's checkout as a test's input.
//
// A test that reads a sibling checkout judges that repository's data, which is
// worth judging only as it stands on that repository's main. A checkout left on
// an old commit, or on a branch that main has moved past, reports drift main no
// longer has, and every session that runs the suite beside it re-triages the
// same red (snag suite-fails-beside-private). So a checkout counts only when
// its HEAD contains its own origin/main and it holds every file, and a test
// that would read it otherwise skips and says why.
//
// "Current" means as of the checkout's last fetch. This runs offline, so a
// checkout whose origin/main was never refreshed still counts. A checkout with
// no origin/main ref has nothing to compare with, and counts too.
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { repoRoot } from './repo-root.mjs';
import { findRepositoryCheckout } from './workspace-paths.mjs';

const git = (root, ...a) => spawnSync('git', ['-C', root, ...a], { encoding: 'utf8', windowsHide: true });
const memo = new Map();

// '' when the checkout at `root` is whole and holds its origin/main, or has none
// to compare with; otherwise a sentence that names it and says what is wrong.
export function staleness(root, name) {
  if (memo.has(root)) return memo.get(root);
  let why = '';
  if (git(root, 'rev-parse', '--verify', '-q', 'refs/remotes/origin/main').status === 0
      && git(root, 'merge-base', '--is-ancestor', 'refs/remotes/origin/main', 'HEAD').status === 1) {
    const behind = git(root, 'rev-list', '--count', 'HEAD..refs/remotes/origin/main').stdout.trim();
    const head = git(root, 'rev-parse', '--abbrev-ref', 'HEAD').stdout.trim();
    why = `the ${name} checkout at ${root} is ${behind} commits behind its origin/main (HEAD on ${head}); update it to have it checked`;
  }
  // A sparse checkout is current and still lacks files its own registries name.
  if (!why && git(root, 'config', '--type=bool', 'core.sparseCheckout').stdout.trim() === 'true')
    why = `the ${name} checkout at ${root} is sparse, so files its registries name can be absent; read a full one to have it checked`;
  memo.set(root, why);
  return why;
}

// The checkout of repository `name` beside this one: { root, present, skip }.
// root is '' when the checkout is absent, stale or sparse, and skip then says which.
// For web-tools-private, WEB_TOOLS_PRIVATE_DIR names the checkout when set
// (empty means none).
export function sibling(name) {
  const env = name === 'web-tools-private' && 'WEB_TOOLS_PRIVATE_DIR' in process.env;
  const dir = env
    ? (process.env.WEB_TOOLS_PRIVATE_DIR && existsSync(process.env.WEB_TOOLS_PRIVATE_DIR) ? process.env.WEB_TOOLS_PRIVATE_DIR : '')
    : findRepositoryCheckout(repoRoot, name) || '';
  if (!dir) return { root: '', present: false, skip: `no ${name} checkout beside this one` };
  const why = staleness(dir, name);
  return { root: why ? '' : dir, present: true, skip: why };
}

// One skipped test for each named sibling that is present but stale, so a run
// that leaves one out of a corpus says so. An absent sibling stays silent: its
// absence is the ordinary case, CI's among them.
export function reportStale(test, names, what) {
  for (const name of names) {
    const s = sibling(name);
    if (s.present && s.skip) test(`${what} in the ${name} checkout beside this one`, { skip: s.skip }, () => {});
  }
}
