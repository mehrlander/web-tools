// lib/alpineComponents/map.js: the Map view's tab strip, and the one sentence
// each address has for what its rows are.
//
// WHAT THIS HOLDS is a writing convention, which is an unusual thing to gate, so
// the reason has to be exact. Before 2026-08-31 eleven of the twelve views opened
// straight into cards with nothing saying what the cards were. The cards say
// what a ROW is and never what the SET is, and a reader arriving cold needs the
// second one first. So every address has one sentence that says what its rows
// ARE, and never what the reader can do with them, which is the line between a
// description and a manual. The shape assertions below are the whole of it: one
// sentence, bounded, no second person, no imperative pointing at a control.
//
// WHERE IT SHOWS changed on 2026-10-12, by the owner's decision on PR #889. It
// used to head each tab; now the tab's controls and counts lead, and the
// sentence opens the tab's About in the app drawer (2026-10-22), above its
// files and builders. The
// need it answers did not change, so it is still required of every address,
// and the reader arriving cold now meets every set at once: the Overview, the
// Map's front door, lists each address under its tab with this sentence.
//
// The sentences live in docs/map-tabs.csv, one row per address, since
// 2026-09-28. A tab still cannot be added without one, because the CSV's row set
// must equal the shell's MAP_ROUTES in both directions.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';
import { makeWindow, startAlpine, tick } from './bootstrap.mjs';
import { mountMap } from './map-fixture.mjs';
import { mapSource } from './map-source.mjs';

const src = mapSource();
const shell = readFileSync(path.join(repoRoot, 'app', 'index.html'), 'utf8');
const ROWS = parseCsv(readFileSync(path.join(repoRoot, 'docs', 'map-tabs.csv'), 'utf8'));

// The strip as the mounted component holds it, copied out of the page's realm.
const { window } = makeWindow({ html: '<!doctype html><html><body><div id="map" x-data="map()"></div></body></html>' });
const { default: Alpine } = await import('alpinejs/dist/module.esm.js');
window.Alpine = Alpine;
const { el, data } = await mountMap(window, Alpine);
const { TABS, SUBVIEWS: BY_TAB, SUBVIEW_PARENT, WITHIN, DOCS } = JSON.parse(JSON.stringify({
  TABS: data.TABS, SUBVIEWS: data.SUBVIEWS, SUBVIEW_PARENT: data.SUBVIEW_PARENT, WITHIN: data.WITHIN, DOCS: data.DOCS }));
const SUBVIEWS = Object.values(BY_TAB).flat();
const SUBVIEW_GROUPS = Object.entries(BY_TAB).map(([parent, options]) => ({ parent, options: options.map(o => [o.k, o.n]) }));
// One lede per address, named by its key: the same string the shell validates
// ?tab= against, so a failure names the address a reader would type.
const LEDES = ROWS.map(r => ({ n: r.tab, g: r.gloss, narrative: r.narrative }));
const routeKeys = name => (shell.match(new RegExp(`const ${name} = \\[([^\\]]+)\\]`))?.[1] || '')
  .split(',').map(x => x.trim().replace(/'/g, '')).filter(Boolean);
const MAP_ROUTES = [...routeKeys('MAP_TABS'), ...routeKeys('MAP_SUBVIEWS')];
// The sections the Docs view draws with this component (MAP_STRIP.DOCS), the
// Map's Docs group until 2026-12-08, and the shell's list of them.
const DOCS_SECTIONS = routeKeys('DOCS_SECTIONS');

// The grouping the owner settled on 2026-10-07 (discussion around PR #887),
// in strip order, each tab with its subviews in strip order as [address key,
// label]. Every key but `reach` predates that regroup, so a published
// ?view=map&tab=<key> link still lands on the reading it named; `reach` is the
// routes diagram, added after it. Overview leads the strip since 2026-10-12.
// Since 2026-10-13 the Map has two doors: Overview (what the hub is and holds:
// Contents and Purpose) and Reach (what it covers: the routes diagram, which
// Reach lands on and so shares its key with, then Projects, Distribution,
// Outposts and Data). Icons joined Overview on 2026-10-23, Attributes joined
// Data on 2026-10-29, and Programs moved from Harness to Overview on
// 2026-11-01.
// On 2026-12-16 Overview became the app itself (Structure, Contents, Purpose,
// Icons) and Reach became Estate (key `reach`): Routes, Repos (the grid, key
// `estate`, which took Overview › Repos), Projects and Outposts. The program
// comparison moved to the Program view on 2026-12-22.
// Checkouts and Distribution moved to Harness.
const GROUPS = [
  ['Connections', [['connections', 'Graph'], ['links', 'Links'], ['coverage', 'Coverage']]],
  ['Overview', [['structure', 'Structure'], ['overview', 'Contents'], ['aims', 'Purpose'], ['icons', 'Icons']]],
  ['Estate', [['reach', 'Routes'], ['programs', 'Programs'], ['estate', 'Repos'], ['projects', 'Projects'], ['personas', 'Personas'], ['outposts', 'Outposts']]],
  ['Research', [['research', 'Probes'], ['exploration', 'Exploration']]],
  ['Harness', [['harness', 'Automation'], ['tools', 'Tools'], ['lenovo', 'Lenovo'], ['checkouts', 'Checkouts'], ['records', 'Records'], ['set', 'Writers'], ['tests', 'Tests'], ['distribution', 'Distribution'], ['agents', 'Agents'], ['peeves', 'Peeves'], ['context', 'Context'], ['lifetimes', 'Lifetimes']]],
  ['Browser', [['model', 'Model'], ['units', 'Pages'], ['forms', 'Forms'], ['patterns', 'Patterns'], ['diagrams', 'Diagrams'], ['dimensions', 'Dimensions'], ['views', 'Views'], ['kits', 'Kits'], ['components', 'Components'], ['code', 'Code'], ['showing', 'Showing'], ['fab', 'FAB'], ['anatomy', 'Anatomy']]],
  ['Data', [['data', 'Tables'], ['relations', 'Relations'], ['attributes', 'Attributes'], ['processes', 'Processes']]],
  ['Watch', [['watch', 'Ways in'], ['concerns', 'Concerns'], ['public', 'Public'], ['names', 'Emails']]],
];

test('an address drawn inside a subview is routable and names a host on the strip', () => {
  assert.deepEqual(WITHIN.map(w => w.k), ['events', 'scheduled', 'registries']);
  for (const w of WITHIN) {
    assert.ok(MAP_ROUTES.includes(w.k), `${w.k} is a shell route`);
    assert.ok(SUBVIEWS.some(v => v.k === w.host), `${w.k} is hosted by ${w.host}, a subview on the strip`);
    assert.ok(!SUBVIEWS.some(v => v.k === w.k), `${w.k} is not also a stop on the strip`);
  }
});

test('every tab in the strip is one entry in the array that generates it', async () => {
  // 12 to 13 on 2026-09-05: the Kits tab. 13 to 14 on 2026-09-08: the Views tab.
  // 14 to 13 on 2026-09-09: the Injection tab retired with the injection hook,
  // which is the Routes pane arriving from the Activity view. It reads one
  // repo's own registry about one repo's own destinations, which is what every
  // other tab in this strip already does.
  // 13 to 11 on 2026-09-11: Growth moved inside Docs and Tests inside Harness.
  // 11 to 12 on 2026-09-27: Context left Harness to become its own tab.
  // 11 to 10: Aims became Docs/Purpose, still addressable as ?tab=aims.
  // 10 to 11: Data aggregates the declared CSV inventories.
  // 13 to 4 on 2026-10-07: every address regrouped under GROUPS above.
  // 6 to 7 on 2026-10-12: Overview, the front door, leads the strip.
  // 7 to 6 on 2026-10-13: two doors. Purpose joined Overview, and Projects
  // joined Routes, Distribution, Outposts and Data under Reach.
  // 6 to 7 on 2026-10-19: Watch, by the owner's decision in session 1fd50ebd.
  // 7 to 8 on 2026-10-23: Data, holding Reach's CSVs and Docs' Registries
  // as one Tables view, on the owner's go-ahead in session 5d9aea14.
  // 2026-11-02: Relations joins Data, drawing the declared joins between
  // registries, at the owner's request in session eaf5d33d.
  // 2026-11-08: Forms joins Browser, the estate's forms with the pages that
  // carry each, at the owner's request in session bb564bb3.
  // 2026-12-14: Code joins Browser, the browser code as families in layer
  // bands, for inquiry code-map in web-tools-private.
  // 2026-12-15: Records joins Harness beside Tools, the session-record
  // crosswalk from web-tools-private, at the owner's request.
  // 2026-12-15: Anatomy joins Browser after FAB, each floor panel tab's
  // parts, fields and bindings, for inquiry ui-anatomy-25hs9f.
  // 2026-12-16: Lenovo joins Harness beside Tools, the Background program's
  // Gemini jobs figure and where the laptop's material is kept, at the owner's
  // request.
  // 2026-12-27: Processes joins Data, holding how sessions, bills and fiscal
  // notes are processed; Harness › Session processing, its first process,
  // leaves (inquiry projection-diagrams-s0ptpj).
  // 2026-12-02: Categories joins Docs, the documentation catalog's
  // dimensions as facets, at the owner's request.
  // 2026-12-06: Inventory leaves Docs for the Docs view's Documents tab
  // (inquiry doc-release-u24wev, phase 1a), and Docs lands on Growth.
  // 2026-12-08: Figures joins Browser, every diagram and chart the app
  // draws (docs/figures.csv), for inquiry diagram-kit-o08dnw.
  // 2026-12-08: Structure leads Overview, the app as an org chart, for
  // inquiry app-structure-089kht; the tab and a bare ?view=map land on it.
  // 2026-12-14: Repos joins Overview after Structure, every estate
  // repository beside a radial map of one's folders, for inquiry
  // top-level-views in web-tools-private.
  // 2026-12-08: Docs, with Growth, Policy, Themes, Glossary, Comments and
  // Categories, leaves for the Docs view (inquiry doc-release-u24wev, phase
  // 3), held there as MAP_STRIP.DOCS; the test after this one holds that list.
  assert.equal(TABS.length, 8, 'Connections leads the Map strip');
  assert.deepEqual(TABS.map(t => t.n), GROUPS.map(([n]) => n), 'the tabs, by label, in strip order');
  assert.deepEqual(SUBVIEW_GROUPS.map(g => [TABS.find(t => t.k === g.parent)?.n, g.options]), GROUPS,
    'each tab carries exactly its subviews, in order, under their established keys');
  for (const t of TABS)
    assert.equal(t.k, SUBVIEW_GROUPS.find(g => g.parent === t.k)?.options[0][0],
      `${t.n} shares its key with the subview it lands on`);
  // The parent map restates SUBVIEWS for the lookup displayTab makes, so it
  // must say exactly what the groups say, and nothing for a landing subview.
  const parents = Object.fromEntries(SUBVIEW_GROUPS.flatMap(g => g.options.slice(1).map(([k]) => [k, g.parent])));
  // 2026-10-20: Scheduled left the strip for Automation's trigger row, beside
  // the new Events view; both keep a top-level parent.
  for (const w of WITHIN) parents[w.k] = SUBVIEW_GROUPS.find(g => g.options.some(([k]) => k === w.host)).parent;
  assert.deepEqual(SUBVIEW_PARENT, parents, 'SUBVIEW_PARENT agrees with SUBVIEWS and WITHIN');
  assert.deepEqual(routeKeys('MAP_TABS'), TABS.map(t => t.k), 'the shell lists the tabs in strip order');
  const strip = slot => [...el.querySelectorAll(`[data-map-sticky="nav"] [data-slot="${slot}"] button`)];
  const chosen = slot => strip(slot).filter(b => b.getAttribute('aria-selected') === 'true').map(b => b.textContent.trim());
  const old = data.mapTab;
  try {
    for (const [tab, options] of GROUPS.filter(([n]) => n === 'Browser' || n === 'Data')) {
      strip('frame:tabs').find(b => b.textContent.trim() === tab).click();
      await tick();
      assert.deepEqual(strip('frame:tabs').map(b => b.textContent.trim()), GROUPS.map(([n]) => n));
      assert.deepEqual(strip('frame:subtabs').map(b => b.textContent.trim()), options.map(([, n]) => n), tab);
      assert.equal(data.mapTab, options[0][0], `${tab} opens its own route`);
      strip('frame:subtabs')[1].click();
      await tick();
      assert.deepEqual([chosen('frame:tabs'), chosen('frame:subtabs')], [[tab], [options[1][1]]], 'a selected subview keeps its tab highlighted');
    }
    data.mapTab = 'aims';
    assert.equal(data.about.lede.map(p => p.t).join(''), ROWS.find(r => r.tab === 'aims').gloss, 'About carries the selected description');
  } finally { data.mapTab = old; }
});

test('both directory headers mark Estate and navigate to their siblings without starting a second Map', async () => {
  const old = window.__app, opened = [];
  window.__app = { goMap: k => opened.push(k) };
  try {
    for (const [key, label] of [['programs', 'Programs'], ['personas', 'Personas']]) {
      const host = window.document.createElement('div');
      host.setAttribute('x-data', "map({ directory: '" + key + "' })");
      window.document.body.append(host);
      await tick();
      const selected = [...host.querySelectorAll('[aria-selected=true]')].map(b => b.textContent.trim());
      assert.deepEqual(selected, ['Estate', label]);
      assert.equal(host.querySelector('section'), null);
      [...host.querySelectorAll('button')].find(b => b.textContent.trim() === 'Repos').click();
      host.remove();
    }
    assert.deepEqual(opened, ['estate', 'estate']);
  } finally { window.__app = old; }
});

// Every element under a node, those still in a template included.
const everyElement = node => [...node.querySelectorAll('*')].flatMap(e => [e, ...(e.content ? everyElement(e.content) : [])]);

// Pill rows stay on one line and scroll sideways. A filter row that wraps
// pushes the list down a line per wrap, which is what the Data tab's
// repository row did until 2026-10-12.
test('no filter row wraps', () => {
  const rows = everyElement(el).filter(e => /^frame:(filters|count-chips)$/.test(e.getAttribute('data-slot') || ''));
  assert.ok(rows.length >= 8, 'filter rows found short: ' + rows.length);
  for (const row of rows) for (const e of [row, ...everyElement(row)])
    assert.doesNotMatch(e.className, /(^|[\s:])flex-wrap\b/, 'a filter row wraps: ' + e.outerHTML.slice(0, 140));
});

// The house rule puts filters in a header dropdown, never in a chip row that
// consumes the viewport. Until 2026-10-12 a phone held the controls and every
// filter row too, about 310 of the Map pane's 583 pixels at 320 by 640, so the
// held layers are now named and nothing else may join them by accident.
test('a phone holds only the navigation and the current group heading', () => {
  const layers = new Set([...src.matchAll(/data-map-sticky="([a-z]+)"/g)].map(m => m[1]));
  assert.deepEqual([...layers].sort(), ['group', 'nav']);
  for (const e of everyElement(el).filter(e => /^frame:(toolbar|filters|count-chips)$/.test(e.getAttribute('data-slot') || '')))
    assert.doesNotMatch(e.className, /(^|\s)(max-\w+:)?sticky\b/, 'controls held on a phone: ' + e.outerHTML.slice(0, 140));
});

// The Map's Docs group moved to the Docs view on 2026-12-08 under its own
// keys: the component's list of them, the shell's and the strip agree, and
// none is still a Map address.
test('the Docs view\'s sections are the component\'s DOCS list, and no longer Map addresses', () => {
  assert.deepEqual(DOCS.map(d => [d.k, d.n]), [['skills', 'Skills'], ['growth', 'Growth'], ['policy', 'Policy'], ['themes', 'Themes'],
    ['glossary', 'Glossary'], ['comments', 'Comments'], ['classes', 'Classes']]);
  assert.deepEqual(DOCS_SECTIONS, DOCS.map(d => d.k), 'the shell names the same sections in the same order');
  for (const d of DOCS) {
    assert.ok(!MAP_ROUTES.includes(d.k), `${d.k} is not a Map route`);
    assert.ok(!SUBVIEWS.some(v => v.k === d.k) && !TABS.some(t => t.k === d.k), `${d.k} is not on the Map's strip`);
    assert.ok(!(d.k in SUBVIEW_PARENT), `${d.k} has no Map parent`);
  }
  assert.match(src, /x-show="!host" class="\$\{mapStickNav\}" data-map-sticky="nav"/, 'the strip hides where the Docs view hosts the component');
});

// One row per address the component draws: the Map's, and the sections the
// Docs view draws with it, whose sentences its About tab reads the same way.
test('docs/map-tabs.csv holds one row per Map address, and no other', () => {
  assert.ok(MAP_ROUTES.length >= 15, 'MAP_ROUTES parsed short: ' + MAP_ROUTES.length);
  const keys = ROWS.map(r => r.tab);
  assert.equal(new Set(keys).size, keys.length, 'a tab key appears twice');
  assert.deepEqual([...keys].sort(), [...MAP_ROUTES, ...DOCS_SECTIONS].sort(),
    'every address the shell accepts has a row, and every row is an address');
  for (const r of ROWS) assert.ok(r.narrative, `${r.tab}: no narrative`);
});

test('the lede comes from the CSV and links to its own row', async () => {
  assert.ok([...TABS, ...SUBVIEWS, ...WITHIN, ...DOCS].every(t => !('g' in t)),
    'a sentence is back in the array; it belongs in docs/map-tabs.csv');
  const old = data.mapTab;
  try {
    for (const r of ROWS) {
      data.mapTab = r.tab;
      const parts = data.ledeParts;
      assert.equal(parts.map(p => p.t).join(''), r.gloss, r.tab);
      assert.deepEqual([...parts.filter(p => p.to).map(p => p.t + '=' + p.to)], (r.refs || '').split(';').filter(Boolean), r.tab);
    }
    data.mapTab = 'no-row';
    assert.equal(data.ledeParts.length, 0, 'one row per address, with no parent fallback');
    // A landing, not a filter: the sentence is read among the others, so every
    // row stays and this one is scrolled to and marked.
    const opened = [];
    window.__app = { ensureBrowser: async () => {}, openFile: (...a) => opened.push(a) };
    data.mapTab = 'aims';
    await data.openLedeRow();
    assert.equal(JSON.stringify(opened), JSON.stringify([['docs/map-tabs.csv', { col: 'tab', row: 'aims' }]]));
  } finally { data.mapTab = old; delete window.__app; }
});

test('a narrative is bounded, so the manual does not regrow in a cell', () => {
  for (const t of LEDES) {
    const words = t.narrative.split(/\s+/).length;
    assert.ok(words <= 120, `${t.n}: narrative is ${words} words; cut it`);
  }
});

test('the Kits lede names its runtime and its shelf', () => {
  const kits = ROWS.find(r => r.tab === 'kits');
  assert.match(kits?.gloss || '', /browser JavaScript/i,
    'the Kits lede names the runtime that distinguishes a kit from a standalone script');
  assert.match(kits?.gloss || '', /lib\/kits\/\*\.js/,
    'the lede names the exact shelf boundary the kits registry builds');
});

// View-local searches are siblings under mapTab, so only one has layout at a
// time. That keeps the shell's first-visible data-find-input rule deterministic
// while letting each large inventory use the same `/` interaction.
test('Distribution is a searchable delivery crosswalk, not a second artifact inventory', async () => {
  const section = el.querySelector(`section[x-show="mapTab==='distribution'"]`);
  const input = section.querySelector('input[data-find-input]');
  const shown = () => [...section.querySelectorAll('[data-part="item"]')].map(row =>
    [row.querySelector('[data-part="title"]').textContent, row.querySelector('[role="img"]').getAttribute('aria-label'), row.querySelector('[data-part="links"]').getAttribute('aria-label')]);
  const search = async q => { input.value = q; input.dispatchEvent(new window.Event('input', { bubbles: true })); await tick(3); };
  const old = data.mapTab;
  try {
    data.mapTab = 'distribution';
    await tick(3);
    // Each row says what kind of thing it is and which inventory owns it.
    assert.deepEqual(shown().sort(), [['Working conventions', 'Document', 'Go to it in Docs'], ['in-flight', 'Skill', 'Go to it in Skills'], ['sunset-scan.py', 'Script', 'Go to it in Automation']]);
    await search('sunset');
    assert.deepEqual(shown().map(r => r[0]), ['sunset-scan.py']);
    section.querySelector('[data-part="links"]').click();
    assert.equal(data.mapTab, 'harness', 'the owner link opens the owning inventory');
  } finally { await search(''); data.mapTab = old; }
});

test('every tab key the view dispatches on has an entry', () => {
  // x-show="mapTab==='k'" is how each section decides to render, so the set of
  // keys in the markup is the set of tabs that exist, whatever the array claims.
  // A section drawing two addresses names both: mapTab==='a' || mapTab==='b'.
  const shown = new Set([...src.matchAll(/<section x-show="((?:mapTab==='[a-z-]+'(?: \|\| )?)+)"/g)]
    .flatMap(m => [...m[1].matchAll(/mapTab==='([a-z-]+)'/g)].map(k => k[1])));
  // The Docs view's sections are drawn by the same markup (MAP_STRIP.DOCS).
  // The shell seats these two directories under the Map strip so their
  // list and standalone page can share a single component.
  for (const t of ['programs', 'personas']) {
    assert.ok(shell.includes("map({ directory: '" + t + "' })"), t + ' has a directory header');
    shown.add(t);
  }
  const declared = new Set([...TABS.map(t => t.k), ...Object.keys(SUBVIEW_PARENT), ...DOCS.map(d => d.k)]);
  for (const [child, parent] of Object.entries(SUBVIEW_PARENT))
    assert.ok(TABS.some(t => t.k === parent), `${child} names missing top-level parent ${parent}`);
  for (const k of shown) assert.ok(declared.has(k), `section "${k}" has no top-level or subview route`);
  for (const k of declared) assert.ok(shown.has(k), `route "${k}" has no section`);
});

test('every icon is written as a Phosphor name', () => {
  // The Injection tab shipped a blank glyph for want of this. Whether the font
  // carries a name is blank-icons.test.mjs's to say, over the whole file; it
  // reads only what is written as ph-*, so this holds the shape.
  for (const t of [...TABS, ...SUBVIEWS, ...WITHIN, ...DOCS]) {
    // Phosphor has no registry glyph, so the app draws that one as a mask.
    if (t.i.includes('[mask:url(data:image/svg+xml,')) continue;
    assert.match(t.i, /^ph-[a-z0-9-]+$/, `${t.n}: ${t.i} is not a Phosphor icon name`);
  }
});

test('a lede is one sentence and stays one', () => {
  for (const t of LEDES) {
    assert.ok(t.g, `${t.n}: no lede`);
    // Sentence-final punctuation, counted outside the abbreviations and decimals
    // that would otherwise read as an end.
    const ends = (t.g.match(/[.!?](\s|$)/g) || []).length;
    assert.equal(ends, 1, `${t.n}: a lede is one sentence, found ${ends}`);
    assert.match(t.g, /[.!?]$/, `${t.n}: a lede ends in a full stop`);
    assert.match(t.g, /^[A-Z]/, `${t.n}: a lede starts a sentence`);
  }
});

// The band was 12 to 30 words until 2026-10-06, when the owner asked for
// glosses of three to ten words: on a phone the lede sits above every tab's
// content, and the detail it used to carry lives in the row's narrative.
test('a lede is bounded, because the ones that rot are the ones that grew', () => {
  for (const t of LEDES) {
    const words = t.g.split(/\s+/).length;
    assert.ok(words >= 3, `${t.n}: ${words} words is a label, not a lede`);
    assert.ok(words <= 10, `${t.n}: ${words} words; say what the rows are and stop`);
  }
});

test('a lede says what the rows are, never what the reader can do', () => {
  // The line between a lede and a manual. Second person and control-naming are
  // the two ways the second one gets in, and both are mechanical to spot.
  const forbidden = [
    [/\byou\b|\byour\b/i, 'second person'],
    [/\buse (this|it|the)\b/i, 'telling the reader to use something'],
    [/\bclick\b|\btap\b|\bdrag\b|\bselect\b/i, 'naming an interaction'],
    [/\bbelow\b|\babove\b|\bthis (tab|view|page)\b/i, 'pointing at the page it sits on'],
    [/\bhere\b/i, 'deixis; the lede should read away from its own placement'],
  ];
  for (const t of LEDES)
    for (const [re, why] of forbidden)
      assert.doesNotMatch(t.g, re, `${t.n}: ${why} — a lede states its subject`);
});

test('the ledes are distinct, so none is a template somebody filled in', () => {
  const opens = LEDES.map(t => t.g.split(/\s+/).slice(0, 3).join(' ').toLowerCase());
  assert.equal(new Set(opens).size, opens.length,
    'two ledes open with the same three words; write the second one about its own subject');
});

// A lede's links are data beside the sentence: `refs` is phrase=path pairs,
// separated by ';'. Every phrase must occur in the sentence verbatim, or the
// link silently never renders; every path must exist, or it opens nothing. A
// folder ends in '/' because it opens the tree, not a file.
test("a lede's links name phrases it contains and paths that exist", () => {
  for (const r of ROWS) {
    const pairs = (r.refs || '').split(';').filter(Boolean);
    assert.ok(pairs.length <= 3, `${r.tab}: ${pairs.length} links; a lede is a sentence, not an index`);
    let last = -1;
    for (const p of pairs) {
      const i = p.indexOf('=');
      assert.ok(i > 0, `${r.tab}: '${p}' is not phrase=path`);
      const [ph, to] = [p.slice(0, i), p.slice(i + 1)];
      const at = r.gloss.indexOf(ph);
      assert.ok(at >= 0, `${r.tab}: '${ph}' is not in the lede`);
      assert.ok(at > last, `${r.tab}: '${ph}' overlaps or precedes the link before it`);
      last = at + ph.length - 1;
      assert.ok(existsSync(path.join(repoRoot, to.replace(/\/$/, ''))), `${r.tab}: ${to} does not exist`);
    }
  }
});
