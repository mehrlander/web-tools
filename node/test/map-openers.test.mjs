// docs/map-tabs.csv, `opener`: the diagram a Map tab opens with (inquiry
// diagram-kit-o08dnw, question 5). The column holds a docs/figures.csv id or
// nothing. This gate holds each named opener to two things: it is a
// registered diagram, and it comes first in its tab's markup, below only the
// tab's own controls.
//
// "First" is read from source, since the suite runs no browser. A tab's
// markup is its <section> in map.js, or, where that section only mounts a
// component, that component's file. A diagram is marked there by
// data-diagram="<id>", written out or through map.js's opener() and
// treeOpener() helpers. Before the opener's mark the markup may hold a
// toolbar, a loading line and an error line, and no list, group, item or
// other pattern, and no other diagram.
//
// A tab whose markup carries no mark for its opener is reported and passed:
// the marks on diagrams that predate this column are added separately
// (question 6, the gallery).

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';

const read = p => readFileSync(path.join(repoRoot, p), 'utf8');
const TABS = parseCsv(read('docs/map-tabs.csv'));
const FIGURES = new Set(parseCsv(read('docs/figures.csv')).map(r => r.id));
const COMPONENTS = 'lib/alpineComponents';
const src = read(COMPONENTS + '/map.js');

// Each <section> of the Map's template, to the start of the next.
const starts = [...src.matchAll(/<section\b[^>]*x-show="([^"]*)"/g)].map(m => ({ at: m.index, show: m[1] }));
const sections = starts.map((s, i) => ({ show: s.show, text: src.slice(s.at, starts[i + 1]?.at ?? src.length) }));
const sectionOf = tab => sections.find(s => new RegExp(`mapTab\\s*===\\s*'${tab}'`).test(s.show)
  || new RegExp(`\\[[^\\]]*'${tab}'[^\\]]*\\]\\.includes\\(mapTab\\)`).test(s.show));
const componentFile = name => readdirSync(path.join(repoRoot, COMPONENTS)).filter(f => f.endsWith('.js'))
  .find(f => read(COMPONENTS + '/' + f).includes(`Alpine.data('${name}'`));

const MARK = /data-diagram="([\w-]+)"|\b(?:opener|treeOpener)\('([\w-]+)'/g;
const marks = text => [...text.matchAll(MARK)].map(m => ({ id: m[1] || m[2], at: m.index }));
const CONTENT = /data-part="(?:list|item|group)"|data-pattern="(?!figure")/;

// The text that draws a tab: its section, or the component the section mounts
// when the section itself marks no diagram.
const markupOf = tab => {
  const s = sectionOf(tab);
  if (!s) return null;
  if (marks(s.text).length) return { where: 'map.js', text: s.text };
  const name = s.text.match(/x-data="(\w+)\(\)"/)?.[1];
  const file = name && componentFile(name);
  return file ? { where: file, text: read(COMPONENTS + '/' + file) } : { where: 'map.js', text: s.text };
};

const OPENERS = TABS.filter(r => r.opener);

test('map-tabs.csv has the opener column, and each opener is a registered diagram', () => {
  assert.ok('opener' in TABS[0], 'docs/map-tabs.csv has no opener column');
  assert.ok(OPENERS.length >= 10, 'openers parsed short: ' + OPENERS.length);
  for (const r of OPENERS) assert.ok(FIGURES.has(r.opener), `${r.tab}: opener ${r.opener} has no row in docs/figures.csv`);
});

test('each opener comes first in its tab\'s markup', t => {
  const unmarked = [];
  let checked = 0;
  for (const r of OPENERS) {
    const m = markupOf(r.tab);
    assert.ok(m, `${r.tab}: no <section> in map.js shows this tab`);
    const all = marks(m.text), own = all.find(x => x.id === r.opener);
    if (!own) {
      assert.equal(all.length, 0, `${r.tab}: ${m.where} marks ${all.map(x => x.id).join(', ')} and not its opener ${r.opener}`);
      unmarked.push(r.tab);
      continue;
    }
    assert.equal(all[0].id, r.opener, `${r.tab}: ${all[0].id} is drawn before the opener ${r.opener} in ${m.where}`);
    const before = m.text.slice(0, own.at).match(CONTENT);
    assert.equal(before, null, `${r.tab}: ${before?.[0]} precedes the opener ${r.opener} in ${m.where}`);
    checked++;
  }
  assert.ok(checked >= 2, 'the order check covered too few tabs: ' + checked);
  if (unmarked.length) t.diagnostic('openers not yet marked with data-diagram, order unchecked: ' + unmarked.join(', '));
});

test('a marked diagram that leads a tab is declared as its opener', () => {
  // The other direction, for the helpers only: opener() and treeOpener() say
  // "this is the tab's opener", so the registry row must agree.
  for (const s of sections) {
    for (const m of s.text.matchAll(/\b(?:opener|treeOpener)\('([\w-]+)'/g)) {
      const tabs = TABS.filter(r => r.opener === m[1]).map(r => r.tab);
      assert.ok(tabs.some(k => sectionOf(k) === s), `${m[1]} is drawn as an opener in a section whose tab does not name it in docs/map-tabs.csv`);
    }
  }
});
