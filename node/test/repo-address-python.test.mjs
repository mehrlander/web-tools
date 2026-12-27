// python/repo_address.py is the Python side of lib/kits/repo-address.js: the
// same owner/repo[@ref]:path grammar and the same GitHub URL encoding. Three
// scripts carried a pattern each until 2026-10-20 and disagreed on what a repo
// name, a ref and a path may hold. This holds the two languages to one answer
// over the cases they used to differ on, so a change to either shows here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadKit } from './bootstrap.mjs';
import { py } from './python.mjs';

const RA = loadKit('repo-address').RepoAddress;

const CASES = [
  'me/proj:a.md', 'me/proj@feat/x:a/b.md', ' me.dash/a.b-c@v2:x/y.json ', 'a/b@feat/x:p',
  'o/r@f#1:x?.md', 'o/r@main:dir/a b(1).md', 'o/r:', 'just/a/path.md', 'README.md', '', 'o/r@x',
  'é/r:x', 'o/ré:x', 'o/r@ré:chemin/é.md',
  'o/r@claude/x@1014b1897601:pages/a.html', 'o/r@main@abc1234:p', 'o/r@feat@x:p', 'o/r@b@ABCDEF1:p',
  'o/r@b@' + 'f'.repeat(40) + ':p', 'o/r@b@' + 'f'.repeat(41) + ':p', 'o/r@b@abc123:p',
];

test('Python and JavaScript read every address alike, and build the same GitHub URL', () => {
  const read = py('python/repo_address.py', `
[{"a": a, "url": m.github_blob(a["repo"], a["ref"], a["path"]) if a else ""} for a in map(m.parse, args)]`, { args: CASES });
  CASES.forEach((s, i) => {
    const a = RA.parse(s);
    assert.deepEqual(read[i].a, a ? { ...a } : null, `parse ${JSON.stringify(s)}`);
    assert.equal(read[i].url, a ? RA.github.blob(a.repo, a.ref, a.path) : '', `url ${JSON.stringify(s)}`);
  });
});
