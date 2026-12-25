// No tracked text file holds a NUL byte. ripgrep, the engine behind an agent's
// Grep tool, treats a file with one as binary and leaves it out of results
// without a word: on 2026-10-25 lib/kits/read-aloud.js wrote its
// control-character class as raw bytes, and a search for speechText listed two
// other files and not the one that defines it. The snag nul-byte-truncates-grep
// recorded the first bite, in estate.js. Write such a byte as an escape.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

// Binary formats that legitimately hold NUL bytes; every other tracked file is text.
const BINARY = new Set(['.png', '.webp', '.jpg', '.ico', '.xlsx', '.xlsm', '.mp4']);

test('no tracked file outside the binary formats holds a NUL byte', () => {
  const files = execFileSync('git', ['-C', repoRoot, 'ls-files', '-z'], { encoding: 'utf8' }).split('\0')
    .filter(f => f && !BINARY.has(path.extname(f).toLowerCase()));
  const found = [];
  for (const f of files) {
    const full = path.join(repoRoot, f);
    let bytes;
    try { if (!statSync(full).isFile()) continue; bytes = readFileSync(full); }
    catch (e) { if (e.code === 'ENOENT') continue; throw e; }  // deleted in the working tree
    const at = bytes.indexOf(0);
    if (at >= 0) found.push(`${f}:${bytes.subarray(0, at).toString('latin1').split('\n').length}`);
  }
  assert.deepEqual(found, [], 'write each NUL as an escape (\\u0000 in JavaScript, \\x00 in Python)');
});
