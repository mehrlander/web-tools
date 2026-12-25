// lib/alpineComponents/*.js — the `description` string each component carries.
//
// The FAB's Inspect tab shows it under the component's row, at 13px, in a drawer
// 22rem wide. Two strings had grown into manuals there: the Map's to about 1,000
// words and the FAB's own to about 2,100. The Map's per-tab account moved to
// docs/map-tabs.csv and the FAB's to docs/fab.md on 2026-09-28, and each string
// now says what the component is and where the account lives.
//
// The bound is set above the longest remaining string rather than fitted to
// it, so it catches a manual regrowing and not an ordinary edit. It was 150
// against ref-switch.js at 140 words; an ordinary edit on main took that string
// to 155 on 2026-09-29, and the bound went to 200, well under the 1,000 and
// 2,100 words the two manuals had reached.

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const dir = path.join(repoRoot, 'lib', 'alpineComponents');
const LIMIT = 200;

// A description is a string literal or several joined with +. Read the literals
// and join them; anything else (a variable, a call) is reported, not guessed at.
const lit = String.raw`'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|` + '`[^`]*`';
const descRe = new RegExp(String.raw`^\s*description:\s*((?:${lit})(?:\s*\+\s*(?:${lit}))*)`, 'gm');
const unquote = s => s.slice(1, -1).replace(/\\(.)/g, '$1');

const found = [];
const declared = {};
for (const f of readdirSync(dir).filter(f => f.endsWith('.js'))) {
  const src = readFileSync(path.join(dir, f), 'utf8');
  declared[f] = [...src.matchAll(/^\s*description:/gm)].length;
  for (const m of src.matchAll(descRe)) {
    const text = [...m[1].matchAll(new RegExp(lit, 'g'))].map(x => unquote(x[0])).join('');
    found.push({ f, text, words: text.split(/\s+/).filter(Boolean).length });
  }
}

test('the scan reads the components it claims to', () => {
  assert.equal(found.length, Object.values(declared).reduce((a, n) => a + n, 0), 'as many descriptions parsed as declared');
  assert.ok(found.some(d => d.f === 'fab.js') && found.some(d => d.f === 'map.js'));
});

test('every declared description parses as string literals joined with +', () => {
  for (const [f, n] of Object.entries(declared)) {
    const parsed = found.filter(d => d.f === f).length;
    assert.equal(parsed, n, `${f}: ${n} description(s) declared, ${parsed} parsed; use string literals joined with +`);
  }
});

test(`a component description stays under ${LIMIT} words`, () => {
  for (const d of found)
    assert.ok(d.words <= LIMIT,
      `${d.f}: description is ${d.words} words; the account belongs in a doc or a registry row`);
});

test('the two long accounts point at where they went, and every docs/ path a description names exists', () => {
  const read = f => found.filter(d => d.f === f).map(d => d.text).join(' ');
  assert.match(read('fab.js'), /docs\/fab\.md/);
  assert.match(read('map.js'), /docs\/map-tabs\.csv/);
  for (const { f, text } of found)
    for (const [p] of text.matchAll(/\bdocs\/[\w./-]*\w/g))
      assert.ok(existsSync(path.join(repoRoot, p)), `${f}: its description names ${p}, which is not here`);
});
