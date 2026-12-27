// python/unclaimed-code.py: which code files no prose names. A table with a row
// per file names them all, and a longer name holds a shorter one, so neither is
// a mention.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { scratchRepo } from './scratch-git.mjs';

test('only a whole name in prose counts, not a row in a table of every file', () => {
  const { dir } = scratchRepo({ files: { 'lib/one.js': '', 'lib/two.js': '', 'lib/three.js': '',
    'docs/kits.csv': 'path\nlib/one.js\nlib/two.js\nlib/three.js\n', 'docs/notes.csv': 'about\nlib/three.js holds it\n',
    'README.md': 'See `one.js`, and other-two.js.\n' } });
  const out = execFileSync('python3', [path.join(repoRoot, 'python/unclaimed-code.py'), '--root', dir, 'lib'], { encoding: 'utf8' });
  assert.match(out, /Named nowhere in prose \(1\)[^]*two\.js/);
});
