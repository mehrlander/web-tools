// toss-blob-url.test.mjs: a pasted GitHub file URL becomes a toss address
// (pages/toss-render.html, blobUrlToAddr), including on a branch whose name
// has a slash.
//
// A github.com blob URL and a raw.githubusercontent.com URL write the ref and
// the path with one slash between, so the end of a slashed branch name is a
// guess. The renderer guesses as lib/kits/link-route.js's splitRef does when it
// knows no branch names: a ref with an assistant prefix takes two segments and
// any other ref one. Until 2026-12 it took one segment always, so
// blob/claude/x/pages/a.html read as branch `claude`, path `x/pages/a.html`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { lift } from './lift.mjs';

const RENDER = readFileSync(path.join(repoRoot, 'pages/toss-render.html'), 'utf8');
const blobUrlToAddr = new Function(lift(RENDER, 'PREFIX_RE', 'blobUrlToAddr') + 'return blobUrlToAddr;')();

const CASES = [
  // [url, address, why]
  ['https://github.com/o/r/blob/main/pages/a.html', 'o/r@main:pages/a.html', 'a one-segment branch'],
  ['https://github.com/o/r/blob/main/pages/a.html?plain=1#L5', 'o/r@main:pages/a.html', 'the query and line anchor drop'],
  ['https://github.com/o/r/blob/9fa6bbc0425c/a.html', 'o/r@9fa6bbc0425c:a.html', 'a commit'],
  ['https://github.com/o/r/blob/claude/toss-fix/pages/a.html', 'o/r@claude/toss-fix:pages/a.html', 'an assistant branch takes two segments'],
  ['https://github.com/o/r/blob/gemini/fab-dock/docs/c.csv', 'o/r@gemini/fab-dock:docs/c.csv', 'any assistant prefix'],
  ['https://github.com/o/r/blob/claude/only-two', 'o/r@claude:only-two', 'too short for a two-segment ref'],
  ['https://github.com/o/r/blob/feature%2Fx/a.html', 'o/r@feature/x:a.html', 'an escaped slash stays in the ref'],
  ['https://raw.githubusercontent.com/o/r/main/a.html', 'o/r@main:a.html', 'a raw URL'],
  ['https://raw.githubusercontent.com/o/r/claude/x-y/a.html', 'o/r@claude/x-y:a.html', 'a raw URL on an assistant branch'],
  ['https://raw.githubusercontent.com/o/r/refs/heads/claude/x-y/a.html', 'o/r@claude/x-y:a.html', 'a raw refs/heads/ URL'],
  ['https://raw.githubusercontent.com/o/r/refs/heads/main/a.html', 'o/r@main:a.html', 'a raw refs/heads/ URL on main'],
  ['https://github.com/o/r/tree/main/pages', null, 'a folder is not a file'],
  ['https://example.com/o/r/blob/main/a.html', null, 'another host'],
  ['o/r:pages/a.html', null, 'already an address'],
];

test('blobUrlToAddr reads GitHub file URLs, slashed branches included', () => {
  for (const [url, want, why] of CASES) assert.equal(blobUrlToAddr(url), want, `${url}: ${why}`);
});
