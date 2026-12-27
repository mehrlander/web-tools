// The budget-drs app's UI units are read from the budget-drs checkout and kept
// in home's store. The app was home's projects/budget-drs until 2026-11-10,
// when it became mehrlander/budget-drs; node/ui-units.mjs still read it from
// home, so a refresh would have written home's store without the app's 118
// rows. This runs the script against a small estate of two fixture repos and
// writes home's store only (--store home), so the public tables are untouched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';
import { put, scratch, scratchRepo } from './scratch-git.mjs';

const repo = (at, files) => scratchRepo({ at, files }).git('rev-parse', '--short=12', 'HEAD');

// The shape node/ui-units.mjs reads: VIEWS keys six spaces in, closed by
// `\n    };`, and RENDER naming each drawn view's function.
const APP = `<script>
    const VIEWS = {
      funding: { label: "Funding" },
      search: { label: "Search" },
      pensions: { label: "Pensions", embed:{ repo:"mehrlander/home", path:"projects/pl/display/explorer.html", ref:"main" } },
      spend: { label: "Spend", embed:{ repo:"mehrlander/spend-wa", path:"pages/spend.html", ref:"main" } },
    };
    const RENDER = { funding: renderFunding, search: renderSearch };
</script>
`;

test('the budget-drs app is read from its own repo and its rows stay in home', (t) => {
  const estate = scratch('ui-units-bd-');
  const homeAt = repo(path.join(estate, 'home'), {
    '.web-tools.json': JSON.stringify({ pages: [{ path: 'app/index.html', title: 'home', appView: true }] }),
    'app/index.html': '<main x-data="{}"></main>\n',
    'projects/pl/display/explorer.html': '<main></main>\n',
    'data/.keep': '',
  });
  const bdAt = repo(path.join(estate, 'budget-drs'), {
    '.web-tools.json': JSON.stringify({ pages: [{ path: 'app/view/app.html', title: 'Budget DRS', appView: true }] }),
    'app/view/app.html': APP,
    'app/view/views/funding.js': 'function renderFunding(el) { swipeDeck.open({}); fundingRows(); }\n',
    'app/view/views/rows.js': 'function fundingRows() { return []; }\n',
    'app/view/views/search.js': 'function renderSearch(el) { el.innerHTML = ""; }\n',
    'app/atlas/atlas.html': '<main></main>\n',
    'data/design/views.csv': 'view,title,kind\nfunding,Funding,main\nsearch,Search,main\npensions,Pensions,frame\nspend,Spend,frame\n',
    'data/design/view-tabs.csv': 'view,tab,control\nfunding,Requests,tab\nfunding,Notes,tab\nfunding,mode,switch\n',
  });
  const PUBLIC = path.join(repoRoot, 'data/ui-units');
  const kept = Object.fromEntries(readdirSync(PUBLIC).map(f => [f, readFileSync(path.join(PUBLIC, f), 'utf8')]));
  const written = () => Object.keys(kept).filter(f => readFileSync(path.join(PUBLIC, f), 'utf8') !== kept[f]);
  // A run that broke the rule below has overwritten checked-in tables.
  t.after(() => put(PUBLIC, Object.fromEntries(written().map(f => [f, kept[f]]))));

  execFileSync(process.execPath, [path.join(repoRoot, 'node/ui-units.mjs'),
    '--estate', estate, '--date', '2026-11-20', '--write', '--store', 'home']);

  assert.deepEqual(written(), [], '--store home must leave the public tables as they were');
  const units = new Map(parseCsv(readFileSync(path.join(estate, 'home/data/ui-units/units.csv'), 'utf8')).map(u => [u.unit, u]));
  assert.deepEqual([...units.keys()].sort(), [
    'budget-drs:app/atlas/atlas.html',
    'budget-drs:app/view/app.html',
    'budget-drs:view/funding/Notes',
    'budget-drs:view/funding/Requests',
    'budget-drs:view/search',
    'home:app/index.html',
    'home:projects/pl/display/explorer.html',
    'spend-wa:pages/spend.html',
  ]);
  const tab = units.get('budget-drs:view/funding/Requests');
  assert.equal(tab.repo, 'budget-drs');
  assert.equal(tab.at, bdAt, 'a budget-drs unit is stamped with the budget-drs commit it was read at');
  assert.equal(tab.files, 'app/view/views/funding.js;app/view/views/rows.js');
  assert.equal(tab.deck_open, '1');
  assert.equal(tab.ring_basis, 'VIEWS.funding in budget-drs:app/view/app.html, promoted by budget-drs');
  const framed = units.get('home:projects/pl/display/explorer.html');
  assert.equal(framed.app_ring, '2');
  assert.equal(framed.at, homeAt, 'a page the app frames from home stays home\'s');
  const away = units.get('spend-wa:pages/spend.html');
  assert.equal(away.app_ring, '2', 'a page framed from a repo outside home\'s store is still the app\'s');
  assert.equal(away.reachable, 'not checked out');
  assert.equal(units.get('budget-drs:app/view/app.html').app_ring, '1');
  assert.equal(units.get('budget-drs:app/atlas/atlas.html').app_ring, '3');

  const files = parseCsv(readFileSync(path.join(estate, 'home/data/ui-units/signals.csv'), 'utf8')).map(f => f.file);
  assert.ok(files.includes('budget-drs:app/view/views/funding.js'), files.join(', '));
  assert.ok(!files.some(f => f.startsWith('home:projects/budget-drs')), files.join(', '));
});

// Each of these wrote the store without the rows and exited 0. `--store home`
// with a throwaway estate, so no case can reach the public tables.
const HELD = 'unit\nbudget-drs:view/funding\n';
const estateOf = ({ home = {}, bd = {} } = {}) => {
  const at = scratch('ui-units-kept-');
  repo(path.join(at, 'home'), { '.web-tools.json': JSON.stringify({ pages: [] }), 'data/ui-units/units.csv': HELD, ...home });
  if (bd) repo(path.join(at, 'budget-drs'), { '.web-tools.json': JSON.stringify({ pages: [] }), 'app/view/app.html': APP,
    'app/view/views/funding.js': 'function renderFunding() {}\n', 'data/design/views.csv': 'view,title,kind\n', 'data/design/view-tabs.csv': 'view,tab,control\n', ...bd });
  return at;
};
const units = (at, ...args) => {
  const r = spawnSync(process.execPath, [path.join(repoRoot, 'node/ui-units.mjs'), '--estate', at, ...args], { encoding: 'utf8' });
  return { ...r, held: readFileSync(path.join(at, 'home/data/ui-units/units.csv'), 'utf8') };
};
const HOME = ['--write', '--store', 'home'];

test('home\'s store keeps its rows where a repository or a declaration it needs is missing', () => {
  const kept = (what, r, says) => { assert.notEqual(r.status, 0, what); assert.match(r.stderr, says, what); assert.equal(r.held, HELD, what); };
  kept('budget-drs not checked out', units(estateOf({ bd: null }), ...HOME), /budget-drs not checked out/);
  kept('VIEWS written another way', units(estateOf({ bd: { 'app/view/app.html': APP.replace('VIEWS = {', 'VIEWS={') } }), ...HOME), /no views found/);
  kept('RENDER written another way', units(estateOf({ bd: { 'app/view/app.html': APP.replace('RENDER = {', 'RENDER={') } }), ...HOME), /nothing found after "const RENDER/);
  kept('home\'s manifest does not parse', units(estateOf({ home: { '.web-tools.json': '{bad' } }), ...HOME), /home\/\.web-tools\.json did not read/);
});

test('a broken manifest is named, and one in another repository stops no write', () => {
  const at = estateOf();
  repo(path.join(at, 'elsewhere'), { '.web-tools.json': '{bad' });
  const r = units(at, ...HOME);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /elsewhere\/\.web-tools\.json did not read/);
  assert.match(r.held, /budget-drs:view\/funding/);
  assert.equal(units(estateOf({ home: { '.web-tools.json': '{bad' } })).status, 0, 'and a summary is still printed');
});
