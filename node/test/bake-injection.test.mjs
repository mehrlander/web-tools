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
import { spawnSync } from 'node:child_process';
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
// file holding PAYLOAD, and what the script printed. `npx` stands in for Tailwind's command.
function bakeRun(html, npx = 'exit 1') {
  const dir = mkdtempSync(path.join(tmpdir(), 'bake-'));
  try {
    for (const f of ['alpinejs/dist/cdn.min.js', 'tabulator-tables/dist/js/tabulator.min.js', 'tabulator-tables/dist/css/tabulator_simple.min.css']) {
      const to = path.join(dir, 'node_modules', f);
      mkdirSync(path.dirname(to), { recursive: true });
      writeFileSync(to, PAYLOAD);
    }
    mkdirSync(path.join(dir, 'node_modules/@phosphor-icons/core/assets/regular'), { recursive: true });
    writeFileSync(path.join(dir, 'node_modules/@phosphor-icons/core/assets/regular/check.svg'), '<svg viewBox="0 0 1 1"/>');
    writeFileSync(path.join(dir, 'npx'), '#!/bin/sh\n' + npx + '\n', { mode: 0o755 });
    writeFileSync(path.join(dir, 'in.html'), html);
    const r = spawnSync(process.execPath, [BAKE, 'in.html', 'out.html'], { cwd: dir, encoding: 'utf8', env: { ...process.env, PATH: dir + path.delimiter + process.env.PATH } });
    return { status: r.status, said: r.stdout, err: r.stderr, html: r.status ? '' : readFileSync(path.join(dir, 'out.html'), 'utf8') };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const baked = (html) => bakeRun(html).html;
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

test('an icon is swapped whatever its attributes hold, and one its :class picks is left whole and named', () => {
  const body = (inner) => bakeRun(`<html><head></head><body>${inner}</body></html>`);
  const cond = body('<i class="ph ph-check" x-show="n > 1"></i>');
  assert.match(cond.html, /<body><svg class="inline-block size-\[1em\]" x-show="n > 1" viewBox="0 0 1 1"\/>/);
  assert.doesNotMatch(cond.said, /NOT swapped/);
  const picked = `<i :class="ok ? 'ph ph-check' : 'ph ph-pencil'" class="text-sm"></i>`;
  const kept = body(picked);
  assert.ok(kept.html.includes(picked));
  assert.ok(kept.said.includes(`NOT swapped, 1 icon(s) show as nothing without the icon font: <i :class="ok ? 'ph ph-check'`), kept.said);
});

test('Alpine is pasted in once wherever its tag came from, and what still comes from the network is listed', () => {
  const sort = 'https://cdn.jsdelivr.net/npm/@alpinejs/sort@3/dist/cdn.min.js', logo = '//img.example/logo.png';
  const r = bakeRun(`<html><head><script defer src="https://cdn.jsdelivr.net/npm/alpinejs@3.14/dist/cdn.min.js"></script>
<script defer src="${sort}"></script></head><body x-data><a href="https://example.com">a link</a><img src="${logo}"></body></html>`);
  assert.equal(r.status, 0, r.err);
  assert.doesNotMatch(r.html, /npm\/alpinejs@/);
  assert.equal(r.html.split(PAYLOAD).length, 2);
  assert.ok(r.html.includes(sort));
  assert.match(r.said, new RegExp(`\\nNOT baked, still fetched from the network: ${sort}, ${logo}\\nbytes: `));
});

test('what Tailwind says when it fails is shown', () => {
  const r = bakeRun('<html><head><script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script></head><body></body></html>', 'echo "cannot find daisyui plugin" >&2; exit 1');
  assert.notEqual(r.status, 0);
  assert.match(r.err, /cannot find daisyui plugin/);
});

test('the skill no longer documents the symptom as a runtime property', () => {
  const skill = readFileSync(path.join(repoRoot, 'skills/bake-page/SKILL.md'), 'utf8');
  assert.doesNotMatch(skill, /Inlined Alpine lacks `\$nextTick`/,
    'the old entry blamed the runtime; the cause is the injection');
  assert.match(skill, /function replacers/, 'the cause is stated where a reader will hit it');
});
