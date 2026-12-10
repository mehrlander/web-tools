// alpineComponents/map.js — the Map view inside the app (formerly Portable).
// Logic-level tests with real Alpine under jsdom (bootstrap.mjs recipe): the set
// loads from the hub manifest through a stubbed GH. (Scope and adoption moved
// onto the Repos card on 2026-08-03; their tests moved with them, to
// estate-adoption.test.mjs.) The set
// an inline scope story from a file-pointer scope. Not covered: the live
// adoption probe (token-gated; window.PortableAlign + private reads).
// The shared stub and mount are in map-fixture.mjs; the Context tab's tests
// are in map-context.test.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, tick, repoRoot, captureAlpineErrors, withBase64 } from './bootstrap.mjs';
import { mountMap } from './map-fixture.mjs';

const { window, problems } = makeWindow({
  html: `<!doctype html><html><body>
    <div id="map" x-data="map()"></div>
  </body></html>`,
});

const { default: Alpine } = await import('alpinejs/dist/module.esm.js');
captureAlpineErrors(Alpine);
window.Alpine = Alpine;

const fixture = await mountMap(window, Alpine);
const { el, data, asked, sessions, manifest, automationFiles, explainCsv, aimsJson, aimsGoalsCsv, aimsInitiativesCsv, aimsReadingCsv, surfDoc, mapTabsCsv } = fixture;

// What a tab is and reads went to the app drawer's About tab on 2026-10-22
// (fab.js, pageAbout): every address supplies it through `about`, and a tab's
// own screen leads with its controls where it has any.
test('every Map address says what it is through about, and leads with its controls', () => {
  assert.equal(el.querySelector('[data-map-sources-panel]'), null, 'the panel retired into the drawer');
  assert.equal(el.querySelector('[data-slot="frame:lede"]'), null);
  const old = data.mapTab;
  try {
    for (const view of Object.values(data.SUBVIEWS).flat()) {
      data.mapTab = view.k;
      assert.equal(data.about.title, view.n, view.k + ': the About title is the tab');
      assert.ok(Array.isArray(data.about.sources), view.k);
      const section = [...el.querySelectorAll('section')].find(e => (e.getAttribute('x-show') || '').split(' || ').includes(`mapTab==='${view.k}'`));
      const toolbar = section.querySelector(':scope > [data-slot="frame:toolbar"]');
      if (toolbar) assert.equal(section.firstElementChild, toolbar, view.k + ': controls first');
    }
  } finally { data.mapTab = old; }
});

test('Peeves declares stable page and selected-item note subjects, including merged IDs', () => {
  const old = { mapTab: data.mapTab, peevesReg: data.peevesReg, peeveSel: data.peeveSel };
  try {
    data.mapTab = 'peeves';
    data.peevesReg = [
      { id: 'P33', name: 'Reinventing the wheel', status: 'active', merged_into: '' },
      { id: 'P45', name: 'Reuse components', status: 'active', merged_into: 'P33' },
    ];
    data.peeveSel = 'P33';
    assert.equal(data.about.subject.about, 'mehrlander/web-tools:docs/map-tabs.csv#peeves');
    assert.equal(data.about.selection.label, 'P33 · Reinventing the wheel');
    assert.equal(data.about.selection.about, 'mehrlander/web-tools:skills/peeves/peeves.csv#P33');
    assert.ok(data.about.selection.aliases.includes('mehrlander/web-tools:skills/peeves/peeves.csv#P45'));
    data.mapTab = 'skills';
    assert.equal(data.about.selection, null, 'a hidden list cannot supply the selected subject');
  } finally { Object.assign(data, old); }
});

test('source provenance follows the selected collection and preserves an external census ref', () => {
  const old = { mapTab: data.mapTab, skillSet: data.skillSet, agentSet: data.agentSet,
    docRepo: data.docRepo, dataScope: data.dataScope, dataCensus: data.dataCensus };
  try {
    const paths = () => Array.from(data.mapSources, s => s.path);
    data.mapTab = 'skills'; data.skillSet = 'estate';
    assert.ok(paths().includes('state/configs.json'));
    assert.ok(!paths().includes('skills/manifest.csv'), 'estate is not the public skill manifest');
    data.skillSet = 'outside';
    assert.deepEqual(paths(), ['docs/upstream-skills.csv']);
    data.skillSet = 'yours';
    for (const p of ['skills/manifest.csv', 'docs/portable.csv', 'archive/skills/archive.csv', 'pages/pages.csv']) assert.ok(paths().includes(p), p);
    assert.ok(!paths().includes('state/configs.json'), 'Yours reads no crawl');
    data.mapTab = 'agents'; data.agentSet = 'estate';
    assert.deepEqual(paths(), ['state/configs.json']);
    data.mapTab = 'themes';
    for (const p of ['docs/themes.csv', 'data/doc-overlap/matches.csv']) assert.ok(paths().includes(p), p);
    data.mapTab = 'data'; data.dataScope = 'mehrlander/home';
    data.dataCensus = [{ repo: 'mehrlander/home', ref: 'feature/census', path: 'data/inventory.csv', files: [], state: 'ready' }];
    assert.equal(data.mapSources[0].addr, 'mehrlander/home@feature/census:data/inventory.csv');
    data.mapTab = 'views';
    assert.ok(!paths().includes('state/activity.json'), 'live GitHub reads are not attributed to an unused cache');
    assert.equal(data.mapSourceNote, '', 'the narrative in the same panel already says where the dates come from');
  } finally { Object.assign(data, old); }
});

// Themes is one list over a strip since 2026-10-22: the groups of files the
// dial makes, then the pairs similar only in wording. A pair whose matches are
// all identical text shares runs below the dial; that is a run, not a
// paraphrase, so it is not listed as similar wording.
test('Themes lists the dial\'s groups, then the pairs only similar in wording', () => {
  const old = { themeGraph: data.themeGraph, overlap: data.overlap, themeTh: data.themeTh };
  const row = (source, target, cosine, words = 30) => ({ source, target, cosine, words, target_words: words,
    start: 0, end: 10, line: 1, target_start: 0, target_end: 10, target_line: 1 });
  try {
    data.themeTh = 12;
    data.themeGraph = { shingle: 10, scanned: 5, edges: [
      { a: 'a.md', b: 'b.md', w: 20, quoted: ['one two three'] },
      { a: 'c.md', b: 'd.md', w: 5, quoted: ['four five six'] } ] };
    data.overlap = { docs: Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map(f => [f + '.md', { words: 100, shingles: 90 }])),
      rows: [row('a.md', 'b.md', 0.9), row('c.md', 'd.md', 1), row('a.md', 'e.md', 0.8), row('a.md', 'e.md', 0.79, 10)] };
    assert.deepEqual(Array.from(data.themeRows, r => r.id), ['g:a.md|b.md', 's:a.md\ne.md']);
    assert.equal(data.themeRows[0].sims.length, 1, 'a group carries the similar wording of its own pairs');
    assert.equal(data.themeRows[1].n, 1, 'a passage under 20 words is left out');
    assert.deepEqual(Array.from(data.themeItems.filter(i => i.label), i => i.label), ['g', 's'], 'a label heads each measure');
    assert.deepEqual({ ...data.themeTally }, { groups: 1, pairs: 1, review: 0 });
  } finally { Object.assign(data, old); }
});

// The mark the tab carried until the lenses went, and carries again: a repeat
// whose text states a rule and whose every copy leaves the repo (skills/, or a
// docs/portable.csv row) is the one no single reader sees drift.
test('Themes marks a repeat to review: a rule, in files that all leave the repo', () => {
  const old = { themeGraph: data.themeGraph, overlap: data.overlap, themeTh: data.themeTh, manifest: data.manifest };
  try {
    data.themeTh = 12;
    data.manifest = { items: [{ path: 'docs/SHIPPED.md' }] };
    data.themeGraph = { shingle: 10, scanned: 6, edges: [
      { a: 'docs/SHIPPED.md', b: 'skills/x/SKILL.md', w: 20, rule: true, quoted: ['you must do this'] },
      { a: 'docs/LOCAL.md', b: 'skills/y/SKILL.md', w: 18, rule: true, quoted: ['you must do that'] },
      { a: 'skills/z/SKILL.md', b: 'skills/w/SKILL.md', w: 15, rule: false, quoted: ['a description'] } ] };
    data.overlap = { docs: {}, rows: [] };
    assert.deepEqual(Array.from(data.themeRows, r => r.review), [true, false, false],
      'a rule in shipped files only; a rule with one local copy, or a shipped description, is not');
    assert.equal(data.themeTally.review, 1);
  } finally { Object.assign(data, old); }
});

// The map's marks of one colour (its SVG takes daisyUI colours as var() values).
const paint = (el, tag, colour) => [...el.querySelectorAll(tag)].filter(n => n.getAttribute('class').includes(`--color-${colour})`));

// The card reads the files: a run is shown in its file's own text with the run
// marked, and a similar passage that overlaps a run is left out, since for the
// pairs that share runs most similar matches were the run again.
test('a Themes card shows a run in its file and drops similar wording the run already shows', async () => {
  const run = 'The quick brown fox jumps over the lazy dog every single morning now.';
  const A = 'Intro line.\n\n' + run + '\n\nA different paragraph about cats and the naps they take in the afternoon sun.';
  const B = 'Other start.\n\n' + run + '\n\nSomething on felines, napping in sunlight after lunch, in other words.';
  const at = (t, x) => [t.indexOf(x), t.indexOf(x) + x.length];
  const pa = 'A different paragraph about cats and the naps they take in the afternoon sun.';
  const pb = 'Something on felines, napping in sunlight after lunch, in other words.';
  const old = { themeGraph: data.themeGraph, overlap: data.overlap, themeTh: data.themeTh, themeFile: data.themeFile };
  const m = (s1, s2, cosine) => ({ source: 'a.md', target: 'b.md', cosine, words: 30, target_words: 30, line: 3, target_line: 3,
    start: at(A, s1)[0], end: at(A, s1)[1], target_start: at(B, s2)[0], target_end: at(B, s2)[1] });
  try {
    data.themeTh = 12;
    data.themeGraph = { shingle: 10, scanned: 2, edges: [{ a: 'a.md', b: 'b.md', w: 12,
      quoted: ['the quick brown fox jumps over the lazy dog every single morning now'] }] };
    data.overlap = { docs: { 'a.md': { sha: 'aaa', words: 40, shingles: 30 }, 'b.md': { sha: 'bbb', words: 40, shingles: 30 } },
      rows: [m(run, run, 0.97), m(pa, pb, 0.8)] };
    data.themeFile = async p => ({ text: p === 'a.md' ? A : B, sha: p === 'a.md' ? 'aaa' : 'bbb' });
    const box = window.document.createElement('div');
    box.innerHTML = data.themeCard(data.themeRows[0]);
    await data.themeFill(box);
    assert.equal(box.querySelector('[data-theme-run] mark').textContent, run.replace(/\.$/, ''), 'the run, marked in the file\'s own text');
    const kept = [...box.querySelectorAll('[data-theme-match] [data-theme-cut]')].map(n => n.textContent);
    assert.deepEqual(kept, [pa, pb], 'only the paraphrase is left');
    assert.equal(box.querySelector('[data-theme-count]').textContent, '1 similar passage');
    // The map: a bar per file keyed by its number in the list, the run in the
    // accent and the kept paraphrase in grey, joined across by ribbons.
    assert.deepEqual([...box.querySelectorAll('[data-theme-card] > div:first-child > div > span:first-child')].map(n => n.textContent), ['1', '2']);
    const map = () => box.querySelector('[data-theme-map]');
    assert.equal(paint(map(), 'rect', 'primary').length, 2, 'the run, once in each file');
    assert.equal(paint(map(), 'rect', 'base-content').length, 2, 'the paraphrase, once in each file');
    assert.equal(map().querySelectorAll('polygon').length, 2, 'ribbons join each one across');
  } finally { Object.assign(data, old); }
});

// The map's view is one choice for every card: picking it on one card redraws
// each card on the page, and the dot plot puts a repeat that kept its place in
// both files on the diagonal.
test('a Themes card switches its map between ribbons, bars and a dot plot, every card at once', async () => {
  const run = 'one two three four five six seven eight nine ten eleven twelve';
  const A = run + '\n\nmore text after it in the first file', B = 'lead in words here\n\n' + run;
  const old = { themeGraph: data.themeGraph, overlap: data.overlap, themeTh: data.themeTh, themeFile: data.themeFile, themeView: data.themeView };
  const cards = [];
  try {
    data.themeTh = 12;
    data.themeView = 'ribbons';
    data.themeGraph = { shingle: 10, scanned: 2, edges: [{ a: 'a.md', b: 'b.md', w: 12, quoted: [run] }] };
    data.overlap = { docs: {}, rows: [] };
    data.themeFile = async p => ({ text: p === 'a.md' ? A : B, sha: '' });
    for (let i = 0; i < 2; i++) {
      const box = window.document.createElement('div');
      box.innerHTML = data.themeCard(data.themeRows[0]);
      window.document.body.append(box);
      await data.themeFill(box);
      cards.push(box);
    }
    const pressed = box => box.querySelector('[data-theme-view][aria-checked="true"]').dataset.themeView;
    assert.deepEqual(cards.map(pressed), ['ribbons', 'ribbons']);
    await data.themeClick({ target: cards[0].querySelector('[data-theme-view="dots"]') });
    assert.equal(data.themeView, 'dots');
    assert.deepEqual(cards.map(pressed), ['dots', 'dots'], 'the other card follows');
    const line = paint(cards[1].querySelector('[data-theme-map]'), 'line', 'primary')[0];
    assert.ok(line, 'the run is a stroke in the pair\'s square');
    assert.equal(+line.getAttribute('x1'), 0, 'it opens the first file');
    assert.ok(+line.getAttribute('y1') > 0, 'and sits lower in the second');
    await data.themeClick({ target: cards[1].querySelector('[data-theme-view="bars"]') });
    assert.equal(cards[0].querySelectorAll('[data-theme-map] polygon').length, 0, 'bars draw no ribbons');
    assert.equal(paint(cards[0].querySelector('[data-theme-map]'), 'rect', 'primary').length, 2);
  } finally { cards.forEach(c => c.remove()); Object.assign(data, old); }
});

test('opening a source keeps its repository and ref in the in-app reader', async () => {
  const open = data.openFileDeck;
  const calls = [];
  data.openFileDeck = (...args) => calls.push(args);
  try {
    await data.openMapSource({ path: 'data/census.csv', repo: 'mehrlander/home', ref: 'feature/census',
      addr: 'mehrlander/home@feature/census:data/census.csv', role: 'CSV census' });
    assert.equal(calls[0][0][0].path, 'mehrlander/home@feature/census:data/census.csv');
    assert.equal(calls[0][2].label().subtitle, 'mehrlander/home · feature/census');
  } finally { data.openFileDeck = open; }
});

test('mounts and loads the public set with no startup warnings; adoption stays gated', () => {
  assert.deepEqual(problems, []);
  assert.ok(data.description.length > 0);
  assert.equal(data.authed, false, 'no token means the per-repo half is gated off');
  assert.ok(data.manifest && data.manifest.items.length === 3);
});

// The Markdown copy is a second rendering of docs/aims.json, so it is built
// from the manifest rather than scraped off the page. Asserted whole: a
// per-line check would pass on a rendering that lost the goal numbering.
test('Overview/Purpose renders its existing Aims data and ordered reading as Markdown', () => {
  data.aims = { mission: 'M.', goals: [
    { key: 'a', name: 'One', gloss: 'First.' },
    { key: 'b', name: 'Two', gloss: 'Second.' },
  ], reading: [
    { path: 'README.md', gloss: 'Repository front door.' },
    { path: 'CLAUDE.md', gloss: 'Agent contract.' },
    { path: 'docs/README.md', gloss: 'Documentation index.' },
    { path: 'docs/X.md', gloss: 'Hub doc.' },
    { repo: 'example/notes', path: 'created/Y.md', private: true, gloss: 'Elsewhere.' },
  ] };
  assert.equal(data.aimsMd(),
    '# Purpose\n\n## Mission\n\nM.\n\n## Goals\n\n1. **One.** First.\n2. **Two.** Second.\n'
    + '\n## Reading\n\n'
    + '- [README.md](' + data.hubUrl('README.md') + ') Repository front door.\n'
    + '- [CLAUDE.md](' + data.hubUrl('CLAUDE.md') + ') Agent contract.\n'
    + '- [docs/README.md](' + data.hubUrl('docs/README.md') + ') Documentation index.\n'
    + '- [docs/X.md](' + data.hubUrl('docs/X.md') + ') Hub doc.\n'
    + '- [example/notes created/Y.md](https://github.com/example/notes/blob/main/created/Y.md)'
    + ' (private) Elsewhere.\n');
  data.aims = null;
  assert.equal(data.aimsMd(), '', 'nothing loaded copies nothing rather than a heading');
});

test('Distribution groups by delivery mode while every row keeps its artifact type and owner', () => {
  const secs = data.setSections;
  // [...] rebuilds the realm-crossed array on this side for deepEqual. The
  // fixture has one row in three delivery modes; kind is deliberately
  // orthogonal and therefore must not be the section heading.
  assert.deepEqual([...secs.map(s => s.key)], ['plugin', 'live', 'on-demand']);
  for (const sec of secs)
    assert.ok(sec.items.every(it => it.use === sec.key), sec.key + ': a delivery group mixed modes');
  assert.equal(secs[0].items[0].title, 'in-flight');
  assert.equal(data.kindLabel(manifest.items[0]), 'Skill');
  assert.equal(data.kindLabel(manifest.items[1]), 'Document');
  assert.equal(data.kindLabel(manifest.items[2]), 'Standalone tool');
  assert.equal(data.setOwner(manifest.items[0]).tab, 'skills');
  assert.equal(data.setOwner(manifest.items[1]).tab, 'docs');
  assert.equal(data.setOwner(manifest.items[2]).tab, 'harness');
});

test('plugin-internal scripts cross-reference their parent skill, not Automation', async () => {
  const supportFiles = [
    ['skills/user-calls/user-call.py', 'user-calls'],
    ['skills/in-flight/in-flight.py', 'in-flight'],
  ];
  const realSetTab = data.setTab;
  let openedTab = '';
  data.setTab = tab => { openedTab = tab; };

  try {
    for (const [path, skill] of supportFiles) {
      const item = { kind: 'script', path, title: path.split('/').at(-1) };
      const owner = data.setOwner(item);
      assert.equal(owner.tab, 'skills', path);
      assert.equal(owner.set, 'yours', path);
      assert.equal(owner.query, skill, path);

      await data.openSetOwner(item);
      assert.equal(openedTab, 'skills', path);
      assert.equal(data.skillSet, 'yours', path);
      assert.equal(data.skillQ, skill, path);
    }
  } finally {
    data.setTab = realSetTab;
    data.skillSet = 'all';
    data.skillQ = '';
  }

  // A repository script remains Automation-owned; only helpers nested inside
  // .claude/skills inherit a parent skill.
  assert.equal(data.setOwner(manifest.items[2]).tab, 'harness');
});

test('a named skill or agent is marked and its tab cleared to show it, the other cards kept', async () => {
  const keep = { mapTab: data.mapTab, shell: window.__app, agentsReg: data.agentsReg, estateAgents: data.estateAgents, skillsReg: data.skillsReg };
  try {
    window.__app = Alpine.reactive({ mapCtx: { skill: 'in-flight', agent: '' } });
    await data.loadSkillsReg();
    data.skillQ = 'zzz'; data.skillSet = 'outside';
    data.mapTab = 'skills';
    data.revealMapItem('skills');
    assert.equal(data.skillPickKey, 'yours:in-flight');
    assert.deepEqual([data.skillQ, data.skillSet], ['', 'all'], 'the filters that hid the card are cleared');
    await tick();
    // The strip's list row is the mark: the kit's aria-selected, and the
    // card beside it follows the same selection (skillSel).
    assert.equal(data.skillSel, 'yours:in-flight');
    const card = el.querySelector('[data-map-item="yours:in-flight"]');
    assert.equal(card?.getAttribute('aria-selected'), 'true');
    assert.ok(el.querySelectorAll('[data-map-item^="yours:"]').length > 1, 'the other skills stay in view');
    // A second pass on the same name leaves the reader's own filter alone.
    data.skillQ = 'doc';
    data.revealMapItem('skills');
    assert.equal(data.skillQ, 'doc');
    data.skillQ = '';
    window.__app.mapCtx.skill = 'me/tools:salt-lick';
    assert.equal(data.skillPickKey, 'estate:me/tools:salt-lick', 'owner/repo:name names an estate skill');
    window.__app.mapCtx.skill = 'no-such-skill';
    assert.equal(data.skillPickKey, '', 'a name nothing holds marks nothing');

    data.agentsReg = window.Csv.rows(readFileSync(path.join(repoRoot, 'docs/agents.csv'), 'utf8'));
    data.estateAgents = [{ repo: 'me/tools', short: 'tools', agents: [{ name: 'salt-reader', repo: 'me/tools' }] }];
    for (const [want, at] of [['closer', { set: 'panel', key: 'portable:closer' }],
                              ['portable:peeves-critic', { set: 'critic', key: 'portable:peeves-critic' }],
                              ['reduction-panel:judge', { set: 'inline', key: 'reduction-panel:judge' }],
                              ['me/tools:salt-reader', { set: 'estate', key: 'estate:me/tools:salt-reader' }],
                              ['nobody', null]]) {
      window.__app.mapCtx.agent = want;
      assert.deepEqual(data.agentPickAt ? { ...data.agentPickAt } : null, at, want);
    }
    window.__app.mapCtx.agent = 'closer';
    data.agentSet = 'critic'; data.agentQ = 'zzz';
    data.mapTab = 'agents';
    data.revealMapItem('agents');
    assert.deepEqual([data.agentSet, data.agentQ], ['panel', '']);
    await tick();
    assert.equal(data.agentSel, 'portable:closer');
    assert.equal(el.querySelector('[data-map-item="portable:closer"]')?.getAttribute('aria-selected'), 'true');
  } finally {
    window.__app = keep.shell;
    Object.assign(data, { mapTab: keep.mapTab, agentsReg: keep.agentsReg, estateAgents: keep.estateAgents, skillsReg: keep.skillsReg,
                          skillQ: '', skillSet: 'all', agentQ: '', agentSet: 'critic' });
  }
});

test('Distribution search spans the row name, path, command, and inherited role', () => {
  const all = data.setSections.flatMap(s => [...s.items]);
  assert.equal(all.length, manifest.items.length);

  for (const [q, expected] of [
    ['portable:in-flight', 'in-flight'],       // command
    ['CONVENTIONS.md', 'Working conventions'], // path
    ['sunset markers', 'sunset-scan.py'],       // inherited harness role
  ]) {
    data.setQ = q;
    const hits = data.setSections.flatMap(s => [...s.items]);
    assert.deepEqual([...hits.map(i => i.title)], [expected], q);
  }
  data.setQ = '';
});



test('the hub doc link resolves to a GitHub blob', () => {
  assert.equal(data.hubUrl('docs/MARKETPLACE.md'),
    'https://github.com/mehrlander/web-tools/blob/main/docs/MARKETPLACE.md');
});

test('Showing loads on demand, not at mount', async () => {
  assert.equal(data.routes, null, 'the manifest is not fetched until the tab is opened');
  await data.loadRoutes();
  assert.equal(data.routesErr, '');
  assert.ok(data.routes.routes.length > 0);
  assert.ok(data.routes.modes.length > 1);
  const before = data.routes;
  await data.loadRoutes();
  assert.equal(data.routes, before, 'a second open reuses the loaded manifest');
});

// The kinds table is the fourth file the Showing tab assembles, and the one
// whose cells are mostly blank: `aim` is carried by one kind of eleven and `kit`
// by three. Every x-show in the template tests the string, so this checks that
// the sparse rows survive the parse rather than that the tab has content.
// The links: one row per marked mechanism and a fallback line for the unmarked,
// each row's three marks read from its opens column and labelled by the
// vocabulary. Then the FAB's tiles, one per signal: a drawn mark read and
// painted as a mask, a badge drawn on a plain FAB, a tint in its own colour.
test('Showing is one list of every record, grouped by file, and the FAB tab is its signals by part', async () => {
  await data.loadPropsReg();
  const all = data.routes.showing.mechanisms;
  assert.deepEqual(Array.from(data.showGroups, g => g.key), ['links', 'grammar', 'modes', 'routes', 'paste', 'kinds']);
  assert.equal(data.showGroups[0].rows.length, all.length, 'every mechanism is a row');
  assert.equal(new Set(data.showRows.map(r => r.id)).size, data.showRows.length, 'a row id names one record');
  assert.deepEqual(Array.from(data.showOpens, o => o.label), ['Unmerged work', 'No token needed'], 'the marks are labelled from the vocabulary');
  const hosted = all.find(m => m.key === 'hosted');
  assert.ok(!data.opensHas(hosted, 'branch') && data.opensHas(hosted, 'tokenless'), 'a cell lists the marks a row has');
  // The FAB tab: the live signals by part, then the ones not built yet.
  assert.deepEqual(Array.from(data.fabGroups, g => g.label), ['Colour', 'Glyph', 'Badge', 'Planned']);
  assert.ok(data.fabGroups.at(-1).rows.every(r => r.s.status !== 'live'), 'only unbuilt signals are planned');
  assert.equal(data.fabRows.length, data.routes.fab.length, 'every signal is a row');
  const drawn = data.routes.fab.find(r => r.icon.endsWith('.svg'));
  await new Promise(r => setTimeout(r, 0));
  assert.ok(data.fabGlyph(drawn).mask.startsWith('data:image/svg+xml'), 'a drawn mark is read and painted as a mask');
  assert.match(data.fabPictureHtml(drawn), /--mark:url\(/, 'and the row draws it');
  const key = data.routes.fab.find(r => r.key === 'badge-no-token');
  assert.equal(data.fabGlyph(key).ph, 'ph-sidebar-simple opacity-40', 'a badge sits on a FAB showing nothing else');
  assert.match(data.fabBadge(key), /bg-error/);
  const off = data.routes.fab.find(r => r.key === 'tint-off-branch');
  assert.match(data.fabTone(off).disc, /bg-warning/, 'a tint is drawn in its own colour');
});

test('a row\'s card holds what the row cannot, and links the row\'s own line', () => {
  const toss = data.showCard('link:toss');
  assert.match(toss, /toss-render\.html/, 'a link\'s address is on its card');
  assert.match(toss, /data-show-copy=/, 'with a control to copy it');
  assert.match(toss, /iPhone/, 'the full account is on the card');
  assert.match(toss, /A document or data file[\s\S]*The renderer itself/, 'the cases a toss handles are listed by their vocabulary labels');
  const src = data.showSrc('docs/showing-mechanisms.csv', 'toss');
  assert.match(src.passage, /^```csv\nkey,glyph,label/, 'the source is the row under its header');
  assert.match(src.passage, /\ntoss,/);
  assert.match(data.fabCard('badge-no-token'), /Appears when[\s\S]*Tapping it/);
  const md = data.showCard('kind:markdown');
  assert.match(md, /Links that show it[\s\S]*Toss/, 'a kind names the links that show it by their labels');
  assert.match(md, /md-doc\.js/, 'and links its kit');
  const field = data.routes.paste.find(p => !p.path);
  assert.ok(data.showCard('paste:' + field.surface).includes('routes-paste.csv'), 'a row with no file links its source alone');
  for (const r of data.showRows) assert.ok(data.showCard(r.id), r.id + ' has a card');
});

test('Showing carries the kinds, and the sparse cells survive the parse', () => {
  const kinds = data.routes.kinds;
  assert.ok(kinds.length > 8, 'the kinds table did not load');
  const md = kinds.find(k => k.kind === 'markdown');
  assert.equal(md.aim, 'section');
  assert.equal(md.aim_label, 'Markdown section');
  assert.equal(md.kit, 'lib/kits/md-doc.js');
  // The join columns, which are what put this table on this tab rather than a
  // tab of its own. routes-manifest.test.mjs checks they RESOLVE; this checks
  // the app is handed them at all.
  assert.ok(md.shown_by.split(';').filter(Boolean).length > 0);
  // Source code is the second kind, and it is the one that shows the aim column
  // is optional rather than unfilled: it declares (so it has a kit) and offers
  // no gesture of its own, since a line range is what a text selection already
  // spans. `delimited` is the other shape, a kind nothing declares yet.
  const code = kinds.find(k => k.kind === 'code');
  assert.equal(code.kit, 'lib/kits/code-doc.js');
  assert.equal(code.aim, '', 'a kind with no added aim carries an empty cell, not a missing one');
  assert.equal(kinds.find(k => k.kind === 'delimited').kit, '',
    'a kind nothing declares yet carries a blank, which the card renders as absence');
});

test('with no ?use=, both manifests are read at main', () => {
  // The deployed case. The branch-preview case is map-view-use-ref.test.mjs,
  // which needs its own window because the ref comes from location.search.
  assert.ok(asked.length >= 2);
  for (const a of asked) assert.equal(a.ref, 'main', a.path);
});

test('the conversation icon family reads its glyphs from CONVERSATION.md, on demand', async () => {
  assert.equal(data.convRules, null, 'the doc is not fetched until the Icons tab asks');
  await data.loadConvRules();
  assert.equal(data.CONV_DOC, 'docs/CONVERSATION.md');
  const bullets = [...surfDoc.slice(surfDoc.indexOf('\n## ')).matchAll(/^\* \*\*(.+?)\*\*/gm)].map(m => m[1]);
  assert.deepEqual([...data.convRules.map(p => p.lead)], bullets, 'one rule per bullet, in the doc\'s order');
  const rule = (t) => data.convRules.find(p => p.title === t);
  assert.equal(rule('Open the branch').glyph, '🌿', 'the glyph that ends a lead-in is drawn apart');
  assert.equal(rule('Closing state').glyph, '', 'a lead-in with no glyph has none');
  // Read from the doc, not counted: the family is one member per glyph that
  // ends a lead-in, so a glyph the doc drops (🧭, 2026-11) leaves it too.
  const fam = data.ICON_READERS.conversation.call(data);
  const glyphs = bullets.map(b => (b.match(/\s([^\x00-\x7F]+)\.?$/) || [])[1]).filter(Boolean);
  assert.ok(glyphs.length > 0, 'the doc gives some lead-ins a glyph');
  assert.deepEqual([...fam.map(m => m.icon)], glyphs, 'one member per glyph that ends a lead-in, in the doc\'s order');
  assert.ok(fam.every(m => m.from.path === 'docs/CONVERSATION.md'), 'each member is a glyph from the doc');
});

test('Docs loads on demand and carries the registry', async () => {
  assert.equal(data.docsReg, null, 'the registry is not fetched until the tab is opened');
  await data.loadDocsReg();
  assert.equal(data.docsErr, '');
  assert.ok(data.docsReg.documents.length > 30);
});

// The kit shelf: every column derived, so the tab's whole job is to filter
// and to make the warning states countable. The demo link is an APP VIEW of
// this app, which is what puts the FAB's layer strip and takes over the demo.
test('Kits loads on demand, filters on its derived columns, and opens a demo as an app view', async () => {
  assert.equal(data.kitsReg, null, 'the registry is not fetched until the tab is opened');
  await data.loadKitsReg();
  assert.equal(data.kitsErr, '');
  const kits = data.kitsReg.kits;
  assert.ok(kits.length > 50, 'the shelf has more than fifty kits');
  assert.ok(kits.every(k => k.name && k.path.startsWith('lib/kits/')), 'every row is a kit on the shelf');
  const peek = kits.find(k => k.name === 'peek');
  assert.ok(peek && peek.namespace === 'Peek', 'the namespace is read off the file');
  assert.match(peek.gloss, /under the pointer/, 'the gloss is the header sentence');
  assert.equal(data.KITS_MANIFEST, 'docs/kits.csv');
  // The strip: a filter narrows the rows to the kits it counts, and clearing
  // it restores them, so the count on the pill and the rows under it agree.
  const demo = data.kitFilterCounts.find(r => r.key === 'demo');
  assert.ok(demo && demo.n > 0, 'some kit has a demo');
  data.kitFilter = 'demo';
  assert.equal(data.kitRows.length, demo.n, 'the filtered rows are exactly the counted ones');
  assert.ok(data.kitRows.every(k => k.demo));
  data.kitFilter = '';
  assert.equal(data.kitRows.length, kits.length);
  // The demo opens through this app's own app-view route, not as a bare page.
  const withDemo = kits.find(k => k.demo);
  const href = data.kitDemoHref(withDemo);
  assert.match(href, /^\?view=app&/, 'an app view of this app');
  assert.ok(href.includes('appPath=lib%2Fkits%2Fdemos%2F' + withDemo.name + '.html'), href);
  assert.equal(data.kitTotals.kits, kits.length);
});

test('the Docs folder rail rolls up, nests, and prunes by reach without changing shape', () => {
  const folders = data.docFolders;
  assert.equal(folders[0].dir, 'docs', 'the root folder leads the rail');
  assert.ok(folders.length > 3, 'subfolders get their own rows');
  for (const f of folders) assert.equal(f.depth, f.dir.split('/').length - 1, f.dir);
  assert.equal(folders[0].n, data.docsReg.documents.length, 'the root rolls up the whole registry');
  assert.equal(folders[0].words, data.docWordTotal, 'and the whole mass');

  assert.equal(data.docDir, 'docs', 'the root folder opens selected');
  assert.ok(data.docDirFiles.length > 0, 'the selected folder lists files');
  assert.ok(data.docDirFiles.every(d => d.path.slice('docs/'.length).indexOf('/') === -1),
    'direct files only; subfolder contents stay behind their rail rows');
  assert.ok(data.docDirGloss.length > 0, 'the folder gloss reads from its README row');

  data.docReach = 'orphan';
  const filtered = data.docFolders;
  assert.equal(filtered.length, folders.length, 'a filter moves counts, not the tree shape');
  assert.ok(filtered[0].n < folders[0].n, 'the rollup honors the filter');
  assert.ok(data.docDirFiles.every(d => d.reach === 'orphan'), 'the file list honors it too');
  data.docReach = '';

  assert.equal(data.folderGh('docs/envelopes'),
    'https://github.com/mehrlander/web-tools/tree/main/docs/envelopes',
    'a folder links to its GitHub tree at the read ref');
});

test('Docs search starts corpus-wide, matches subject text, and can then be folder-scoped', () => {
  data.docQ = 'chat-handoff';
  data.docSearchDir = '';
  const corpusHits = data.docDirFiles;
  assert.ok(corpusHits.length > 0, 'a subject-only phrase finds at least one document');
  assert.ok(corpusHits.length < data.docsReg.documents.length, 'the query narrows the corpus');
  assert.ok(corpusHits.every(d => (d.path + ' ' + d.subject).toLowerCase().includes('chat-handoff')));

  const folder = corpusHits[0].path.slice(0, corpusHits[0].path.lastIndexOf('/'));
  data.docSearchDir = folder;
  assert.ok(data.docDirFiles.every(d => d.path.startsWith(folder + '/')),
    'the folder scope applies only after the reader chooses it');
  data.docQ = '';
  data.docSearchDir = '';
});

test('a row title opens the doc deck: full folder, tapped row first, rendered by kind, cached', async () => {
  // marked stubbed so the markdown path is deterministic and offline; the
  // component only lazily loads the CDN copy when window.marked is absent.
  window.marked = { parse: (t) => '<h1>md</h1><!-- ' + t.length + ' chars -->' };

  // MOUNTED, not returned: the section controls kits/md-doc.js hangs on each
  // heading are listeners on real nodes, so the renderer fills a box it is
  // handed rather than handing back a string somebody would innerHTML.
  const into = () => window.document.createElement('div');
  const fetchesBefore = asked.length;
  const mdBox = into();
  await data.docDeckRead(mdBox, 'docs/CONVENTIONS.md');
  assert.match(mdBox.innerHTML, /prose/, 'markdown renders as prose');
  // A CSV renders as a TABLE since 2026-09-04, not as the <pre> this used to
  // assert: docs/ holds a dozen registries and the deck showed every one of
  // them as wrapped raw text. It reaches prose by conversion, so the marked
  // stub above is what proves the markdown path ran.
  const csvBox = into();
  await data.docDeckRead(csvBox, 'docs/docs.csv');
  assert.match(csvBox.innerHTML, /prose/, 'a CSV doc renders as a table, not raw source');
  const fetchesAfter = asked.length;
  await data.docDeckRead(into(), 'docs/CONVENTIONS.md');
  assert.equal(asked.length, fetchesAfter, 're-reading hits the cache, not the network');
  assert.ok(fetchesAfter > fetchesBefore, 'first reads did fetch');

  // The address a copied section carries: assembled by the deck, since it is
  // the only place that knows the repo, the ref, the path and the blob URL at
  // once. mdDoc adds the line span to it.
  const addr = data.docDeckAddr('docs/CONVENTIONS.md');
  assert.equal(addr.repo, 'mehrlander/web-tools');
  assert.equal(addr.ref, 'main');
  assert.equal(addr.path, 'docs/CONVENTIONS.md');
  assert.equal(addr.url, data.hubUrl('docs/CONVENTIONS.md'));

  const opened = [];
  window.swipeDeck = { open(o){
    opened.push(o);
    return { close(){}, setTitle(){}, setSubtitle(){}, setLink(){},
             deck: { active: () => 2 }, el: {} };
  } };
  const files = data.docDirFiles;
  await data.openDocDeck(files[2]);
  const o = opened[0];
  assert.equal(o.count, files.length, 'the deck pages the whole selected folder');
  assert.equal(o.start, 2, 'and opens on the tapped row');

  // THE NAME IS SAID ONCE. The header used to carry the folder as its title and
  // the whole path as its subtitle, and the slide then printed the path a third
  // time; the file-name/folder split is the one kits/file-deck.js had already
  // settled for the changeset deck.
  const name = files[2].path.slice(files[2].path.lastIndexOf('/') + 1);
  assert.equal(o.title, name, 'the title is the file, not the folder');
  assert.equal(o.subtitle, 'docs', 'and the folder rides the crumb');
  assert.equal(o.link.href, data.hubUrl(files[2].path),
    'GitHub is a header link now, not a mark inside the reading surface');
  assert.ok(o.actions.some(a => typeof a.onClick === 'function'),
    'and the reference menu is a header action');
  assert.ok(o.actions.some(a => a.title === 'View raw Markdown'),
    'a rendered Markdown slide offers its source as a first-class reading mode');

  // The contents labeler: one call per row, and the gloss is the registry's own
  // subject rather than a second copy of the path.
  assert.equal(typeof o.index, 'function', 'the deck can list itself');
  const row = o.index(2);
  assert.equal(row.title, name);
  assert.equal(row.subtitle, files[2].subject, 'a row says what the doc is about');

  const slide = window.document.createElement('div');
  o.render(2, slide);
  await tick(3);
  assert.ok(!slide.textContent.includes(files[2].path),
    'the slide does not repeat the path the header already carries');
  assert.ok(/prose|<pre/.test(slide.querySelector('[data-deck-content]').innerHTML),
    'and carries the rendered document');
  delete window.marked;
  delete window.swipeDeck;
});

test('the deck reading action toggles exact source bytes and rendered Markdown in place', async () => {
  const path = 'docs/CONVENTIONS.md';
  const slide = window.document.createElement('div');
  slide.innerHTML = '<div data-deck-content></div>';
  const actionSets = [];
  const prior = {
    deck: data._deck, key: data._deckKey, files: data._deckFiles,
    reading: data._deckReading, ready: data._slideReady,
    marked: window.marked,
  };
  data._deckFiles = [{ path }];
  data._deckKey = 'reading-mode-test';
  data._deckReading = null;
  data._slideReady = null;
  data._deck = {
    deck: { active: () => 0, track: { children: [slide] } },
    setActions: actions => actionSets.push(actions),
  };
  window.marked = { parse: () => '<h1>Rendered</h1>' };

  const raw = data.deckActions(path).find(a => a.title === 'View raw Markdown');
  assert.ok(raw, 'rendered is the initial reading and offers raw Markdown');
  await raw.onClick();
  const box = slide.querySelector('[data-deck-content]');
  assert.equal(data.deckReading(path), 'source');
  assert.equal(box.querySelector('[data-deck-source]').textContent, await data.docDeckText(path),
    'source mode is the fetched file itself, before frontmatter fencing or conversion');
  assert.equal(actionSets.at(-1)[0].title, 'View rendered Markdown',
    'the same header action now names the way back');

  await actionSets.at(-1)[0].onClick();
  assert.equal(data.deckReading(path), 'rendered');
  assert.equal(box.querySelector('[data-deck-source]'), null);
  assert.ok(box.querySelector('.prose'), 'the reading surface returns to rendered Markdown');
  assert.equal(actionSets.at(-1)[0].title, 'View raw Markdown');

  data._deck = prior.deck;
  data._deckKey = prior.key;
  data._deckFiles = prior.files;
  data._deckReading = prior.reading;
  data._slideReady = prior.ready;
  if (prior.marked === undefined) delete window.marked;
  else window.marked = prior.marked;
});

test('rendered deck documents hand repository links to deck navigation', async () => {
  const priorMdDoc = window.mdDoc;
  const priorMarked = window.marked;
  const priorReading = data._deckReading;
  const wired = [];
  window.marked = { parse: () => '<p>Rendered</p>' };
  window.mdDoc = {
    // reading-column-ok: a stand-in for mdDoc's output, not page markup
    render(host){ host.innerHTML = '<div class="prose"><p>Rendered</p></div>'; },
    linkRepoFiles(host, options){ wired.push({ host, options }); return { authored: 0, inferred: 0 }; },
  };
  data._deckReading = null;

  const host = window.document.createElement('div');
  await data.docDeckRead(host, 'docs/CONVENTIONS.md');
  assert.equal(wired.length, 1);
  assert.equal(wired[0].options.path, 'docs/CONVENTIONS.md');
  assert.ok(wired[0].options.paths.has('docs/CONVERSATION.md'),
    'the known-path set includes repository documents outside the current deck');
  assert.equal(wired[0].options.href('docs/CONVERSATION.md', '#branch'),
    data.hubUrl('docs/CONVERSATION.md') + '#branch');

  const opened = [];
  const priorOpen = data.openDeckLink;
  data.openDeckLink = target => opened.push(target);
  const target = { path: 'docs/CONVERSATION.md', hash: '#branch', source: 'authored' };
  wired[0].options.open(target);
  assert.deepEqual(opened, [target], 'the renderer resolves; the deck owns navigation');
  data.openDeckLink = priorOpen;

  data._deckReading = priorReading;
  if (priorMdDoc === undefined) delete window.mdDoc;
  else window.mdDoc = priorMdDoc;
  if (priorMarked === undefined) delete window.marked;
  else window.marked = priorMarked;
});

test('a delayed rendered pass cannot overwrite a newer source pass', async () => {
  const path = 'docs/race.md';
  const host = window.document.createElement('div');
  const prior = {
    text: data.docDeckText, paths: data.deckRepoPaths, reading: data._deckReading,
    mdDoc: window.mdDoc, marked: window.marked,
  };
  let releaseRendered;
  let renderedStarted;
  const blocked = new Promise(resolve => { releaseRendered = resolve; });
  const started = new Promise(resolve => { renderedStarted = resolve; });
  data.docDeckText = async () => '# exact source\n';
  data.deckRepoPaths = async () => {
    renderedStarted();
    await blocked;
    return new Set([path]);
  };
  window.marked = { parse: () => '<p data-old-render>old rendered pass</p>' };
  window.mdDoc = {
    // reading-column-ok: a stand-in for mdDoc's output, not page markup
    render(box){ box.innerHTML = '<div class="prose"><p data-old-render>old rendered pass</p></div>'; },
    linkRepoFiles(){ return { authored: 0, inferred: 0 }; },
  };
  data._deckReading = { [path]: 'rendered' };

  const delayed = data.docDeckRead(host, path);
  await started;
  data._deckReading = { [path]: 'source' };
  await data.docDeckRead(host, path);
  assert.equal(host.querySelector('[data-deck-source]').textContent, '# exact source\n',
    'the newer source request commits while rendered work is still pending');

  releaseRendered();
  await delayed;
  assert.equal(host.querySelector('[data-deck-source]').textContent, '# exact source\n');
  assert.equal(host.querySelector('[data-old-render]'), null,
    'the late rendered result is discarded rather than replacing the newer source');

  data.docDeckText = prior.text;
  data.deckRepoPaths = prior.paths;
  data._deckReading = prior.reading;
  if (prior.mdDoc === undefined) delete window.mdDoc;
  else window.mdDoc = prior.mdDoc;
  if (prior.marked === undefined) delete window.marked;
  else window.marked = prior.marked;
});

test('hash landing ignores stale readiness from an older deck generation', async () => {
  const path = 'docs/reopened.md';
  const prior = { ready: data._slideReady, token: data._deckToken, markLead: data.markLead };
  const stale = window.document.createElement('div');
  stale.innerHTML = '<h2 id="target" data-generation="stale">Stale</h2>';
  const fresh = window.document.createElement('div');
  fresh.innerHTML = '<h2 id="target" data-generation="fresh">Fresh</h2>';
  const landed = [];
  data._deckToken = 202;
  data._slideReady = new Map([[path, { token: 101, promise: Promise.resolve(stale) }]]);
  data.markLead = target => landed.push(target.dataset.generation);

  const landing = data.landDeckHash(path, '#target');
  data._slideReady.set(path, { token: 202, promise: Promise.resolve(fresh) });
  await landing;
  assert.deepEqual(landed, ['fresh'],
    'a reopened child lands in its current box, never the detached box cached by the old token');

  data._slideReady = prior.ready;
  data._deckToken = prior.token;
  data.markLead = prior.markLead;
});

test('repository links page within the current deck and drill for a child with Back', async () => {
  const prior = { deck: data._deck, key: data._deckKey, files: data._deckFiles,
                  token: data._deckToken, serial: data._deckSerial,
                  swipeDeck: window.swipeDeck };
  const moves = { build: [], go: [], close: 0 };
  const parentFiles = [{ path: 'docs/one.md' }, { path: 'docs/two.md' }];
  const parent = {
    close(){ moves.close++; },
    deck: {
      active: () => 0,
      build: i => moves.build.push(i),
      go: i => moves.go.push(i),
    },
  };
  data._deck = parent;
  data._deckKey = 'docs:docs';
  data._deckFiles = parentFiles;
  const parentHandle = data._deck;
  const parentPager = data._deckFiles;

  await data.openDeckLink({ path: 'docs/two.md' });
  assert.deepEqual(moves.build, [1], 'the target slide is made ready before navigation');
  assert.deepEqual(moves.go, [1], 'a target already in the deck stays in that pager');

  let drilled = null;
  const child = { deck: { active: () => 0 }, setActions(){} };
  window.swipeDeck = {
    drill(parentDeck, options){ drilled = { parentDeck, options }; return child; },
    open(){ assert.fail('a linked file with a parent must drill, not open a new root deck'); },
  };
  await data.openDeckLink({ path: 'docs/outside.md' });
  assert.equal(drilled.parentDeck, parentHandle, 'the current deck is the child route\'s parent');
  assert.equal(moves.close, 0, 'drilling preserves the parent under the child');
  assert.notEqual(data._deck, parentHandle, 'the child is now the active deck');
  assert.deepEqual([...data._deckFiles.map(f => f.path)], ['docs/outside.md']);

  drilled.options.onClose();
  assert.equal(data._deck, parentHandle, 'Back from the drilled deck restores the parent handle');
  assert.equal(data._deckKey, 'docs:docs');
  assert.equal(data._deckFiles, parentPager, 'and restores the parent pager, not a rebuilt copy');

  data._deck = prior.deck;
  data._deckKey = prior.key;
  data._deckFiles = prior.files;
  data._deckToken = prior.token;
  data._deckSerial = prior.serial;
  if (prior.swipeDeck === undefined) delete window.swipeDeck;
  else window.swipeDeck = prior.swipeDeck;
});

// ── Readership ──────────────────────────────────────────────────────────────
// The column is token-gated and its empty states carry meaning, so both halves
// are asserted: absent without a token, and never a bare zero on an injected
// doc, which is the case where the number would be exactly backwards.

test('without a token the registry renders and the readership column does not', () => {
  assert.equal(data.hasToken(), false);
  assert.equal(data.docReads, null, 'no token, no column, no error');
  assert.equal(data.docsErr, '', 'the registry is public and must not fail with it');
});

test('readership joins the repo-qualified cache path to the hub-relative registry row', async () => {
  window.__app = { hasToken: () => true, REGISTRY_REPO: 'mehrlander/web-tools-private' };
  await data.loadDocReads();

  assert.equal(data.registry(), 'mehrlander/web-tools-private');
  assert.equal(data.docReadKey('docs/APP.md'), 'web-tools/docs/APP.md');
  assert.equal(data.docReadsSessions, 42);
  assert.equal(data.docReadLabel({ path: 'docs/APP.md', reach: 'project' }), '9 reads');
  assert.match(data.docReadHint({ path: 'docs/APP.md', reach: 'project' }), /9 of 42/);
  assert.match(data.docReadHint({ path: 'docs/APP.md', reach: 'project' }), /shell reads/,
    'the counting caveat moved from the retired standing paragraph into the title, and names both channels');
  // Another repo's docs/ file is in the same rollup and must not be read as this one's.
  assert.equal(data.docReadLabel({ path: 'docs/elsewhere.md', reach: 'orphan' }), '');
});

// The label used to close with "not measurable here, and not zero". The first
// half is a fact about this column; the second was a claim about a delivery
// path nothing was checking, and it was false from 2026-08-07, when the hook
// carrying both documents began arriving as a 2 KB preview of 36 KB. So what is
// pinned here is that the label states the limit rather than vouching for the
// channel: a tooltip is a bad place to keep a promise nothing enforces.
test('an injected doc says what this column cannot see, not that the text arrived', () => {
  const injected = { path: 'docs/CONVENTIONS.md', reach: 'injected' };
  assert.equal(data.docReadLabel(injected), 'injected');
  assert.match(data.docReadHint(injected), /cannot measure it/);
  assert.doesNotMatch(data.docReadHint(injected), /not zero/,
    'the retired half: never vouch for a delivery path from a tooltip');
  // Unmeasurable stays distinguishable from unread: injected carries a word,
  // a never-opened doc shows nothing at all (the tail hides on empty).
  assert.equal(data.docReadLabel({ path: 'docs/nobody-opens-this.md', reach: 'orphan' }), '');
});

// Since 2026-10-25 the column takes both facts from the read counts where they
// hold the repo, so Inventory and Growth count reads alike; the cache answers
// only for a repo the counts do not hold.
test('readership reads the Growth read counts on background, the cache only where they lack the repo', async () => {
  fixture.docReads = {
    from: '2026-07-29', sessions: 600,
    repos: { 'mehrlander/web-tools': {
      'docs/APP.md': { opened: [3, 40, 80], context: [], via: { shell: 2, tool: 1 } },
      'docs/CONVENTIONS.md': { opened: [], context: [1, 2, 3, 4], basis: { reconstructed: 4 } },
    } },
  };
  data.docReads = null; data.docReadsDoc = null; data._growthReads = null;
  await data.loadDocReads();
  assert.ok(asked.some(a => a.path === 'state/doc-reads.json' && a.ref === 'background'), 'read on the background branch');
  assert.equal(data.docReadLabel({ path: 'docs/APP.md', reach: 'project' }), '3 reads', 'not the cache\'s 9');
  assert.match(data.docReadHint({ path: 'docs/APP.md', reach: 'project' }), /3 of 600 recorded sessions \(2 by shell, 1 by file tool\), last 2026-10-17/);
  const injected = { path: 'docs/CONVENTIONS.md', reach: 'injected' };
  assert.equal(data.docReadLabel(injected), '4 in context', 'presence from the counts, never added to opening');
  assert.match(data.docReadHint(injected), /4 of 600 recorded sessions, by reconstruction/);
  assert.equal(data.docReadLabel({ path: 'docs/nobody-opens-this.md', reach: 'orphan' }), '',
    'a file the counts hold no row for reads as unopened, not as the cache\'s answer');
  data.docRepo = 'mehrlander/budget-wa';
  assert.equal(data.docCounted({ path: 'docs/APP.md' }), null, 'a repo the counts lack falls back to the cache');
  data.docRepo = '';
  fixture.docReads = null; data.docReadsDoc = null; data._growthReads = null;
});

test('an absent check renders as visibly absent, and only where one is owed', () => {
  // A copy with no check is the finding; a pointer or live read is fine bare.
  assert.equal(data.checkText({ relation: 'copy' }), 'unchecked');
  assert.match(data.checkTone({ relation: 'copy' }), /text-warning/);
  assert.match(data.checkTone({ relation: 'copy', check: 'none; two hand-kept copies' }), /text-warning/,
    'a check field explaining that none exists still reads as unchecked');
  assert.match(data.checkTone({ relation: 'copy', check: 'byte equality' }), /text-base-content/);
  assert.equal(data.checkText({ relation: 'pointer' }), 'no check needed');
  assert.match(data.checkTone({ relation: 'live read' }), /text-base-content/);
});

test('Showing rows resolve their icons and GitHub links', () => {
  assert.equal(data.modeIcon({ trust: 'untrusted' }), 'ph-shield-check');
  assert.equal(data.modeIcon({ trust: 'trusted' }), 'ph-key');
  assert.equal(data.modeIcon({ trust: 'whatever' }), 'ph-arrow-bend-down-right', 'unknown trust falls back');
  assert.equal(data.routeGh({ repo: 'me/proj', ref: 'main', path: 'pages/x.html' }),
    'https://github.com/me/proj/blob/main/pages/x.html');
  assert.equal(data.routeGh({ repo: 'me/proj', path: 'pages/x.html' }),
    'https://github.com/me/proj/blob/main/pages/x.html', 'a missing ref reads as main');
});

// The grammar is the load-bearing half of routes.json now that the three tables
// have moved out, so it is what the loader checks before trusting the object.
test('a routes manifest missing its grammar block surfaces an error, not a blank tab', async () => {
  const el2 = window.document.createElement('div');
  el2.setAttribute('x-data', 'map()');
  window.document.body.appendChild(el2);
  Alpine.initTree(el2);
  await tick(2);
  const d2 = Alpine.$data(el2);
  d2.routes = null;
  const realGH = window.GH;
  window.GH = class { async get() { return { text: '{"note":"no routes here"}' }; } };
  await d2.loadRoutes();
  window.GH = realGH;
  assert.equal(d2.routes, null);
  assert.match(d2.routesErr, /no grammar block/);
});

test('openConfig opens the repo dialog on the Config tab without throwing', () => {
  // No #repo element is mounted in this harness, so the call must no-op safely
  // (optional chaining) rather than throw; the real wiring is the shell dialog.
  assert.doesNotThrow(() => data.openConfig('me/proj'));
});

// ── The tab in the URL ───────────────────────────────────────────────────────
// The Map's open tab is addressable (?view=map&tab=docs) on the same `tab` key
// the project view uses, and the feature spans two files: the shell owns the
// URL and validates the param, map() renders whichever tab is set and fetches
// its manifest. Both halves are asserted here, since a passing half is exactly
// the failure mode (a stamped URL nothing reads, or a rendered tab with no
// address). The shell's app() lives inline in app/index.html, hence the
// shell.mjs harness.
const { page, makeShell } = await import('./shell.mjs');

// The front door. A tab's own screen leads with its controls and keeps its
// sentence in Sources and methods, so the reader arriving cold meets every
// set here first: the rows are the strip's own arrays and the sentences the
// CSV's own cells, so neither can be a second list that drifts.
test('the Overview\'s Contents lists every address under its tab with its sentence, itself pinned as here, and finds one by name or by file', async () => {
  window.__app = undefined;
  const el3 = window.document.createElement('div');
  el3.setAttribute('x-data', 'map()');
  window.document.body.appendChild(el3);
  Alpine.initTree(el3);
  await tick(3);
  const d3 = Alpine.$data(el3);
  assert.equal(d3.mapTab, 'overview', 'a bare Map lands on the Overview');
  // An address drawn inside a subview (WITHIN) is listed after its host.
  const want = Object.values(d3.SUBVIEWS).flat().flatMap(v => [v, ...d3.WITHIN.filter(w => w.host === v.k)])
    .map(v => v.k);
  assert.ok(want.includes('events') && want.includes('scheduled'));
  const rows = d3.overviewGroups.flatMap(g => g.rows);
  assert.deepEqual([...rows.map(r => r.k)], [...want], 'every address, in strip order');
  assert.deepEqual([...rows.filter(r => r.here).map(r => r.k)], ['overview'], 'Contents is pinned as where the reader stands');
  assert.deepEqual([...d3.overviewGroups.map(g => g.n)], [...d3.TABS.map(t => t.n)], 'every tab heads a group, Overview included for its Purpose');
  const ledes = Object.fromEntries(window.Csv.rows(mapTabsCsv).map(r => [r.tab, r.gloss]));
  for (const r of rows) assert.equal(r.gloss, ledes[r.k], r.k + ': the sentence is its CSV row');
  assert.ok(rows.every(r => !r.files.length), 'files are listed only to show why a query matched');
  const section = [...el3.querySelectorAll('section')].find(e => e.getAttribute('x-show') === "mapTab==='overview'");
  assert.equal(section.querySelectorAll('[data-at^="map-"]').length, want.length, 'one look-link anchor per row');

  d3.overviewQ = 'tests.csv';
  const byFile = d3.overviewGroups.flatMap(g => g.rows);
  assert.deepEqual([...byFile.map(r => r.k)], ['tests'], 'a file finds the address that reads it');
  assert.deepEqual([...byFile[0].files], ['docs/tests.csv']);
  d3.overviewQ = 'harness';
  const byTab = d3.overviewGroups.flatMap(g => g.rows).map(r => r.k);
  for (const v of d3.SUBVIEWS.harness) assert.ok(byTab.includes(v.k), v.k + ': a tab name finds its addresses');
  d3.overviewQ = 'no address says this';
  assert.equal(d3.overviewHits, 0);

  d3.overviewQ = '';
  await tick(2);
  section.querySelector('[data-at="map-kits"]').click();
  await tick(2);
  assert.equal(d3.mapTab, 'kits', 'a row opens its address');
  el3.remove();
});

test('a tab tap renders, loads, and hands the tab to the shell', async () => {
  const taps = [], docs = [];
  window.__app = { mapTab: 'distribution', goMapTab: (t) => taps.push(t), goDocs: (t) => docs.push(t) };
  const el2 = window.document.createElement('div');
  el2.setAttribute('x-data', 'map()');
  window.document.body.appendChild(el2);
  Alpine.initTree(el2);
  await tick(2);
  const d2 = Alpine.$data(el2);
  assert.equal(d2.mapTab, 'distribution', 'the shell says distribution, so Distribution renders');

  d2.setTab('model');
  await tick(2);
  assert.equal(d2.mapTab, 'model');
  assert.equal(d2.displayTab, 'model');
  assert.equal(d2.subviews[0]?.k, 'model', 'Browser lands on Model, its first subview');
  assert.deepEqual([...taps], ['model'], 'the shell is told, so the URL gets stamped');

  d2.setTab('model');
  assert.deepEqual([...taps], ['model'], 're-tapping the open tab is not a navigation');

  d2.setTab('docs');
  assert.equal(d2.mapTab, 'model', 'the documents inventory is not a Map tab');
  assert.deepEqual([...docs], ['documents'], 'it opens the Docs view on Documents');

  // The Map's Docs group left for the Docs view on 2026-12-08.
  d2.setTab('growth');
  assert.equal(d2.mapTab, 'model', 'Growth is not a Map tab');
  assert.deepEqual([...docs], ['documents', 'growth'], 'it opens the Docs view on Growth');
  assert.deepEqual([...taps], ['model'], 'the Map\'s address is not touched');
  window.__app = undefined;
});

// The Map's Docs group (Growth, Policy, Themes, Glossary, Comments and
// Categories) left for the Docs view on 2026-12-08 (inquiry
// doc-release-u24wev, phase 3): the Map's strip no longer offers it, and the
// Docs view mounts the same component as map({ host: 'docs' }), pinned to
// those sections and following the shell's docsTab.
test('Docs is no longer a Map stop; map({ host: \'docs\' }) draws its sections in the Docs view', async () => {
  window.__app = { mapTab: 'distribution', goMapTab: () => {} };
  const el2b = window.document.createElement('div');
  el2b.setAttribute('x-data', 'map()');
  window.document.body.appendChild(el2b);
  Alpine.initTree(el2b);
  await tick(2);
  const labels = [...el2b.querySelector('[role="tablist"]').querySelectorAll('button[role="tab"]')].map(b => b.textContent.trim());
  assert.ok(!labels.includes('Docs'), 'Docs is not a top-level stop: ' + labels);
  el2b.remove();

  const docs = [], maps = [];
  // Reactive, as the shell is, so the component's watch on docsTab fires.
  window.__app = Alpine.reactive({ mapTab: 'tests', docsTab: 'glossary', goMapTab: () => {}, goDocs: t => docs.push(t), goMap: t => maps.push(t) });
  const el2c = window.document.createElement('div');
  el2c.setAttribute('x-data', "map({ host: 'docs' })");
  window.document.body.appendChild(el2c);
  Alpine.initTree(el2c);
  await tick(2);
  const d2c = Alpine.$data(el2c);
  assert.equal(d2c.host, 'docs');
  assert.equal(d2c.mapTab, 'glossary', 'the section is the shell\'s docsTab, not its mapTab');
  assert.equal(el2c.querySelector('[data-map-sticky="nav"]').style.display, 'none', 'the Map\'s strip is hidden');
  d2c.setTab('policy');
  assert.deepEqual(docs, ['policy'], 'a section tap goes through the Docs view\'s address');
  d2c.setTab('kits');
  assert.deepEqual(maps, ['kits'], 'any other tab opens in the Map');
  assert.equal(d2c.mapTab, 'policy', 'the section tapped renders here; a Map tab does not');
  window.__app.docsTab = 'comments';
  await tick(2);
  assert.equal(d2c.mapTab, 'comments', 'Back and Forward move the section with the shell');
  window.__app.docsTab = '';
  await tick(2);
  assert.equal(d2c.mapTab, 'comments', 'the list, docsTab \'\', leaves the section as it was');
  el2c.remove();
  window.__app = undefined;
});

test('a deep-linked tab opens on that tab and fetches its manifest', async () => {
  // The click handler is what used to fetch, and it does not run when the URL
  // picked the tab, so mount has to cover it or the pane renders empty.
  window.__app = { mapTab: 'tests', goMapTab: () => {} };
  const el3 = window.document.createElement('div');
  el3.setAttribute('x-data', 'map()');
  window.document.body.appendChild(el3);
  Alpine.initTree(el3);
  await tick(3);
  const d3 = Alpine.$data(el3);
  assert.equal(d3.mapTab, 'tests');
  assert.equal(d3.displayTab, 'harness', 'a Tests deep link selects its top-level Harness parent');
  assert.equal(JSON.stringify(d3.subviews.map(s => s.k)), JSON.stringify(['harness', 'tools', 'set', 'tests', 'skills', 'agents', 'peeves', 'context', 'lifetimes']),
    'Harness exposes Automation, Tools, Scheduled, Set, Tests, Skills, Agents, Peeves, Context and Lifetimes');
  assert.ok(d3.testsReg, 'the deep-linked tab loaded without a tap');
  // The comparison-grain reading rides the same load, non-fatally, and joins
  // on the test file named first in each row's `check`.
  assert.ok(d3.testExplain, 'the explanations file loaded beside the registry');
  assert.ok(d3.explainOf({ path: 'node/test/tests-registry.test.mjs' }).length >= 2,
    'the registry test carries its two comparisons (membership, drift)');
  assert.equal(d3.explainOf({ path: 'tools/test/no-such.test.mjs' }).length, 0);
  // Attachment is asserted, not counted: every row's script must be a registry
  // path. The first cut counted rows and called them attached, and a trailing
  // comma in one row's join column made the count true and the claim false.
  const tot = d3.testExplainTotals;
  const rowsInFile = window.Csv.rows(explainCsv).filter(r => r.script && r.kind).length;
  assert.equal(tot.rows, rowsInFile, 'every row in the explanations file is folded');
  assert.equal(tot.attached, tot.rows, 'every row names a registry file: ' +
    [...d3.testExplain.keys()].filter(k => !d3.testsReg.tests.some(t => t.path === k)).join(', '));
  assert.equal(tot.files + tot.unexplained, d3.testsReg.tests.length, 'explained plus unexplained is the registry');
  // Grouping keeps every comparison: the sum over kinds is the row count.
  const grouped = d3.groupsOf(d3.explainOf({ path: 'node/test/derived-artifacts.test.mjs' }));
  assert.equal(grouped.reduce((n, g) => n + g.rows.length, 0),
    d3.explainOf({ path: 'node/test/derived-artifacts.test.mjs' }).length);
  // The estate sources: the crawl's declared key, then the address override,
  // which replaces a crawl entry for the same repo rather than duplicating it.
  const cache = { repos: {
    'mehrlander/web-tools': { config: { checking: { files: 'x', comparisons: 'y' } } },
    'mehrlander/home': { config: { checking: { files: 'r.csv', comparisons: 'e.csv' } } },
    'mehrlander/other': { config: {} },
  } };
  const srcs = d3.checkingSources(cache, 'mehrlander/home@abc123:r2.csv,e2.csv;mehrlander/third:f.csv,c.csv');
  // Compared as JSON: the arrays are built in the jsdom realm, whose Array
  // prototype is not node's, and strict deep-equality checks prototypes.
  assert.equal(JSON.stringify(srcs.map(x => [x.repo, x.ref, x.files, x.comparisons, x.from])), JSON.stringify([
    ['mehrlander/home', 'abc123', 'r2.csv', 'e2.csv', 'query'],
    ['mehrlander/third', 'main', 'f.csv', 'c.csv', 'query'],
  ]), 'the hub is excluded, an undeclared repo contributes nothing, the override wins');
  assert.equal(JSON.stringify(d3.checkingSources(cache, '').map(x => x.repo)), JSON.stringify(['mehrlander/home']));
  // The drift signal: a script whose blob hash moved since its rows were
  // written is named; an unchanged one and an unstamped one are not, and a
  // script the tree no longer carries is not called changed either.
  const byPath = new Map([
    ['a.mjs', [{ script_sha: 'aaa' }]], ['b.mjs', [{ script_sha: 'bbb' }]],
    ['c.mjs', [{ script_sha: '' }]], ['gone.mjs', [{ script_sha: 'ggg' }]],
  ]);
  const now = new Map([['a.mjs', 'aaa'], ['b.mjs', 'b2b'], ['c.mjs', 'ccc']]);
  assert.equal(JSON.stringify([...d3.changedSet(byPath, now)]), JSON.stringify(['b.mjs']));
  // Every committed row carries the hash it was read at.
  const stamped = window.Csv.rows(explainCsv).filter(r => r.script && /^[0-9a-f]{40}$/.test(r.script_sha)).length;
  assert.equal(stamped, rowsInFile, 'every row is stamped with its script blob hash');
  window.__app = undefined;
});

test('Events lays out every kind of event in the order a change meets them, with what runs on each', async () => {
  window.history.replaceState({}, '', '?view=map&tab=events');
  window.__app = { mapTab: 'events', goMapTab: () => {} };
  const host = window.document.createElement('div');
  host.setAttribute('x-data', 'map()');
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(4);
  const state = Alpine.$data(host);
  try {
    assert.equal(state.displayTab, 'harness');
    assert.equal(state.subviewKey, 'harness', 'the strip marks Automation while Events is open');
    const kinds = state.eventKinds;
    assert.deepEqual([...kinds.map(k => k.key)], ['env', 'claude', 'git', 'ci']);
    const claude = kinds.find(k => k.key === 'claude');
    const events = Csv => Csv.split('\n').slice(1).filter(Boolean).length;
    assert.equal(claude.phases.reduce((n, p) => n + p.events.length, 0), events(automationFiles['docs/hook-events.csv']),
      'every Claude Code event is on the board, with a hook or without');
    const start = claude.phases.flatMap(p => p.events).find(e => e.event === 'SessionStart');
    const dispatch = start.hooks.find(h => h.name === 'session-dispatch.sh');
    assert.ok(dispatch.runs.some(r => r.path === '.claude/hooks/session-start.sh'), 'the dispatcher lists the files it runs');
    const git = kinds.find(k => k.key === 'git');
    assert.deepEqual([...git.events.map(e => e.event)].slice(0, 2), ['pre-commit', 'commit-msg'], 'git events in the order a commit meets them');
    const preCommit = git.events[0].hooks[0];
    assert.equal(preCommit.name, '.githooks/pre-commit', 'a git file is named by its path, not by its event again');
    assert.equal(preCommit.rules.length, automationFiles['docs/commit-rules.csv'].split('\n').slice(1).filter(Boolean).length,
      'the commit hook lists every rule, open');
    const ci = kinds.find(k => k.key === 'ci');
    const push = ci.events.find(e => e.event === 'push');
    assert.ok(push.hooks.some(h => h.path === '.github/workflows/test.yml'), 'a workflow sits under each event in its on: block');
    assert.ok(ci.events.find(e => e.event === 'pull_request').hooks.some(h => h.path === '.github/workflows/test.yml'));
    assert.equal(state.automationTriggers.find(t => t.k === 'events').count, state.eventFileCount);
    const unrouted = state.toolsReg.tools.some(t => !Object.keys(state.harnessTriggers.get(t.path)).length);
    assert.deepEqual([...state.automationTriggers.map(t => t.k)].filter(k => k !== 'scheduled'),
      ['all', 'events', 'hand', ...(unrouted ? ['none'] : [])], 'one Event pill for every kind of event, On demand, and No route while a file has none');
    // A file counts under the triggers of what runs it.
    const reach = state.harnessTriggers;
    assert.equal(reach.get('skills/hooks/commit-consent.py').events, '.githooks/commit-msg', 'the consent engine runs when commit-msg does');
    assert.ok('events' in reach.get('node/build/build-app.mjs') && 'hand' in reach.get('node/build/build-app.mjs'),
      'an npm script the commit hook runs is both on demand and on an event');
    assert.equal(reach.get('python/mcp-link-safe.py').hand, '', 'a command-line tool is on demand by its own route, before any document that gives its command');
    assert.equal(reach.get('node/check-branch-status.mjs').hand, '', 'a command-line tool another file only mentions is on demand in its own right');
    for (const t of state.toolsReg.tools) {
      if (!Object.keys(reach.get(t.path)).length) assert.equal(t.invocation, 'none found', `${t.path} has a route, so it is not under No route`);
    }
    const commitMsg = git.events.find(e => e.event === 'commit-msg').hooks[0];
    assert.ok(commitMsg.runs.some(r => r.path === 'skills/hooks/commit-consent.py'), 'an event lists what its file runs');
    await tick(2);
    assert.equal(host.querySelectorAll('[data-event-kind]').length, 4);
    assert.ok(host.querySelector('[data-event-kind="git"] [data-hook-rules]'), 'the rules are drawn under pre-commit');
    state.pickTrigger(state.automationTriggers.find(t => t.k === 'hand'));
    assert.equal(state.mapTab, 'harness');
    assert.ok(state.harnessDirFiles.length, 'a file trigger lands on a folder holding its files');
    assert.ok(state.harnessDirFiles.every(t => 'hand' in (state.harnessTriggers.get(t.path) || {})));
    state.harnessInvoke = 'events';
    assert.equal(state.harnessVia({ path: 'skills/hooks/commit-consent.py' }), 'commit-msg', 'the file list names the caller a trigger arrives through');
  } finally {
    Alpine.destroyTree(host); host.remove(); window.__app = undefined;
    window.history.replaceState({}, '', '/');
  }
});

test('an Aims deep link opens Overview/Purpose and loads its existing sources', async () => {
  window.__app = { mapTab: 'aims', goMapTab: () => {} };
  const el4 = window.document.createElement('div');
  el4.setAttribute('x-data', 'map()');
  window.document.body.appendChild(el4);
  Alpine.initTree(el4);
  await tick(3);
  const d4 = Alpine.$data(el4);
  assert.equal(d4.mapTab, 'aims', 'the route key remains valid');
  assert.equal(d4.displayTab, 'structure', 'Overview (keyed by Structure, its first subview) stays selected while Purpose is open');
  assert.equal(d4.subviews.find(s => s.k === 'aims')?.n, 'Purpose');
  assert.equal(d4.aims?.mission, JSON.parse(aimsJson).mission);
  assert.equal(d4.aims?.goals.length, window.Csv.rows(aimsGoalsCsv).length);
  assert.equal(d4.aims?.initiatives.length, window.Csv.rows(aimsInitiativesCsv).length);
  assert.deepEqual([...d4.aims.reading.slice(0, 3).map(d => d.path)],
    ['README.md', 'CLAUDE.md', 'docs/CONSTELLATION.md']);
  assert.equal(d4.aims?.reading.length, window.Csv.rows(aimsReadingCsv).length);
  window.__app = undefined;
});

test('the shell stamps ?tab= for every tab but the default', () => {
  const { shell, history } = makeShell();
  const stamped = [];
  history.pushState = (a, b, url) => stamped.push(url);
  history.replaceState = (a, b, url) => stamped.push(url);

  shell.goMap();
  assert.equal(shell.mapTab, 'structure', 'a bare Map lands on its front door');
  assert.doesNotMatch(stamped.at(-1), /tab=/, 'the default stays out of the URL');
  assert.match(stamped.at(-1), /view=map/);

  shell.goMapTab('kits');
  assert.match(stamped.at(-1), /view=map&tab=kits|tab=kits/);

  shell.goMapTab('docs');
  assert.equal(shell.mapTab, 'kits', 'the documents inventory is the Docs view\'s, not a Map tab');

  shell.goMapTab('bogus');
  assert.equal(shell.mapTab, 'kits', 'a tab tap naming an unknown tab is refused');
  assert.doesNotMatch(stamped.at(-1), /tab=bogus/);

  // The nav button calls goMap() with nothing and must KEEP the open tab;
  // only a route call (which always passes url.tab) is authoritative.
  shell.goMap();
  assert.equal(shell.mapTab, 'kits', 'returning to Map does not reset the tab');
  shell.goMap('');
  assert.equal(shell.mapTab, 'structure', 'an absent param means the default');

  shell.goMap('bogus');
  assert.equal(shell.mapTab, 'structure', 'an unknown tab falls back rather than hiding every section');

  // A tab of the Map's old Docs group is the Docs view's since 2026-12-08.
  shell.goMapTab('glossary');
  assert.equal(shell.mapTab, 'structure', 'Glossary is not a Map tab');
  assert.equal(shell.view, 'docs');
  assert.match(stamped.at(-1), /view=docs&tab=glossary/);
  shell.goMap();

  // Leaving the view drops the key rather than stranding it on the next URL.
  shell.mapTab = 'kits';
  shell.view = 'landing';
  shell.syncUrl();
  assert.doesNotMatch(stamped.at(-1), /tab=/);
});

test('the shell reads the tab back off a deep link, on both boot paths', () => {
  const { shell } = makeShell({ search: '?view=map&tab=kits' });
  const url = shell.parseUrl();
  assert.equal(url.view, 'map');
  assert.equal(url.tab, 'kits');
  // Boot and popstate share one dispatch through the VIEWS table, so routing
  // the tab is the map row's job rather than a line copied into two chains.
  // That the two paths cannot disagree is shell-routing.test.mjs's beat.
  shell.routeFor('map').open.call(shell, url);
  assert.equal(shell.mapTab, 'kits', 'the map row does not route the tab off the URL');

  // The documents inventory, ?tab=docs until 2026-12-06, is the Docs view's
  // Documents tab, and the old address lands there with its document.
  const old = makeShell({ search: '?view=map&tab=docs&doc=docs/APP.md' }).shell.parseUrl();
  assert.deepEqual([old.view, old.tab, old.doc], ['docs', 'documents', 'docs/APP.md']);

  // The former Growth tab is the Docs view's since 2026-12-08.
  shell.goMap('growth');
  assert.deepEqual([shell.view, shell.docsTab], ['docs', 'growth'], 'the former Growth tab opens in the Docs view');
  shell.goMap('aims');
  assert.equal(shell.mapTab, 'aims', 'the former Aims tab remains a valid deep link');
  shell.goMap('tests');
  assert.equal(shell.mapTab, 'tests', 'the former Tests tab remains a valid deep link');
  shell.goMap('context');
  assert.equal(shell.mapTab, 'context', 'Context has a direct Map address');
});

// Context's sub-address once rode onto every later screen: map.js wrote it with
// replaceState, nothing listed it in VIEW_KEYS, and syncUrl builds each address
// from location.search. The shell holds it now and stamps it on Context alone.
test('Context\'s address rides with Context alone, and comes back with it', async () => {
  const CTX = ['ctxlens', 'ctxsort', 'ctxtopic', 'ctxsource'];
  const { shell } = makeShell({ search: '?view=map&tab=context&ctxlens=sources&ctxtopic=house-style&ctxsource=wt-claude' });
  await shell.routeFromUrl(shell.parseUrl());
  const arrived = shell.deepLinkParams();
  assert.equal(arrived.get('ctxlens'), 'sources');
  assert.equal(arrived.get('ctxtopic'), 'house-style');
  assert.equal(arrived.get('ctxsource'), 'wt-claude', 'a cold link keeps the address it arrived with');

  shell.setMapCtx({ ctxtopic: 'writing-rules', ctxsource: '' });
  assert.equal(shell.deepLinkParams().get('ctxtopic'), 'writing-rules');
  assert.equal(shell.deepLinkParams().has('ctxsource'), false, 'an empty value leaves the address');

  shell.goMapTab('tests');
  const tests = shell.deepLinkParams(arrived);
  for (const k of CTX) assert.equal(tests.has(k), false, k + ' rode onto the Tests tab');
  shell.view = 'sessions';
  for (const k of CTX) assert.equal(shell.deepLinkParams(arrived).has(k), false, k + ' rode onto another view');

  shell.view = 'map';
  shell.goMapTab('context');
  assert.equal(shell.deepLinkParams().get('ctxtopic'), 'writing-rules', 'returning to Context restores its address');

  // A restore onto another tab keeps the held address, as the component keeps
  // its state; a restore onto Context re-reads it.
  shell.routeFor('map').open.call(shell, { tab: 'tests' });
  assert.equal(shell.mapCtx.ctxtopic, 'writing-rules');
  shell.routeFor('map').open.call(shell, { tab: 'context', ctxtopic: 'house-style' });
  assert.equal(shell.mapCtx.ctxtopic, 'house-style');
});

test('an address that does not open Context arms none of its keys', () => {
  const { shell } = makeShell({ search: '?view=map&tab=tests&ctxtopic=house-style' });
  assert.deepEqual({ ...shell.mapCtx }, { ctxlens: '', ctxsort: '', ctxtopic: '', ctxsource: '', setintent: '', growthrepo: '', h: '', form: '', peeve: '', about: '', skill: '', agent: '', doc: '', tool: '', node: '', term: '', component: '' });
});

// A figure's selection rides in the address (map.js, figPick): Structure's
// &node= and Model's &term=, each armed only on its own tab. The first pick
// pushes an entry, so the browser's Back closes the detail; a later pick
// replaces it.
test("a figure's node rides with its tab, and its first pick pushes an entry", async () => {
  const { shell, history } = makeShell({ search: '?view=map&tab=structure&node=sessions' });
  assert.equal(shell.mapCtx.node, 'sessions', 'an address that opens Structure arms its node');
  await shell.routeFromUrl(shell.parseUrl());
  assert.equal(shell.deepLinkParams().get('node'), 'sessions', 'the node survives the stamp');
  assert.equal(makeShell({ search: '?view=map&tab=model&node=sessions' }).shell.mapCtx.node, '', 'node is Structure\'s alone');
  assert.equal(makeShell({ search: '?view=map&node=sessions' }).shell.mapCtx.node, 'sessions', 'a Map address with no tab opens the home tab, Structure');
  const pushed = [], replaced = [];
  history.pushState = (a, b, url) => pushed.push(url);
  history.replaceState = (a, b, url) => replaced.push(url);
  shell.setMapCtx({ node: 'calls' }, { push: true });
  assert.match(pushed.at(-1), /node=calls/, 'a first pick pushes');
  shell.setMapCtx({ node: 'docs' });
  assert.match(replaced.at(-1), /node=docs/, 'a later pick replaces');
});

test("a skill or agent link's name rides with its tab alone, and goMapItem stamps it", async () => {
  const { shell, history } = makeShell({ search: '?view=map&tab=skills&skill=tasks' });
  assert.equal(shell.mapCtx.skill, 'tasks', 'an address that opens Skills arms its name');
  await shell.routeFromUrl(shell.parseUrl());
  assert.equal(shell.deepLinkParams().get('skill'), 'tasks', 'the name survives the stamp');
  const stamped = [];
  history.pushState = (a, b, url) => stamped.push(url);
  history.replaceState = (a, b, url) => stamped.push(url);
  shell.goMapItem('agents', 'closer');
  assert.equal(shell.mapTab, 'agents');
  const q = new URLSearchParams(stamped.at(-1).split('?')[1]);
  assert.deepEqual([q.get('tab'), q.get('agent'), q.has('skill')], ['agents', 'closer', false]);
  shell.goMapTab('glossary');
  assert.equal(shell.deepLinkParams().has('agent'), false, 'agent rode onto another tab');
  const other = makeShell({ search: '?view=map&tab=glossary&skill=tasks' }).shell;
  assert.equal(other.mapCtx.skill, '', 'an address that does not open Skills arms none of its keys');
});

test("a policy link's entry rides with the Policies tab alone", async () => {
  const { shell } = makeShell({ search: '?view=map&tab=policy&h=show' });
  assert.equal(shell.mapCtx.h, 'show', 'an address that opens Policies arms its entry');
  await shell.routeFromUrl(shell.parseUrl());
  assert.equal(shell.deepLinkParams().get('h'), 'show', 'the entry survives the stamp');
  shell.goMapTab('glossary');
  assert.equal(shell.deepLinkParams().has('h'), false, 'h rode onto another tab');
  const other = makeShell({ search: '?view=map&tab=glossary&h=show' }).shell;
  assert.equal(other.mapCtx.h, '', 'an address that does not open Policies arms none of its keys');
});

test("a component link's file rides with the Components tab alone, and goMapItem stamps it", async () => {
  const { shell, history } = makeShell({ search: '?view=map&tab=components&component=lib%2FalpineComponents%2Fmap.js' });
  assert.equal(shell.mapCtx.component, 'lib/alpineComponents/map.js', 'an address that opens Components arms its component');
  await shell.routeFromUrl(shell.parseUrl());
  assert.equal(shell.deepLinkParams().get('component'), 'lib/alpineComponents/map.js', 'the component survives the stamp');
  const stamped = [];
  history.pushState = (a, b, url) => stamped.push(url);
  history.replaceState = (a, b, url) => stamped.push(url);
  shell.goMapItem('components', 'app/index.html#app');
  assert.equal(shell.mapTab, 'components');
  const q = new URLSearchParams(stamped.at(-1).split('?')[1]);
  assert.deepEqual([q.get('tab'), q.get('component')], ['components', 'app/index.html#app']);
  shell.goMapTab('glossary');
  assert.equal(shell.deepLinkParams().has('component'), false, 'component rode onto another tab');
  const other = makeShell({ search: '?view=map&tab=glossary&component=lib%2FalpineComponents%2Fmap.js' }).shell;
  assert.equal(other.mapCtx.component, '', 'an address that does not open Components arms none of its keys');
});

// A program's page left the Programs tab for a view of its own on
// 2026-11-18 (?view=program, alpineComponents/program.js). Opening one from
// the list is a new entry, so Back returns to the list, and its key rides with
// that view alone.
test("a program opened from the Programs tab is a view of its own, and Back returns to the list", async () => {
  const { shell, history } = makeShell({ search: '?view=map&tab=programs' });
  await shell.routeFromUrl(shell.parseUrl());
  assert.equal(shell.view, 'map');
  const calls = [];
  history.pushState = (a, b, url) => calls.push(['push', url]);
  history.replaceState = (a, b, url) => calls.push(['replace', url]);
  shell.goProgram('testing', 'measures');
  assert.equal(calls.at(-1)[0], 'push', 'a page opened is an entry Back returns from');
  const q = new URLSearchParams(calls.at(-1)[1].split('?')[1]);
  assert.equal(q.get('view'), 'program');
  assert.equal(q.get('program'), 'testing');
  assert.equal(q.get('tab'), 'measures');
  shell.goProgramTab('changes');
  assert.equal(calls.at(-1)[0], 'push', 'a tab tap is an entry too');
  shell.goMapTab('glossary');
  shell.goMap('glossary');
  assert.equal(shell.deepLinkParams().has('program'), false, 'program rode onto the Map');
  const other = makeShell({ search: '?view=map&tab=programs&program=sessions' }).shell;
  assert.equal('program' in other.mapCtx, false, 'the Map holds no program key of its own');
});

test("a form link's row rides with the Forms tab alone", async () => {
  const { shell } = makeShell({ search: '?view=map&tab=forms&form=answer:choice' });
  assert.equal(shell.mapCtx.form, 'answer:choice', 'an address that opens Forms arms its row');
  await shell.routeFromUrl(shell.parseUrl());
  assert.equal(shell.deepLinkParams().get('form'), 'answer:choice', 'the row survives the stamp');
  shell.goMapTab('glossary');
  assert.equal(shell.deepLinkParams().has('form'), false, 'form rode onto another tab');
  const other = makeShell({ search: '?view=map&tab=glossary&form=answer:choice' }).shell;
  assert.equal(other.mapCtx.form, '', 'an address that does not open Forms arms none of its keys');
});

test("a peeve link's entry rides with the Peeves tab alone", async () => {
  const { shell } = makeShell({ search: '?view=map&tab=peeves&peeve=P05' });
  assert.equal(shell.mapCtx.peeve, 'P05', 'an address that opens Peeves arms its entry');
  await shell.routeFromUrl(shell.parseUrl());
  assert.equal(shell.deepLinkParams().get('peeve'), 'P05', 'the entry survives the stamp');
  shell.goMapTab('glossary');
  assert.equal(shell.deepLinkParams().has('peeve'), false, 'peeve rode onto another tab');
  const other = makeShell({ search: '?view=map&tab=glossary&peeve=P05' }).shell;
  assert.equal(other.mapCtx.peeve, '', 'an address that does not open Peeves arms none of its keys');
});

test("Growth's corpus rides with Growth alone", () => {
  const { shell } = makeShell({ search: '?view=map&tab=growth&growthrepo=mehrlander/home' });
  assert.equal(shell.mapCtx.growthrepo, 'mehrlander/home');
  const other = makeShell({ search: '?view=map&tab=glossary&growthrepo=mehrlander/home' }).shell;
  assert.equal(other.mapCtx.growthrepo, '', 'an address that does not open Growth arms none of its keys');
});

test("Set's question rides with Set alone, and leaves Context's held address", async () => {
  const { shell } = makeShell({ search: '?view=map&tab=set&setintent=gemini-errand' });
  assert.equal(shell.mapCtx.setintent, 'gemini-errand', 'an address that opens Set arms its question');
  await shell.routeFromUrl(shell.parseUrl());
  assert.equal(shell.deepLinkParams().get('setintent'), 'gemini-errand');

  shell.goMapTab('context');
  shell.setMapCtx({ ctxlens: '', ctxsort: '', ctxtopic: 'house-style', ctxsource: '' });
  assert.equal(shell.deepLinkParams().has('setintent'), false, 'setintent rode onto Context');
  shell.goMapTab('set');
  shell.setMapCtx({ setintent: 'edit-from-phone' });
  assert.equal(shell.deepLinkParams().get('setintent'), 'edit-from-phone');
  assert.equal(shell.deepLinkParams().has('ctxtopic'), false, 'ctxtopic rode onto Set');
  assert.equal(shell.mapCtx.ctxtopic, 'house-style', "a Set pick leaves Context's question for its next visit");
  shell.setMapCtx({ setintent: '' });
  assert.equal(shell.deepLinkParams().has('setintent'), false, 'clearing the pick leaves the address');
});

test('the shell and the component agree on the tab set', () => {
  const topMatch = page.match(/const MAP_TABS = \[([^\]]+)\]/);
  const subMatch = page.match(/const MAP_SUBVIEWS = \[([^\]]+)\]/);
  assert.ok(topMatch, 'MAP_TABS is not where the shell can validate against it');
  assert.ok(subMatch, 'MAP_SUBVIEWS is not where the shell can validate against it');
  const parseKeys = match => match[1].split(',').map(s => s.trim().replace(/'/g, ''));
  const tabs = parseKeys(topMatch);
  const subviews = parseKeys(subMatch);
  const routes = [...tabs, ...subviews];
  const src = readFileSync(path.join(repoRoot, 'lib/alpineComponents/map.js'), 'utf8');
  // The strip became one x-for over TABS on 2026-08-31, so the component's tab
  // set is that array rather than hand-written setTab literals. Growth and Tests
  // stay in the route set as local subviews, so old URLs remain valid.
  for (const t of routes) {
    assert.ok(src.includes(`{ k: '${t}',`), `no tab or subview entry declares ${t}`);
    assert.ok(src.includes(`mapTab==='${t}'`), `no section renders ${t}`);
  }
  const topBlock = src.match(/TABS:\s*\[([\s\S]*?)\r?\n\s*\],\r?\n\s*SUBVIEWS:/)?.[1] || '';
  const componentTabs = [...topBlock.matchAll(/\{ k: '(\w+)',/g)].map(x => x[1]);
  assert.deepEqual(componentTabs.sort(), [...tabs].sort(),
    'the shell and component top-level strips carry the same keys');
  for (const t of subviews)
    assert.match(src, new RegExp(`SUBVIEW_PARENT:[\\s\\S]*${t}:`), `${t} has no declared parent`);
  assert.match(page, /const MAP_ROUTES = \[\.\.\.MAP_TABS, \.\.\.MAP_SUBVIEWS\]/,
    'the shell validates both top-level tabs and retained subview routes');
});

// The Registries tab renders the table the other seven hang off, so its shape
// assertions are about the JOIN (declarations grouped under their registry),
// not about any one manifest.
test('Registries groups declarations under the registry that governs them', async () => {
  // Not asserted null here any more: the Owners tab reads its scope from the
  // registry row, so opening Owners loads the pair too. That coupling is the
  // price of the scope having one owner instead of a copy in each file.
  data.propsReg = null;
  await data.loadPropsReg();
  assert.equal(data.propsErr, '');

  const rows = data.registryRows;
  assert.equal(rows.length, data.propsReg.registries.length, 'every registry gets a row');
  for (const r of rows) {
    assert.ok(r.target, r.id + ': a row carries its target grain');
    assert.ok(r.scope, r.id + ': a row carries its scope');
  }
  // The join must not drop or duplicate a declaration.
  const grouped = rows.reduce((n, r) => n + r.decls.length, 0);
  assert.equal(grouped, data.propsReg.properties.length,
    'every declaration lands under exactly one registry row');

  const t = data.registryTotals;
  // `membership` is one question with two answers, so it partitions cleanly. It
  // needed a union to do that before 2026-08-18, when `crosswalk` was a third
  // value of the same column while being an answer to a different question.
  assert.equal(t.computed + t.curated, t.registries,
    'every registry is computed or curated, with nothing left over');
  // Inheritance is the other question, and it cuts across the first rather than
  // partitioning it: some curated registries borrow descriptions, most do not.
  assert.ok(t.inheriting > 0 && t.inheriting < t.curated,
    'some registries inherit descriptions, and not every curated one does');
  assert.equal(t.decls, grouped);
  assert.ok(t.closed > 0 && t.closed <= t.decls);
});

// The gate the carrier/path rename walked straight through. `carrier` became
// `path` on 2026-08-16 and the template kept reading `r.carrier`, so for three
// days every card's file link rendered empty text pointing at
// /blob/main/undefined, and the whole suite stayed green: the assertions above
// hold the ROW to the model, and nothing held the TEMPLATE to the row.
//
// So this reads the markup as data. Every `r.<field>` inside the Registries
// section must be a key the model actually puts on a row. It is deliberately
// the row object's own keys rather than a written list, because a written list
// is the same class of thing that broke: a second place to remember.
// The legend replaced a prose vocabulary table on 2026-08-19, so these are the
// checks that make the deletion safe. If the derivation breaks or a domain
// value loses its gloss, the tab silently shows a bare token and the document
// that used to explain it is gone: the failure mode of moving prose into data
// is that nothing notices when the data stops saying as much as the prose did.
// A property's gloss moved out of a title attribute and onto the card on
// 2026-08-19. The assertion is that every declaration reaches the markup with
// its definition attached, since the failure being fixed was a definition that
// was committed, joined, and reachable only by hovering one chip at a time.
test('every property on a card carries its own definition', async () => {
  await data.loadPropsReg();
  for (const r of data.registryRows) {
    assert.ok(r.decls.length, r.id + ': a registry declares at least one property');
    for (const d of r.decls)
      assert.ok(d.gloss, r.id + '.' + d.property + ': reaches the card with its gloss');
  }
});

// The text-field vocabulary joined onto a property name, so a column says which
// KIND of prose it holds. The assertion that matters is the one about aliases:
// text-vocabulary-conformance.test.mjs gates only the unclaimed class and
// passes an alias on purpose, so eighteen names here resolve through
// `instead_of` and every one of them conforms. A tab that rendered those as
// warnings would invent eighteen defects the gate deliberately does not raise.
test('a property name resolves to its prose kind, aliases included', async () => {
  await data.loadPropsReg();
  const kinds = data.propsReg.kinds;

  // Sanctioned names resolve to themselves.
  assert.equal(kinds.get('gloss')?.kind, 'gloss');
  // An alias resolves to the kind it is an alias OF, and conforms.
  assert.equal(kinds.get('description')?.kind, 'gloss');
  assert.equal(kinds.get('summary')?.kind, 'gloss');

  const all = data.registryRows.flatMap(r => r.decls);
  const resolved = all.filter(d => d.textKind);
  assert.ok(resolved.length > 20, 'the join reaches a real share of the columns');
  assert.ok(resolved.length < all.length,
    'not every column is prose-bearing, so a blank kind is the normal state');
});

test('the Registries legend defines the tab\'s own columns from the pair', async () => {
  await data.loadPropsReg();
  const legend = data.registryLegend;
  assert.ok(legend.length >= 10, 'a registry row has its columns defined');
  for (const d of legend) assert.ok(d.gloss, d.property + ': every legend row carries its gloss');

  // The membership split is the load-bearing one, and it is the example of a
  // definition that lived in prose: the value alone does not say why only a
  // computed set can carry a coverage gate.
  const membership = legend.find(d => d.property === 'membership');
  assert.equal(membership.domain.map(v => v.value).join(','), 'computed,curated');
  for (const v of membership.domain) assert.ok(v.gloss, v.value + ' is glossed, not just listed');

  assert.ok(data.propertyLegend.find(d => d.property === 'required')?.domain.length === 3,
    'the property grain defines its own required domain too');
});

test('every closed domain on the registry pair carries a value gloss', async () => {
  await data.loadPropsReg();
  const bare = [];
  for (const id of ['registries', 'properties']) {
    for (const d of data.legendFor(id)) {
      for (const v of d.domain) if (!v.gloss) bare.push(id + '.' + d.property + '=' + v.value);
    }
  }
  // Narrow to the pair on purpose: vocabularies.csv's own scope says a domain
  // whose values speak for themselves needs no rows, and that stays true
  // everywhere else. The pair is the exception because its legend is now the
  // ONLY place these values are defined.
  assert.equal(bare.join(', '), '', 'undefined values on the pair: ' + bare.join(', '));
});

// Nested toolbar literals are valid; stray backticks in HTML comments are not.
// Check the executable result, rather than treating the first nested literal
// as the end of the whole template.
test('the Map template parses and renders through its last section', () => {
  const src = readFileSync(path.join(repoRoot, 'lib', 'alpineComponents', 'map.js'), 'utf8');
  assert.doesNotThrow(() => new window.Function(src));
  assert.ok([...el.querySelectorAll('section')].some(s => s.getAttribute('x-show') === "mapTab==='views'"));
});

// The Skills tab, added 2026-08-19 when the plugin's skills and the on-demand
// library were disjoint. Since 2026-09-27 the plugin carries the whole library,
// so the assertion flipped: every library row must be a plugin skill, or the
// manifest names a skill no session receives.
test('Skills renders the library, and the plugin carries every row of it', async () => {
  assert.equal(data.skillsReg, null, 'the library is not fetched until the tab is opened');
  await data.loadSkillsReg();
  assert.equal(data.skillsErr, '');
  assert.ok(data.skillsReg.length > 20, 'the library is the larger set');
  for (const s of data.skillsReg)
    assert.ok(s.name && s.description, s.name + ': a row carries its trigger description');

  // The same parser the tab uses, already booted here, rather than a second
  // one written for the test.
  const plugin = new Set(window.Csv.rows(readFileSync(path.join(repoRoot, 'docs', 'portable.csv'), 'utf8'))
    .filter(r => r.kind === 'skill').map(r => r.title));
  const uncarried = data.skillsReg.map(s => s.name).filter(n => !plugin.has(n));
  assert.equal(uncarried.join(', '), '',
    'a library skill the plugin does not carry: ' + uncarried.join(', '));
});

test('the Skills search matches the trigger text, not only the slug', async () => {
  await data.loadSkillsReg();
  const yours = () => data.skillShown.filter(r => r.set === 'yours');
  const all = yours().length;
  assert.equal(all, data.skillsReg.length, 'an empty query filters nothing');

  // A word that appears in a description and in no slug: the whole reason the
  // description is held in the manifest rather than fetched per skill.
  data.skillQ = 'spreadsheet';
  const hits = yours();
  data.skillQ = '';
  assert.ok(hits.length > 0 && hits.length < all, 'a body word narrows the list');
  assert.ok(hits.every(s => s.text.toLowerCase().includes('spreadsheet')));
});

// Under All the Data tab leads with the folders whose tables a registry
// declares, so its first screen shows marks and colours rather than the grey
// of tables nothing declares (owner, 2026-10-24).
test('the Data tab lists folders holding a declared column first', async () => {
  await data.loadPropsReg();
  const old = { mapTab: data.mapTab, dataCensus: data.dataCensus, dataScope: data.dataScope };
  try {
    const raw = readFileSync(path.join(repoRoot, 'data', 'csv-census.csv'), 'utf8');
    const files = window.Csv.rows(raw).map(r => ({ repo: data.hub(), ref: 'main', path: r.path, rows: +r.rows,
      columns: +r.columns, bytes: +r.bytes, headers: JSON.parse(r.headers) }));
    Object.assign(data, { mapTab: 'data', dataScope: '',
      dataCensus: [{ repo: data.hub(), ref: 'main', path: 'data/csv-census.csv', state: 'declared', files }] });
    const declared = data.tableGroups.map(g => g.tables.some(t => t.cols.some(c => c.primitive)));
    assert.ok(declared.includes(false), 'some folder holds only undeclared tables, or the order proves nothing');
    assert.ok(declared[0], 'the first folder holds a declared column');
    assert.equal(declared.lastIndexOf(true), declared.indexOf(false) - 1, 'no declared folder follows an undeclared one');
  } finally { Object.assign(data, old); }
});

test('every field the Data tab reads off a registry exists on a registry row', async () => {
  await data.loadPropsReg();
  const row = data.registryRows[0];
  assert.ok(row, 'a row to check the markup against');

  const src = readFileSync(path.join(repoRoot, 'lib', 'alpineComponents', 'map.js'), 'utf8');
  const start = src.indexOf('data-map-tables>');
  assert.ok(start > 0, 'the Data section is findable in the template');
  const section = src.slice(start, src.indexOf('</section>', start));

  const read = [...new Set([...section.matchAll(/\breg\.([A-Za-z_$][\w$]*)/g)].map(m => m[1]))];
  assert.ok(read.length > 5, 'the section reads several fields off the row');
  const missing = read.filter(f => !(f in row));
  assert.equal(missing.join(', '), '', 'markup reads fields the row does not carry: ' + missing.join(', '));
});


// ── The CSV rendition ────────────────────────────────────────────────────
// The deck's markdown path renders a registry as a table, and the risk in that
// conversion is not layout: it is a cell being READ as markdown. docs/ holds a
// dozen registries and several of them describe markdown, so the first pass
// turned a registry's own `[caption](url)` into a link labelled "caption",
// which is a file misreporting itself in the one view meant to show it whole.

test('a registry converts to a table with a delimiter row', () => {
  const md = data.csvToMarkdown('a,b\nx,y\n');
  assert.deepEqual(md.split('\n'), ['| a | b |', '| --- | --- |', '| x | y |']);
});

test('a cell is data, so its markdown is escaped rather than run', () => {
  const md = data.csvToMarkdown('key,use\nk,"Explicit [caption](url), **bold**, a_b and `code`"\n');
  assert.match(md, /\\\[caption\\\]\(url\)/, 'brackets survive as brackets');
  assert.match(md, /\\\*\\\*bold\\\*\\\*/, 'asterisks are not emphasis');
  assert.match(md, /a\\_b/, 'an underscore in an identifier is not emphasis');
  assert.match(md, /\\`code\\`/, 'a backtick is not a code span');
});

test('a pipe inside a cell does not split the row', () => {
  // A registry can carry `#gz= | #gh=` in one field; unescaped it would read
  // as two columns and shift every cell after it.
  const md = data.csvToMarkdown('key,form\nk,"#gz= | #gh="\n');
  const row = md.split('\n')[2];
  assert.equal(row, '| k | #gz= \\| #gh= |');
  assert.equal(row.split(/(?<!\\)\|/).length - 2, 2, 'two columns, not three');
});

test('a ragged row is padded to the widest, never truncated to the header', () => {
  // A row with a field the header does not name is a file that has drifted, and
  // dropping the field would hide the drift.
  const md = data.csvToMarkdown('a,b\nx,y,z\n');
  assert.deepEqual(md.split('\n'), ['| a | b |   |', '| --- | --- | --- |', '| x | y | z |']);
});

test('what is not a table declines rather than rendering as one', () => {
  // The caller falls back to the source rendition on null, so a one-column or
  // header-only file stays what it is.
  assert.equal(data.csvToMarkdown('just a header\n'), null, 'no rows');
  assert.equal(data.csvToMarkdown('one\ncolumn\n'), null, 'one column is a list');
  assert.equal(data.csvToMarkdown(''), null);
});

// Proposals on the page: the reading deck labels the paragraph each pending
// edit would change. A Text proposal names a whole block; a documentation
// call's edit names a phrase, widened here to the block it sits in. Matched on
// rendered text, so the real marked renders both the document and the block.
test('the reading deck labels the paragraph a pending edit would change', async () => {
  const { marked } = await import('marked');
  const prior = window.marked;
  window.marked = marked;
  // A call's edit opens as a change container, so md-diff's renderer and its
  // two kits are here as they are in md-diff.test.mjs.
  window.Diff ||= await import('diff');
  for (const f of ['lib/kits/guide-render.js', 'lib/kits/swipe-deck.js', 'lib/kits/md-diff.js'])
    new window.Function(readFileSync(path.join(repoRoot, f), 'utf8'))();
  const md = '# Title\n\nKeep this paragraph.\n\nAn **old** paragraph to tighten.\n\nA paragraph with a phrase here inside.\n';
  const box = window.document.createElement('div');
  box.innerHTML = marked.parse(md);
  window.document.body.append(box);   // a container opens only on a connected paragraph
  data.docPending = new Map([['docs/x.md', {
    staged: 1, calls: [{ id: 'c1', kind: 'documentation', question: 'Fix the phrase?', why: 'general',
      edits: [{ from: 'a phrase here', to: 'a better phrase', why: 'the old phrase misleads' }] }],
    items: [{ from: 'An **old** paragraph to tighten.', to: 'A paragraph, tightened.', kind: 'tighten',
      purpose: 'tighten', gloss: 'Remove words.', author: 'Claude', basis: 'https://example.com/run' }],
  }]]);
  try {
    const n = await data.markDeckProposals(box, 'docs/x.md', md);
    assert.equal(n, 2, 'both edits find their paragraph');
    const chips = [...box.querySelectorAll('[data-deck-proposal]')];
    assert.deepEqual(chips.map(c => c.dataset.deckProposal), ['tighten', 'call']);
    assert.match(chips[0].parentElement.textContent, /paragraph to tighten/);
    assert.match(chips[1].parentElement.textContent, /phrase here inside/);
    const edits = data.deckEdits('docs/x.md');
    const call = edits.find(e => e.kind === 'call');
    assert.equal(call.why, 'the old phrase misleads', "a call edit's own reason wins over the call's");
    const note = data.deckProposalNote({ ...edits[0], notes: [{ by: 'owner', at: 't', note: 'check the tone' }] }).textContent;
    assert.doesNotMatch(note, /Remove words/, "a purpose's general definition is not a note");
    assert.match(note, /check the tone/, 'a comment left on the proposal is');
    assert.doesNotMatch(note, /Claude/, 'the proposer is the signature pill\'s, not the note\'s');
    const sign = data.deckProposalSign(edits[0]);
    assert.ok(sign?.matches('[data-deck-proposal-sign]'), 'a proposal with an author or a basis is signed');
    assert.equal(data.deckProposalSign({ ...edits[0], author: '', basis: '' }), null, 'one with neither is not');
    assert.equal(data.deckEdits('docs/none.md').length, 0);
  } finally {
    data.docPending = null;
    if (prior === undefined) delete window.marked; else window.marked = prior;
  }
});

// Answering a documentation call where it is read: each edit confirmed or
// discarded from its paragraph or the call's sheet, and one answer line
// recorded beside the call with the confirmed edits as a patch, through
// kits/call-answer.js. Nothing commits the document.
test('a call is answered from the Docs deck: decisions, notes, a patch of the confirmed edits, and no commit', async () => {
  const { marked } = await import('marked');
  const Diff = await import('diff');
  const prior = { marked: window.marked, gh: window.gh, GH: window.GH };
  window.marked = marked;
  window.Diff = Diff;
  for (const f of ['lib/kits/guide-render.js', 'lib/kits/swipe-deck.js', 'lib/kits/md-diff.js', 'lib/kits/call-answer.js', 'lib/kits/md-surface.js'])
    new window.Function(readFileSync(path.join(repoRoot, f), 'utf8'))();
  const md = '# Title\n\nKeep this paragraph.\n\nA paragraph with a phrase here inside.\n\nAn ending to drop.\n';
  const call = { id: 'c-test', kind: 'documentation', question: 'Apply 3 edits to docs/x.md?', pr: 'mehrlander/web-tools#9',
    file: 'mehrlander/web-tools@main:docs/x.md', _repo: 'mehrlander/web-tools-private', _ref: 'main', _path: 'user-calls/c-test.json',
    edits: [{ from: 'a phrase here', to: 'a better phrase', why: 'the phrase misleads' },
            { from: 'An ending to drop.', to: 'A kept ending.' },
            { from: 'not in the file', to: 'anything' }] };
  const posted = [], wrote = [];
  window.UserCallForm = { prOf: () => ({ slug: 'mehrlander/web-tools', n: 9 }),
                          postAnswer: async (o) => { posted.push(o); return o.entry; } };
  window.UserCalls = { where: (c) => c._repo + ':' + c._path, href: () => '#dictate', clear() {} };
  window.GH = class extends prior.GH {
    async get(p) { return p === 'docs/x.md' ? { text: md } : super.get(p); }
    async req(p, o) { wrote.push(p); return {}; }
  };
  window.gh = { load: async () => {} };
  const box = window.document.createElement('div');
  box.dataset.deckContent = '';
  box.innerHTML = marked.parse(md);
  const host = window.document.createElement('div');
  const slide = window.document.createElement('div');
  slide.append(box);
  window.document.body.append(slide);
  const actionsSet = [];
  data._deck = { el: host, deck: { active: () => 0, track: { children: [slide] } }, setActions: (a) => actionsSet.push(a) };
  data._deckFiles = [{ path: 'docs/x.md' }];
  data.docPending = new Map([['docs/x.md', { staged: 0, items: [], calls: [call] }]]);
  data._callAns = null;
  try { window.localStorage.removeItem('map:call-answer:c-test'); } catch {}
  try {
    assert.equal(await data.markDeckProposals(box, 'docs/x.md', md), 2, 'the two edits the file holds are labelled');
    assert.ok(data.deckActions('docs/x.md').some(a => a.title === 'User call'), 'the header can open the sheet');
    // From the container's chip, which stands in md-diff's index: Confirm.
    const chip = box.querySelector('[data-call-edit="c-test:0"]');
    assert.ok(chip.closest('.md-diff-change')?.querySelector('.md-diff-idx.hidden'), "the chip takes the index's place");
    chip.querySelector('[data-act="confirmed"]').click();
    assert.equal(chip.dataset.callDecision, 'confirmed');
    await data.openCallSheet(call, 'docs/x.md');
    const sheet = host.querySelector('[data-call-sheet]');
    assert.ok(sheet, 'the sheet opens on the deck');
    assert.deepEqual([...data.callDecisions(call)], ['confirmed', 'open', 'stale'], 'an edit the file lacks keeps its standing');
    assert.equal(sheet.querySelectorAll('[data-call-set]').length, 0, 'a drawn edit is decided on its chip, a stale one not at all');
    assert.ok(sheet.querySelector('[data-decision="stale"]'), 'the edit the file lacks shows its standing');
    assert.equal(sheet.querySelector('[data-call-answer-note]').value, 'Apply the verdicts as given.', 'Send speaks for itself');
    // A walk: stepping keeps the sheet and marks the edit's row.
    data.stepCallEdit(call, 1);
    data.stepCallEdit(call, 1);
    assert.ok(host.querySelector('[data-call-sheet]'), 'the sheet stays open while the reader moves');
    assert.equal(host.querySelector('[data-call-here]')?.dataset.callRow, '1');
    assert.match(host.querySelector('[data-call-at]').textContent, /2\/3/);
    assert.equal(data.docCallCount, 0, 'counted against the registry, which has no docs/x.md');
    // From edit 2's chip: discard, with a note; then a note on the answer.
    const chip2 = box.querySelector('[data-call-edit="c-test:1"]');
    chip2.querySelector('[data-act="discarded"]').click();
    chip2.querySelector('[data-act="note"]').click();
    const ta = box.querySelector('[data-call-edit-box="c-test:1"] [data-call-note-box] textarea');
    ta.value = 'keep the ending';
    ta.dispatchEvent(new window.Event('input'));
    ta.dispatchEvent(new window.Event('blur'));
    assert.match(box.querySelector('[data-call-edit-box="c-test:1"] [data-call-note-box]').textContent, /keep the ending/);
    assert.ok(host.querySelector('[data-call-row="1"] [data-call-note-mark]'), 'the sheet marks the row with a note');
    const say = host.querySelector('[data-call-answer-note]');
    say.value = 'Good call.';
    say.dispatchEvent(new window.Event('input'));
    assert.equal(box.querySelector('[data-call-edit="c-test:1"]').dataset.callDecision, 'discarded', 'the sheet repaints the paragraph');
    assert.match(host.querySelector('[data-call-tally]').textContent, /1 confirmed, 1 discarded, 1 stale/);
    // The draft outlives a reload of the view.
    data._callAns = null;
    assert.deepEqual([...data.callState(call).decisions], ['confirmed', 'discarded', 'open'], 'the draft outlives a reload');
    data._callAns = null;
    await data.openCallSheet(call, 'docs/x.md');
    window.TOKEN = 'a-token';
    await data.recordCallAnswer(call);
    assert.equal(posted.length, 1, 'one line is recorded');
    const line = posted[0].entry;
    assert.equal(posted[0].path, 'user-calls/c-test.answers.jsonl');
    assert.equal(line.answer, '1 confirmed, 1 discarded, 1 stale');
    assert.equal(line.note, 'Good call.');
    assert.deepEqual(JSON.parse(JSON.stringify(line.decisions)), [{ edit: 1, decision: 'confirmed' }, { edit: 2, decision: 'discarded', note: 'keep the ending' },
                                      { edit: 3, decision: 'stale' }]);
    assert.equal(line.apply, 'session');
    assert.match(line.patch, /^diff --git a\/docs\/x\.md b\/docs\/x\.md/);
    assert.match(line.patch, /\+A paragraph with a better phrase inside\./, 'the confirmed edit is in the patch');
    assert.doesNotMatch(line.patch, /A kept ending/, 'the discarded one is not');
    assert.ok(posted[0].pr, 'posted on the PR, the default for a call that names one');
    assert.match(posted[0].comment, /answered in the Docs tab/);
    assert.deepEqual(wrote, [], 'nothing was committed');
    // Answered, the call is off the deck.
    assert.equal(host.querySelector('[data-call-sheet]'), null);
    assert.equal(box.querySelector('[data-call-edit]'), null);
    assert.equal(data.docPending.has('docs/x.md'), false);
    assert.equal(window.localStorage.getItem('map:call-answer:c-test'), null);
  } finally {
    data.closeCallSheet();
    data._deck = null; data._deckFiles = null; data.docPending = null; data._callAns = null;
    window.TOKEN = 'ignored-in-test';
    for (const k of ['marked', 'gh', 'GH']) { if (prior[k] === undefined) delete window[k]; else window[k] = prior[k]; }
    delete window.UserCallForm; delete window.UserCalls;
  }
});

// Each note on a call's edit is for a kind, correct or clarify, and every
// note shows on the edit's mark, corrections first; a `why` alone is one note
// of no kind, and past four notes the rest fold into a "+n" that lists them.
test("a call edit's mark shows a glyph per note, corrections first, and folds only past four", () => {
  const note = (kind, text) => ({ kind, text });
  const call = { id: 'k-test', question: 'Q?', edits: [
    { from: 'a', to: 'b', notes: [note('clarify', 'reworded'), note('correct', 'was false')] },
    { from: 'c', to: 'd', why: 'an old call' },
    { from: 'e', to: 'f', notes: [1, 2, 3, 4, 5].map(n => note('clarify', 'n' + n)) },
  ] };
  data._callAns = null;
  const kinds = (i) => {
    const chip = window.document.createElement('div');
    data.paintCallChip(chip, call, i);
    return { glyphs: [...chip.querySelectorAll('[data-call-kind]')].map(g => g.dataset.callKind),
             tips: [...chip.querySelectorAll('[data-call-kind]')].map(g => g.dataset.titleTip),
             leads: [...chip.querySelectorAll('[data-call-kind]')].map(g => g.dataset.titleTipLead || ''),
             more: chip.querySelector('[data-call-kinds] span')?.dataset.titleTip || '' };
  };
  const mixed = kinds(0);
  assert.deepEqual(mixed.glyphs, ['correct', 'clarify'], 'both shown, the correction first');
  assert.deepEqual(mixed.tips, ['was false', 'reworded']);
  assert.deepEqual(mixed.leads, ['Correct', 'Clarify'], 'each tip leads with its kind, drawn as a pill');
  assert.deepEqual(kinds(1).glyphs, ['none'], 'a why is one note of no kind');
  const many = kinds(2);
  assert.equal(many.glyphs.length, 3);
  assert.equal(many.more, 'Clarify: n4; Clarify: n5', 'nothing is dropped: the fold lists the rest');
  data._callAns = null;
});

test('a proposal basis is read into fields, and its tip counts from the collection', () => {
  if (!window.TextCollection) new window.Function(readFileSync(path.join(repoRoot, 'lib/kits/text-collection.js'), 'utf8'))();
  const RUN = 'https://github.com/example/notes/blob/main/projects/text/runs/2026-09-27-doc-simplification/README.md';
  assert.deepEqual({ ...data.basisOf(RUN) }, { kind: 'run', run: '2026-09-27-doc-simplification', date: '2026-09-27',
    name: 'Doc simplification run', short: 'Sep 27' });
  assert.deepEqual({ ...data.basisOf('https://github.com/mehrlander/web-tools/pull/807') },
    { kind: 'pr', repo: 'mehrlander/web-tools', name: 'PR #807', short: '#807' });
  assert.equal(data.basisOf(''), null);
  const e = { path: 'docs/x.md', author: 'Claude', purpose: 'tighten', kind: 'tighten', basis: RUN };
  const counted = data.deckSignBody(e, { proposals: 562, files: [{ repo: data.hub(), path: 'docs/x.md', proposals: 117 }],
    repos: ['a', 'b', 'c', 'd'], by_purpose: { update: 108, tighten: 419 }, by_author: { Claude: 562 }, rejected: 2, notes: 1 });
  const fields = Object.fromEntries([...counted.querySelectorAll('dt')].map(dt => [dt.textContent, dt.nextElementSibling.textContent]));
  assert.deepEqual(fields, { 'Proposed by': 'Claude', Purpose: 'tighten', 'Run date': '2026-09-27',
    Filed: '562 proposals · 1 document · 4 repos', Purposes: 'tighten 419 · update 108',
    'This document': '117 filed · 0 pending', Reviews: '2 rejected · 1 comment' });
  assert.match(counted.querySelector('a').getAttribute('href'), /text-lab\.html\?pane=runs&run=2026-09-27-doc-simplification$/,
    'the run opens in Text Lab, never on GitHub');
  assert.equal(data.deckSignBody({ ...e, basis: 'https://github.com/mehrlander/web-tools/pull/807' }, null).querySelector('a'), null,
    'a pull request basis links nowhere');
});

// Apply swaps one block in the file as main holds it and commits with the sha
// it read; a paragraph that is not there exactly once is refused, never
// overwritten.
test('Apply commits the one block with the sha it read, and refuses what moved', async () => {
  const realGH = window.GH, realToken = window.TOKEN;
  const file = '# T\n\nKeep.\n\nThe old paragraph.\n';
  const puts = [];
  window.GH = class {
    constructor(o) { this.o = o; }
    async get() { return { text: file, sha: 'blob1' }; }
    async req(p, o) { puts.push({ p, body: JSON.parse(o.body) }); return { commit: { sha: 'c0ffee1234' } }; }
  };
  window.GH.FRESH = { cache: 'no-store' };
  withBase64(window.GH);   // the write encodes through gh-api.js's GH.toBase64
  window.TOKEN = 'gh_test';
  try {
    const sha = await data.commitBlockSwap('docs/x.md', 'The old paragraph.', 'The new paragraph.', 'msg via Web Tools');
    assert.equal(sha, 'c0ffee1234');
    assert.equal(puts.length, 1);
    assert.equal(puts[0].body.sha, 'blob1', 'guarded by the blob it read');
    assert.equal(puts[0].body.branch, 'main');
    assert.equal(Buffer.from(puts[0].body.content, 'base64').toString('utf8'), '# T\n\nKeep.\n\nThe new paragraph.\n');
    await assert.rejects(data.commitBlockSwap('docs/x.md', 'Not in the file.', 'x', 'm'), /changed on main/);
  } finally {
    window.GH = realGH;
    if (realToken === undefined) delete window.TOKEN; else window.TOKEN = realToken;
  }
});

test('Peeves searches the real list and preserves repository identity in its references', async () => {
  await data.loadPeeves();
  const before = data.peeveQ;
  try {
    data.peeveQ = 'accordions';
    assert.deepEqual(Array.from(data.peeveRows, p => p.id), ['P52']);
    data.peeveQ = 'no such peeve';
    assert.equal(data.peeveRows.length, 0);
    const source = data.peeveReference(data.peevesReg.find(p => p.id === 'P02'));
    assert.equal(source.repo, 'mehrlander/home');
    assert.equal(source.path, 'CLAUDE.md');
    assert.equal(source.href, 'https://github.com/' + source.repo + '/blob/main/CLAUDE.md');
    const hub = data.peeveReference(data.peevesReg.find(p => p.id === 'P42'));
    assert.equal(hub.repo, 'mehrlander/web-tools');
    assert.equal(hub.path, 'skills/html-style/SKILL.md');
    assert.equal(data.peeveReference(data.peevesReg.find(p => p.id === 'P52')), null);
  } finally { data.peeveQ = before; }
});

test('A peeve detail labels references without claiming resolution and escapes source text', () => {
  const p = data.peevesReg.find(p => p.id === 'P42');
  const html = data.peeveCard({ ...p, peeve: '<img src=x onerror=alert(1)>' });
  assert.match(html, /References/);
  assert.match(html, /data-peeve-ref="skills\/html-style\/SKILL.md"/);
  assert.match(html, /&lt;img/);
  assert.doesNotMatch(html, /<img|written in|aria-expanded|unaddressed/);
});

test('Peeves presents the reviewed list and resolves merged IDs through their retained entry', () => {
  const before = data.peeveQ;
  try {
    data.peeveQ = '';
    assert.equal(data.peeveRows.length, 35);
    const names = Array.from(data.peeveRows, p => p.name);
    assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)), 'all active entries share one alphabetical list');
    assert.equal(data.peeveRows.find(p => p.id === 'P10').name, 'Term loading');
    assert.equal(data.peeveRows.find(p => p.id === 'P23').name, 'Missing links');
    assert.equal(data.peeveRows.find(p => p.id === 'P22').name, 'Raw options');
    assert.equal(data.peeveRows.find(p => p.id === 'P16').name, 'Subtle veering');
    assert.equal(data.peeveRows.find(p => p.id === 'P36').name, 'Micromanaged handoffs');
    assert.match(data.peeveRows.find(p => p.id === 'P16').peeve, /discover the departure later/);
    data.peeveQ = 'P45';
    assert.deepEqual(Array.from(data.peeveRows, p => [p.id, p.name]), [['P33', 'Reinventing the wheel']]);
    const html = data.peeveCard(data.peeveRows[0]);
    assert.match(html, /skills\/html-style\/SKILL.md/);
    assert.match(html, /Combined entries/);
    assert.match(html, /a one-off control where a kit exists/);
    const spacing = data.peeveCard(data.peevesReg.find(p => p.id === 'P44'));
    assert.equal((spacing.match(/data-peeve-ref="skills\/html-style\/SKILL.md"/g) || []).length, 1);
    assert.doesNotMatch(spacing, /the reading-column hook refuses/);
    data.peeveQ = 'page-design';
    assert.ok(data.peeveRows.some(p => p.id === 'P33'), 'an absorbed area finds its retained entry');
    data.peeveQ = 'P11';
    assert.deepEqual(Array.from(data.peeveRows, p => p.id), ['P10']);
    data.peeveQ = 'P03';
    assert.deepEqual(Array.from(data.peeveRows, p => p.id), ['P10'], 'the old jargon ID still finds Term loading');
    data.peeveQ = 'P46';
    assert.equal(data.peeveRows.length, 0, 'guidance remains outside the short list');
    data.peeveQ = 'Shallow defense';
    assert.match(data.peeveRows[0].peeve, /justification and still be bad/);
  } finally { data.peeveQ = before; }
});

test('a consolidation combines private quotes from original IDs once and escapes their text', () => {
  const previous = data.peeveQuotes;
  const quote = { quote: '<script>source correction</script>', session: '2026-10-27-deadbeef', short: 'deadbeef' };
  try {
    data.peeveQuotes = { P23: [quote], P24: [quote, { ...quote, quote: 'A second correction.' }] };
    const html = data.peeveCard(data.peevesReg.find(p => p.id === 'P23'));
    assert.equal((html.match(/source correction/g) || []).length, 1);
    assert.match(html, /data-peeve-source="P24"/);
    assert.match(html, /A second correction/);
    assert.match(html, /&lt;script&gt;/);
    assert.doesNotMatch(html, /<script>/);
  } finally { data.peeveQuotes = previous; }
});

test('a rejected or applied proposal leaves the row count and the paragraph', () => {
  const e = { path: 'docs/x.md', kind: 'tighten', from: 'A.', to: 'B.' };
  data.docPending = new Map([['docs/x.md', { staged: 2, calls: [], items: [{ from: 'A.', to: 'B.' }, { from: 'C.', to: 'D.' }] }]]);
  const el = window.document.createElement('p');
  el.textContent = 'A.';
  const chip = window.document.createElement('button');
  chip.dataset.deckProposal = 'tighten';
  el.append(chip);
  el.classList.add('outline');
  try {
    data.retireDeckProposal(e, el);
    assert.equal(data.docPending.get('docs/x.md').staged, 1);
    assert.equal(el.querySelector('[data-deck-proposal]'), null);
    assert.ok(!el.classList.contains('outline'));
    data.retireDeckProposal(e, el, true);
    assert.equal(data.docPending.get('docs/x.md').staged, 2, 'an Undo puts it back');
  } finally { data.docPending = null; }
});

// The Scheduled tab's editor opens a schedule in the pickers it fits, writes
// the cron the pickers name, and saves by rewriting one row's two cells in the
// registry file as read, guarded by its sha; a row that moved is refused.
test('a schedule edit rewrites one registry row, guarded by the sha it read', async () => {
  const realGH = window.GH, realToken = window.TOKEN;
  const file = 'id,keeps,watches,runner,entry,schedule,with,authority,budget,findings_to,status\n'
    + 'statutes-rcw,"The copies, kept",w,hosted,mehrlander/web-tools@main:.github/workflows/scheduled-tasks.yml,0 14 * * 1,,observe,25,notes,dry\n'
    + 'wsl-fetch,k,w,hosted,mehrlander/web-tools@main:.github/workflows/wsl-fetch.yml,0 9 1 * *,biennium=;full=true,ingest,,none,on\n';
  const puts = [];
  window.GH = class {
    constructor(o) { this.o = o; }
    async get() { return { text: file, sha: 'blob7' }; }
    async req(p, o) { puts.push({ p, body: JSON.parse(o.body) }); return { commit: { sha: 'c1' } }; }
  };
  window.GH.FRESH = { cache: 'no-store' };
  withBase64(window.GH);   // the write encodes through gh-api.js's GH.toBase64
  window.TOKEN = 'gh_test';
  try {
    const t = window.Csv.rows(file)[0];
    const expectedOpen = data.schedNext(data.schedCron('0 14 * * 1'));
    const localPickerForUtc = (dow, hour) => {
      const now = new Date(), u = new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1, hour, 0));
      u.setUTCDate(1 + ((dow - u.getUTCDay() + 7) % 7));
      return { dow: u.getDay(), hour: u.getHours() };
    };
    data.schedEditOpen(t);
    assert.deepEqual([data.schedEdit.freq, data.schedEdit.dow, data.schedEdit.hour, data.schedEdit.status],
      ['weekly', expectedOpen.getDay(), expectedOpen.getHours(), 'dry'],
      'a weekly cron opens in the weekly pickers, at its own day and hour');
    assert.equal(data.schedEditCron(), '0 14 * * 1', 'opening rewrites nothing');
    Object.assign(data.schedEdit, { ...localPickerForUtc(2, 9), status: 'on' });
    assert.equal(data.schedEditCron(), '0 9 * * 2');
    assert.match(data.schedEditPreview().text, /^Weekly, Tuesdays at 09:00 UTC \(0 9 \* \* 2\); next .*, on\.$/);
    await data.schedSave(t);
    assert.equal(data.schedEdit, null, 'a saved edit closes');
    assert.equal(puts.length, 1);
    const body = puts[0].body;
    assert.equal(puts[0].p, 'contents/data/design/scheduled-tasks.csv');
    assert.equal(body.sha, 'blob7');
    assert.equal(body.branch, 'main');
    assert.equal(body.message, 'Schedule statutes-rcw: Weekly, Tuesdays at 09:00 UTC, on via Web Tools');
    const lines = Buffer.from(body.content, 'base64').toString('utf8').split('\n');
    const before = file.split('\n');
    assert.equal(lines[1], before[1].replace('0 14 * * 1', '0 9 * * 2').replace(/dry$/, 'on'), 'two cells change, the quoted one stays quoted');
    assert.deepEqual([lines[0], lines[2], lines[3]], [before[0], before[2], before[3]], 'every other line is untouched');
    // The tab now holds what it wrote, and the file still holds what it read,
    // so a second save from this tab is refused rather than overwriting.
    data.schedEditOpen(t);
    data.schedEdit.freq = 'hourly';
    await data.schedSave(t);
    assert.match(data.schedEdit.err, /the row changed since this tab read it/);
    assert.equal(puts.length, 1);
    // A cron the pickers cannot express opens as cron.
    data.schedEditOpen({ ...t, schedule: '*/15 3-5 * * *' });
    assert.equal(data.schedEdit.freq, 'cron');
    assert.equal(data.schedEditCron(), '*/15 3-5 * * *');
    data.schedEdit.cron = '7d';
    assert.equal(data.schedEditPreview().warn, true);
  } finally {
    data.schedEdit = null;
    window.GH = realGH;
    if (realToken === undefined) delete window.TOKEN; else window.TOKEN = realToken;
  }
});
