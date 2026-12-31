// The Map keeps each tab, or a few tabs that share data, in a file of its own
// (map.js, MAP_PARTS; inquiry large-files-split-pdi6ly).
//
// map.js is the frame: the strip, the address, the Sources panel and the
// loading of tabs. This gate keeps it one:
// - every address in docs/map-tabs.csv is drawn by exactly one part, or by the
//   frame while INLINE still names it. INLINE only shrinks: a new tab gets a
//   part, and a tab that moves out leaves the list.
// - a part's file draws the tabs MAP_PARTS gives it and no other.
// No line limit applies: the owner declined one on 2026-12-11.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';
import { FRAME, PART_FILES } from './map-source.mjs';
import { APP, unasked } from './part-facts.mjs';

const INLINE = [
  'connections', 'links', 'coverage', 'estate', 'anatomy', 'lenovo', 'records',
  'processes', 'code',
];

const read = f => readFileSync(path.join(repoRoot, f), 'utf8');
const frame = read(FRAME);
const table = frame.slice(frame.indexOf('const MAP_PARTS = {'), frame.indexOf('const PART_OF'));
const PARTS = [...table.matchAll(/^    (\w+): \{ file: '([^']+)', data: '(\w+)', tabs: \[([^\]]*)\] \}/gm)]
  .map(m => ({ key: m[1], file: 'lib/' + m[2], data: m[3], tabs: [...m[4].matchAll(/'([\w-]+)'/g)].map(t => t[1]) }));
const TABS = parseCsv(read('docs/map-tabs.csv')).map(r => r.tab);
const directories = [...read('app/index.html').matchAll(/map\(\{ directory: '(\w+)' \}\)/g)].map(m => m[1]);
// The tabs a file's markup shows: its sections' x-show.
const drawn = src => new Set([...src.matchAll(/<section x-show="([^"]*)"/g)]
  .flatMap(m => [...m[1].matchAll(/mapTab ?===? ?'([\w-]+)'|\[([^\]]*)\]\.includes\(mapTab\)/g)]
    .flatMap(t => t[1] ? [t[1]] : [...t[2].matchAll(/[\w-]+/g)].map(String))));

test('MAP_PARTS parses, and names every part file', () => {
  const files = readdirSync(path.join(repoRoot, 'lib/alpineComponents')).filter(f => /^map-.*\.js$/.test(f)).map(f => 'lib/alpineComponents/' + f);
  assert.deepEqual(PARTS.map(p => p.file).sort(), files.sort());
  assert.deepEqual([...PART_FILES].sort(), files, 'and map-source.mjs reads the same table');
});

test('a kit a tab cannot do without is loaded by its own file, before it is used', () => {
  assert.deepEqual(unasked([FRAME, ...PART_FILES], APP), []);
});

test('every Map address is drawn by one part, or by the frame while INLINE names it', () => {
  const owners = new Map(TABS.map(t => [t, directories.includes(t) ? ['directory'] : PARTS.filter(p => p.tabs.includes(t)).map(p => p.key)]));
  assert.deepEqual([...owners].filter(([, o]) => o.length > 1), [], 'a tab belongs to one part');
  assert.deepEqual([...owners].filter(([t, o]) => !o.length && !INLINE.includes(t)).map(([t]) => t), [],
    'a new Map tab gets a file of its own: add a part to MAP_PARTS (map.js) and draw the tab there');
  assert.deepEqual(INLINE.filter(t => !owners.has(t) || owners.get(t).length), [], 'these left the frame; drop them from INLINE');
});

test('the frame draws only the tabs INLINE names', () => {
  assert.deepEqual([...drawn(frame)].filter(t => !INLINE.includes(t)), []);
});

for (const p of PARTS) test(`${p.key}: its file registers the component and draws its own tabs`, () => {
  const src = read(p.file);
  assert.ok(src.includes(`Alpine.data('${p.data}'`), `${p.file} registers ${p.data}`);
  assert.ok(src.includes(`(window.__mapParts = window.__mapParts || {}).${p.key} = true;`), `${p.file} says it has loaded`);
  assert.deepEqual([...drawn(src)].sort(), [...p.tabs].sort());
});
