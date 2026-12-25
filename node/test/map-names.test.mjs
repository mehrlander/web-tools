// A name a Map file reads is one it can reach.
//
// Each part of the Map (map.js, MAP_PARTS) is a component inside the Map's, so
// `this.name` and a bare name in its markup resolve in the part, then in the
// Map, then in the app's shell. A member that moves between files, or a call
// into another part, breaks silently: the tab that needed it draws wrong the
// first time someone opens it. This reads every file's code and markup and
// fails on a name that only another part defines, and on a member of `this`
// that no Map file defines.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'acorn';
import { repoRoot } from '../repo-root.mjs';
import { FRAME, MAP_KITS, PART_FILES } from './map-source.mjs';

const read = f => readFileSync(path.join(repoRoot, f), 'utf8');
const walk = (n, f, up) => {
  if (!n || typeof n !== 'object') return;
  if (Array.isArray(n)) { for (const x of n) walk(x, f, up); return; }
  if (n.type) { f(n, up); up = n; }
  for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end') walk(n[k], f, up);
};

// The bare names of the Alpine expressions in a piece of markup.
const ATTR = /(?:x-[a-z:.-]+|@[a-z.:-]+|:[a-z-]+)="((?:[^"\\]|\\.)*)"/g;
const markupNames = text => {
  const out = new Set();
  for (const [, expr] of text.matchAll(ATTR)) {
    const bare = expr.replace(/\$\{[^}]*\}/g, ' ').replace(/'(?:[^'\\]|\\.)*'/g, "''").replace(/`/g, ' ');
    for (const m of bare.matchAll(/(\.\.\.|\.)?\s*([A-Za-z_$][\w$]*)/g)) if (m[1] !== '.') out.add(m[2]);
  }
  return out;
};

// What a file's component defines (its large returned object) and what it reads
// through the component's scope.
const scan = f => {
  const src = read(f), ast = parse(src, { ecmaVersion: 'latest' }), defs = new Set(), reads = new Set(), own = new Set(), sets = new Set();
  walk(ast, n => {
    if (n.type === 'ReturnStatement' && n.argument) {
      const o = n.argument.type === 'CallExpression' ? n.argument.arguments[0] : n.argument;
      if (o?.type === 'ObjectExpression' && o.end - o.start > 1500) for (const p of o.properties) defs.add(p.key?.name ?? p.key?.value);
    }
    if (n.type === 'MemberExpression' && !n.computed && n.object.type === 'ThisExpression') { reads.add(n.property.name); own.add(n.property.name); }
    if (n.type === 'AssignmentExpression' && !n.left.computed && n.left.object?.type === 'ThisExpression') sets.add(n.left.property.name);
    if (n.type === 'TemplateLiteral') for (const i of markupNames(src.slice(n.start, n.end))) reads.add(i);
  });
  return { f, defs, reads, own, sets };
};
const FILES = [FRAME, ...PART_FILES, ...MAP_KITS].map(scan);
const isPart = x => PART_FILES.includes(x.f);
// The kits' members are the Map's own (map.js, mix).
const mapDefs = new Set(FILES.filter(x => !isPart(x)).flatMap(x => [...x.defs]));

test('the scan finds each file\'s members', () => {
  assert.ok(mapDefs.has('mapTab') && mapDefs.has('openFileDeck'));
  for (const x of FILES.filter(isPart)) assert.ok(x.defs.has('template'), `${x.f}: no component object found`);
});

test('no file reads a name that only another part defines', () => {
  const wrong = [];
  for (const x of FILES) for (const n of x.reads) {
    if (x.defs.has(n) || mapDefs.has(n)) continue;
    const at = FILES.filter(y => isPart(y) && y !== x && y.defs.has(n)).map(y => path.basename(y.f));
    if (at.length) wrong.push(`${path.basename(x.f)} reads ${n}, which is ${at.join(' and ')}'s`);
  }
  assert.deepEqual(wrong, [], 'move the member to map.js or a kits/map-*.js file, where every part reaches it');
});

test('no file reads a member of `this` that no Map file defines or sets', () => {
  const known = new Set(FILES.flatMap(x => [...x.defs, ...x.sets]));
  assert.deepEqual(FILES.flatMap(x => [...x.own].filter(n => !n.startsWith('$') && !known.has(n)).map(n => `${path.basename(x.f)}: ${n}`)), []);
});

test('every constant the shared builders read by name is exposed on the Map', () => {
  // figureFrame's markup, for one, reads FIG_INDENT and FIG_DOT.
  // README is part of a file name in a link, not a constant.
  const upper = [...new Set(FILES.flatMap(x => [...x.reads].filter(n => /^[A-Z][A-Z0-9_]+$/.test(n) && n !== 'README').map(n => [n, x])).map(([n, x]) => x.defs.has(n) || mapDefs.has(n) ? '' : `${path.basename(x.f)}: ${n}`))].filter(Boolean);
  assert.deepEqual(upper, []);
});

// ── The one way each thing is done ─────────────────────────────────────────
// The Map gives a tab one read, one list beside its cards and one panel (map.js,
// "What the Map gives a tab"). A tab with its own of any of them has its own
// bugs: a spinner left on, a listener left behind, a panel that outlives its tab.
//
// LATER lists what is still to move, with what it still does its own way. A
// file leaves the list as it is converted; none is added.
const LATER = {
  'map-reach.js': ['panel', 'resize', 'client', 'busy'], 'map-set.js': ['client', 'busy'], 'map-showing.js': ['cards', 'resize', 'client', 'busy'],
  'map-types.js': ['client'], 'map-watch.js': ['cards', 'resize', 'client', 'busy'], 'map-deck.js': ['panel', 'client', 'undeclared'],
  // A definition that opens over a panel, and the loads that answer a Refresh
  // or a sign-out while they run.
  'map-components.js': ['panel'], 'map-registries.js': ['busy'], 'map-tests.js': ['busy'],
};
const WAYS = {
  cards: [/linkedSwiper\.attach\(/, 'strip()'], panel: [/PanelTip\??\.wire\(/, 'TIPS and tipShow()'], resize: [/addEventListener\('resize'/, 'fitOnResize()'],
  client: [/repo: this\.hub\(\), ref: useRef\(\)/, 'hubGh(), hubTexts() or hubRows()'], busy: [/this\.\w+Loading = true/, 'readOnce() or readPick()'],
};
test('a tab reads, lists and opens panels through the Map\'s own pieces', () => {
  const own = {}, wrong = [];
  for (const x of FILES.filter(x => x.f !== FRAME)) for (const [way, [re, instead]] of Object.entries(WAYS)) {
    const f = path.basename(x.f);
    if (!re.test(read(x.f))) continue;
    (own[f] ||= []).push(way);
    if (!LATER[f]?.includes(way)) wrong.push(`${f} has its own ${way}; use ${instead}`);
  }
  assert.deepEqual(wrong, []);
  const done = Object.entries(LATER).flatMap(([f, ways]) => ways.filter(w => WAYS[w] && !own[f]?.includes(w)).map(w => f + ': ' + w));
  assert.deepEqual(done, [], 'these are converted; take them out of LATER');
});

test('every member a file writes, and every one the Map\'s reads write for it, is declared', () => {
  // A member written and not declared lands on the app's shell, which another
  // tab, or another Map, then reads.
  const wrong = [];
  for (const x of FILES) {
    const has = n => x.defs.has(n) || mapDefs.has(n), f = path.basename(x.f);
    if (!LATER[f]?.includes('undeclared')) wrong.push(...[...x.sets].filter(n => !has(n)).map(n => f + ': ' + n));
    for (const [, into, stem] of read(x.f).replace(/^\s*\/\/.*$/gm, '').matchAll(/\bread(?:Once|Pick)\('(\w+)', '(\w+)'/g))
      wrong.push(...[into, stem + 'Loading', stem + 'Err'].filter(n => !has(n)).map(n => f + ': ' + n));
  }
  assert.deepEqual(wrong, []);
});
