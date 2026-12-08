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
  assert.deepEqual(L.tag(keys, { key: 'program', from: 'row', zone: 'list' }, label), { text: 'group by program', away: false });
  assert.deepEqual(L.tag(['status', 'program'], { key: 'lead', from: 'row', zone: 'list' }, label), { text: 'group by lead in place of program', away: false });
  assert.deepEqual(L.tag(keys, { key: 'status', from: 'group', zone: '' }, label), { text: 'ungroup', away: true });
  assert.equal(L.tag(keys, { key: 'program', from: 'row', zone: '' }, label), null);
  assert.match(L.groupRow({ slot: 'data-x' }), /data-pill-zone="group"[\s\S]*data-pill-from="group"/);
  assert.deepEqual(L.drop(keys, { key: 'program', from: 'add', zone: 'list' }), ['status', 'program'], 'a Group row facet not in force, dragged into the list, groups');
  assert.equal(L.drop(keys, { key: 'program', from: 'add', zone: '' }), keys, 'and dropped elsewhere changes nothing');
  assert.deepEqual(L.tag(keys, { key: 'program', from: 'add', zone: 'list' }, label), { text: 'group by program', away: false });
  const off = L.groupRow().match(/<button[^>]*data-group-off[\s\S]*?<\/button>/)[0];
  assert.match(off, /:data-pill-drag="k" data-pill-from="add" :data-pill-scope="dragScope"/, 'an off pill drags');
  assert.match(off, /select-none/, 'and lifts on a long press rather than selecting its text');
  assert.doesNotMatch(off, /ph-plus/, 'without a plus');
  assert.match(L.groupRow().match(/<button[^>]*data-group-on[\s\S]*?<\/button>/)[0], /ph-x/, 'an on pill keeps its x');
});
