// skills/bake-page/scripts/bake.js — the injection step must paste inlined
// libraries in verbatim.
//
// Regression origin: injection used `html.replace(marker, scripts)`. A
// replacement STRING gives $$, $&, $` , $' and $1 pattern meanings, and a
// minified bundle is full of them. Alpine registers every magic through
// Object.defineProperty(t, `$${n}`, ...), which came out as `${n}`, so $el,
// $refs, $dispatch, $watch and $nextTick all registered without their $ and
// read as undefined in every expression. Nothing reported it: the bundle still
// parsed, the page still booted, and the console said only "$el is not
// defined" about a name plainly present in the source. The skill carried the
// symptom as a documented quirk of the runtime for as long as it went unfound.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const BAKE = path.join(repoRoot, 'skills/bake-page/scripts/bake.js');
const bake = readFileSync(BAKE, 'utf8');

// Every pattern String.replace reads in a replacement string, in the shape of
// Alpine's minified magic registration.
const PAYLOAD = 'Object.defineProperty(t,`$${n}`,{});' + "const s = ['$&', '$`', \"$'\", '$1'];";

// The baked form of a page that pulls Alpine and Tabulator, each a stand-in
// file holding PAYLOAD.
function baked(html) {
  const dir = mkdtempSync(path.join(tmpdir(), 'bake-'));
  try {
    for (const f of ['alpinejs/dist/cdn.min.js', 'tabulator-tables/dist/js/tabulator.min.js', 'tabulator-tables/dist/css/tabulator_simple.min.css']) {
      const to = path.join(dir, 'node_modules', f);
      mkdirSync(path.dirname(to), { recursive: true });
      writeFileSync(to, PAYLOAD);
    }
    writeFileSync(path.join(dir, 'in.html'), html);
    execFileSync(process.execPath, [BAKE, 'in.html', 'out.html'], { cwd: dir });
    return readFileSync(path.join(dir, 'out.html'), 'utf8');
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const CDN = '<script src="https://cdn.jsdelivr.net/combine/npm/tabulator-tables@6"></script>\n';
const STYLES = `<style>\n${PAYLOAD}\n</style>\n`, SCRIPTS = `<script>\n${PAYLOAD}\n</script>\n`.repeat(2);

test('styles and scripts carrying $-patterns go in verbatim at their markers', () => {
  assert.equal(baked(`<html><head>${CDN}<!--CSS--></head><body x-data><!--JS--></body></html>`),
    `<html><head>${STYLES}</head><body x-data>${SCRIPTS}</body></html>`);
});

test('and before the closing head and body tags where a page has no markers', () => {
  assert.equal(baked(`<html><head>${CDN}</head><body x-data></body></html>`),
    `<html><head>${STYLES}</head><body x-data>${SCRIPTS}</body></html>`);
});

test('an icon keeps an attribute that carries $-patterns', () => {
  // swapIcons as the script holds it, over a one-icon core.
  const src = bake.slice(bake.indexOf('function swapIcons'), bake.indexOf('// combine names we already handle'));
  const swapIcons = new Function('fs', 'WEIGHT', 'CORE', src + 'return swapIcons;')(
    { readFileSync: () => '<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>' }, { ph: 'regular' }, 'core');
  const out = swapIcons(`<i class="ph ph-coin" x-text="'$' + n" title="$&"></i>`);
  assert.equal(out, `<svg class="inline-block size-[1em]" x-text="'$' + n" title="$&" viewBox="0 0 1 1"><path d="M0 0"/></svg>`);
});

test('the skill no longer documents the symptom as a runtime property', () => {
  const skill = readFileSync(path.join(repoRoot, 'skills/bake-page/SKILL.md'), 'utf8');
  assert.doesNotMatch(skill, /Inlined Alpine lacks `\$nextTick`/,
    'the old entry blamed the runtime; the cause is the injection');
  assert.match(skill, /function replacers/, 'the cause is stated where a reader will hit it');
});
