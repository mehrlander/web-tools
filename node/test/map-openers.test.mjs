// docs/map-tabs.csv, `opener`: the diagram a Map tab opens with (inquiry
// diagram-kit-o08dnw, question 5). The column holds a docs/figures.csv id or
// nothing. This gate holds each named opener to two things: it is a
// registered diagram, and it comes first in its tab's markup, below only the
// tab's own controls.
//
// "First" is read from source, since the suite runs no browser. A tab's
// markup is its <section> in map.js or its part's file (map-source.mjs), or, where that section only mounts a
// component, that component's file. A diagram is marked there by
// data-diagram="<id>", written out or through map.js's opener() and
// treeOpener() helpers. Before the tag that carries the opener's mark the
// markup may hold a toolbar, a loading line, an error line and a diagram the
// reader switches to, and no list, group, item or other pattern.
//
// Source order is not render order in two cases, and the order check passes
// both with a diagnostic line: a kit draws the diagram and carries the mark
// (the file docs/figures.csv names for it), and the diagram is itself the
// list of the tab's list and cards (LISTED).

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';
import { mapSource } from './map-source.mjs';

const read = p => readFileSync(path.join(repoRoot, p), 'utf8');
const TABS = parseCsv(read('docs/map-tabs.csv'));
const FIGURE_ROWS = parseCsv(read('docs/figures.csv'));
const FIGURES = new Set(FIGURE_ROWS.map(r => r.id));
// Tabs whose opener is the list a strip of cards follows, inside the element that declares the pattern.
const LISTED = new Set(['model']);
// Diagrams written above a tab's opener that show on another tab of the same
// section, or on a choice the reader makes.
const APART = { connections: ['map-coverage-repos', 'map-subject-overlap'] };
const COMPONENTS = 'lib/alpineComponents';
const src = mapSource();

// Each <section> of the Map's template, to the start of the next or the template's end.
const starts = [...src.matchAll(/<section\b[^>]*x-show="([^"]*)"/g)].map(m => ({ at: m.index, show: m[1] }));
// A file's last section ends with its template.
const sections = starts.map((s, i) => { const end = src.indexOf('\n      `,', s.at); return { show: s.show, text: src.slice(s.at, Math.min(starts[i + 1]?.at ?? src.length, end < 0 ? src.length : end)) }; });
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
  const name = s.text.match(/x-data="(\w+)\([^"]*\)"/)?.[1];
  const file = name && componentFile(name);
  return file ? { where: file, text: read(COMPONENTS + '/' + file) } : { where: 'map.js', text: s.text };
};

const OPENERS = TABS.filter(r => r.opener);

test('map-tabs.csv has the opener column, and each opener is a registered diagram', () => {
  assert.ok('opener' in TABS[0], 'docs/map-tabs.csv has no opener column');
  assert.ok(OPENERS.length >= 10, 'openers parsed short: ' + OPENERS.length);
  for (const r of OPENERS) assert.ok(FIGURES.has(r.opener), `${r.tab}: opener ${r.opener} has no row in docs/figures.csv; docs/diagrams.md says how a diagram is registered and how a tab opens with one`);
});

test('each opener comes first in its tab\'s markup', t => {
  const unchecked = [];
  let checked = 0;
  for (const r of OPENERS) {
    const m = markupOf(r.tab);
    assert.ok(m, `${r.tab}: no <section> in map.js shows this tab`);
    const own = marks(m.text).find(x => x.id === r.opener);
    if (!own) {
      const file = FIGURE_ROWS.find(f => f.id === r.opener).file;
      assert.ok(marks(read(file)).some(x => x.id === r.opener), `${r.tab}: neither ${m.where} nor ${file} marks the opener ${r.opener} with data-diagram`);
      unchecked.push(`${r.tab} (drawn by ${file})`);
      continue;
    }
    if (LISTED.has(r.tab)) { unchecked.push(`${r.tab} (the list itself)`); continue; }
    // Up to the start of the tag that carries the mark: the diagram's own
    // element may itself be a list part, and the list of the list-detail
    // whose opening tag stands directly before it (Lifetimes).
    const before = m.text.slice(0, m.text.lastIndexOf('<', own.at))
      .replace(/<div[^>]*data-pattern="list-detail"[^>]*>\s*(?:<!--(?:(?!-->)[\s\S])*-->\s*)*$/, '').match(CONTENT);
    assert.equal(before, null, `${r.tab}: ${before?.[0]} precedes the opener ${r.opener} in ${m.where}`);
    assert.deepEqual(marks(m.text.slice(0, own.at)).map(x => x.id).filter(id => !(APART[r.tab] || []).includes(id)), [], `${r.tab}: a diagram precedes the opener ${r.opener} in ${m.where}`);
    checked++;
  }
  assert.ok(checked >= 8, 'the order check covered too few tabs: ' + checked);
  if (unchecked.length) t.diagnostic('opener marked, order not read from source: ' + unchecked.join(', '));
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
