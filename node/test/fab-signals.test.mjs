// docs/fab-signals.csv: what the FAB says about the view in front of the
// reader, one row per tint, glyph and badge. The Map's FAB tab renders every
// row, and docs/fab.md points there rather than restating it.
//
// A live row is held to the FAB in both directions: put in the row's state, the
// mounted launcher must draw its glyph, colour and corner, and every glyph the
// markup in lib/alpineComponents/fab.js draws must have a live row, so a
// signal cannot be added to the FAB, or built from a proposal, without the
// table saying what it means. A proposed row is held only to its shape: a
// Phosphor class that exists, or a drawn SVG that does.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';
import { FRAME } from './fab-source.mjs';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';

const rows = parseCsv(readFileSync(path.join(repoRoot, 'docs', 'fab-signals.csv'), 'utf8'));
const fab = readFileSync(path.join(repoRoot, FRAME), 'utf8');
const phosphor = readFileSync(path.join(repoRoot, 'node_modules', '@phosphor-icons', 'web', 'src', 'regular', 'style.css'), 'utf8');

// The FAB's markup: from its button's label in fab.js to the seat of its ring,
// which kits/fab-ring.js draws.
const start = fab.indexOf(`'Note the selected text' : 'Web-tools panel'`);
const end = fab.indexOf(`\${FAB_SEAT('ring')}`);
const markup = fab.slice(start, end);
const live = rows.filter(r => r.status === 'live');
const CORNER = { 'top-right': /-top-[\d.]+ -right-[\d.]+/, 'bottom-right': /-bottom-[\d.]+ -right-[\d.]+/, 'top-left': /-top-[\d.]+ -left-[\d.]+/ };

test('the FAB markup is where the gate looks for it', () => {
  assert.ok(start > 0 && end > start, 'the FAB button and the ring\'s seat after it are both found in fab.js');
});

test('every glyph the FAB draws has a live row', () => {
  const drawn = [...new Set([...markup.matchAll(/\bph (ph-[a-z-]+)/g)].map(m => m[1]))];
  assert.ok(drawn.length >= 5, 'the markup draws the glyphs it is known to');
  for (const c of drawn) assert.ok(live.some(r => r.icon === c), `${c} is drawn by the FAB but no live row says what it means`);
});

// The launcher, put in the state each live row's `when` describes.
const WHEN = {
  'tint-default': {}, 'tint-off-branch': { use: 'claude/x' }, 'glyph-sidebar': {},
  'glyph-link-drop': { linkDrop: true }, 'glyph-highlighter': { selOffer: { quote: 'q' } },
  'glyph-frisbee': { use: 'claude/x' }, 'glyph-pad-aim': { padAim: true }, 'badge-no-token': { hasToken: false },
  'badge-newer': { newer: { branch: 'claude/x', ahead: 2, sha: 'c', target: 'claude/x@c' } }, 'badge-walkthrough': { pageWalks: ['w'] },
};
const REST = { open: false, linkDrop: false, selOffer: null, padAim: false, hasToken: true, newer: null, pageWalks: [] };
const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const Alpine = await startAlpine(window, ['lib/kits/guide-render.js', 'lib/alpineComponents/path-picker.js', FRAME]);
let root;
// A fresh launcher per state, since the off-branch reading comes from the address.
const put = async ({ use, ...state }) => {
  window.history.replaceState(null, '', use ? '?use=' + use : window.location.pathname);
  root?.remove();
  root = window.document.createElement('div');
  root.setAttribute('x-data', 'fab()');
  window.document.body.append(root);
  await tick(6);
  Object.assign(Alpine.$data(root), REST, state);
  await tick(2);
};
const disc = () => root.querySelector('[data-fab-press-cue]').parentElement;
const glyph = () => disc().querySelector(':scope > i.text-2xl');
const shown = (el) => { for (let e = el; e; e = e.parentElement) if (e.style.display === 'none') return false; return true; };

test('a live glyph or badge is drawn where its row says', async () => {
  for (const r of live.filter(r => r.icon)) {
    assert.ok(WHEN[r.key], `${r.key}: a live row needs its state in WHEN`);
    await put(WHEN[r.key]);
    if (!CORNER[r.part]) { assert.ok(glyph().classList.contains(r.icon), `${r.key}: the FAB draws ${r.icon}`); continue; }
    const badge = () => [...root.querySelectorAll('button i.' + r.icon)].map(i => i.closest('button')).find(b => CORNER[r.part].test(b.className) && shown(b));
    const drawn = await until(badge, `${r.key}: ${r.icon} in the ${r.part} corner`, 2000);
    assert.ok(drawn.classList.contains('bg-' + r.tone), `${r.key}: its badge is drawn in ${r.tone}`);
    await put({});
    await until(() => !badge(), `${r.key}: no badge at rest`, 2000);
  }
});

test('a live tint is a colour the FAB wears', async () => {
  for (const r of live.filter(r => r.part === 'tint')) for (const open of [false, true]) {
    await put({ ...WHEN[r.key], open });
    assert.match(disc().className, new RegExp(`(^| )bg-\\[color-mix\\(in_oklab,var\\(--color-${r.tone}\\)`), `${r.key}: the FAB is tinted ${r.tone}, open ${open}`);
    assert.match(disc().className, new RegExp(`(^| )border-${r.tone}/`), `${r.key}: and so is its edge`);
  }
});

test('the glyph and the selection ring follow the tint', async () => {
  // Drawn in the tone, or in a mix taken from it (the off-branch glyph is the
  // warning colour deepened toward the text colour, so it reads on a light page).
  const drawnIn = (tone) => new RegExp(`(^| )text-(${tone}|\\[color-mix\\(in_oklab,var\\(--color-${tone}\\))`).test(glyph().className);
  for (const r of live.filter(r => r.part === 'glyph' && r.tone !== 'tint')) {
    await put(WHEN[r.key]);
    assert.ok(drawnIn(r.tone), `${r.key}: the glyph is drawn in ${r.tone}`);
  }
  for (const r of live.filter(r => r.part === 'tint')) {
    await put({ ...WHEN[r.key], selOffer: { quote: 'q' } });
    assert.ok(drawnIn(r.tone), `${r.key}: the glyph follows the ${r.tone} tint`);
    assert.ok(disc().classList.contains(`ring-[var(--color-${r.tone})]`), `${r.key}: the selection ring follows the ${r.tone} tint`);
  }
});

test('a glyph or badge names a mark that exists, and a tint names none', () => {
  for (const r of rows) {
    if (r.part === 'tint') { assert.equal(r.icon, '', `${r.key}: a tint has no mark`); continue; }
    if (r.icon.endsWith('.svg')) assert.ok(existsSync(path.join(repoRoot, r.icon)), `${r.key}: ${r.icon} exists`);
    else assert.ok(phosphor.includes(`.${r.icon}:before`), `${r.key}: ${r.icon} is a Phosphor glyph`);
  }
});

// The FAB tab lists each signal by its label; the meaning, when and note are
// on the signal's card.
test('a signal\'s tile fits: a label of two words and a meaning of five', () => {
  const words = v => String(v || '').split(/\s+/).filter(Boolean).length;
  for (const r of rows) {
    assert.ok(words(r.label) <= 2, `${r.key}: label "${r.label}" runs past two words`);
    assert.ok(words(r.gloss) <= 5, `${r.key}: gloss "${r.gloss}" runs past five words`);
  }
});

test('the FAB tab lists the glyphs in the order the FAB tests for them', () => {
  const show = readFileSync(path.join(repoRoot, 'lib', 'alpineComponents', 'map-showing.js'), 'utf8');
  const keys = show.match(/FAB_GLYPHS: \[([^\]]+)\]/)[1].match(/[\w-]+/g);
  const at = markup.indexOf('<i class="text-2xl');
  const drawn = [...markup.slice(at, markup.indexOf('</i>', at)).matchAll(/'ph (ph-[a-z-]+)'/g)].map(m => m[1]);
  assert.deepEqual(keys.map(k => rows.find(r => r.key === k)?.icon), drawn);
});
