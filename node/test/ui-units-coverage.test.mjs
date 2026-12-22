// Checks two tables in data/ui-units. units.csv lists the UI units, one row per
// view, tab or page the apps show. coded.csv holds the codes a reader assigned
// each unit on each codebook dimension that dimensions.csv reads from coded.csv.
//
// The checks:
//   every first-class address of the Web Tools app (docs/app-routes.csv,
//     docs/map-tabs.csv) is a unit, and a route that lands on a tab
//     (app-routes.csv, lands) is an address of that tab's unit, not a unit;
//   every Web Tools unit is still an address, so a retired tab leaves no row;
//   every unit in rings 0 to 2 is coded, with the commit it was read at;
//   every coded value is in codes.csv for its dimension, and a dimension that
//     takes one code (dimensions.csv, per_unit) has exactly one.
// The coding checks also cover home's tables when a sibling checkout of home is
// present. CI has only this repo, so there they cover the Web Tools units alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';
import { SHELL_SURFACES } from '../ui-units-surfaces.mjs';

const rows = (p) => parseCsv(readFileSync(p, 'utf8'));
const list = (s) => String(s || '').split(';').map(x => x.trim()).filter(Boolean);
const FIX = 'rerun `node node/ui-units.mjs --write`, then code the unit against data/ui-units/codebook.md';

const routes = rows(path.join(repoRoot, 'docs/app-routes.csv'));
// docs/map-tabs.csv keeps the sentences of the sections the Docs view draws
// with map() (the Map's Docs group until 2026-12-08); those are units of the
// Docs view, under its route's tabs, and not of the Map.
const docsSections = new Set(String(routes.find(r => r.key === 'docs')?.tabs || '').split(';').map(x => x.trim()).filter(Boolean));
const mapTabs = rows(path.join(repoRoot, 'docs/map-tabs.csv')).filter(t => !docsSections.has(t.tab));
const UI = path.join(repoRoot, 'data/ui-units');
const HOME_UI = path.join(repoRoot, '..', 'home', 'data/ui-units');
const stores = [UI, ...(existsSync(path.join(HOME_UI, 'coded.csv')) ? [HOME_UI] : [])];
// The app's own views and tabs, ring 0; a promoted page shares the host but is no route.
const app = rows(path.join(UI, 'units.csv')).filter(u => u.host === 'Web Tools app' && u.app_ring === '0');
const addrs = (u) => String(u.address || '').split(' | ').map(x => x.trim());

test('every first-class address of the Web Tools app is a UI unit', () => {
  for (const r of routes) {
    if (r.key === 'shell' || r.key === 'map') continue;
    const own = app.find(u => u.unit === `web-tools:view/${r.key}`);
    if (r.lands) {
      assert.ok(!own, `${r.key}: lands on ${r.lands}, so it is not a unit of its own; ${FIX}`);
      const target = app.filter(u => addrs(u)[0] === r.lands);
      assert.ok(target.length, `${r.key}: lands on ${r.lands}, which no unit has; ${FIX}`);
      for (const u of target) assert.ok(addrs(u).includes(r.address || `?view=${r.key}`),
        `${u.unit}: does not carry ${r.key}'s address, which lands on it; ${FIX}`);
    } else assert.ok(own, `?view=${r.key} has no unit; ${FIX}`);
    for (const t of list(r.tabs)) assert.ok(app.some(u => u.view === r.key && u.tab === t),
      `?view=${r.key}&tab=${t} has no unit; ${FIX}`);
  }
  for (const t of mapTabs) assert.ok(app.some(u => u.unit === `web-tools:map/${t.tab}`),
    `?view=map&tab=${t.tab} has no unit; ${FIX}`);
});

test('every Web Tools unit is still an address of the app', () => {
  const live = new Set(mapTabs.map(t => `map/${t.tab}`));
  for (const r of routes) {
    if (!r.lands) live.add(`view/${r.key}`);
    if (r.key !== 'map') for (const t of list(r.tabs)) live.add(`view/${r.key}/${t}`);
  }
  // The shell surfaces node/ui-units-surfaces.mjs declares are units of the
  // app with no address of their own.
  const surfaces = new Set(SHELL_SURFACES.map(s => s.unit.replace(/^web-tools:/, '')));
  for (const u of app) {
    const key = u.unit.replace(/^web-tools:/, '');
    if (surfaces.has(key)) continue;
    // A tab drawn several ways by its data is one unit per rendering, under the tab.
    assert.ok(live.has(key) || live.has(key.split('/').slice(0, 3).join('/')),
      `${u.unit} names no route or tab in docs/app-routes.csv or docs/map-tabs.csv; ${FIX}`);
  }
});

// Every miss in one message: stopping at the first hid that home's store had
// 32 uncoded units and 4 rows for units its fund view no longer has (2026-10-23).
test('every unit in rings 0 to 2 is coded, with the commit it was read at', () => {
  const misses = [];
  for (const dir of stores) {
    const coded = new Map(rows(path.join(dir, 'coded.csv')).map(c => [c.unit, c]));
    const units = rows(path.join(dir, 'units.csv'));
    for (const u of units.filter(u => u.app_ring !== '' && +u.app_ring <= 2))
      if (!coded.has(u.unit)) misses.push(`${u.unit} (ring ${u.app_ring}) is not coded`);
    const known = new Set(units.map(u => u.unit));
    for (const c of coded.values()) {
      if (!known.has(c.unit)) misses.push(`${c.unit} is coded but not in ${path.relative(repoRoot, dir)}/units.csv`);
      if (!/^[0-9a-f]{7,40}$/.test(c.at || '')) misses.push(`${c.unit}: at must name the commit the unit was read at`);
    }
  }
  assert.deepEqual(misses, [], `${misses.length} coding gap(s); ${FIX}:\n${misses.join('\n')}`);
});

test('every coded value is a code of its dimension, one where the dimension takes one', () => {
  const codes = rows(path.join(UI, 'codes.csv'));
  const dims = rows(path.join(UI, 'dimensions.csv')).filter(d => d.read_from.startsWith('coded.csv'));
  for (const dir of stores) for (const c of rows(path.join(dir, 'coded.csv'))) for (const d of dims) {
    const vals = list(c[d.dimension]).map(v => v.split(':')[0]);
    if (d.per_unit === 'one') assert.equal(vals.length, 1, `${c.unit}: ${d.dimension} takes exactly one code, has ${vals.length}`);
    for (const v of vals) assert.ok(codes.some(k => k.axis === d.dimension && k.code === v),
      `${c.unit}: ${d.dimension} code ${v} is not in data/ui-units/codes.csv`);
  }
});

// A typo in `at` still matches the hex shape the test above checks, and sends
// the reader to a commit that does not exist. Needs history, so a shallow
// checkout (the CI job's depth 1, most sandboxes) skips it.
test('each coded `at` resolves to a commit of the Web Tools repo', (t) => {
  const git = (...a) => execFileSync('git', ['-C', repoRoot, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  if (git('rev-parse', '--is-shallow-repository').trim() === 'true')
    return t.skip('shallow checkout: coded.csv `at` commits cannot be resolved here');
  const bad = [];
  for (const at of new Set(rows(path.join(UI, 'coded.csv')).map(c => c.at)))
    try { git('cat-file', '-e', `${at}^{commit}`); } catch { bad.push(at); }
  assert.deepEqual(bad, [], 'coded.csv `at` values that are no commit of this repo');
});
