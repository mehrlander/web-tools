#!/usr/bin/env node
// build-app-css.mjs — emit the APP's stylesheet: the Tailwind utilities the Web
// Tools app can name, compiled ahead of time into dist/app.css, so no Tailwind
// compiler runs in the browser on load or on a class change.
//
//   node node/build/build-app-css.mjs            -> dist/app.css, dist/app-css.json
//   node node/build/build-app-css.mjs --check    -> exit 1 if either is stale
//
// WHAT IT COMPILES. The browser compiler (@tailwindcss/browser@4) compiled
// `@import "tailwindcss"` plus the `@theme inline` block lib/gh-boot.js injects
// (THEME_NAMES below repeats its list), for every class it met in the document.
// This compiles the same input for every token in the app's reach: dist/app.js
// (the part of lib/ app/index.html can reach, lazy kits included) and
// app/index.html. A token is any run of class characters, so a word in a
// comment or a string that is not a class becomes a candidate too; Tailwind
// emits nothing for a candidate it does not know, and a rule for a class no
// element carries matches nothing. The over-inclusion costs bytes, never a
// different style: Tailwind orders utilities by property, not by which
// candidates it was given, so an element's rules and their order are those the
// browser compiler gave it. daisyUI compiles here too, as Tailwind's plugin,
// so the app ships the components it names and not daisyUI's whole sheet
// (its :has() selectors made every change restyle much of the page). The
// typography plugin's 0.5.0 stylesheet still loads from the CDN.
//
// WHAT IT CANNOT SEE: a class assembled at run time (`bg-${tone}-500`) or one
// arriving in content the app did not write. SAFELIST and DERIVED name the
// run-time classes the build knows of. For the rest, dist/app-css.json gives the app's
// class probe (lib/kits/app-css-probe.js) the Tailwind utility names, so it can
// tell a Tailwind class the build missed from a daisyUI or Phosphor one, log it,
// and load the browser compiler as a fallback.
//
// Deterministic, held to its sources by the commit hook (docs/commit-rules.csv,
// rule app-css) and by node/test/derived-artifacts.test.mjs.

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { repoRoot } from '../repo-root.mjs';
import { compile, __unstable__loadDesignSystem as loadDesignSystem } from 'tailwindcss';

const require = createRequire(path.join(repoRoot, 'package.json'));

const SOURCES = ['dist/app.js', 'app/index.html'];
const OUT_CSS = 'dist/app.css';
const OUT_JSON = 'dist/app-css.json';

// lib/gh-boot.js's NAMES: daisyUI's colours, registered with Tailwind so
// `bg-primary/50` and `hover:bg-primary` compile. Keep the two lists equal
// (node/test/app-css.test.mjs compares them).
export const THEME_NAMES = ['primary', 'secondary', 'accent', 'neutral',
  'base-100', 'base-200', 'base-300', 'base-content',
  'info', 'success', 'warning', 'error',
  'primary-content', 'secondary-content', 'accent-content',
  'neutral-content', 'info-content', 'success-content',
  'warning-content', 'error-content'];

// Classes the app assembles at run time, which no source token spells whole.
// Add one when the probe logs it (`[app.css] missing`), with where it is built.
export const SAFELIST = [
  // lib/alpineComponents/map.js, the figure sketch: h-[${h}%] over [40, 70, 55, 90, 30, 65].
  'h-[40%]', 'h-[70%]', 'h-[55%]', 'h-[90%]', 'h-[30%]', 'h-[65%]',
  // lib/alpineComponents/token-usage.js tone, from lib/kits/usage-chart.js HUES.
  'bg-[#2a78d6]', 'bg-[#eb6834]', 'border-[#eb6834]',
];

// Run-time classes derived from their source, so an edit there reaches the
// build: each reads its file and returns the class the code assembles.
const DERIVED = [
  // lib/kits/map-ui.js REGISTRY_GLYPH: REGISTRY_SVG, URI-encoded into
  // an arbitrary mask. Its string literals are joined here as the code joins them.
  ['lib/kits/map-ui.js', (src) => {
    const m = src.match(/const REGISTRY_SVG = ((?:'[^']*'\s*\+?\s*)+);/);
    if (!m) throw new Error('build-app-css: REGISTRY_SVG not found in lib/kits/map-ui.js');
    const svg = [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]).join('');
    return `[mask:url(data:image/svg+xml,${encodeURIComponent(svg)})_center/contain_no-repeat]`;
  }],
  // lib/kits/md-diff.js's change marks (RL_REST, RL_HERE, RL_WASH, RL_GONE):
  // bars, bands and washes in each change's hue, assembled per hue. The
  // definitions run here as written, from `const RL_HUE` through RL_GONE.
  ['lib/kits/md-diff.js', (src) => {
    const m = src.match(/  const RL_HUE = [\s\S]*?\n  const RL_GONE = [^\n]*\n/);
    if (!m) throw new Error('build-app-css: RL_HUE..RL_GONE not found in lib/kits/md-diff.js');
    const { RL_HUE, RL_REST, RL_HERE, RL_WASH, RL_GONE } = vm.runInNewContext(m[0] + '({ RL_HUE, RL_REST, RL_HERE, RL_WASH, RL_GONE })');
    return [...RL_GONE, ...Object.values(RL_HUE).flatMap((h) => [RL_WASH(h),
      ...[RL_REST, RL_HERE].flatMap((set) => Object.values(set).flatMap((f) => f(h)))])];
  }],
  // lib/alpineComponents/program.js: the program's colour as ${pc} and its
  // washes as ${wash(n)} inside the class strings of its parts
  // (lib/kits/program-*.js). Their tokens are read again with both written out
  // as the code defines them, and those holding the colour kept.
  ['lib/alpineComponents/program.js', (src) => {
    const m = src.match(/  const pc = ('[^']*');\n  const wash = (n => [^\n]*);\n/);
    if (!m) throw new Error('build-app-css: pc and wash not found in lib/alpineComponents/program.js');
    const { pc, wash } = vm.runInNewContext(`const pc = ${m[1]}; const wash = ${m[2]}; ({ pc, wash })`);
    const kits = path.join(repoRoot, 'lib/kits');
    const parts = readdirSync(kits).filter((n) => /^program-.*\.js$/.test(n)).map((n) => readFileSync(path.join(kits, n), 'utf8')).join('\n');
    const text = parts.replace(/\$\{pc\}/g, pc).replace(/\$\{wash\((\d+)\)\}/g, (x, n) => wash(Number(n)));
    return [...tokens(text)].filter((t) => /^[\w:@\[\]-]+-\[[^\]]*var\(--program\)[^\]]*\](\/\d+)?$/.test(t));
  }],
  // lib/kits/md-diff.js inline view: each reading's pill and ring, from
  // hueMix over HUE's three colours (old and gone the error hue, new the
  // success hue, inline base-content or success): ring-[${mix(m, 22 or 80)}],
  // text-[${mix(m, 85)}] and bg-[${mix(m, 20)}]. hueMix runs here as written.
  ['lib/kits/md-diff.js', (src) => {
    const m = src.match(/  const hueMix = (\(hue, pct\) => `[^`]*`);\n/);
    if (!m) throw new Error('build-app-css: hueMix not found in lib/kits/md-diff.js');
    const hueMix = vm.runInNewContext(m[1]);
    const hues = ['--color-error', '--color-success', '--color-base-content'];
    return hues.flatMap((h) => [`ring-[${hueMix(h, 22)}]`, `ring-[${hueMix(h, 80)}]`,
      `text-[${hueMix(h, 85)}]`, `bg-[${hueMix(h, 20)}]`]);
  }],
  // lib/kits/md-surface.js reading stops and cards: TXT (85%), FILL (20%) and
  // EDGE at 30% or 70%, over its HUE's three colours. MIX runs here as written.
  ['lib/kits/md-surface.js', (src) => {
    const m = src.match(/  const MIX = (\(v, pct\) => `[^`]*`);\n/);
    if (!m) throw new Error('build-app-css: MIX not found in lib/kits/md-surface.js');
    const MIX = vm.runInNewContext(m[1]);
    const hues = ['--color-error', '--color-success', '--color-base-content'];
    return hues.flatMap((v) => [`text-[${MIX(v, 85)}]`, `bg-[${MIX(v, 20)}]`,
      `border-[${MIX(v, 30)}]`, `border-[${MIX(v, 70)}]`]);
  }],
  // lib/kits/fab-links.js pageDestClass: another repository's tone, from
  // its .web-tools.json, as 'text-' + tone + '-700', for any Tailwind palette.
  ['node_modules/tailwindcss/theme.css', (src) =>
    [...src.matchAll(/--color-([a-z]+)-700:/g)].map((x) => `text-${x[1]}-700`)],
];
export const derived = () => DERIVED.flatMap(([f, fn]) => fn(readFileSync(path.join(repoRoot, f), 'utf8')));

// daisyUI compiles as Tailwind's plugin, with the one theme the app sets
// (data-theme="winter"), so only the components the app names ship. The
// plugin leaves out daisyUI's reset, which its CDN stylesheet carried ahead of
// Tailwind's preflight (it gives a bare input, select or textarea its 1px
// border), so the reset is imported first; the layer order is declared before
// it, or its `@layer base` would put the base layer ahead of the theme layer.
// `themes` is daisyUI's option as written (build-pages-css.mjs passes the
// three themes the pages set).
export const input = (themes) => '@layer theme, base, components, utilities;\n@import "daisyui/base/reset.css";\n@import "tailwindcss";\n@plugin "daisyui" {\n  themes: ' + themes + ';\n}\n@theme inline {\n'
  + THEME_NAMES.map((n) => `  --color-${n}: var(--color-${n});`).join('\n') + '\n}\n';
export const INPUT = input('winter --default');

// A page's own variants, declared for the browser compiler in a
// <style type="text/tailwindcss"> block, compiled into a prebuilt sheet.
// branch.html's `roomy` is used by branch-brief, which the app mounts too, so
// the app's build reads VARIANT_SOURCES; the pages' build reads every page.
export const variants = (text) => [...new Set([...text.matchAll(/<style\b[^>]*type=["']text\/tailwindcss["'][^>]*>([\s\S]*?)<\/style>/gi)]
  .flatMap((m) => m[1].match(/@custom-variant[^;{]+(?:;|\{[^}]*\})/g) || []))];
const VARIANT_SOURCES = ['pages/branch.html'];
const appInput = () => INPUT + variants(VARIANT_SOURCES.map((f) => readFileSync(path.join(repoRoot, f), 'utf8')).join('\n')).map((v) => v + '\n').join('');

export const loadModule = async (id) => {
  const file = require.resolve(id);
  return { path: file, base: path.dirname(file), module: (await import(pathToFileURL(file).href)).default };
};

export const loadStylesheet = async (id, base) => {
  const file = id === 'tailwindcss' ? require.resolve('tailwindcss/index.css')
    : require.resolve(id.startsWith('tailwindcss/') && !id.endsWith('.css') ? `${id}.css` : id, { paths: [base] });
  return { path: file, base: path.dirname(file), content: readFileSync(file, 'utf8') };
};

// Class characters: letters, digits and what Tailwind's syntax uses (variants,
// modifiers, arbitrary values). Each run counts whole, for a class that holds
// quotes (before:content-['']), and split at its quotes, so `'flex'` in code
// and class="flex" in markup both yield flex.
export function tokens(text) {
  const out = new Set();
  for (const run of text.split(/[^A-Za-z0-9_\-:.\/\[\]%#!@()=,'"&>+~*]+/)) {
    for (const t of [run, ...run.split(/['"]/)]) if (t && t.length < 120) out.add(t);
  }
  return out;
}

// Tailwind's design system for INPUT: what each candidate compiles to.
// Without the plugin, its names are Tailwind's alone (the probe's vocabulary).
export const designSystem = ({ plugins = true } = {}) =>
  loadDesignSystem(plugins ? INPUT : INPUT.replace(/@plugin[^}]*\}\n/, ''), { base: repoRoot, loadStylesheet, loadModule });

// daisyUI's class names, from its full stylesheet: the probe's test for a
// daisyUI class the build missed (a component named only at run time).
function daisyNames() {
  const css = readFileSync(require.resolve('daisyui/daisyui.css'), 'utf8');
  const names = new Set();
  for (const m of css.matchAll(/\.([a-z][a-z0-9-]*)(?![\w\\-])/g)) if (!/^l\d$/.test(m[1])) names.add(m[1]);
  return [...names].sort();
}

// Eliminate Blink document-wide style invalidation triggers in emitted CSS:
// replace daisyUI's [class*=] selectors inside :has(), replace [class~="not-prose"]
// in Typography/daisyUI prose rules with .not-prose, and strip bare universal
// ::backdrop from reset selector lists while preserving scoped .modal::backdrop.
export const rewriteHasClassAttr = (css) => css
  .replace(/\[class\*="dropdown-content"\]/g, '.dropdown-content')
  .replace(/\[class\*="btn"\]/g, '.btn')
  .replace(/\[class~="not-prose"\]/g, '.not-prose')
  .replace(/,\s*::backdrop(?=[\s,{])/g, '')
  .replace(/(^|[{\n\s])::backdrop\s*,/g, '$1');

// daisyUI's :root:has() rules, out of the app's stylesheet: a checked
// theme-controller input switching the theme, and the page's scroll lock behind
// an open modal. The app has neither, and each such selector makes any change in
// the page restyle all of it (lib/kits/root-has-prune.js has the measurement).
// Cut here, not in the page, where that kit read every rule at each start. The
// pages' stylesheet keeps them: a page can scroll.
export const cutRootHas = (css) => {
  const out = css.replace(/\n[ \t]*:root:has\(&\)[ \t]*\{[^{}]*\}/g, '').replace(/,:root:has\((?:[^()]|\([^()]*\))*\)(?=\s*[,{])/g, '');
  if (out.includes(':root:has(')) throw new Error('build-app-css: a :root:has() rule in a shape cutRootHas does not know');
  return out;
};

export async function build() {
  const text = SOURCES.map((f) => readFileSync(path.join(repoRoot, f), 'utf8').replace(/\r\n/g, '\n')).join('\n');
  const candidates = [...new Set([...tokens(text), ...SAFELIST, ...derived()])].sort();
  const compiler = await compile(appInput(), { base: repoRoot, loadStylesheet, loadModule });
  const css = '/* Generated by node/build/build-app-css.mjs from ' + SOURCES.join(' and ')
    + '. Do not edit; the commit hook rebuilds it. */\n' + cutRootHas(rewriteHasClassAttr(compiler.build(candidates)));
  // The probe's vocabulary: Tailwind's static utilities by full name, its
  // functional ones by root (`bg` for bg-red-500), and its variants by name.
  const ds = await designSystem({ plugins: false });
  const json = JSON.stringify({
    static: [...ds.utilities.keys('static')].sort(),
    functional: [...ds.utilities.keys('functional')].sort(),
    variants: [...new Set(ds.getVariants().map((v) => v.name))].sort(),
    daisy: daisyNames(),
  }) + '\n';
  return { css, json };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { css, json } = await build();
  const read = (f) => { try { return readFileSync(path.join(repoRoot, f), 'utf8'); } catch { return null; } };
  if (process.argv.includes('--check')) {
    const stale = [[OUT_CSS, css], [OUT_JSON, json]].filter(([f, s]) => read(f) !== s).map(([f]) => f);
    if (stale.length) { console.error(`${stale.join(' and ')} stale: run npm run build:app-css`); process.exit(1); }
  } else {
    mkdirSync(path.join(repoRoot, 'dist'), { recursive: true });
    writeFileSync(path.join(repoRoot, OUT_CSS), css);
    writeFileSync(path.join(repoRoot, OUT_JSON), json);
    console.log(`build-app-css: ${OUT_CSS} (${(Buffer.byteLength(css) / 1024).toFixed(0)}k), ${OUT_JSON}`);
  }
}
