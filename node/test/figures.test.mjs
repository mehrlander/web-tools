// docs/figures.csv: the figures the Web Tools app draws, one row each
// (inquiry diagram-kit-o08dnw, question 3, option A). The gate holds each row
// to the code it names: the file exists and still defines the function, so a
// renamed or deleted figure fails here rather than leaving a stale row. The
// completeness check (question 3, option C) runs the other way: every
// function, getter or method under lib/ whose name ends in Svg has a row
// naming it in its file, or is listed in NOT_DIAGRAMS with the reason.
//
// A row's `drawn` says whether a view draws the diagram. A drawn diagram
// carries data-diagram="<id>" on its outermost element, which is how the shot
// script (node/build/diagram-shots.mjs) and a look link find it, so the two are
// held to each other: every drawn row's id is on an element, and every
// data-diagram value is a row's id. A diagram added with the attribute and no
// row fails here whatever its function is called, which the Svg scan misses.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';

const ROWS = parseCsv(readFileSync(path.join(repoRoot, 'docs', 'figures.csv'), 'utf8'));

// A definition of `name`: a function, a variable, a getter, a method, or a property holding a function.
const defines = (src, name) => new RegExp(String.raw`\b(?:function|const|let|get)\s+${name}\b|(?:^|[\s,{])${name}\s*\([^\n]*\)\s*\{|\b${name}\s*[:=]\s*(?:async\s*)?(?:function|\(|\w+\s*=>)`, 'm').test(src);

test('every figure row names a file that defines its function', () => {
  assert.ok(ROWS.length >= 20, 'figures.csv parsed short: ' + ROWS.length);
  for (const r of ROWS) {
    const file = path.join(repoRoot, r.file);
    assert.ok(existsSync(file), `${r.id}: ${r.file} does not exist`);
    assert.ok(defines(readFileSync(file, 'utf8'), r.function.split('.').at(-1)), `${r.id}: ${r.file} does not define ${r.function}`);
  }
});

// An address of the app, or one of a page under pages/ with the file it opens.
test('every figure row gives an address and what its marks stand for', () => {
  for (const r of ROWS) {
    assert.match(r.view, /^(\?(view|file)=|pages\/[\w-]+\.html#)/, `${r.id}: view is an address of the app or of a page`);
    assert.ok(r.gloss.trim().endsWith('.'), `${r.id}: gloss ends in a period`);
  }
});

// Names ending in Svg that draw a part of a registered diagram, or no diagram,
// keyed by file and name.
const NOT_DIAGRAMS = {
  'lib/kits/xlsx-chart.js:markerSvg': 'a marker inside renderSvg, which has a row',
  'lib/kits/xlsx-chart.js:openSvg': 'the opening tag renderSvg writes',
  'lib/kits/xlsx-chart.js:titleSvg': 'the title lines renderSvg writes',
  'lib/kits/xlsx-chart.js:labelSvg': 'a label renderSvg writes',
  'lib/kits/repo-mark.js:readSvg': 'reads a repository mark file; draws nothing',
  'lib/alpineComponents/test-wait-model.js:chartSvg': 'getter returning buildChartSvg, which has a row',
};

const jsFiles = dir => readdirSync(path.join(repoRoot, dir), { withFileTypes: true }).flatMap(d =>
  d.isDirectory() ? jsFiles(path.join(dir, d.name)) : d.name.endsWith('.js') ? [path.join(dir, d.name)] : []);
// A definition, not a use: a getter, a method, or a const, let or function.
const DEF = /(?:\bget\s+|^\s*|\b(?:const|let|function)\s+)([A-Za-z0-9_]*Svg)\s*(?:\(|=)/gm;

test('every Svg function, getter or method under lib/ has a figure row or a stated reason', () => {
  const rows = new Set(ROWS.map(r => r.file + ':' + r.function));
  const found = [];
  for (const f of jsFiles('lib')) {
    const src = readFileSync(path.join(repoRoot, f), 'utf8');
    for (const m of src.matchAll(DEF)) found.push(f.split(path.sep).join('/') + ':' + m[1]);
  }
  const names = [...new Set(found)];
  assert.ok(names.length >= 10, 'the scan found too few Svg definitions: ' + names.length);
  const missing = names.filter(n => !rows.has(n) && !NOT_DIAGRAMS[n]);
  assert.deepEqual(missing, [], 'add a row to docs/figures.csv, or a reason to NOT_DIAGRAMS, for each; docs/diagrams.md says how a diagram is registered and drawn');
  const stale = Object.keys(NOT_DIAGRAMS).filter(n => !names.includes(n));
  assert.deepEqual(stale, [], 'NOT_DIAGRAMS names a definition the scan no longer finds');
});

// Every file a view's markup can come from: lib/, the app shell and the pages.
const MARKUP = [...jsFiles('lib'), path.join('app', 'index.html'),
  ...readdirSync(path.join(repoRoot, 'pages')).filter(f => f.endsWith('.html')).map(f => path.join('pages', f))];

test('every figure row says whether a view draws it', () => {
  for (const r of ROWS) assert.match(r.drawn, /^(yes|no)$/, `${r.id}: drawn is yes or no`);
});

test('every figure row has a name a reader can recognise, and no two share one', () => {
  const seen = new Map();
  for (const r of ROWS) {
    assert.ok(r.name && r.name.trim() === r.name, `${r.id}: name is set`);
    assert.doesNotMatch(r.name, /figure/i, `${r.id}: a name a reader sees says diagram, not figure`);
    assert.doesNotMatch(r.name, /-/, `${r.id}: a name is words, not an id fragment`);
    assert.ok(!seen.has(r.name), `${r.id}: shares the name "${r.name}" with ${seen.get(r.name)}`);
    seen.set(r.name, r.id);
  }
});

test('every drawn figure carries data-diagram, and every data-diagram names a row', () => {
  const ids = new Set(ROWS.map(r => r.id));
  const tagged = new Set(), unknown = [];
  for (const f of MARKUP) {
    const src = readFileSync(path.join(repoRoot, f), 'utf8');
    // The Map's opener() and treeOpener() (kits/map-ui.js) set the attribute from the id they are given.
    for (const m of src.matchAll(/\b(?:opener|treeOpener)\('([a-z0-9-]+)'/g)) if (ids.has(m[1])) tagged.add(m[1]);
    if (!src.includes('data-diagram')) continue;
    // A literal value, in markup or in a setAttribute call.
    for (const m of src.matchAll(/(?<![:[])data-diagram(?:=\\?"|',\s*')([a-z0-9-]+)/g)) {
      if (ids.has(m[1])) tagged.add(m[1]); else unknown.push(f + ': ' + m[1]);
    }
    // A value chosen in code: the id, quoted, on the line that sets the attribute.
    const setting = src.split('\n').filter(l => /(?<!\[)data-diagram\b/.test(l)).join('\n');
    for (const id of ids) if (setting.includes(`'${id}'`)) tagged.add(id);
  }
  assert.deepEqual(unknown, [], 'data-diagram names an id docs/figures.csv does not hold; docs/diagrams.md says how a diagram is registered and drawn');
  const untagged = ROWS.filter(r => r.drawn === 'yes' && !tagged.has(r.id)).map(r => r.id);
  assert.deepEqual(untagged, [], 'a drawn row has no data-diagram element; tag it, or set drawn to no');
  const idle = ROWS.filter(r => r.drawn === 'no' && tagged.has(r.id)).map(r => r.id);
  assert.deepEqual(idle, [], 'a row marked not drawn is on an element; set drawn to yes');
});

// An SVG <title> shows on a mouse hover only: a phone and a screenshot never
// see it (html-style, "Title-tips and panel-tips"). A diagram's tip is a
// title-tip (data-title-tip). Each <title> still written under lib/ is named
// here with the count of them and why it stands; a new one fails.
const TITLES = {
  'lib/alpineComponents/connections-map.js': [1, 'SVG: a pair curve\'s label and count, which the ranked pair buttons beside the curves also give; each curve\'s tap selects its pair'],
  'lib/kits/compression.js': [1, 'the <title> of an HTML document the kit writes, not a diagram\'s'],
  'lib/kits/peek.js': [1, 'the <title> of an HTML document the kit writes, not a diagram\'s'],
  'lib/kits/findings.js': [1, 'a placeholder in a comment that states the record'],
};

test('no diagram under lib/ keeps a fact in an SVG <title>', () => {
  const found = {};
  for (const f of jsFiles('lib')) {
    const n = (readFileSync(path.join(repoRoot, f), 'utf8').match(/<title>/g) || []).length;
    if (n) found[f.split(path.sep).join('/')] = n;
  }
  const want = Object.fromEntries(Object.entries(TITLES).map(([f, [n]]) => [f, n]));
  assert.deepEqual(found, want, 'write the tip as data-title-tip (kits/title-tip.js), or name the file, its count and the reason in TITLES');
});
