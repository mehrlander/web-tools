// kits/list-facets.js, the facet declaration a list draws its filter rows and
// its grouping from (inquiry list-grouping-crz1pn): a pick narrows by one
// facet and each filter's counts leave out its own pick, grouping nests at
// most two levels in the facet's rank with the record-less last, a third
// level replaces the inner one, and the address form round-trips with the
// default left out and flat written as none.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const window = {};
globalThis.window = window;
new Function(readFileSync(path.join(repoRoot, 'lib/kits/list-facets.js'), 'utf8'))();
const L = window.ListFacets;

const rows = [
  { id: 'a', status: 'open', program: 'content', lead: 'x' },
  { id: 'b', status: 'closed', program: 'content', lead: 'y' },
  { id: 'c', status: 'open', program: '', lead: 'x' },
  { id: 'd', status: 'draft', program: 'sessions', lead: 'x' },
];
const RANK = ['draft', 'open', 'closed'];
const facets = [
  { key: 'status', value: (r) => r.status, group: true, rank: (v) => RANK.indexOf(v) },
  { key: 'program', value: (r) => r.program, filter: true, group: true },
  { key: 'lead', value: (r) => r.lead, filter: true, group: true },
];

test('a pick narrows by its facet, NONE picks the rows without the field', () => {
  assert.deepEqual(L.filter(rows, facets, { program: 'content' }).map((r) => r.id), ['a', 'b']);
  assert.deepEqual(L.filter(rows, facets, { program: L.NONE }).map((r) => r.id), ['c']);
  assert.deepEqual(L.filter(rows, facets, { lead: 'x' }, (r) => r.id !== 'a').map((r) => r.id), ['c', 'd']);
});

test('each filter counts the rows the other picks leave, its own pick kept', () => {
  const by = L.counts(rows, facets, { program: 'content', lead: 'z' });
  assert.deepEqual(Object.fromEntries(by.program), { content: 0 });
  assert.deepEqual(Object.fromEntries(by.lead), { x: 1, y: 1, z: 0 });
  assert.equal(by.status, undefined, 'a group-only facet draws no filter row');
});

test('groups nest by rank with NONE last, rows kept in the order given', () => {
  const g = L.group(rows, facets, ['status']);
  assert.deepEqual(g.map((x) => [x.value, x.rows.map((r) => r.id)]), [['draft', ['d']], ['open', ['a', 'c']], ['closed', ['b']]]);
  assert.equal(g[0].groups, null);
  const n = L.group(rows, facets, ['program', 'status']);
  assert.deepEqual(n.map((x) => x.value), ['content', 'sessions', L.NONE]);
  assert.deepEqual(n[0].groups.map((x) => [x.key, x.value, x.rows.length]), [['status', 'open', 1], ['status', 'closed', 1]]);
});

test('swap sets one level, trading places with a facet already in force', () => {
  assert.deepEqual(L.swap(['status', 'program'], 1, 'lead'), ['status', 'lead']);
  assert.deepEqual(L.swap(['status', 'program'], 0, 'program'), ['program', 'status']);
  const keys = ['status'];
  assert.equal(L.swap(keys, 0, 'status'), keys, 'the same facet leaves the keys as they were');
});

test('toggle adds, removes, and replaces the inner level at DEPTH', () => {
  assert.equal(L.DEPTH, 2);
  assert.deepEqual(L.toggle(['status'], 'program'), ['status', 'program']);
  assert.deepEqual(L.toggle(['status', 'program'], 'status'), ['program']);
  assert.deepEqual(L.toggle(['status', 'program'], 'lead'), ['status', 'lead']);
  assert.deepEqual(L.toggle([], 'lead'), ['lead']);
});

test('the address form: default left out, flat as none, unknown keys dropped', () => {
  const dflt = ['status'];
  assert.equal(L.stamp(['status'], dflt), '');
  assert.equal(L.stamp([], dflt), 'none');
  assert.equal(L.stamp(['program', 'lead'], dflt), 'program,lead');
  assert.deepEqual(L.read('', facets, dflt), ['status']);
  assert.deepEqual(L.read(undefined, facets, dflt), ['status']);
  assert.deepEqual(L.read('none', facets, dflt), []);
  assert.deepEqual(L.read('program,bogus,lead,status', facets, dflt), ['program', 'lead']);
  for (const keys of [[], ['status'], ['lead', 'status']]) assert.deepEqual(L.read(L.stamp(keys, dflt), facets, dflt), keys);
});

test('a pill drop groups by a dropped label and ungroups a level dropped away, and says so', () => {
  const keys = ['status'];
  assert.deepEqual(L.drop(keys, { key: 'program', from: 'row', zone: 'list' }), ['status', 'program']);
  assert.deepEqual(L.drop(keys, { key: 'program', from: 'row', zone: 'group' }), ['status', 'program'], 'the Group row takes a label too');
  assert.equal(L.drop(keys, { key: 'program', from: 'row', zone: '' }), keys, 'a label dropped elsewhere changes nothing');
  assert.equal(L.drop(keys, { key: 'status', from: 'row', zone: 'list' }), keys, 'a facet already grouped stays');
  assert.deepEqual(L.drop(keys, { key: 'status', from: 'group', zone: '' }), []);
  assert.equal(L.drop(keys, { key: 'status', from: 'group', zone: 'list' }), keys, 'a level dropped back in stays');
  const label = (k) => ({ status: 'Status', program: 'Program', lead: 'Lead' }[k]);
  assert.deepEqual(L.tag(keys, { key: 'program', from: 'row', zone: 'list' }, label), { text: 'group by status › program', away: false });
  assert.deepEqual(L.tag(['status', 'program'], { key: 'lead', from: 'row', zone: 'list' }, label), { text: 'group by status › lead in place of program', away: false });
  assert.deepEqual(L.tag(keys, { key: 'status', from: 'group', zone: '' }, label), { text: 'ungroup', away: true });
  assert.equal(L.tag(keys, { key: 'program', from: 'row', zone: '' }, label), null);
  assert.match(L.groupRow({ slot: 'data-x' }), /data-pill-zone="group"[\s\S]*data-pill-from="group"/);
  assert.deepEqual(L.drop(keys, { key: 'program', from: 'add', zone: 'list' }), ['status', 'program'], 'a Group row facet not in force, dragged into the list, groups');
  assert.equal(L.drop(keys, { key: 'program', from: 'add', zone: '' }), keys, 'and dropped elsewhere changes nothing');
  assert.deepEqual(L.tag(keys, { key: 'program', from: 'add', zone: 'list' }, label), { text: 'group by status › program', away: false });
  const off = L.groupRow().match(/<button[^>]*data-group-off[\s\S]*?<\/button>/)[0];
  assert.match(off, /:data-pill-drag="k" data-pill-from="add" :data-pill-scope="dragScope"/, 'an off pill drags');
  assert.match(off, /select-none/, 'and lifts on a long press rather than selecting its text');
  assert.doesNotMatch(off, /ph-plus/, 'without a plus');
  assert.match(L.groupRow().match(/<button[^>]*data-group-on[\s\S]*?<\/button>/)[0], /ph-x/, 'an on pill keeps its x');
});

test("a facet's values come with their counts, in its groups' order", () => {
  assert.deepEqual(L.values(rows, facets[0]), [['draft', 1], ['open', 2], ['closed', 1]]);
  assert.deepEqual(L.values(rows, facets[1]), [['content', 2], ['sessions', 1], [L.NONE, 1]], 'the record-less last');
});

test('set-valued facets match each member and count each document once per member', () => {
  const f = { key: 'author', value: (r) => r.authors, filter: true, group: true };
  const docs = [
    { id: 'shared', authors: ['claude', 'codex', 'codex'], repo: 'a' },
    { id: 'gemini', authors: ['gemini'], repo: 'b' },
    { id: 'missing', authors: [], repo: 'a' },
    { id: 'empty', authors: [null, ''], repo: 'a' },
  ];
  const fs = [f, { key: 'repo', value: (r) => r.repo, filter: true, group: true }];
  assert.deepEqual(L.filter(docs, fs, { author: 'codex' }).map((r) => r.id), ['shared']);
  assert.deepEqual(L.filter(docs, fs, { author: L.NONE }).map((r) => r.id), ['missing', 'empty']);
  assert.deepEqual(Object.fromEntries(L.counts(docs, fs, { repo: 'a', author: 'gemini' }).author),
    { claude: 1, codex: 1, '-': 2, gemini: 0 });
  assert.deepEqual(L.values(docs, f), [['claude', 1], ['codex', 1], ['gemini', 1], ['-', 2]]);
  assert.deepEqual(L.group(docs, fs, ['author']).map((g) => [g.value, g.rows.map((r) => r.id)]),
    [['claude', ['shared']], ['codex', ['shared']], ['gemini', ['gemini']], ['-', ['missing', 'empty']]]);
});

test('a pill placed at a level moves or adds it there, within the depth', () => {
  assert.deepEqual(L.place(['status'], 'lead', 0), ['lead', 'status'], 'before the first level, it is the outer');
  assert.deepEqual(L.place(['status'], 'lead', 1), ['status', 'lead']);
  assert.deepEqual(L.place(['status', 'lead'], 'lead', 0), ['lead', 'status'], 'a level dragged ahead of another swaps the order');
  assert.deepEqual(L.place(['status', 'lead'], 'status', 2), ['lead', 'status'], 'and one dragged past the last goes innermost');
  assert.deepEqual(L.place(['status', 'lead'], 'status', 1), ['status', 'lead'], 'its own gap leaves it where it is');
  assert.deepEqual(L.place(['status', 'lead'], 'program', 0), ['program', 'status'], 'past the depth the innermost other level gives way');
  assert.deepEqual(L.place(['status', 'lead'], 'program', 1), ['status', 'program']);
  assert.deepEqual(L.place([], 'program', 0), ['program']);
});

test('a drop on the Group row between its levels sets the level, and says which', () => {
  const label = (k) => ({ status: 'Status', program: 'Program', lead: 'Lead' }[k]);
  const two = ['status', 'lead'];
  assert.deepEqual(L.drop(['status'], { key: 'lead', from: 'add', zone: 'group', at: 0 }), ['lead', 'status'], 'what a tap cannot do: add a level outside the one in force');
  assert.deepEqual(L.drop(two, { key: 'lead', from: 'group', zone: 'group', at: 0 }), ['lead', 'status'], 'reorder the levels');
  assert.equal(L.drop(two, { key: 'lead', from: 'group', zone: 'group', at: 2 }), two, 'a level dropped in its own gap changes nothing');
  assert.deepEqual(L.drop(['status'], { key: 'program', from: 'row', zone: 'group', at: 0 }), ['program', 'status'], 'a filter row label takes a level too');
  assert.deepEqual(L.drop(two, { key: 'lead', from: 'group', zone: '' }), ['status'], 'a level dragged away still ungroups');
  assert.deepEqual(L.tag(two, { key: 'lead', from: 'group', zone: 'group', at: 0 }, label), { text: 'group by lead › status', away: false });
  assert.deepEqual(L.tag(two, { key: 'program', from: 'add', zone: 'group', at: 0 }, label), { text: 'group by program › status in place of lead', away: false });
  assert.equal(L.tag(two, { key: 'lead', from: 'group', zone: 'group', at: 1 }, label), null, 'no tag where the drop changes nothing');
});

test('both grouping markups mark their levels as slots and their pills for the values panel', () => {
  for (const html of [L.groupRow(), L.crumbs()]) {
    assert.match(html, /data-pill-zone="group" data-pill-slots/, 'the zone reports a slot');
    assert.match(html, /data-pill-slot[ >]/, 'each level is a slot');
    assert.match(html, /:data-facet-peek="k"/, 'each pill opens its values');
    assert.doesNotMatch(html.match(/<button[^>]*data-pill-from="group"[\s\S]*?>/)[0], /data-title-tip/, 'a pill raises its panel, not a title-tip too');
  }
  assert.match(L.groupRow(), /:data-facet-filter="k"/, 'groupRow pills include a filter trigger');
  assert.match(L.crumbs(), /data-facet-filter-pill/, 'crumbs keeps filtered ungrouped facets visible');
});

test('exclusion-set pick grammar round-trips, toggles values, and summarizes counts', () => {
  const all = ['draft', 'open', 'closed', 'dropped'];
  assert.equal(L.parsePick('').mode, 'all');
  assert.equal(L.parsePick('!*').mode, 'none');
  assert.deepEqual([...L.parsePick('!closed,!dropped').values], ['closed', 'dropped']);
  assert.equal(L.parsePick('!closed,!dropped').mode, 'exclude');
  assert.deepEqual([...L.parsePick('open').values], ['open']);
  assert.equal(L.parsePick('open').mode, 'only');
  assert.equal(L.toggleValue('', 'closed', all), '!closed');
  assert.equal(L.toggleValue('!closed', 'dropped', all), '!closed,!dropped');
  assert.equal(L.toggleValue('!closed,!dropped', 'closed', all), '!dropped');
  assert.equal(L.toggleValue('!closed', 'closed', all), '');
  assert.equal(L.toggleValue('!*', 'open', all), 'open');
  assert.equal(L.toggleValue('open', 'open', all), '!*');
  assert.equal(L.excludeValue('', 'closed', all), '!closed');
  assert.equal(L.excludeValue('!closed', 'closed', all), '!closed');
  assert.equal(L.onlyValue('a,b!c'), 'a%2Cb%21c');
  assert.deepEqual([...L.parsePick(L.onlyValue('a,b!c')).values], ['a,b!c']);
  assert.equal(L.stampPick('!closed,!dropped', '!closed,!dropped'), '');
  assert.equal(L.stampPick('', '!closed,!dropped'), 'all');
  assert.equal(L.readPick('', '!closed,!dropped'), '!closed,!dropped');
  assert.equal(L.readPick('all', '!closed,!dropped'), '');
  assert.deepEqual(L.filterSummary('!closed,!dropped', all),
    { active: true, badge: '2/4', tip: '2 of 4 shown', excluded: 2, kept: 2, total: 4 });
  assert.equal(L.filterSummary('', all).active, false);
  const filt = L.filter(rows, facets, { status: '!closed' });
  assert.deepEqual(filt.map((r) => r.id), ['a', 'c', 'd']);
  const fc = L.facetCounts(rows, facets, 'status', { status: '!closed', program: 'content' });
  assert.deepEqual(fc, [['open', 1], ['closed', 1]], 'excluded value stays visible in facetCounts');
});
