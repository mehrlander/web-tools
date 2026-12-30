// The UI units: every unit of user interface the estate's two apps show, the
// ring it sits in, and the shared kits its files call. Passes 0 and 1 of the
// pattern catalog (data/ui-units/README.md); the codebook beside it is Pass 2.
//
// A UNIT is the grain a pattern is read at: an app view, a view's tab where the
// view declares tabs, a page, or an overlay (codebook.md, "What is coded"). Units are enumerated from declarations, never
// from a walk of the tree, so units.csv says what the apps CLAIM to show:
//
//   web-tools  docs/app-routes.csv (the router's rows), docs/map-tabs.csv
//              (the Map's addresses), app-routes `tabs` for the other tabbed
//              views, pages/pages.csv (the gallery)
//   any repo   .web-tools.json `pages[]`, where `appView: true` promotes a page
//              into the app
//   budget-drs app/view/app.html VIEWS (its views, and `embed` for the pages it
//              frames), RENDER (which function draws each view),
//              data/design/view-tabs.csv (its tabs; `switch` rows are controls
//              inside a tab, not units) and data/design/overlays.csv (its
//              overlays)
//
// THE RING says how far a unit sits from the Web Tools app's center. No registry
// declares it; each value rests on the declaration named in `ring_basis`:
//
//   0  the app's built-in views and their tabs        app-routes.csv, map-tabs.csv
//   1  pages a repo promotes, and the views of a       appView: true
//      promoted app
//   2  pages a promoted app frames                     VIEWS[key].embed
//   3  gallery pages, and other pages nothing reaches  pages.csv, pages[]
//   4  demonstrations and scratch                      pages.csv top: demos,
//                                                      kit-demos, skill-demos,
//                                                      drop, scratch
//
// Named `app_ring` in the output because budget-drs's lineage/exposure.csv
// already has a `ring`, for how far a DATA file is from being displayed.
//
// THE SIGNALS are counts of call sites, per file, of the shared kits a pattern
// is built from, plus three signatures of a hand-built equivalent: a snap track
// in a file that never calls swipeDeck, a drag divider in one that never calls
// dragSplitter, and a fixed full-window layer in one that does neither. A signature
// is a reason to read the file, not a finding: a page may carry scroll-snap for
// a reason that has nothing to do with decks.
//
//   node node/ui-units.mjs [--date YYYY-MM-DD] [--estate <dir>] [--write] [--store public|home]
//
// Without --write it prints a summary, with the rows each store would hold.
// With it, public rows go to this repo's data/ui-units/ and the budget-drs
// app's rows to home's data/ui-units/, so a private file's name never lands in
// public source. --store writes that one store and leaves the other as it is.
// The files keep stable names (units.csv, signals.csv) so the Map's Patterns
// tab can read them without listing a folder; `as_of` on every unit row says
// when the snapshot was taken, and git holds the earlier ones.

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv, writeCsv } from './build/registries-load.mjs';
import { SHELL_SURFACES } from './ui-units-surfaces.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HUB = path.resolve(HERE, '..');
const OWNER = 'mehrlander';
// Visibility is not readable offline. A repo absent from this list is treated
// as private, so an unknown repo errs toward the store that discloses nothing.
const PUBLIC = new Set(['web-tools']);
// The private repos whose rows home's store holds. budget-drs was home's
// projects/budget-drs until 2026-11-10; its rows stayed in home's store.
const HOME_STORE = new Set(['home', 'budget-drs']);

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const DATE = opt('--date', new Date().toISOString().slice(0, 10));
const ESTATE = path.resolve(opt('--estate', path.join(HUB, '..')));
const WRITE = args.includes('--write');
const ONLY = opt('--store', '');
if (ONLY && !['public', 'home'].includes(ONLY)) throw new Error(`--store ${ONLY}: name public or home`);

const checkout = (repo) => repo === 'web-tools' ? HUB : path.join(ESTATE, repo);
const has = (repo, p = '') => existsSync(path.join(checkout(repo), p));
const read = (repo, p) => readFileSync(path.join(checkout(repo), p), 'utf8');
const csv = (repo, p) => parseCsv(read(repo, p));
const json = (repo, p) => JSON.parse(read(repo, p));
const sha = (repo) => {
  try { return execFileSync('git', ['-C', checkout(repo), 'rev-parse', '--short=12', 'HEAD']).toString().trim(); }
  catch { return ''; }
};

const units = [];
const add = (u) => units.push({ reachable: 'yes', attribution: 'declared', ...u });

// ── Ring 0: the Web Tools app's own views ────────────────────────────────────
const codeFiles = (s) => (s || '').split(';').map(x => x.trim()).filter(x => /\.(js|mjs|html)$/.test(x));
const routes = csv('web-tools', 'docs/app-routes.csv');
const mapTabs = csv('web-tools', 'docs/map-tabs.csv');
// The Map's tab and subview names, read from the strip map() draws, so a unit
// is labelled the way a reader meets it ("Map: Browser › Units") rather than
// by its key ("Map: patterns"). A subview is named under its tab; a tab's own
// key is its first subview's, so it is named by that subview.
const mapSrc = read('web-tools', 'lib/alpineComponents/map.js');
const optionsIn = (block) => [...(block || '').matchAll(/\{ k: '([a-z-]+)', n: '([^']+)'/g)].map(m => ({ k: m[1], n: m[2] }));
const mapTabNames = new Map(optionsIn(mapSrc.match(/\n\s*TABS:\s*\[([\s\S]*?)\n\s*\],/)?.[1]).map(o => [o.k, o.n]));
const subBlock = mapSrc.match(/SUBVIEWS:\s*\{([\s\S]*?)\r?\n\s*\},/)?.[1] || '';
const mapSubviews = new Map();
for (const m of subBlock.matchAll(/(\w+):\s*\[([\s\S]*?)\]/g)) for (const o of optionsIn(m[2])) mapSubviews.set(o.k, { parent: m[1], n: o.n });
// An address a subview draws inside itself (map()'s WITHIN) is named under
// that subview: "Map: Harness › Automation › Scheduled".
const mapWithin = new Map([...(mapSrc.match(/\n\s*WITHIN:\s*\[([\s\S]*?)\n\s*\],/)?.[1] || '')
  .matchAll(/\{ k: '([a-z]+)', n: '([^']+)', i: (?:'[^']+'|[A-Z_]+), host: '([a-z]+)' \}/g)].map(m => [m[1], { n: m[2], host: m[3] }]));
// The sections the Docs view draws with map() (MAP_STRIP.DOCS), the Map's
// Docs group until 2026-12-08: units of the Docs view, not of the Map, though
// docs/map-tabs.csv keeps their sentences.
const mapDocs = new Set(optionsIn(mapSrc.match(/\n\s*DOCS:\s*\[([\s\S]*?)\n\s*\],/)?.[1]).map(o => o.k));
// The files that draw one tab: its part's own (map()'s MAP_PARTS) or the
// component the tab mounts whole (`<div x-data="lenovoMap()">` in its
// section), then map.js, which draws the strip and seats both.
const MAP_JS = 'lib/alpineComponents/map.js';
const mapPart = new Map([...(mapSrc.match(/\n\s*const MAP_PARTS = \{([\s\S]*?)\n\s*\};/)?.[1] || '')
  .matchAll(/file: '([^']+)',[^\n]*?tabs: \[([^\]]*)\]/g)].flatMap(m => [...m[2].matchAll(/'([\w-]+)'/g)].map(t => [t[1], 'lib/' + m[1]])));
if (!mapPart.size) throw new Error(`${MAP_JS}: no tab found in MAP_PARTS`);
const componentFile = new Map(readdirSync(path.join(HUB, 'lib/alpineComponents')).filter(f => f.endsWith('.js') && f !== 'map.js')
  .flatMap(f => [...read('web-tools', 'lib/alpineComponents/' + f).matchAll(/Alpine\.data\('(\w+)'/g)].map(m => [m[1], 'lib/alpineComponents/' + f])));
for (const [, shown, body] of mapSrc.matchAll(/<section x-show="(mapTab===[^"]+)"([\s\S]*?)<\/section>/g)) {
  const file = componentFile.get(body.match(/<div[^>]*\bx-data="(\w+)\(/)?.[1]);
  if (file) for (const t of shown.matchAll(/mapTab==='([\w-]+)'/g)) if (!mapPart.has(t[1])) mapPart.set(t[1], file);
}
const mapFiles = (tab) => [mapPart.get(tab), MAP_JS].filter(Boolean).join(';');
const mapLabel = (k) => {
  const within = mapWithin.get(k);
  if (within) return mapLabel(within.host) + ' › ' + within.n;
  const sub = mapSubviews.get(k);
  const name = sub ? (mapTabNames.get(sub.parent) || sub.parent) + ' › ' + sub.n : mapTabNames.get(k);
  return 'Map: ' + (name || k);
};
const title = (k) => k.charAt(0).toUpperCase() + k.slice(1);
// Which of a route's tabs its declared files draw, where that is not all of
// them. The Project view's route names the PowerShell outpost view's files,
// which draw its Outpost tab; every other Project tab (the README Overview, a
// landing page framed in App, Board, Pages, Files and its Docs mode) renders
// from the shell.
const OWN_TABS = { project: ['outpost'] };
// A route that draws no screen of its own declares the tab address a bare
// visit settles on (`lands`): the Map opens on a tab, and ?view=project opens on
// its Overview. It is counted
// as a second address of that tab's unit, not as a unit, so one screen is
// never coded twice.
const landed = [];
for (const r of routes) {
  const files = codeFiles(r.files);
  const base = {
    repo: 'web-tools', app_ring: 0, ring_basis: 'docs/app-routes.csv', host: 'Web Tools app',
    group: r.group, view: r.key, label: r.label,
    address: r.key === 'shell' ? '' : (r.address || `?view=${r.key}`),
  };
  if (r.lands) landed.push({ from: base.address, to: r.lands });
  // A route with no files of its own renders from the shell (app-routes.csv
  // says so in its own words), so the shell is where a reader must look.
  const own = files.length ? files : ['app/index.html'];
  const attribution = files.length ? 'declared' : 'shell';
  if (r.key === 'map') {
    for (const t of mapTabs.filter(t => !mapDocs.has(t.tab))) add({ ...base, unit: `web-tools:map/${t.tab}`, kind: 'tab', tab: t.tab,
      label: mapLabel(t.tab), ring_basis: 'docs/map-tabs.csv', address: `?view=map&tab=${t.tab}`,
      files: mapFiles(t.tab), attribution: 'shared' });
    continue;
  }
  const tabs = (r.tabs || '').split(';').map(x => x.trim()).filter(Boolean);
  if (!r.lands) add({ ...base, unit: `web-tools:view/${r.key}`, kind: r.key === 'shell' ? 'shell' : 'view', tab: '',
    files: own.join(';'), attribution });
  for (const t of tabs) {
    const tab = { ...base, unit: `web-tools:view/${r.key}/${t}`, kind: 'tab', tab: t,
      label: `${r.label}: ${title(t)}`, address: `?view=${r.key}&tab=${t}`, files: own.join(';'), attribution: 'shared' };
    if (OWN_TABS[r.key] && !OWN_TABS[r.key].includes(t)) { add({ ...tab, files: 'app/index.html', attribution: 'shell' }); continue; }
    // A Docs view section is drawn by map() (map({ host: 'docs' })).
    if (r.key === 'docs' && mapDocs.has(t)) { add({ ...tab, files: mapFiles(t) }); continue; }
    add(tab);
  }
}
// Shell surfaces no route declares (node/ui-units-surfaces.mjs).
for (const s of SHELL_SURFACES) add({ repo: 'web-tools', app_ring: 0, host: 'Web Tools app', group: 'shell', address: '', ...s });
for (const l of landed) {
  const hit = units.filter(u => u.address.split(' | ')[0] === l.to);
  if (!hit.length) throw new Error(`app-routes.csv: ${l.from} lands on ${l.to}, which no unit has`);
  for (const u of hit) u.address += ' | ' + l.from;
}

// ── Promotions and frames, from every checked-out repo's manifest ────────────
const repos = ['web-tools', ...readdirSync(ESTATE).filter(d => d !== 'web-tools' &&
  path.resolve(ESTATE, d) !== HUB && has(d, '.web-tools.json') && has(d, '.git'))];
// A page's identity is repo plus path; `owner/repo:path` in a manifest names a
// page in another repo, which is how home promotes web-tools' Links and News.
const pageId = (declaringRepo, p) => {
  const m = String(p).match(/^([\w.-]+)\/([\w.-]+):(.+)$/);
  return m ? { repo: m[2], path: m[3] } : { repo: declaringRepo, path: p };
};
const promoted = new Map();   // "repo:path" -> [declaring repo, ...]
const listed = new Map();
for (const repo of repos) {
  let cfg;
  try { cfg = json(repo, '.web-tools.json'); }
  catch (e) {
    // Its pages lose their ring, so a store that holds its rows is not written.
    if (WRITE && (PUBLIC.has(repo) ? ONLY !== 'home' : HOME_STORE.has(repo) && ONLY !== 'public')) throw new Error(`${repo}/.web-tools.json did not read: ${e.message}`);
    console.error(`${repo}/.web-tools.json did not read, so its pages are left out: ${e.message}`);
    continue;
  }
  for (const p of cfg.pages || []) {
    const id = pageId(repo, p.path); const k = `${id.repo}:${id.path}`;
    const into = p.appView ? promoted : listed;
    into.set(k, [...(into.get(k) || []), { by: repo, title: p.title || p.label || '' }]);
  }
}

// ── The budget-drs app: a promoted page that hosts views of its own ──────────
// Read from the budget-drs checkout, its own repository since 2026-11-10, and
// keyed `budget-drs:view/<view>[/<tab>]` the way the hub's own views are keyed.
const BD = 'budget-drs';
const bdApp = 'app/view/app.html';
const framed = new Map();     // "repo:path" -> view key
if (has(BD, bdApp)) {
  const html = read(BD, bdApp);
  // The VIEWS literal: one `key: { ... }` per view, in sidebar order. Keys are
  // read off the line starts; `embed:{ repo, path }` follows within the entry.
  const start = html.indexOf('const VIEWS = {');
  const end = html.indexOf('\n    };', start);
  const body = html.slice(start, end > 0 ? end : start + 40000);
  const keyRe = /^\s{6}([a-z][\w]*):\s*\{/gm;
  const keys = []; let m;
  while ((m = keyRe.exec(body))) keys.push({ key: m[1], at: m.index });
  const entries = keys.map((k, i) => ({ key: k.key, text: body.slice(k.at, keys[i + 1]?.at ?? body.length) }));
  const renderStart = html.indexOf('const RENDER = {');
  const renderBody = html.slice(renderStart, html.indexOf('};', renderStart));
  const RENDER = Object.fromEntries([...renderBody.matchAll(/(\w+):\s*(\w+)/g)].map(x => [x[1], x[2]]));
  if (start < 0 || !keys.length) throw new Error(`${BD}:${bdApp}: no views found after "const VIEWS = {"`);
  if (renderStart < 0 || !Object.keys(RENDER).length) throw new Error(`${BD}:${bdApp}: nothing found after "const RENDER = {"`);

  // Which views/*.js defines which top-level function, so RENDER's function
  // names resolve to a file, and a file's calls into a sibling resolve too.
  const vdir = 'app/view/views';
  const vfiles = readdirSync(path.join(checkout(BD), vdir)).filter(f => f.endsWith('.js'));
  const defines = new Map();
  const src = {};
  for (const f of vfiles) {
    const raw = read(BD, `${vdir}/${f}`);
    // Comments stripped before matching, since a header that says "renderData
    // in data-explorer.js mounts it" is a reference in prose, not in code.
    src[f] = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"'`\\])\/\/.*$/gm, '$1');
    // Top-level functions, and the globals a file hangs on window or
    // globalThis, which is how the Data view reaches review.js's builders.
    // A name with no capital or underscore is skipped: Fund balance and Spend
    // say `transform` as a CSS property, which is not transform.js's function.
    for (const d of raw.matchAll(/^(?:async\s+)?function\s+(\w+)\s*\(|^(?:window|globalThis)\.(\w+)\s*=/gm)) {
      const name = d[1] || d[2];
      if (/[A-Z_]/.test(name) && !defines.has(name)) defines.set(name, f);
    }
  }
  // A view's files: the one defining its RENDER function, then every sibling
  // whose top-level names that file REFERENCES, transitively. A reference, not
  // a call: Funding picks mountRequestsTab or mountNotesTab into a variable and
  // calls that. app.html is left out on purpose: it defines the helpers every
  // view shares, so naming it on every row would say nothing about any of them.
  const closure = (file) => {
    const seen = new Set([file]); const q = [file];
    while (q.length) {
      const f = q.shift();
      for (const [name, def] of defines) {
        if (seen.has(def)) continue;
        if (new RegExp(`\\b${name}\\b`).test(src[f])) { seen.add(def); q.push(def); }
      }
    }
    return [...seen].map(f => `${vdir}/${f}`);
  };

  const meta = Object.fromEntries(csv(BD, 'data/design/views.csv').map(r => [r.view, r]));
  const tabsBy = {};
  for (const t of csv(BD, 'data/design/view-tabs.csv')) {
    if (t.control === 'switch') continue;
    (tabsBy[t.view] ||= []).push(t);
  }
  for (const { key, text } of entries) {
    const em = text.match(/embed:\s*\{\s*repo:\s*"([^"]+)",\s*path:\s*"([^"]+)"/);
    const label = meta[key]?.title || key;
    const base = { repo: BD, host: 'budget-drs app', group: meta[key]?.kind || '', view: key, address: `#view=${key}` };
    if (em) {
      const [ownerRepo, p] = [em[1].split('/')[1], em[2]];
      framed.set(`${ownerRepo}:${p}`, key);
      const reach = has(ownerRepo, p);
      add({ ...base, repo: ownerRepo, unit: `${ownerRepo}:${p}`, kind: 'framed page', tab: '', label,
        app_ring: 2, ring_basis: `VIEWS.${key}.embed in ${BD}:${bdApp}`, files: p,
        reachable: reach ? 'yes' : 'not checked out', attribution: reach ? 'declared' : 'none' });
      continue;
    }
    const fn = RENDER[key];
    const own = fn && defines.has(fn) ? closure(defines.get(fn)) : [];
    // A view module may load files of its own on first open rather than through
    // a tag in app.html: the Submittal view declares SUBMITTAL_DIR, SUBMITTAL_LOAD
    // and SUBMITTAL_MARKUP in views/submittal.js. Those files are where it draws,
    // so they are its files too; the payloads among them carry no kit calls and
    // are left out (a name ending in data.js, and the workbook's images).
    for (const f of [...own]) {
      const t = read(BD, f);
      const dir = (t.match(/const (\w+)_DIR = "([^"]+)";/) || []);
      if (!dir[1]) continue;
      const names = [...((t.match(new RegExp(`const ${dir[1]}_LOAD = \\[([\\s\\S]*?)\\];`)) || [])[1] || '')
        .matchAll(/"([\w.-]+)"/g)].map(x => x[1]);
      const markup = (t.match(new RegExp(`const ${dir[1]}_MARKUP = "([^"]+)";`)) || [])[1];
      for (const n of [...names, markup].filter(Boolean)) {
        if (/data\.js$|^workbook-images\.js$/.test(n)) continue;
        // The directory is relative to the app's document, not to views/.
        const p = path.posix.normalize(`app/view/${dir[2]}${n}`);
        if (has(BD, p) && !own.includes(p)) own.push(p);
      }
    }
    const files = own.join(';');
    const attribution = own.length ? 'derived' : 'shell';
    const by = (promoted.get(`${BD}:${bdApp}`) || []).map(b => b.by).join(', ') || 'nothing';
    const ring = { app_ring: 1, ring_basis: `VIEWS.${key} in ${BD}:${bdApp}, promoted by ${by}` };
    const tabs = tabsBy[key] || [];
    if (!tabs.length) {
      add({ ...base, ...ring, unit: `${BD}:view/${key}`, kind: 'view', tab: '', label,
        files: files || bdApp, attribution });
      continue;
    }
    for (const t of tabs) add({ ...base, ...ring, unit: `${BD}:view/${key}/${t.tab}`, kind: 'tab',
      tab: t.tab, label: `${label}: ${t.tab}`, files: files || bdApp, attribution: 'shared' });
  }

  // Overlays (codebook.md, "What is coded"), one unit per row of the declaration.
  const OVERLAYS = 'data/design/overlays.csv';
  if (has(BD, OVERLAYS)) {
    const viewKeys = new Set(entries.map(e => e.key));
    const by = (promoted.get(`${BD}:${bdApp}`) || []).map(b => b.by).join(', ') || 'nothing';
    for (const o of csv(BD, OVERLAYS)) {
      const [hv, ht = ''] = o.host === '*' ? ['', ''] : o.host.split('/');
      if (hv && !viewKeys.has(hv)) throw new Error(`${OVERLAYS}: ${o.overlay} opens over ${o.host}, which is no view`);
      if (ht && !(tabsBy[hv] || []).some(t => t.tab === ht)) throw new Error(`${OVERLAYS}: ${o.overlay} opens over ${o.host}, which is no tab`);
      if (!has(BD, o.drawn_in)) throw new Error(`${OVERLAYS}: ${o.overlay} is drawn in ${o.drawn_in}, which does not exist`);
      const hostAddr = hv ? `#view=${hv}${ht ? `&tab=${ht}` : ''}` : '';
      // Labelled by the object it draws; the host stays in view and tab. Its
      // ring is its host's: a view of the promoted app, or the app itself for `*`.
      const name = o.overlay.replace(/-/g, ' ');
      add({ repo: BD, unit: `${BD}:overlay/${o.overlay}`, kind: 'overlay', host: 'budget-drs app',
        group: meta[hv]?.kind || '', view: hv, tab: ht,
        label: name.charAt(0).toUpperCase() + name.slice(1),
        address: /^[?#]/.test(o.opens) ? o.opens : hostAddr,
        app_ring: 1, ring_basis: `${OVERLAYS} in ${BD}, over ${hv ? `VIEWS.${hv}` : 'any view'} in ${BD}:${bdApp}, promoted by ${by}`,
        files: o.drawn_in, attribution: 'declared' });
    }
  }
}

// ── Pages: promoted (1), framed (2, above), gallery or unlisted (3), demos (4) ─
const DEMO_TOPS = new Set(['demos', 'kit-demos', 'skill-demos', 'drop', 'scratch']);
const seenPage = new Set(units.filter(u => u.kind === 'framed page').map(u => u.unit));
const addPage = (repo, p, ring, basis, label) => {
  const k = `${repo}:${p}`;
  if (seenPage.has(k)) return; seenPage.add(k);
  add({ repo, unit: k, kind: 'page', tab: '', group: '', view: '', label, address: p,
    host: ring === 1 ? 'Web Tools app' : '', app_ring: ring, ring_basis: basis, files: p,
    reachable: has(repo, p) ? 'yes' : 'not checked out', attribution: has(repo, p) ? 'declared' : 'none' });
};
for (const [k, by] of promoted) {
  const [repo, p] = [k.slice(0, k.indexOf(':')), k.slice(k.indexOf(':') + 1)];
  // The budget-drs app is the HOST of ring 1 views, enumerated above; its own
  // row is the frame: header, sidebar, the panes they share.
  addPage(repo, p, 1, `appView in ${by.map(b => `${b.by}/.web-tools.json`).join(', ')}`, by[0].title);
}
for (const r of csv('web-tools', 'pages/pages.csv')) {
  const p = r.href.startsWith('../') ? path.normalize(path.join('pages', r.href)) : `pages/${r.href}`;
  if (!p.endsWith('.html')) continue;
  const demo = DEMO_TOPS.has(r.top);
  addPage('web-tools', p, demo ? 4 : 3, `pages/pages.csv top=${r.top}`, r.title || r.label);
}
for (const [k, by] of listed) {
  const [repo, p] = [k.slice(0, k.indexOf(':')), k.slice(k.indexOf(':') + 1)];
  addPage(repo, p, 3, `pages[] in ${by.map(b => `${b.by}/.web-tools.json`).join(', ')}`, by[0].title);
}
// Pages in the tree that no declaration names. Ring 3 by default, since a page
// that exists is reachable by address; listed=no says nothing claimed it.
// Tracked files only: a build leaves gitignored HTML beside its sources (the
// fund balance's standalone page), and a page no commit holds is no address.
const walk = (repo, dir) => {
  let out = [];
  try { out = execFileSync('git', ['-C', checkout(repo), 'ls-files', '-z', '--', dir]).toString().split('\0'); }
  catch { return []; }
  return out.filter(p => p.endsWith('.html') && !/node_modules|thumbs|renditions|source-docs|\/data\/source/.test(p));
};
for (const p of walk('web-tools', 'pages')) {
  const demo = /^pages\/(demos|drop|scratch)\//.test(p);
  addPage('web-tools', p, demo ? 4 : 3, 'on disk, in no declaration', path.basename(p, '.html'));
}
if (has(BD, 'app')) for (const p of walk(BD, 'app')) {
  if (p === bdApp) continue;
  addPage(BD, p, 3, 'on disk, in no declaration', p.split('/').slice(-2).join('/'));
}
for (const u of units) if (u.ring_basis === 'on disk, in no declaration') u.listed = 'no';
for (const u of units) u.listed ??= 'yes';

// ── Pass 1: signals per file ─────────────────────────────────────────────────
const SIG = {
  deck_open: /swipeDeck\.open\s*\(/g,
  deck_core: /swipeDeck\.core\s*\(|\bkit\.core\s*\(/g,
  deck_drill: /swipeDeck\.drill\s*\(/g,
  deck_entry: /swipeDeck\.entry\s*\(|ph-cards-three/g,
  record_deck: /recordDeck\.(open|fromGrid)\s*\(/g,
  file_deck: /fileDeck\.(open|jumpTo)\s*\(/g,
  dock_split: /(?:dragSplitter|dockSplit)\s*\(|(?:dragSplitter|dockSplit)\.\w+\s*\(/g,
  source_peek: /\bx-blob\b|data-peek\b/g,
  land: /\bLand\.\w+\s*\(|\bland\s*\(/g,
  row_menu: /rowMenu\.\w+\s*\(|kits\/row-menu\.js/g,
  sheet_modal: /sheetModal|sheet-modal/g,
  title_tip: /data-title-tip|TitleTip\./g,
  panel_tip: /data-panel-tip|PanelTip\./g,
  tabulator: /new\s+Tabulator\s*\(/g,
  viewer: /x-data="viewer|viewer\(\{|ViewRegistry\./g,
  daisy_modal: /modal-box|<dialog\b/g,
  tablist: /role="tablist"|class="[^"]*\btabs\b/g,
  alpine_xdata: /\bx-data\b/g,
  inner_html: /\.innerHTML\s*=/g,
};
const HAND = {
  hand_snap: /scroll-snap-type|snap-x|snap-mandatory/,
  hand_divider: /col-resize|row-resize/,
  hand_overlay: /fixed\s+inset-0|position:\s*fixed;\s*inset:\s*0/,
};
// Which kits a file pulls in, by name: a gh.load path (`kits/swipe-deck.js`) or
// a bare filename in a loader call, which is how budget-drs reaches record-deck
// (`__loadKit("record-deck.js")`, then row-menu opens the deck). A call count
// alone missed that route entirely.
const KIT_NAMES = new Set(readdirSync(path.join(HUB, 'lib/kits')).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3)));
const kitsIn = (text) => [...new Set([...text.matchAll(/["'\/]([\w-]+)\.js\b/g)].map(x => x[1]).filter(n => KIT_NAMES.has(n)))].sort();
const fileRows = new Map();
const scan = (repo, p) => {
  const k = `${repo}:${p}`;
  if (fileRows.has(k) || !has(repo, p)) return;
  const text = read(repo, p);
  const row = { file: k, repo, lines: text.split('\n').length };
  for (const [name, re] of Object.entries(SIG)) row[name] = (text.match(re) || []).length;
  row.kits = kitsIn(text).join(';');
  const usesDeck = row.deck_open + row.deck_core + row.deck_drill + row.record_deck + row.file_deck > 0;
  // Snap CSS of a file's own means an inline track: open(), drill() and the
  // deck kits bring their own. So only core() excuses it. The pilot found the
  // branch page's files swiper hand-built in a file that also calls
  // fileDeck.open, which an any-deck-call rule had passed as clean.
  row.hand_snap = HAND.hand_snap.test(text) && !row.deck_core ? 'yes' : '';
  row.hand_divider = HAND.hand_divider.test(text) && !row.dock_split ? 'yes' : '';
  row.hand_overlay = HAND.hand_overlay.test(text) && !usesDeck && !row.daisy_modal ? 'yes' : '';
  fileRows.set(k, row);
};
for (const u of units) for (const f of (u.files || '').split(';').filter(Boolean)) scan(u.repo, f);
// The shared surfaces every unit of an app sits inside are scanned too, so the
// signals can say what the chrome itself is built from.
scan('web-tools', 'app/index.html');
for (const f of readdirSync(path.join(HUB, 'lib/alpineComponents'))) if (f.endsWith('.js')) scan('web-tools', `lib/alpineComponents/${f}`);
if (has(BD, bdApp)) scan(BD, bdApp);

// Unit-level totals, summed over the unit's files. A shared file's counts land
// on every unit it serves, which is why `attribution` rides beside them.
const SUM = ['deck_open', 'deck_core', 'deck_drill', 'deck_entry', 'record_deck', 'file_deck', 'dock_split',
  'source_peek', 'tabulator', 'alpine_xdata', 'inner_html'];
for (const u of units) {
  const rows = (u.files || '').split(';').filter(Boolean).map(f => fileRows.get(`${u.repo}:${f}`)).filter(Boolean);
  for (const s of SUM) u[s] = rows.length ? rows.reduce((a, r) => a + r[s], 0) : '';
  u.kits = [...new Set(rows.flatMap(r => r.kits ? r.kits.split(';') : []))].sort().join(';');
  u.hand = [...new Set(rows.flatMap(r => ['hand_snap', 'hand_divider', 'hand_overlay'].filter(h => r[h]).map(h => h.slice(5))))].join(';');
}

// `at` is the commit each unit's files were read at, so a file:line a reader
// cites against this snapshot still lands once the branch moves on.
const HEADS = Object.fromEntries(repos.map(r => [r, sha(r)]));
for (const u of units) { u.as_of = DATE; u.at = HEADS[u.repo] || ''; }
const UNIT_COLS = ['unit', 'as_of', 'at', 'repo', 'app_ring', 'ring_basis', 'host', 'kind', 'group', 'view', 'tab', 'label',
  'address', 'files', 'attribution', 'listed', 'reachable', ...SUM, 'kits', 'hand'];
const FILE_COLS = ['file', 'repo', 'lines', ...Object.keys(SIG), 'kits', 'hand_snap', 'hand_divider', 'hand_overlay'];
const order = (a, b) => a.app_ring - b.app_ring || a.repo.localeCompare(b.repo) || a.unit.localeCompare(b.unit);
units.sort(order);
const files = [...fileRows.values()].sort((a, b) => a.file.localeCompare(b.file));

const byRing = {};
for (const u of units) byRing[u.app_ring] = (byRing[u.app_ring] || 0) + 1;
console.log(`${units.length} units; by ring ${JSON.stringify(byRing)}; ${files.length} files scanned`);
for (const r of [...new Set(units.map(u => u.repo))]) console.log(`  ${r}: ${units.filter(u => u.repo === r).length} units`);

// Two stores, one per visibility. Public rows go to this repo's data/; every
// private row goes to home's, including a page framed by the budget-drs app
// from a repo not checked out here, since that app's VIEWS already names it.
// Units of any other repo (shortcut-tools' own pages) are counted above and
// written nowhere: the tables cover the two apps, not every estate page.
const WRITE_TO = { public: path.join(HUB, 'data/ui-units'), home: path.join(checkout('home'), 'data/ui-units') };
const destOf = (row) => PUBLIC.has(row.repo) ? WRITE_TO.public
  : (HOME_STORE.has(row.repo) || row.host === 'budget-drs app') ? WRITE_TO.home : null;
const groups = new Map();
const put = (row, k) => { const d = destOf(row); if (!d) return; (groups.get(d) || groups.set(d, { u: [], f: [] }).get(d))[k].push(row); };
for (const u of units) put(u, 'u');
for (const f of files) put(f, 'f');
// Home's store holds the rows of both, so one written without either loses them.
const absent = [...HOME_STORE].filter(r => !has(r));
if (WRITE && ONLY !== 'public' && absent.length) {
  console.error(`home's store is not written: ${absent.join(' and ')} not checked out in ${ESTATE}. --store public writes this repository's alone.`);
  process.exitCode = 1;
}
for (const [d, g] of groups) {
  if (ONLY && d !== WRITE_TO[ONLY]) continue;
  if (d === WRITE_TO.home && absent.length) continue;
  if (!existsSync(path.dirname(d))) continue;
  if (WRITE) {
    mkdirSync(d, { recursive: true });
    writeFileSync(path.join(d, 'units.csv'), writeCsv(g.u, UNIT_COLS));
    writeFileSync(path.join(d, 'signals.csv'), writeCsv(g.f, FILE_COLS));
  }
  console.log(`${WRITE ? 'wrote' : 'would write'} ${g.u.length} units, ${g.f.length} files -> ${path.relative(ESTATE, d)}`);
}
if (WRITE) {
  const stamp = Object.fromEntries(repos.map(r => [r, sha(r)]));
  console.log('source commits', JSON.stringify(stamp));
}
