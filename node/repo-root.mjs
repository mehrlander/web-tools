// node/repo-root.mjs: where the repo is, and nothing else.
//
// It sat in node/test/bootstrap.mjs, which is the right place for a test
// helper and the wrong place for this one: bootstrap imports jsdom at the top
// level, so every consumer of `repoRoot` needed a DOM installed. That is
// invisible while the only consumers are tests, since the suite has jsdom
// anyway. It stops being invisible the moment something outside the suite needs
// it, which is how it was found: node/derived-csv-merge.mjs is a git merge
// driver, git runs it during a merge in whatever clone it lands in, and a clone
// with no node_modules died on `Cannot find package 'jsdom'` before reading a
// line of CSV. A merge driver that only works where the dev dependencies are
// installed is not one.
//
// bootstrap.mjs re-exports this for the tests that also use a window. A test
// that needs only `repoRoot` imports it from here and skips loading jsdom,
// about half a second per test process.
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Whether the module at `url` (its import.meta.url) is the script node was
// started with, rather than one that was imported. Real paths are compared, so
// it holds for a folder reached through a link, a path with a space, which a
// URL escapes, and a Windows path.
const real = (p) => {
  let at = path.resolve(p);
  try { at = realpathSync.native(at); } catch { /* not on disk: compare as given */ }
  return process.platform === 'win32' ? at.toLowerCase() : at;
};
export const isMain = (url) => !!process.argv[1] && real(process.argv[1]) === real(fileURLToPath(url));
