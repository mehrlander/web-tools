// The Map's files, for a test: map.js, the frame, and the part files its
// MAP_PARTS table names (lib/alpineComponents/map-*.js), each one tab or a few.
//
// MAP_FILES lists them with the kits they share first, in load order. mapSource()
// is all their text, for a check that reads the Map's code. loadMap(window)
// runs them as the page's boot does. mapScope(el, Alpine) mounts every part of
// a mounted Map and returns one object that reads and writes a name wherever it
// lives, a part before the frame, so a test need not know which file holds it.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from './bootstrap.mjs';

const read = f => readFileSync(path.join(repoRoot, f), 'utf8');
export const FRAME = 'lib/alpineComponents/map.js';
export const PART_FILES = [...read(FRAME).matchAll(/file: '(alpineComponents\/map-[\w-]+\.js)'/g)].map(m => 'lib/' + m[1]);
// The file that draws each tab a part has: { aims: 'lib/alpineComponents/map-aims.js', ... }.
export const TAB_FILE = Object.fromEntries([...read(FRAME).matchAll(/file: '(alpineComponents\/map-[\w-]+\.js)', data: '\w+', tabs: \[([^\]]*)\]/g)]
  .flatMap(m => [...m[2].matchAll(/'([\w-]+)'/g)].map(t => [t[1], 'lib/' + m[1]])));
export const MAP_KITS = ['lib/kits/map-ui.js', 'lib/kits/map-deck.js', 'lib/kits/map-patterns.js'];
export const MAP_FILES = [...MAP_KITS, ...PART_FILES, FRAME];
export const mapSource = () => [FRAME, ...PART_FILES, ...MAP_KITS].map(read).join('\n');
export const loadMap = window => { for (const f of MAP_FILES) new window.Function(read(f))(); };

export async function mapScope(el, Alpine, tick) {
  const map = Alpine.$data(el);
  const keys = PART_FILES.map(f => f.replace(/^.*\/map-|\.js$/g, ''));
  for (const k of keys) map.openPart(k);
  await tick(2);
  // One search and not one a part: jsdom walks the whole Map for each.
  const drawn = new Map([...el.querySelectorAll('[data-map-part]')].map(e => [e.dataset.mapPart, e]));
  const parts = keys.map(k => drawn.get(k)).filter(Boolean).map(e => Alpine.$data(e));
  const own = parts.map(p => p.$root?._x_dataStack?.[0] || p);
  const at = name => { const i = own.findIndex(o => Object.prototype.hasOwnProperty.call(o, name)); return i < 0 ? map : parts[i]; };
  return new Proxy(map, {
    // A method runs in the scope it belongs to, as Alpine runs it.
    get: (_, name) => { const o = at(name), v = o[name]; return typeof v === 'function' ? v.bind(o) : v; },
    set: (_, name, value) => { at(name)[name] = value; return true; },
    has: (_, name) => name in map || own.some(o => name in o),
  });
}
