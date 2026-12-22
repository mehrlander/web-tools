// docs/view-models.csv and the declarations it is derived from: each app
// view's data model, written beside the view's code as a plain literal in a
// declareView call (lib/kits/view-declarations.js; inquiry
// view-data-model-7zlexc in web-tools-private). The FAB sidebar's About tab
// draws the model of the view on screen; these checks hold a declaration to
// the code it describes:
//
//   1. a declaration names a route of docs/app-routes.csv, sits in one of that
//      route's files or the shell (or a file HOSTS names), and is well formed;
//   2. every declared file source matches a read site: a path the code map
//      (data/code-map/web-tools.json, files[].reads) records for a file the
//      view reaches, else a string in that code, else its file name where
//      the code joins folder and name. A path with a {placeholder} or a
//      folder is held by its fixed leading part only. The view's own
//      declaration is left out of the code searched;
//   3. every read site of the view's own files is a declared source of the
//      view, or one of SHARED, so a view that starts reading a new file fails
//      until its declaration says so;
//   4. the kit keeps a model, picks the tab on screen and compares a model
//      with the page's fetch records;
//   5. the About tab builds its Data section only while that tab is open, and
//      the section starts no timer and adds no listener.
//
// What these do not hold: an endpoint or browser source (checked for form
// only), which role a source has, the row sentence and the key, a path the
// code assembles at run time, and whether a view that shows rows has declared
// at all (UNDECLARED lists the routes that have not, each with its reason).

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import vm from 'node:vm';
import { repoRoot } from '../repo-root.mjs';
import { OUT, COLS, KINDS, ROLES, declarations, routeIds, deriveRows, stripModels } from '../build/view-models.mjs';
import { writeCsv } from '../build/registries-load.mjs';

const read = (f) => readFileSync(path.join(repoRoot, f), 'utf8');
const DECLS = declarations();
const ROUTES = routeIds();
const SHELL = 'app/index.html';
// A view drawn in another route's file: the Writes pane is in the estate
// component's template, which docs/app-routes.csv lists under Branches and
// Sessions.
const HOSTS = { writes: 'lib/alpineComponents/estate.js' };
// A view that draws on what another route's file read: Token usage takes the
// session records and titles the estate component loaded.
const READS_THROUGH = { 'token-usage': ['lib/alpineComponents/estate.js'] };
// Reads every view may make without declaring them: the shell's crawl caches,
// which a view's files name to ask the shell for a re-read.
const SHARED = ['state/configs.json', 'state/activity.json'];
// Routes with no declaration, and why. A route that shows rows and is not
// here or declared fails check 1.
const UNDECLARED = {
  shell: 'every route\'s file, not a view',
  atlas: 'frames pages/repo-atlas.html, which draws a treemap',
  config: 'a form over one document, the repository\'s .web-tools.json',
  code: 'draws a diagram of the code map',
  app: 'frames a page another repository promotes',
  map: 'its tabs each show rows of their own; the Map view is outside the first build',
};

const MAP = JSON.parse(read('data/code-map/web-tools.json'));
const byPath = new Map(MAP.files.map(f => [f.path, f]));
const out = new Map();
for (const e of MAP.edges) if (e.kind === 'loads' || e.kind === 'mounts') { if (!out.has(e.from)) out.set(e.from, []); out.get(e.from).push(e.to); }
// What a set of files reaches through loads and mounts, itself included.
const reach = (starts) => {
  const seen = new Set(), q = [...starts];
  while (q.length) { const f = q.pop(); if (seen.has(f) || !byPath.has(f)) continue; seen.add(f); for (const t of out.get(f) || []) q.push(t); }
  return seen;
};
const code = (f) => stripModels(read(f)).split('\n').filter(l => !/^\s*(\/\/|\*)/.test(l)).join('\n');
const pathOf = (s) => s.source.slice(s.source.indexOf(':') + 1);
const sources = (d) => d.tabs.flatMap(t => (t.sources || []).map(s => ({ tab: t.tab, ...s })));
const ownFiles = (d) => (ROUTES.find(r => r.id === d.id)?.files || []).filter(f => f.startsWith('lib/'));

test('every declaration names a route, sits in its code and is well formed', () => {
  assert.ok(DECLS.length >= 8, 'declarations parsed short: ' + DECLS.length);
  const ids = DECLS.map(d => d.id);
  assert.equal(new Set(ids).size, ids.length, 'a view is declared twice; a second declaration replaces the first: ' + ids.filter((x, i) => ids.indexOf(x) !== i));
  for (const d of DECLS) {
    const route = ROUTES.find(r => r.id === d.id);
    assert.ok(route, `${d.file} declares a model for ${d.id}, which docs/app-routes.csv does not list`);
    assert.ok(d.file === SHELL || route.files.includes(d.file) || HOSTS[d.id] === d.file,
      `${d.id}: declared in ${d.file}, which is neither the shell nor one of the route's files`);
    const tabs = d.tabs.map(t => t.tab);
    assert.equal(new Set(tabs).size, tabs.length, `${d.id}: a tab is declared twice`);
    for (const t of d.tabs) {
      const at = d.id + (t.tab ? '/' + t.tab : '');
      assert.ok(t.row && /\.$/.test(t.row), `${at}: row is one sentence saying what one row is`);
      assert.ok(t.key, `${at}: key says what identifies a row`);
      assert.ok((t.sources || []).length, `${at}: declares no source`);
      assert.ok(t.sources.some(s => s.role === 'base'), `${at}: no source supplies the rows (role base)`);
      const names = t.sources.map(s => s.source);
      assert.equal(new Set(names).size, names.length, `${at}: a source is declared twice: ${names.filter((x, i) => names.indexOf(x) !== i)}`);
      for (const s of t.sources) {
        assert.ok(KINDS.includes(s.kind), `${at} ${s.source}: kind ${s.kind} is not one of ${KINDS.join(', ')}`);
        assert.ok(ROLES.includes(s.role), `${at} ${s.source}: role ${s.role} is not one of ${ROLES.join(', ')}`);
        if (s.role === 'joined') assert.ok(s.on, `${at} ${s.source}: a joined source says what it is matched by (on)`);
        if (s.role === 'also') assert.ok(s.note, `${at} ${s.source}: a source no row draws on says what it is read for (note)`);
        if (s.kind === 'file') assert.match(s.source, /^(\{[^}]+\}|[^:\s]+):.+/, `${at}: a file source is owner/repo:path`);
        if (s.kind === 'endpoint') assert.match(s.source, /^(GET|POST|PUT|PATCH|DELETE) \/\S+/, `${at}: an endpoint source is METHOD /path`);
        if (s.kind === 'browser') assert.match(s.source, /^(localStorage|sessionStorage|indexedDB|memory):.+/, `${at}: a browser source names its store`);
      }
    }
  }
});

test('every route is declared or listed with the reason it is not', () => {
  const declared = new Set(DECLS.map(d => d.id));
  for (const r of ROUTES) {
    assert.ok(declared.has(r.id) !== (r.id in UNDECLARED),
      `${r.id}: ${declared.has(r.id) ? 'declared and also listed in UNDECLARED' : 'no model declared; declare one beside the view or add it to UNDECLARED with the reason'}`);
  }
  for (const k of Object.keys(UNDECLARED)) assert.ok(ROUTES.some(r => r.id === k), `UNDECLARED lists ${k}, which is no route`);
});

test('every declared file source matches a read site in the code the view reaches', () => {
  const how = { map: 0, literal: 0, leading: 0, unheld: 0 };
  for (const d of DECLS) {
    const files = reach([...ownFiles(d), d.file, ...(READS_THROUGH[d.id] || [])].filter(f => f !== SHELL));
    const reads = new Set([...files, SHELL].flatMap(f => byPath.get(f)?.reads || []));
    const text = [...files, SHELL].map(code).join('\n');
    for (const s of sources(d).filter(s => s.kind === 'file')) {
      const p = pathOf(s), at = `${d.id}${s.tab ? '/' + s.tab : ''}: ${s.source}`;
      if (!/[{*]/.test(p) && !p.endsWith('/')) {
        if (reads.has(p)) how.map++;
        else if (text.includes(p)) how.literal++;
        else { assert.ok(text.includes(p.split('/').pop()), `${at} is declared and no file the view reaches names it`); how.leading++; }
      } else {
        const lead = p.split(/[{*]/)[0].replace(/\/$/, '');
        if (lead.length < 3) { how.unheld++; continue; }
        assert.ok(text.includes(lead), `${at} is declared and no file the view reaches names ${lead}`);
        how.leading++;
      }
    }
  }
  assert.ok(how.map > 0, 'no declared source met the code map; the map\'s reads or the declarations\' paths changed form');
});

test('every read site of a declared view\'s own files is a declared source or a shared read', () => {
  for (const d of DECLS) {
    const declared = new Set(sources(d).filter(s => s.kind === 'file').map(pathOf));
    for (const f of ownFiles(d))
      for (const p of byPath.get(f)?.reads || [])
        assert.ok(declared.has(p) || SHARED.includes(p),
          `${f} names ${p}, and the model of ${d.id} (${d.file}) does not declare it; add it as a source, with role also and a note where no row draws on it`);
  }
});

test('docs/view-models.csv is the declarations, derived', () => {
  assert.equal(read(OUT), writeCsv(deriveRows(), COLS), OUT + ' is behind the declarations; run: npm run view-models');
  const r = spawnSync(process.execPath, [path.join(repoRoot, 'node/build/view-models.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const ids = deriveRows().map(r => r.id);
  assert.equal(new Set(ids).size, ids.length, 'a row id repeats');
});

// The kit in a bare vm, as node/test/view-declarations.test.mjs boots it.
function boot() {
  const listeners = {};
  const document = {
    addEventListener: (t, f) => (listeners[t] ||= []).push(f),
    dispatchEvent: (e) => { (listeners[e.type] || []).forEach(f => f(e)); return true; },
  };
  class CustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } }
  const window = { document };
  vm.runInContext(read('lib/kits/view-declarations.js'), vm.createContext({ window, document, CustomEvent, Date, Promise, console, URL }));
  return window.ViewDeclarations;
}
const SRC = (source, kind, role, more = {}) => ({ source, kind, role, ...more });

test('declare keeps a model, merges it beside search and refresh, and picks the tab on screen', () => {
  const D = boot();
  D.declare('one', { refresh: [{ label: 'Read again', run: () => 1 }] });
  D.declare('one', { model: { row: 'One thing.', key: 'its id', sources: [SRC('o/r:state/x.json', 'file', 'base')] } });
  assert.equal(D.get('one').refresh.length, 1, 'a model leaves the refreshes alone');
  assert.equal(D.modelFor('one').row, 'One thing.');
  assert.equal(D.modelFor('one', 'any').row, 'One thing.', 'a view with one grain has it on every tab');
  assert.equal(D.model('none').length, 0);
  assert.equal(D.modelFor('none'), null);
  D.declare('tabbed', { model: { default: 'home', tabs: [
    { tab: 'list', row: 'One item.', key: 'id', sources: [SRC('o/r:lists/a.json', 'file', 'base')] },
    { tab: '{made}', row: 'One made item.', key: 'id', sources: [SRC('o/r:lists/{made}.json', 'file', 'base')] },
    { tab: 'empty', row: '', key: '', sources: [] },
  ] } });
  assert.equal(D.model('tabbed').length, 2, 'an entry with no row sentence is not held');
  assert.equal(D.modelFor('tabbed'), null, 'the default tab declares no rows');
  assert.equal(D.modelFor('tabbed', 'list').row, 'One item.');
  assert.equal(D.modelFor('tabbed', 'mine').row, 'One made item.', 'a {placeholder} tab stands for an unnamed one');
  D.declare('tabbed', { model: null });
  assert.equal(D.modelFor('tabbed', 'list'), null, 'a second model replaces the first');
});

test('a model is compared with what the page fetched, and a source with no fetch is not an error', () => {
  const D = boot();
  D.declare('v', { model: { row: 'One record.', key: 'id', sources: [
    SRC('me/store:inquiries/*.md', 'file', 'base'),
    SRC('me/store:state/sessions.json', 'file', 'joined', { on: 'session id' }),
    SRC('me/store:state/never.json', 'file', 'joined', { on: 'id', cache: 'indexedDB:db/blobs' }),
    SRC('{repo}:{tracker}/board.csv', 'file', 'joined', { on: 'task id' }),
    SRC('GET /repos/{owner}/{repo}/pulls/{number}', 'endpoint', 'joined', { on: 'number' }),
    SRC('POST /graphql (Branches)', 'endpoint', 'also', { note: 'x' }),
    SRC('localStorage:v:shut', 'browser', 'also', { note: 'x' }),
  ] } });
  const api = 'https://api.github.com';
  const traffic = [
    { url: api + '/repos/me/store/git/trees/main:inquiries', method: 'GET', t: 5, where: 'v' },
    { url: api + '/repos/me/store/contents/state/sessions.json?ref=main', method: 'GET', t: 6, where: 'v', via: 'state/sessions.json' },
    { url: api + '/repos/other/store/contents/state/sessions.json', method: 'GET', t: 6, where: 'v', caller: 'lib/kits/x.js' },
    { url: api + '/repos/a/b/contents/tracker/board.csv', method: 'GET', t: 7, where: 'v' },
    { url: api + '/repos/a/b/pulls/12', method: 'GET', t: 8, where: 'v' },
    { url: api + '/repos/a/b/pulls/12', method: 'PATCH', t: 8, where: 'v' },
    { url: api + '/graphql', method: 'POST', op: 'Branches#9z', t: 9, where: 'v' },
    { url: api + '/repos/a/b/contents/lib/kits/x.js', method: 'GET', t: 9, where: 'v' },
    { url: api + '/user', method: 'GET', t: 9, where: 'elsewhere' },
  ];
  const got = D.fetched(D.modelFor('v'), { traffic, files: {}, view: 'v' });
  assert.deepEqual([...got.sources.map(s => s.state)], ['fetched', 'fetched', 'not-fetched', 'fetched', 'fetched', 'fetched', 'browser']);
  assert.equal(got.sources[1].calls, 1, 'another repository\'s file of the same path is not this source');
  assert.equal(got.sources[1].at, 6);
  assert.deepEqual([...got.other.map(o => o.name)], ['other/store:state/sessions.json', 'PATCH /repos/a/b/pulls/12'].sort((a, b) => a.localeCompare(b)),
    'the calls made on this view that no source accounts for, the library\'s code and other views\' calls left out');
  const held = D.fetched(D.modelFor('v'), { traffic: [], files: { 'state/never.json': { path: 'state/never.json', t: 3 } }, view: 'v' });
  assert.equal(held.sources[2].state, 'fetched', 'a path get() returned counts as fetched');
});

test('the About tab builds the Data section only while open, with no timer and no listener', () => {
  const fab = read('lib/alpineComponents/fab.js');
  const a = fab.indexOf('<div data-fab-data ');
  assert.ok(a > 0, 'fab.js has no Data section');
  const gate = fab.lastIndexOf('<template x-if=', a);
  assert.match(fab.slice(gate, a), /^<template x-if="open &amp;&amp; activeTab === 'render'">\s*$/, 'the Data section sits directly under an x-if on the open sidebar\'s About tab');
  const b = fab.indexOf('</template>\n                          <p x-show="!rs.length"', a);
  const refresh = fab.lastIndexOf('<section data-fab-refresh', a);
  assert.ok(refresh > 0 && fab.indexOf('</section>', refresh) > a, 'the Data section sits inside the Refresh scope, whose tick redraws it');
  const end = fab.indexOf('</section>', a);
  const body = fab.slice(a, b > 0 ? b : end);
  for (const word of ['setInterval', 'setTimeout', 'addEventListener', 'everyTick', 'requestAnimationFrame', 'clockNow', 'x-show="open'])
    assert.ok(!body.includes(word), `the Data section uses ${word}`);
  assert.match(body, /x-effect="\(tick, load\(/, 'it redraws on the Refresh scope\'s tick');
  assert.match(body, /not fetched yet/);
});
