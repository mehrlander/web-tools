// Each view's declared search (lib/kits/app-views.js) checked against the
// body pattern data/ui-units/coded.csv gives its UI unit, the search kind
// data/ui-units/codes.csv names for that pattern, and the markup that draws
// the view. Inquiry view-search-9l12tr (web-tools-private), question 6.
// Whether a box is on screen when Ctrl+F is pressed is a browser question,
// checked by node/test/app-typeahead.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';
import { FRAME, mapSource } from './map-source.mjs';

// The Map is a frame and its part files; a region of it is read from all of them.
const read = (rel) => rel === FRAME ? mapSource() : readFileSync(path.join(repoRoot, rel), 'utf8');
const csv = (rel) => parseCsv(read(rel));

// The declarations, as the app makes them.
const declared = (() => {
  const document = { addEventListener() {}, dispatchEvent() { return true; } };
  class CustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } }
  const window = { document };
  const ctx = vm.createContext({ window, document, CustomEvent, Date, Promise, console });
  for (const f of ['lib/kits/view-declarations.js', 'lib/kits/app-views.js'])
    vm.runInContext(read(f), ctx, { filename: f });
  const units = new Map(window.AppViews.ROWS.map(r => [r.id, r.unit]));
  return window.ViewDeclarations.all().filter(v => v.search)
    .map(v => ({ id: v.id, kind: v.search.kind, unit: units.get(v.id) }));
})();

const units = new Set(csv('data/ui-units/units.csv').map(u => u.unit));
const coded = new Map(csv('data/ui-units/coded.csv').map(c => [c.unit, c]));
const kindFor = new Map(csv('data/ui-units/codes.csv').filter(c => c.axis === 'body').map(c => [c.code, c.search]));

// For each kind codes.csv names for a pattern, the declared kinds that meet it.
// A query box lists matching results, and it meets a filter or a find. A
// pattern whose kind is 'none' (a figure, a tool) may carry any kind. A view
// declares 'none' only on such a pattern; a short list that needs no filter
// would be argued in a row of its own here.
const ALLOWED = {
  filter: ['filter', 'query'],
  find: ['find', 'query'],
  none: ['filter', 'find', 'query', 'none'],
};

// Where each unit is drawn. `at` is a string that opens the unit's region (the
// element is read through its matching close tag), or `mount` the component that
// draws the whole of it; `box` is a box outside the
// region that the view's Ctrl+F reaches, such as Activity's one query box above
// its pane pills.
const ACTIVITY_BOX = ['lib/alpineComponents/estate.js', 'x-model.debounce.150ms="activityQuery" data-find-input'];
const MAP = FRAME;
const mapTab = (tab) => ({ file: MAP, at: `<section x-show="mapTab==='${tab}'` });
const REGION = {
  'view/sessions/list': { file: 'lib/alpineComponents/estate.js', at: `<div x-show="authed && sessionTab === 'list' && sessionNodes.length && !sessionStrip"`, box: ACTIVITY_BOX },
  'view/branches': { file: 'lib/alpineComponents/estate.js', at: `<div x-show="authed && openBranches.length && branchTab !== 'table' && !branchStrip"`, box: ACTIVITY_BOX },
  'view/writes': { file: 'lib/alpineComponents/estate.js', at: `<div class="flex-1 min-w-0" data-pane="writes"`, box: ACTIVITY_BOX },
  'view/chats': { file: 'lib/alpineComponents/estate.js', mount: `x-data="chatsView()"`, box: ACTIVITY_BOX },
  'view/sessions/local': { file: 'lib/alpineComponents/estate.js', at: `<div x-show="authed && sessionTab === 'local'"`, box: ACTIVITY_BOX },
  'view/pages': { file: 'app/index.html', at: `<div x-show="view==='pages'"` },
  'view/props': { file: 'lib/alpineComponents/estate.js', mount: `x-data="waiting({ mode: 'props' })"` },
  'view/docs': { file: 'app/index.html', at: `<div x-show="!docsTab"` },
  'map/registries': { file: MAP, at: `<section x-show="mapTab==='data' || mapTab==='registries'"` },
  'map/data': { file: MAP, at: `<section x-show="mapTab==='data' || mapTab==='registries'"` },
  'map/exploration': { file: MAP, at: `<section x-show="mapTab==='research' || mapTab==='exploration'"` },
  'view/sessions/table': { file: 'lib/alpineComponents/estate.js', at: `<div x-show="authed && sessionTab === 'table' && !sessionStrip"` },
  ...Object.fromEntries(['compactions', 'repos', 'programs', 'gemini', 'counts']
    .map(t => [`view/sessions/${t}`, { file: 'lib/alpineComponents/estate.js', at: `<div x-show="authed && sessionTab === '${t}'"` }])),
  // Areas and Topics are drawn wherever sessionPane names them: their own
  // tabs, and the Gemini tab's By area and By topic orderings.
  ...Object.fromEntries(['topics', 'topic-map']
    .map(t => [`view/sessions/${t}`, { file: 'lib/alpineComponents/estate.js', at: `<div x-show="authed && sessionPane === '${t}'"` }])),
};
const regionOf = (unit) => REGION[unit]
  || (/^map\//.test(unit) ? mapTab(unit.slice(4)) : null)
  || (/^view\/docs\/./.test(unit) ? mapTab(unit.slice(10)) : null);

// The element that opens at `at`, through its matching close tag.
function element(src, at, where) {
  const i = src.indexOf(at);
  assert.ok(i >= 0, `${where}: no ${JSON.stringify(at)} to read the region from`);
  const tag = /^<([a-z]+)/.exec(src.slice(i))[1];
  const re = new RegExp(`<${tag}\\b|</${tag}>`, 'g');
  re.lastIndex = i;
  let depth = 0, m;
  while ((m = re.exec(src))) {
    depth += m[0][1] === '/' ? -1 : 1;
    if (!depth) return src.slice(i, m.index + m[0].length);
  }
  assert.fail(`${where}: <${tag}> at ${JSON.stringify(at)} never closes`);
}

// A region mounts components (x-data="name(...)") and draws methods
// (x-html="name()"); what they draw is part of the region.
const components = (() => {
  const dir = 'lib/alpineComponents';
  const out = {};
  for (const f of readdirSync(path.join(repoRoot, dir)).filter(f => f.endsWith('.js')))
    for (const m of read(`${dir}/${f}`).matchAll(/Alpine\.data\('([\w-]+)'/g)) out[m[1]] = `${dir}/${f}`;
  return out;
})();
function drawn(unit) {
  const r = regionOf(unit);
  assert.ok(r, `${unit}: no region in REGION here; name where the unit is drawn`);
  const src = read(r.file);
  if (r.mount) assert.ok(src.includes(r.mount), `${unit}: no ${r.mount} mounted`);
  let text = r.mount || element(src, r.at, unit);
  const seen = new Set();
  for (let depth = 0; depth < 3; depth++) {
    let more = '';
    for (const [, name] of text.matchAll(/x-data="([\w-]+)\(/g)) {
      const f = components[name];
      if (f && !seen.has(f)) { seen.add(f); more += read(f); }
    }
    for (const [, name] of text.matchAll(/x-html="([\w]+)\(\)"/g)) {
      const k = src.search(new RegExp(`\\n\\s+${name}\\(\\)\\s*\\{`));
      if (k >= 0 && !seen.has(name)) { seen.add(name); more += src.slice(k, k + 6000); }
    }
    if (!more) break;
    text += more;
  }
  return text;
}
const firstPattern = (text) => /data-pattern="([a-z-]+)"/.exec(text)?.[1] || null;
const body = (unit) => coded.get(`web-tools:${unit}`)?.body;

test('every declared search names a coded unit', () => {
  assert.ok(declared.length >= 20, `only ${declared.length} declared searches read`);
  const misses = [];
  for (const d of declared) {
    if (!d.unit) { misses.push(`${d.id}: names no unit`); continue; }
    if (!units.has(`web-tools:${d.unit}`)) misses.push(`${d.id}: ${d.unit} is not in data/ui-units/units.csv`);
    else if (!kindFor.has(body(d.unit))) misses.push(`${d.id}: ${d.unit} is coded with no body pattern of codes.csv`);
  }
  assert.deepEqual(misses, [], misses.join('\n'));
});

test('the declared kind is one the coded pattern allows', () => {
  const misses = [];
  for (const d of declared) {
    const wanted = kindFor.get(body(d.unit));
    if (!(ALLOWED[wanted] || []).includes(d.kind))
      misses.push(`${d.id}: declares ${d.kind}, but ${d.unit} is coded ${body(d.unit)}, which calls for ${wanted}`);
  }
  assert.deepEqual(misses, [], misses.join('\n'));
});

// Any pattern in the region, not only the outermost: the Map's Tables tab draws
// a registry's card as a Figure above its List.
test("each declared view's markup declares a pattern with the coded kind", () => {
  const misses = [];
  for (const d of declared) {
    const ps = [...new Set([...drawn(d.unit).matchAll(/data-pattern="([a-z-]+)"/g)].map(m => m[1]))];
    const want = kindFor.get(body(d.unit));
    if (!ps.length) misses.push(`${d.id}: ${d.unit} declares no data-pattern in its markup`);
    else if (!ps.some(p => kindFor.get(p) === want))
      misses.push(`${d.id}: markup says ${ps.join(', ')}, none with the kind ${want} that ${body(d.unit)} (coded.csv) calls for`);
  }
  assert.deepEqual(misses, [], misses.join('\n'));
});

test('Ctrl+F has a box or a declared list to reach on each declared view', () => {
  const misses = [];
  for (const d of declared) {
    const text = drawn(d.unit);
    const r = regionOf(d.unit);
    const own = /<input\b[^>]*\bdata-find-input\b/.test(text)
      || (r.box && read(r.box[0]).includes(r.box[1]));
    const list = /data-part="list"/.test(text);
    if (d.kind === 'query' ? !own : !(own || list))
      misses.push(`${d.id}: ${d.unit} has ${d.kind === 'query' ? 'no query box' : 'neither a filter box nor a declared list'}`);
  }
  assert.deepEqual(misses, [], misses.join('\n'));
});

test('the views the inquiry named as undeclared declare their coded pattern', () => {
  const named = [
    'map/attributes',
    'map/checkouts', 'view/sessions/local',   // Local work, in both its mounts
    ...csv('data/ui-units/units.csv').map(u => u.unit.replace(/^web-tools:/, ''))
      .filter(u => /^view\/sessions\/./.test(u) && u !== 'view/sessions/list'),
  ];
  assert.ok(named.length >= 9, `only ${named.length} units named`);
  const misses = [];
  for (const u of named) {
    const p = firstPattern(drawn(u));
    if (p !== body(u)) misses.push(`${u}: markup declares ${p || 'no pattern'}, coded.csv says ${body(u)}`);
  }
  assert.deepEqual(misses, [], misses.join('\n'));
});

// Where a tab's own box shows, its text is the page's content size, 16px, which
// is also the least iOS leaves unzoomed when the box is tapped.
test('every search box a Map tab draws is set at content size', () => {
  const markup = mapSource() + read('lib/alpineComponents/connections-map.js');
  const boxes = [...markup.matchAll(/(<label class="[^"]*\binput\b[^"]*"(?:(?!<\/label>)[\s\S])*?)?<input\b[^>]*data-find-input[^>]*/g)].map(m => m[0]);
  assert.ok(boxes.length >= 15, `${boxes.length} found`);
  for (const box of boxes) assert.match(box, /\btext-base\b/);
});
