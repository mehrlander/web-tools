// The app's view routing: the address a screen mints must be an address the
// page can open.
//
// The shell used to state its view table THREE times, by hand: the dispatch
// chain in init(), the dispatch chain in restoreFromUrl() (the popstate
// mirror), and the stamp chain in deepLinkParams(). Nothing held them in step,
// and all three ways of drifting had happened at once (measured 2026-08-11, by
// walking every ?view= param through the real page in headless Chromium):
//
//   ?view=pages      stamped and restorable, missing from init: a link copied
//                    out of the Pages view cold-loaded onto the repo landing.
//   ?view=proposals  dispatched by both chains, stamped by neither: the view
//                    opened, then erased its own address on the first sync.
//   ?view=estate     stamped only beside a repo/ref param, on a premise that
//                    had expired (see the comment at that row).
//
// The three chains are now one VIEWS table, so that class of drift is
// structural rather than a thing to remember. This holds the collapse in place
// (nothing may route around the table) and then round-trips every row through
// the real stamp and the real parse, which is the property the table is FOR
// and which the table alone does not prove.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeShell, page } from './shell.mjs';
import { fakeGH } from './fake-gh.mjs';

const { shell } = makeShell({ browserStore: { repo: '' } });
const rows = shell.VIEWS;
const homeStore = (repo = 'mehrlander/home') => ({ repo, ref: '', defaultRef: 'main', activeFile: null, path: '' });
const bareStore = () => homeStore('');

test('neither routing function compares a view by name', () => {
  // A view-name literal inside the routing functions is the shape the collapse
  // removed: it is how a special case creeps back in and starts drifting again.
  for (const fn of ['routeFromUrl(url){', 'deepLinkParams(base){']) {
    const at = page.indexOf(fn);
    assert.ok(at > 0, 'routing function not found in the page source: ' + fn);
    const body = page.slice(at, page.indexOf('\n  },', at));
    const literals = [...body.matchAll(/(?:[=!]==?|case)\s*'(\w+)'|'(\w+)'\s*[=!]==?/g)].map(m => m[1] || m[2])
      .filter(name => rows.some(r => [r.key, r.addr].includes(name)));
    assert.deepEqual(literals, [],
      `${fn} compares a view name directly (${literals}); route it through VIEWS instead`);
  }
});

test('every view the shell can enter has a row', () => {
  // `this.view = '<key>'` in a go* method is the app entering a view. One with
  // no row would render fine and be unaddressable, which is defect 2 exactly.
  const entered = new Set([...page.matchAll(/this\.view = '(\w+)'/g)].map(m => m[1]));
  const keys = new Set(rows.map(r => r.key));
  for (const v of entered)
    assert.ok(keys.has(v), `the shell enters view '${v}' but VIEWS has no row for it`);
});

// Two namespaces, not one, since `writes` split them: a KEY is the shell's own
// name for a view (`this.view`) and an ADDRESS is a ?view= spelling. They are
// the same word for almost every row, and where they are not, 'activity' is a
// key on one row and an address on another, which is the whole point of the
// split and would read as a collision if both were counted together.
test('rows are well formed, and keys and addresses are unique', () => {
  const keys = new Set(), addrs = new Set();
  for (const r of rows) {
    assert.ok(r.key && typeof r.open === 'function', `row ${r.key}: needs a key and an open()`);
    assert.ok(!keys.has(r.key), `two rows answer to the key '${r.key}'`);
    keys.add(r.key);
    for (const name of [r.writes || r.key, r.alias].filter(Boolean)) {
      assert.ok(!addrs.has(name), `two rows answer to the address '${name}'`);
      addrs.add(name);
    }
    // `self` says the view names itself another way, so the row must stamp
    // that other way itself; without a stamp it would name nothing at all.
    if (r.self) assert.ok(r.stamp, `row ${r.key}: declares self but stamps nothing`);
  }
});

// The Activity nav stop opens Inquiries (owner, 2026-12-02), so a link
// copied from it carries ?view=inquiries.
test('the Activity nav stop opens Inquiries', () => {
  const { shell: s } = makeShell({ browserStore: { repo: '' } });
  s.syncUrl = () => {};
  s.estateNav.find(n => n.label === 'Activity').go();
  assert.equal(s.view, 'inquiries');
});

// What each view needs on the shell before it has anything to stamp. A row
// absent from here stamps from its key alone.
const SEED = {
  project: (s) => { s.projectPath = 'projects/budget-drs'; },
  program: (s) => { s.programName = 'sessions'; },
  state: (s) => { s.stateItem = 'sessions'; },
  search: (s) => { s.searchSeed = { q: 'tracker', mode: 'names' }; },
  app: (s) => { s.appView = { repo: 'mehrlander/home', path: 'links/index.html' }; },
};

// Run the round trip against BOTH repo cases. On the default repo the `repo`
// key is dropped as redundant, which is a different query and was the case
// ?view=estate broke in: it stamped only when a repo/ref param happened to be
// there, so browsing the hub itself left the view unaddressable while browsing
// any other repo looked fine.
const REPOS = ['mehrlander/home', 'mehrlander/web-tools'];

// What the app opens for a parsed address: the real dispatch, with each row's
// open() and the file reader noting that they were called.
async function landsOn(reopened, url) {
  let at = '';
  for (const r of reopened.VIEWS) r.open = () => { at = r.key; };
  reopened.openFile = () => { at = 'files'; };
  await reopened.routeFromUrl(url);
  return at;
}

test('every view round-trips: stamped, then parsed back to itself', async () => {
  for (const repo of REPOS) for (const row of rows) {
    const view = row.key;
    const where = `${view} (browsing ${repo})`;
    const { shell: s } = makeShell({ browserStore: homeStore(repo) });
    s.view = view;
    SEED[view]?.(s);
    const qs = s.deepLinkParams(new URLSearchParams()).toString();
    assert.ok(qs, `${where}: stamped an empty query, so the view has no address at all`);

    const { shell: reopened } = makeShell({ search: '?' + qs, browserStore: { repo: '' } });
    const url = reopened.parseUrl();
    assert.ok(url, `${where}: its own address parses to nothing, so a cold load ignores it`);
    assert.equal(await landsOn(reopened, url), view,
      `${where}: reopening its address (?${qs}) lands on a different view`);
  }
});

test('the second key rides along, for the views that carry one', () => {
  const cases = [
    ['state', (s) => { s.stateItem = 'sessions'; }, 'item', 'sessions'],
    ['map', (s) => { s.mapTab = 'showing'; }, 'tab', 'showing'],
    ['branches', (s) => { s.detailSpec = 'mehrlander/web-tools@main'; }, 'item', 'mehrlander/web-tools@main', (r) => r.detailSpec],
    ['branches', (s) => { s.deckSpec = 'mehrlander/web-tools@claude/a,mehrlander/home@claude/b'; }, 'branches', 'mehrlander/web-tools@claude/a,mehrlander/home@claude/b'],
    ['calls', (s) => { s.waitingCall = '2708d02c-close-four-tasks'; }, 'item', '2708d02c-close-four-tasks', (r) => r.waitingCall],
    ['sessions', (s) => { s.sessionSpec = '2bf8fcae'; }, 'item', '2bf8fcae', (r) => r.sessionSpec],
    ['sessions', (s) => { s.sessionSpec = '2bf8fcae'; s.sessionPlace = { tab: 'turns', at: '2026-12-02T18:59:00Z' }; }, 'itemtab', 'turns', (r) => r.sessionPlace.tab],
    ['sessions', (s) => { s.sessionSpec = '2bf8fcae'; s.sessionPlace = { tab: 'turns', at: '2026-12-02T18:59:00Z' }; }, 'at', '2026-12-02T18:59:00Z', (r) => r.sessionPlace.at],
    ['calls', (s) => { s.waitingGroup = 'inquiry'; }, 'group', 'inquiry'],
    ['props', (s) => { s.propsCall = 'd0c5e001-readme'; }, 'item', 'd0c5e001-readme', (r) => r.propsCall],
    ['props', (s) => { s.propsGroup = 'branch'; }, 'group', 'branch'],
    ['props', (s) => { s.propsMatter = '44'; }, 'matter', '44'],
    ['props', (s) => { s.propsSession = 'd0c5e001'; }, 'session', 'd0c5e001'],
    ['props', (s) => { s.propsRole = 'bach'; }, 'role', 'bach'],
    ['props', (s) => { s.propsPicks = { in: 'mehrlander/budget-drs', watch: '' }; }, 'in', 'mehrlander/budget-drs'],
    ['docs', (s) => { s.docsGroup = 'folder'; }, 'group', 'folder'],
    ['docs', (s) => { s.docsPicks = { in: 'mehrlander/budget-drs', watch: '' }; }, 'in', 'mehrlander/budget-drs'],
    ['docs', (s) => { s.docsPicks = { in: '', watch: 'content' }; }, 'watch', 'content'],
    ['docs', (s) => { s.docsPicks = { in: '', watch: '', author: 'codex' }; }, 'author', 'codex'],
    ['docs', (s) => { s.docsCall = 'doc:mehrlander/web-tools:docs/APP.md'; }, 'item', 'doc:mehrlander/web-tools:docs/APP.md', (r) => r.docsCall],
    ['program', (s) => { s.programName = 'sessions'; }, 'program', 'sessions'],
    ['program', (s) => { s.programName = 'sessions'; s.programTab = 'measures'; }, 'tab', 'measures'],
  ];
  for (const [view, seed, key, want, read] of cases) {
    const { shell: s } = makeShell({ browserStore: homeStore() });
    s.view = view;
    seed(s);
    const qs = s.deepLinkParams(new URLSearchParams()).toString();
    const { shell: reopened } = makeShell({ search: '?' + qs, browserStore: { repo: '' } });
    // An open record (`read`) is read off the location directly rather than through parseUrl,
    // because deepLinkParams rebuilds the query from a whitelist and would
    // erase an incoming value before the estate read it. Assert the field the
    // shell actually seeds, which is what the deep link depends on.
    const got = read ? read(reopened) : key === 'branches' ? reopened.deckSpec : reopened.parseUrl()[key];
    assert.equal(got, want, `?view=${view}&${key}= did not survive the round trip`);
  }
});

test('Docs author selection restores with the other picks and stays out of section addresses', () => {
  const { shell: s, location: loc } = makeShell({ search: '?view=docs&author=gemini&in=mehrlander/web-tools&watch=content', browserStore: { repo: '' } });
  s.syncUrl = () => {};
  const u = s.parseUrl();
  s.VIEWS.find((v) => v.key === 'docs').open.call(s, u);
  assert.deepEqual(s.docsPicks, { in: 'mehrlander/web-tools', watch: 'content', author: 'gemini' });
  s.goDocs('policy');
  assert.equal(s.deepLinkParams(new URLSearchParams()).has('author'), false);
  s.goDocs('list');
  assert.equal(s.deepLinkParams(new URLSearchParams()).get('author'), 'gemini');
  s.goDocs('list', { picks: { author: 'not-an-assistant' } });
  assert.equal(s.docsPicks.author, '');
  s.goDocs('list', { picks: { author: 'codex' } });
  loc.search = '?view=docs';
  s.VIEWS.find((v) => v.key === 'docs').open.call(s, s.parseUrl());
  assert.equal(s.docsPicks.author, '', 'a restored address without Author clears the previous choice');
});

// ── The Program view, and the Map address it replaced ───────────────────────
//
// A program's page was the Map's Programs tab's until 2026-11-18, at
// ?view=map&tab=programs&program=<name>. It is a view of its own now, and the
// old address is a link people hold, so it has to open the new view and stamp
// the new address rather than land on the list.

test('?view=program opens a program, and its first tab stays out of the address', () => {
  const { shell: s } = makeShell({ search: '?view=program&program=testing&tab=changes', browserStore: { repo: '' } });
  s.syncUrl = () => {};
  const url = s.parseUrl();
  assert.equal(url.program, 'testing');
  s.routeFor(url.view).open.call(s, url);
  assert.equal(s.view, 'program');
  assert.equal(s.programName, 'testing');
  assert.equal(s.programTab, 'changes');
  let p = s.deepLinkParams(new URLSearchParams());
  assert.equal(p.get('view'), 'program');
  assert.equal(p.get('program'), 'testing');
  assert.equal(p.get('tab'), 'changes');
  s.goProgramTab('areas');
  p = s.deepLinkParams(new URLSearchParams());
  assert.equal(p.has('tab'), false, 'Areas is the first tab, so a bare address means it');
  s.goProgramTab('changes');
  s.goProgramTab('talk');
  assert.equal(s.programTab, '', 'the retired Talk tab opens Plots, where its messages are');
  s.goProgramTab('bogus');
  assert.equal(s.programTab, '', 'a tab the view does not draw is ignored');
  s.goProgram('content', 'nowhere');
  assert.equal(s.programTab, '', 'an unknown tab from a link opens the first');
  assert.equal(s.estateCtx, true, 'a program is estate-level, so the sidebar is the estate one');
});

test('the program comparison and sidebar plot picks share the Program address', () => {
  const { shell: s } = makeShell({ search: '?view=program', browserStore: { repo: '' } });
  s.syncUrl = () => {};
  s.routeFor('program').open.call(s, s.parseUrl());
  assert.equal(s.view, 'program');
  assert.equal(s.programName, '');
  s.sidebarProgramGo('sessions', "Owner's queue");
  assert.equal(s.deepLinkParams().get('program'), 'sessions');
  assert.equal(s.deepLinkParams().get('area'), "Owner's queue");
  s.goMap('programs');
  const params = s.deepLinkParams();
  assert.equal(params.get('view'), 'program');
  for (const key of ['tab', 'program', 'area']) assert.equal(params.has(key), false);
});

test("the Map's old program address opens the Program view and stamps the new one", () => {
  const { shell: s } = makeShell({ search: '?view=map&tab=programs&program=sessions', browserStore: { repo: '' } });
  s.syncUrl = () => {};
  const url = s.parseUrl();
  assert.equal(url.view, 'map');
  s.routeFor(url.view).open.call(s, url);
  assert.equal(s.view, 'program', 'the redirect is the map row\'s, through the table');
  assert.equal(s.programName, 'sessions');
  const p = s.deepLinkParams(new URLSearchParams('view=map&tab=programs&program=sessions'));
  assert.equal(p.get('view'), 'program');
  assert.equal(p.get('program'), 'sessions');
  assert.equal(p.has('tab'), false, 'the Programs tab key does not ride onto the program');
  // The old list address opens the same comparison as the sidebar.
  const { shell: m } = makeShell({ search: '?view=map&tab=programs', browserStore: { repo: '' } });
  m.syncUrl = () => {};
  m.routeFor('map').open.call(m, m.parseUrl());
  assert.equal(m.view, 'program');
  assert.equal(m.programName, '');
  assert.equal(m.deepLinkParams().has('tab'), false);
});

test('Map and sidebar routes open the same filtered Personas directory', () => {
  const { shell: s } = makeShell({ search: '?view=map&tab=personas&group=agents&item=bach', browserStore: { repo: '' } });
  s.syncUrl = () => {};
  s.routeFor('map').open.call(s, s.parseUrl());
  assert.deepEqual([s.view, s.personaGroup, s.personaItem], ['personas', 'agents', 'bach']);
  const params = s.deepLinkParams();
  assert.equal(params.get('view'), 'personas');
  assert.equal(params.get('group'), 'agents');
  assert.equal(params.get('item'), 'bach');
  s.sidebarPersonaGo('bach');
  assert.equal(s.deepLinkParams().get('persona'), 'bach');
  s.sidebarPersonaGo('', 'lenses');
  assert.deepEqual([s.view, s.personaName, s.personaGroup, s.personaItem], ['personas', '', 'lenses', '']);
  s.sidebarPersonaGo('');
  assert.equal(s.deepLinkParams().has('group'), false);
  s.goMap('estate');
  s.goMapTab('personas');
  assert.equal(s.view, 'personas');
});

// Local work and Compactions left Activity's row on 2026-12-09 (owner). Each
// old address opens its new home and is stamped as that home, the item kept.
test('?view=compactions opens the Sessions view\'s Compactions tab, keeping the summary', () => {
  const { shell: s } = makeShell({ search: '?view=compactions&item=2026-11-01-aaaa0001-20261101T104500Z', browserStore: { repo: '' } });
  s.syncUrl = () => {}; s.ensureFresh = () => {};
  const url = s.parseUrl();
  assert.equal(url.view, 'sessions');
  assert.equal(url.tab, 'compactions');
  s.routeFor(url.view).open.call(s, url);
  assert.equal(s.view, 'sessions');
  assert.equal(s.sessionTab, 'compactions');
  assert.equal(s.compactionsItem, '2026-11-01-aaaa0001-20261101T104500Z');
  assert.equal(s.sessionSpec, '', 'the summary is not read as an open session');
  const p = s.deepLinkParams(new URLSearchParams());
  assert.equal(p.get('view'), 'sessions');
  assert.equal(p.get('tab'), 'compactions');
  assert.equal(p.get('item'), '2026-11-01-aaaa0001-20261101T104500Z');
});

test('?view=local opens the Map\'s Checkouts tab', () => {
  const { shell: s } = makeShell({ search: '?view=local', browserStore: { repo: '' } });
  s.syncUrl = () => {};
  const url = s.parseUrl();
  assert.equal(url.view, 'map');
  s.routeFor(url.view).open.call(s, url);
  assert.equal(s.view, 'map');
  assert.equal(s.mapTab, 'checkouts');
  assert.equal(s.routeFor('local'), undefined, 'the old key has no row of its own');
  assert.equal(s.routeFor('compactions'), undefined, 'the old key has no row of its own');
});

// The Sessions Table's branch grain became the Branches view's Table on
// 2026-12-13 (inquiry sessions-list-table-0pgckp). Every spelling of the old
// address opens that Table, and is stamped as it.
test('every spelling of ?view=sessions&grain=branch opens the Branches view\'s Table', () => {
  for (const search of ['?view=sessions&grain=branch', '?view=sessions&tab=table&grain=branch',
                        '?view=sessions&lens=table&grain=branch', '?view=sessions&tab=list&grain=branch']) {
    const { shell: s } = makeShell({ search, browserStore: { repo: '' } });
    s.syncUrl = () => {}; s.ensureFresh = () => {};
    assert.equal(s.branchesTab, 'table', 'the cold-load seed agrees with the route');
    assert.equal(s.sessionTab, '', 'and arms no Sessions tab');
    const url = s.parseUrl();
    assert.equal(url.view, 'branches');
    assert.equal(url.tab, 'table');
    assert.equal(url.grain, '');
    s.routeFor(url.view).open.call(s, url);
    assert.equal(s.view, 'branches');
    const p = s.deepLinkParams(new URLSearchParams());
    assert.equal(p.get('view'), 'branches');
    assert.equal(p.get('tab'), 'table');
    assert.equal(p.get('grain'), null);
    assert.equal(p.get('lens'), null);
  }
});

test('the Sessions Table keeps its pair grain and folds any other to the default', () => {
  for (const [search, want] of [['?view=sessions&tab=table&grain=edge', 'edge'],
                                ['?view=sessions&tab=table&grain=turn', ''],
                                ['?view=sessions&tab=table&grain=session', '']]) {
    const { shell: s } = makeShell({ search, browserStore: { repo: '' } });
    s.syncUrl = () => {}; s.ensureFresh = () => {};
    assert.equal(s.sessionGrain, want, search + ': seed');
    const url = s.parseUrl();
    assert.equal(url.view, 'sessions', search);
    s.routeFor(url.view).open.call(s, url);
    assert.equal(s.sessionGrain, want, search + ': route');
    const p = s.deepLinkParams(new URLSearchParams());
    assert.equal(p.get('tab'), 'table');
    assert.equal(p.get('grain'), want || null, search + ': stamp');
  }
});

test('the Branches layout is addressed as &tab=table, and Cards stays out of the address', () => {
  const { shell: s } = makeShell({ search: '?view=branches&tab=table', browserStore: { repo: '' } });
  s.syncUrl = () => {}; s.ensureFresh = () => {};
  assert.equal(s.branchesTab, 'table');
  s.routeFor('branches').open.call(s, s.parseUrl());
  assert.equal(s.deepLinkParams(new URLSearchParams()).get('tab'), 'table');
  s.goBranchesTab('');
  assert.equal(s.branchesTab, '');
  assert.equal(s.deepLinkParams(new URLSearchParams()).get('tab'), null);
  const { shell: c } = makeShell({ search: '?view=branches&tab=bogus', browserStore: { repo: '' } });
  assert.equal(c.branchesTab, '', 'an unknown layout reads as Cards');
});

// ── ?header= and ?sidebar=, READING parameters beside the view table ────────
//
// They say how much of the app is drawn around the view, not which view, so
// they have no VIEWS row on purpose and are stamped unconditionally beside
// whatever the table stamped. That places them outside everything above, and
// the two properties they have to hold are exactly the ones the view table's
// rows get for free: an address that reopens as itself, and a default that
// never appears.

const opened = (search, store = { repo: '' }) => {
  const { shell: s } = makeShell({ search, browserStore: store });
  s.readDisplayParams();
  return s;
};

test('header=0 round-trips, and only when it is not the default', async () => {
  const { shell: s } = makeShell({ browserStore: homeStore() });
  s.syncUrl = () => {};
  s.view = 'map';
  s.setHeader(false);
  const qs = s.deepLinkParams(new URLSearchParams()).toString();
  assert.match(qs, /(^|&)header=0($|&)/, '?header=0 was not stamped, so the bare view cannot be linked to');

  const reopened = opened('?' + qs);
  assert.equal(reopened.headerOn, false, '?header=0 did not survive a cold load');
  // Reopening must still land on the view: the parameter rides beside the
  // view keys, so a collision would show up here as a lost or hijacked address.
  assert.equal(await landsOn(reopened, reopened.parseUrl()), 'map', '?header=0 disturbed the view its link also names');

  // The default stays out, which keeps every bare link byte-identical.
  const { shell: plain } = makeShell({ browserStore: homeStore() });
  plain.view = 'map';
  assert.equal(plain.headerOn, true, 'the header is not shown by default');
  const p = plain.deepLinkParams(new URLSearchParams());
  for (const k of ['header', 'sidebar', 'shell'])
    assert.ok(!p.has(k), `the default stamped ${k}, so it would appear on every address`);
});

test('sidebar= round-trips, and only where it differs from the view default', () => {
  // The harness has no matchMedia, so wideViewport reads true: a non-app view
  // starts with the sidebar open, an app view with it closed.
  for (const [view, start] of [['map', '0'], ['app', '1']]) {
    const { shell: s } = makeShell({ browserStore: bareStore() });
    s.view = view;
    if (view === 'app') s.appView = { key: 'me/home:a.html', slug: 'budget-drs', repo: 'me/home', path: 'a.html' };
    s.sidebarStart = start;
    const qs = s.deepLinkParams(new URLSearchParams());
    assert.equal(qs.get('sidebar'), start, `${view}: ?sidebar=${start} differs from the default and was not stamped`);
    assert.equal(opened('?' + qs.toString()).sidebarStart, start, `${view}: ?sidebar=${start} did not survive a cold load`);

    s.sidebarStart = start === '1' ? '0' : '1';
    assert.ok(!s.deepLinkParams(new URLSearchParams()).has('sidebar'),
      `${view}: a sidebar start that agrees with the default was stamped`);
  }
});

test('the sidebar starts by view, width and header, and an explicit start outranks them', () => {
  const { shell: s } = makeShell({ browserStore: { repo: '' } });
  s.syncUrl = () => {};
  for (const v of ['map', 'repos', 'landing', 'search']) {
    s.view = v;
    assert.equal(s.sidebarStartsOpen, true, `?view=${v} on a wide screen must start with the sidebar out`);
  }
  s.view = 'app';
  assert.equal(s.headerOn, true, 'an app view keeps the header for navigation');
  assert.equal(s.sidebarStartsOpen, false, 'an app view starts with the sidebar closed');
  s.view = 'repos';
  assert.equal(s.sidebarStartsOpen, true, 'a latched default would strand the dashboard with no sidebar');
  s.setHeader(false);
  assert.equal(s.sidebarStartsOpen, false, 'hiding the header must put the sidebar away with it');
  s.sidebarStart = '1';
  assert.equal(s.sidebarStartsOpen, true, 'an explicit ?sidebar=1 is honored with the header off');
});

test('the address carries the header only where it differs from the default, on an app view too', () => {
  const { shell: s } = makeShell({ browserStore: bareStore() });
  s.syncUrl = () => {};
  s.view = 'app';
  s.appView = { key: 'me/home:a.html', slug: 'budget-drs', repo: 'me/home', path: 'a.html' };
  assert.equal(s.deepLinkParams(new URLSearchParams()).toString(), 'app=budget-drs',
    'the bare address already means "header shown, sidebar closed"; stamping it would say it twice');

  s.setHeader(false);
  assert.equal(s.deepLinkParams(new URLSearchParams()).get('header'), '0',
    'the app view without its header is the linkable exception');
  // And back: the address self-heals to the short form.
  s.setHeader(true);
  assert.equal(s.deepLinkParams(new URLSearchParams()).toString(), 'app=budget-drs');
});

test('toggling the header back is not a choice, and hiding it survives navigation', () => {
  const { shell: s } = makeShell({ browserStore: { repo: '' } });
  s.syncUrl = () => {};
  s.view = 'app';
  s.setHeader(false);
  assert.equal(s._headerChoice, '0', 'hiding the header IS a choice');
  s.view = 'map';
  assert.equal(s.headerOn, false, 'and it survives navigation, as a reading parameter should');
  s.setHeader(true);
  assert.equal(s._headerChoice, '', 'showing it agrees with the default, so nothing is latched');
  s.view = 'app';
  assert.equal(s.headerOn, true);
});

test('bringing the header back keeps the sidebar start the link asked for', () => {
  // The case the old three-mode preset needed a remembered return mode for: a
  // link that asked for the sidebar closed, whose header went off and came
  // back, must not have the sidebar spring out. The start is its own reading,
  // so nothing needs remembering.
  for (const [search, open] of [['?sidebar=0', false], ['', true]]) {
    const s = opened(search);
    s.syncUrl = () => {};
    s.view = 'repos';
    s.setHeader(false);
    assert.equal(s.sidebarOpen, false, `${search || 'bare'}: the sidebar outlived the header`);
    s.setHeader(true);
    assert.equal(s.sidebarOpen, open, `${search || 'bare'}: the header came back with the wrong sidebar`);
  }
});

// Run the boot itself, with everything it calls answering at once and the
// address opening on `view`. `watch` holds what each watcher runs, and how the
// sidebar stood when it was set; `reading` runs while the repository's first read is out.
async function booted(view, set = {}, reading = () => {}) {
  const { shell: s, win } = makeShell({ browserStore: bareStore() });
  for (const [name, d] of Object.entries(Object.getOwnPropertyDescriptors(s)))
    if (typeof d.value === 'function' && name !== 'init') s[name] = async () => {};
  const watch = {}, synced = [];
  s.$watch = (what, run) => { watch[what] = { run, open: s.sidebarOpen }; };
  s.sidebarOpen = true;
  Object.assign(s, set);
  s.goLink = () => ({});
  s.ensureBrowser = async () => reading(s, watch);
  s.parseUrl = () => ({ view });
  s.routeFromUrl = async () => { s.view = view; };
  s.syncDeckFrame = () => synced.push(s.sidebarOpen);
  win.GH = fakeGH().GH;
  const frame = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => {};
  try { await s.init(); } finally { globalThis.requestAnimationFrame = frame; }
  return { s, watch, synced };
}

test('boot re-derives the sidebar after routing, since the watcher is not wired yet', async () => {
  // routeFromUrl settles the view before the watcher on sidebarStartsOpen
  // exists, so the boot's own change is the one nothing observes.
  const { s, watch } = await booted('app');
  assert.equal(watch.sidebarStartsOpen.open, false, 'an app view opened with the sidebar standing beside it');
  assert.equal(s.sidebarOpen, false);
});

test('the sidebar\'s lists are drawn with the page where it starts open, else after the view\'s rows or as it is opened', async () => {
  let rows;
  const _awaitRows = () => new Promise((up) => { rows = up; });
  const shut = { _awaitRows, sidebarOpen: false, sidebarStart: '0' };
  assert.equal((await booted('sessions', { _awaitRows, sidebarStart: '1' })).s.sidebarDrawn, true, 'open from the start');
  const after = await booted('sessions', shut);
  assert.equal(after.s.sidebarDrawn, false);
  rows(); await after.s.rowsUp;
  assert.equal(after.s.sidebarDrawn, true, 'the rows are up');
  const opened = await booted('sessions', shut);
  opened.watch.sidebarOpen.run(true);
  assert.equal(opened.s.sidebarDrawn, true, 'the reader opened it');
  let early;
  await booted('sessions', shut, (s, watch) => { watch.sidebarOpen?.run(true); early = s.sidebarDrawn; });
  assert.equal(early, true, 'and before the first read has answered');
});

test('the sidebar re-derives when its start changes, or it outlives the header', async () => {
  // The header hides by x-show, the sidebar does not: it is `sidebarOpen` that
  // puts it away. Without this the aside stays a column at lg after the header
  // has gone, which is the state nothing else in the app produces.
  const { s, watch, synced } = await booted('map');
  assert.equal(s.sidebarOpen, true);
  s.view = 'app';
  watch.sidebarStartsOpen.run();
  assert.equal(s.sidebarOpen, false);
  assert.equal(synced.at(-1), false, 'the start is re-derived before anything reads it');
});

test('an unknown value reads as absent rather than blanking the app', () => {
  // A hand-edited or truncated link must not hide the header with no way back.
  // Surrounding whitespace is trimmed rather than rejected, so `header=%200`
  // is `0` and is not in this list.
  for (const bad of ['', 'off', 'no', 'false', '00', 'none']) {
    const s = opened('?header=' + encodeURIComponent(bad) + '&sidebar=' + encodeURIComponent(bad));
    assert.equal(s.headerOn, true, `?header=${JSON.stringify(bad)} hid the header`);
    assert.equal(s.sidebarStart, '', `?sidebar=${JSON.stringify(bad)} was taken as a start`);
  }
});

// ── SUNSET(2027-02-01): ?shell= still reads, as an alias ────────────────────
//
// Links to the preset sit in PR bodies, artifacts and a phone shortcut's
// baked-in address (pages/shortcut-log.html), so until the sunset each value
// opens the screen it used to and the next stamp rewrites it.

test('?shell= opens as the preset it was, and stamps as the new parameters', () => {
  const cases = [
    // [shell value, view, header shown, sidebar starts open, stamp]
    ['full', 'app', true, true, 'sidebar=1'],
    ['nav', 'map', true, false, 'sidebar=0'],
    ['none', 'map', false, false, 'header=0'],
    ['full', 'map', true, true, ''],
  ];
  for (const [mode, view, header, side, stamp] of cases) {
    const s = opened('?shell=' + mode);
    s.view = view;
    if (view === 'app') s.appView = { key: 'me/home:a.html', slug: 'budget-drs', repo: 'me/home', path: 'a.html' };
    assert.equal(s.headerOn, header, `shell=${mode} on ${view}: wrong header`);
    assert.equal(s.sidebarStartsOpen, side, `shell=${mode} on ${view}: wrong sidebar start`);
    const p = s.deepLinkParams(new URLSearchParams('shell=' + mode));
    assert.ok(!p.has('shell'), `shell=${mode}: the alias was stamped back instead of rewritten`);
    for (const k of ['app', 'view']) p.delete(k);
    assert.equal(p.toString(), stamp, `shell=${mode} on ${view}: rewritten to the wrong parameters`);
  }
});

test('the new parameters outrank the alias where both are present', () => {
  const s = opened('?shell=none&header=1&sidebar=1');
  assert.equal(s.headerOn, true);
  assert.equal(s.sidebarStart, '1');
  const half = opened('?shell=nav&header=0');
  assert.equal(half.headerOn, false, 'header=0 was overridden by the alias');
  assert.equal(half.sidebarStart, '0', 'the alias did not fill the sidebar the new parameters left out');
  assert.equal(opened('?shell=hidden').headerOn, true, 'an unknown preset value is not a fourth mode');
});

test('the FAB toggle contract is well formed, and its setter is the header setter', () => {
  // The Render tab renders one on/off control per entry, inline with the width
  // presets. A malformed row paints a dead button, so the shape is checked here
  // rather than left to be seen.
  const { shell: s } = makeShell({ browserStore: { repo: '' } });
  s.syncUrl = () => {};
  const [t, ...rest] = s.toggles;
  assert.equal(rest.length, 0, 'the app contributes more than one toggle; the doc names one');
  assert.ok(t.key && t.label && t.icon && typeof t.set === 'function',
    'the toggle row is missing key, label, icon, or set');
  assert.equal(t.on, true, 'the toggle does not start on, so the default state reads as the exceptional one');
  // The row is one line and carries no prose, so the tooltip is the only place
  // a state can be said in words, and both states have to say something.
  for (const state of [true, false]) {
    s.setHeader(state);
    const cur = s.toggles[0];
    assert.equal(cur.on, state, 'the toggle re-reads a stale value, so it would light the wrong way');
    assert.ok(cur.title && cur.title !== cur.label, `the ${state ? 'on' : 'off'} state has no tooltip of its own`);
  }
  assert.equal(s.headerOn, false, "the toggle's setter did not move the header");
});

// Search is the floor panel's (inquiry floor-consolidation-i43015, question
// 2): goSearch hands every caller's request to the panel, a retired lane read
// as its group, and the floor's search keys ride the address beside any view.
test('goSearch opens the floor panel on the group a retired lane names, scoped', async () => {
  const { shell } = makeShell({ browserStore: homeStore() });
  const opened = [];
  shell.floorOpen = async (spec) => { opened.push(spec); };
  await shell.goSearch({ q: 'tracker', mode: 'contents', repo: 'mehrlander/home', path: 'docs' });
  await shell.goSearch({ q: 'wayback', mode: 'sessions' });
  await shell.goSearch({ q: 'plain' });
  await shell.goSearch({ tab: 'finds', find: 'f1' });
  assert.equal(JSON.stringify(opened), JSON.stringify([
    { tab: 'search', search: { q: 'tracker', group: 'files', repo: 'mehrlander/home', ref: '', path: 'docs' } },
    { tab: 'search', search: { q: 'wayback', group: 'sessions', repo: '', ref: '', path: '' } },
    { tab: 'search', search: { q: 'plain', group: '', repo: '', ref: '', path: '' } },
    { tab: 'finds', find: 'f1' },
  ]));
});

// Enter on the Activity view's Sessions pane (estate.js openSessionResults)
// hands over the pane's scope; the panel's Sessions group keeps it, in words
// for its marker, and the address carries it so a reload keeps it.
test('goSearch hands the Sessions pane\'s scope to the panel, and the address keeps it', async () => {
  const { shell } = makeShell({ browserStore: homeStore() });
  const opened = [];
  shell.floorOpen = async (spec) => { opened.push(spec); };
  await shell.goSearch({ q: 'floor', mode: 'sessions', origin: 'activity', sessionExtraIds: ['cccc3333'],
    sessionIds: ['aaaa1111', 'bbbb2222'], sessionScope: { scope: 'day', repo: 'mehrlander/web-tools', state: '', topic: '', list: '' } });
  await shell.goSearch({ q: 'floor', mode: 'sessions', origin: 'activity', sessionExtraIds: [], sessionIds: null, sessionScope: null });
  await shell.goSearch({ q: 'plan', mode: 'names', sessionIds: ['aaaa1111'], sessionScope: { scope: 'day' } });
  assert.equal(JSON.stringify(opened), JSON.stringify([
    { tab: 'search', search: { q: 'floor', group: 'sessions', repo: '', ref: '', path: '', sessionIds: ['aaaa1111', 'bbbb2222'], sessionScope: 'Day · web-tools', sessionExtraIds: ['cccc3333'] } },
    { tab: 'search', search: { q: 'floor', group: 'sessions', repo: '', ref: '', path: '' } },
    { tab: 'search', search: { q: 'plan', group: 'files', repo: '', ref: '', path: '' } },
  ]), 'only the Sessions group takes a session scope');
  shell.view = 'activity';
  shell.floorSpec = { tab: 'search', session: '', search: { ...opened[0].search, file: '' } };
  const qs = shell.deepLinkParams(new URLSearchParams()).toString();
  assert.match(qs, /floor=search&floor\.q=floor&floor\.group=sessions&floor\.sset=aaaa1111%2Cbbbb2222&floor\.sscope=Day\+%C2%B7\+web-tools&floor\.sextra=cccc3333$/);
  const { shell: reopened } = makeShell({ search: '?' + qs, browserStore: { repo: '' } });
  assert.equal(JSON.stringify(reopened.floorSpec.search), JSON.stringify({ q: 'floor', group: 'sessions', repo: '', ref: '', path: '', file: '',
    sessionIds: ['aaaa1111', 'bbbb2222'], sessionScope: 'Day · web-tools', sessionExtraIds: ['cccc3333'] }));
});

test('the floor\'s search keys round-trip beside a view, and a retired Search view address lands on them', () => {
  const { shell } = makeShell({ browserStore: homeStore() });
  shell.view = 'map'; shell.mapTab = 'showing';
  shell.floorSpec = { tab: 'search', session: '', search: { q: 'tracker', group: 'files', repo: 'me/a', ref: '', path: 'docs' } };
  const qs = shell.deepLinkParams(new URLSearchParams()).toString();
  assert.match(qs, /view=map&tab=showing&floor=search&floor\.q=tracker&floor\.repo=me%2Fa&floor\.path=docs$/);
  const { shell: reopened } = makeShell({ search: '?' + qs, browserStore: { repo: '' } });
  assert.equal(JSON.stringify(reopened.floorSpec.search), JSON.stringify({ q: 'tracker', group: 'files', repo: 'me/a', ref: '', path: 'docs', file: '' }));
  // The retired Files page's address lands on the same page and scope.
  const { shell: files } = makeShell({ search: '?floor=files&floor.repo=me/a&floor.path=docs&floor.file=docs/x.md', browserStore: { repo: '' } });
  assert.equal(files.floorSpec.tab, 'search');
  assert.equal(JSON.stringify(files.floorSpec.search), JSON.stringify({ q: '', group: 'files', repo: 'me/a', ref: '', path: 'docs', file: 'docs/x.md' }));
  const { shell: old } = makeShell({ search: '?view=search&sq=tracker&smode=chats', browserStore: { repo: '' } });
  assert.equal(old.floorSpec.tab, 'search');
  assert.equal(old.floorSpec.search.group, 'chats');
  assert.equal(old.parseUrl(), null, 'a search with no file or session opens no view of its own');
  const { shell: finds } = makeShell({ search: '?view=search&tab=finds&find=f9', browserStore: { repo: '' } });
  assert.equal(JSON.stringify(finds.floorSpec), JSON.stringify({ tab: 'finds', session: '', find: 'f9' }));
  const { shell: file } = makeShell({ search: '?view=search&sq=x&sfile=me/a@dev:docs/x.md', browserStore: { repo: '' } });
  const u = file.parseUrl();
  assert.equal(u.repo, 'me/a'); assert.equal(u.ref, 'dev'); assert.equal(u.file, 'docs/x.md');
});

test('a ?file= address naming an inquiry\'s Markdown opens the record', async () => {
  for (const [ref, want] of [['', 'inquiries/tiles-ab12cd'], ['&ref=claude/x', '']]) {
    const { shell: s } = makeShell({ search: '?repo=mehrlander/web-tools-private&file=inquiries/tiles-ab12cd.md' + ref, browserStore: { repo: '' } });
    s.syncUrl = () => {}; s.openRepo = s.goFiles = s.goRepo = async () => {};
    await s.routeFromUrl(s.parseUrl()).catch(() => {});
    assert.equal(s.view === 'inquiries' ? s.view + '/' + s.inquiriesItem : '', want, ref);
  }
});

// ?view=files carries a scope of its own: the folder the tree opens on.
test('?view=files opens the tree on its ?path= folder', () => {
  const files = makeShell({ search: '?repo=mehrlander/home&view=files&path=docs',
                            browserStore: { repo: '' } });
  files.shell.routeFor('files').open.call(files.shell, files.shell.parseUrl());
  assert.equal(files.shell.view, 'files');
  assert.equal(files.shell.filesPath, 'docs');
});

// A file named by a pin, a recent, or a ?file= link opens in the repo's Files
// view, the tree open on its folder and the file beside it, at the browsed ref.
test('opening a file routes to the Files view, scoped to its folder', () => {
  const { shell: s } = makeShell({ browserStore: {
    repo: 'mehrlander/home', ref: 'claude/topic', defaultRef: 'main', path: '' } });
  s.openFile('docs/envelopes/surface.md');
  assert.equal(s.view, 'files');
  assert.equal(s.filesPath, 'docs/envelopes');
  assert.equal(s.filesFile, 'docs/envelopes/surface.md');
  const qs = s.deepLinkParams(new URLSearchParams()).toString();
  assert.match(qs, /view=files/); assert.match(qs, /path=docs%2Fenvelopes/);
  assert.match(qs, /file=docs%2Fenvelopes%2Fsurface\.md/); assert.match(qs, /ref=claude%2Ftopic/);
  s.openFolder('lib/kits/');
  assert.equal(s.view, 'files'); assert.equal(s.filesPath, 'lib/kits'); assert.equal(s.filesFile, '');
});

// A folder opens on the floor panel's Files page where the launcher is up
// (inquiry floor-consolidation-i43015, question 1), the view left as it was.
test('opening a folder lists it on the floor panel\'s Files page when the panel is there', () => {
  const { shell: s } = makeShell({ browserStore: {
    repo: 'mehrlander/home', ref: 'claude/topic', defaultRef: 'main', path: '' } });
  const asked = [];
  s._fabData = () => ({ floorFilesOpen: (spec) => { asked.push(spec); } });
  const was = s.view;
  s.openFolder('/lib/kits/');
  assert.deepEqual(asked, [{ repo: 'mehrlander/home', ref: 'claude/topic', path: 'lib/kits' }]);
  assert.equal(s.view, was, 'the page in view stays');
});

// The browsed ref is repo-scoped state, not a view's. It rode the Files view's
// row until that row retired, and the atlas, the config form, the gallery and
// mention all read it, so it stamps beside `repo` now.
test('the browsed ref rides the address from any repo view', () => {
  for (const view of ['landing', 'atlas', 'config', 'pages']) {
    const { shell: s } = makeShell({ browserStore: {
      repo: 'mehrlander/home', ref: 'claude/topic', defaultRef: 'main', path: '' } });
    s.view = view;
    const qs = s.deepLinkParams(new URLSearchParams()).toString();
    assert.match(qs, /ref=claude%2Ftopic/, `${view} dropped the browsed ref`);
    const { shell: reopened } = makeShell({ search: '?' + qs, browserStore: { repo: '' } });
    assert.equal(reopened.parseUrl().ref, 'claude/topic');
  }
  // The default branch stays out of the URL, as every other default does.
  const { shell: onDefault } = makeShell({ browserStore: {
    repo: 'mehrlander/home', ref: 'main', defaultRef: 'main', path: '' } });
  onDefault.view = 'atlas';
  assert.doesNotMatch(onDefault.deepLinkParams(new URLSearchParams()).toString(), /ref=/);
});

// The landing is the README, for every repo including the hub. `landingKind()`
// used to pick one of three things for that slot and the README lost whenever
// anything else was declared.
test('the landing is the overview, and the gallery is its own view', () => {
  const hub = makeShell({ browserStore: {
    repo: 'mehrlander/web-tools', ref: '', defaultRef: 'main', config: {} } });
  assert.equal(hub.shell.showPagesNav, true, "the hub's catalog gets the Pages row");
  assert.equal(hub.shell.repoLandingView, null);

  const plain = makeShell({ browserStore: {
    repo: 'mehrlander/other', ref: '', defaultRef: 'main', config: {} } });
  assert.equal(plain.shell.showPagesNav, false);

  const withPages = makeShell({ browserStore: {
    repo: 'mehrlander/other', ref: '', defaultRef: 'main',
    config: { pages: [{ path: 'a.html' }] } } });
  assert.equal(withPages.shell.showPagesNav, true);

  // A declared landing is a row of its own, routed through the app view, so
  // there is one mechanism for "render this repo's page as a view".
  const withLanding = makeShell({ browserStore: {
    repo: 'mehrlander/other', ref: '', defaultRef: 'main',
    config: { landing: 'site/index.html' } } });
  const lv = withLanding.shell.repoLandingView;
  assert.equal(lv.repo, 'mehrlander/other');
  assert.equal(lv.path, 'site/index.html');
  assert.equal(withLanding.shell.showPagesNav, false,
    'a landing no longer displaces anything, so it turns nothing else on either');
});

// A row to land on rides with the file it names: ?col=<header>&row=<value>,
// what the Map lede's link mints. It belongs to that one file, so opening any
// other drops it.
test('a row landing round-trips with its file and clears on the next open', () => {
  const addr = '?repo=mehrlander/web-tools&file=docs/map-tabs.csv&col=tab&row=harness';
  const { shell: s } = makeShell({ search: addr, browserStore: homeStore('mehrlander/web-tools') });
  const url = s.parseUrl();
  assert.equal(url.col, 'tab');
  assert.equal(url.row, 'harness');
  s.routeFromUrl(url);
  assert.equal(s.view, 'files');
  assert.equal(s.filesFile, 'docs/map-tabs.csv');
  assert.deepEqual(s.filesAt, { col: 'tab', row: 'harness' });

  const qs = new URLSearchParams(s.deepLinkParams(new URLSearchParams()).toString());
  assert.equal(qs.get('col'), 'tab', 'the landing did not survive the stamp');
  assert.equal(qs.get('row'), 'harness');

  s.openFile('docs/registries.csv');
  assert.equal(s.filesAt, null, 'a landing for one file carried onto another');
  const after = new URLSearchParams(s.deepLinkParams(new URLSearchParams()).toString());
  assert.ok(!after.has('col') && !after.has('row'));

  // Half a pair names no row, so it is not kept.
  s.openFile('docs/map-tabs.csv', { col: 'tab', row: '' });
  assert.equal(s.filesAt, null);
});

// openBranchSpec is how any view hands a branch to Activity's takeover. The
// estate mounts lazily and reads `&item=` only at mount, so from a view that
// has not mounted it the address IS the hand-off. It once wrote the address
// beside goBranches, whose whitelist rebuild erased it: from Waiting the link
// landed on the plain branch list (measured headless 2026-10-06).
test('a branch opened from another view keeps its &item= through the sync', () => {
  const { shell: s, history: h, events } = makeShell({ search: '?view=waiting',
    browserStore: homeStore() });
  const urls = [];
  h.pushState = (_s, _t, u) => urls.push(String(u));
  h.replaceState = (_s, _t, u) => urls.push(String(u));
  s.view = 'calls'; s.estateSeen = false;
  s.openBranchSpec('mehrlander/web-tools', 'claude/x');
  const last = new URLSearchParams(String(urls.at(-1) || '').split('?')[1] || '');
  assert.equal(last.get('view'), 'branches');
  assert.equal(last.get('item'), 'mehrlander/web-tools@claude/x', 'the address the estate reads at mount');
  assert.ok(events.some((e) => e.type === 'web-tools:open-branch-detail'), 'a mounted estate is told too');
});

// A second address routed into a loaded shell (Back, or a link dropped on the
// app) reseeds the Branches deck, which the boot alone used to seed: the view
// opened and the deck in `branches=` was lost.
test('a routed Branches address reseeds the deck and asks the estate to reopen it', async () => {
  const { shell: s, location, events } = makeShell({ search: '?view=sessions', browserStore: { repo: '' } });
  s.ensureBrowser = async () => {};
  const deck = 'mehrlander/web-tools@claude/a,mehrlander/home@claude/b';
  location.search = '?view=branches&branches=' + deck;
  await s.restoreFromUrl();
  assert.equal(s.view, 'branches');
  assert.equal(s.deckSpec, deck, 'the deck named by the routed address');
  assert.ok(events.some(e => e.type === 'web-tools:restore-branches'), 'the estate is asked to read the address');
  assert.match(s.deepLinkParams().toString(), /branches=/, 'and the address keeps the deck');
});

// ── The open record's keys (docs/APP.md, Addresses) ─────────────────────────
//
// Every view names its open record with `&item=`, the record's tab with
// `&itemtab=` and a turn inside a session with `&at=` (record-addresses-j78nq4,
// questions 1 to 3, 2026-12-04). Branches, Sessions and Calls stamped
// `detail`, `session` and `call` before then, and the session panel's tab
// arrived as `pane`; links carrying those are out there, so each still lands
// and leaves carrying the shared key.
test('an address with a view\'s older record key lands on the record and leaves with &item=', async () => {
  const cases = [
    ['?view=branches&detail=me/tools@claude/x', (s) => s.detailSpec, 'me/tools@claude/x'],
    ['?view=calls&call=2708d02c-close', (s) => s.waitingCall, '2708d02c-close'],
    ['?view=waiting&call=2708d02c-close', (s) => s.waitingCall, '2708d02c-close'],
    ['?view=sessions&session=2bf8fcae', (s) => s.sessionSpec, '2bf8fcae'],
    ['?view=sessions&item=2bf8fcae', (s) => s.sessionSpec, '2bf8fcae'],
  ];
  for (const [search, field, want] of cases) {
    const { shell: s } = makeShell({ search });
    assert.equal(field(s), want, 'seeded from ' + search);
    s.view = s.parseUrl().view;
    const p = s.deepLinkParams(new URLSearchParams(search));
    assert.equal(p.get('item'), want, search + ' leaves with &item=');
    for (const old of ['detail', 'call', 'session']) assert.equal(p.has(old), false, search + ' drops &' + old + '=');
  }
});

test('&session= on Calls or Props keeps that session\'s rows, and names no open session', () => {
  for (const view of ['calls', 'props', 'docs', 'waiting']) assert.equal(makeShell({ search: '?view=' + view + '&session=2bf8fcae' }).shell.sessionSpec, '', view);
  for (const q of ['?session=2bf8fcae', '?view=sessions&session=2bf8fcae', '?view=sessions&item=2bf8fcae']) assert.equal(makeShell({ search: q }).shell.sessionSpec, '2bf8fcae', q + ' opens it');
});

// Documentation left Calls and the Map for the Docs view on 2026-12-06, and
// the held edits left that view for Activity's Props on 2026-12-24. An
// address that named a held edit in either opens Props with its other keys;
// one that named a document, or the list, opens Context; a bare Calls address
// opens Decisions.
test('the old documentation addresses land in Props or Context, keeping their keys', async () => {
  const cases = [
    ['?view=calls&tab=docs&item=d0c5e001-readme&session=d0c5e001', 'props', { propsCall: 'd0c5e001-readme', propsSession: 'd0c5e001' }],
    ['?view=calls&tab=docs&group=branch,folder', 'props', { propsGroup: 'branch,folder' }],
    // Calls grouped by program is its own list, not a documents grouping.
    ['?view=calls&group=program', 'calls', { waitingGroup: 'program' }],
    ['?view=calls&group=folder', 'props', { propsGroup: 'folder' }],
    ['?view=waiting&tab=docs', 'props', {}],
    ['?view=docs&item=55-1', 'props', { propsCall: '55-1' }],
    ['?view=docs&group=matter&matter=44', 'props', { propsMatter: '44', propsGroup: 'matter' }],
    ['?view=docs&session=d0c5e001&item=d0c5e001-readme', 'props', { propsCall: 'd0c5e001-readme', propsSession: 'd0c5e001' }],
    ['?view=context&tab=held', 'props', {}],
    ['?view=map&tab=docs&doc=docs/APP.md', 'docs', { docsCall: 'doc:mehrlander/web-tools:docs/APP.md' }],
    ['?view=docs&tab=documents', 'docs', {}],
    ['?view=docs&held=all&in=mehrlander/home', 'docs', {}],
    ['?view=context&item=doc:mehrlander/web-tools:docs/APP.md', 'docs', { docsCall: 'doc:mehrlander/web-tools:docs/APP.md' }],
  ];
  for (const [search, view, fields] of cases) {
    const { shell: s } = makeShell({ search });
    s.syncUrl = () => {};
    const url = s.parseUrl();
    assert.equal(url.view, view, search);
    await s.routeFromUrl(url);
    assert.equal(s.view, view, search + ' opens ' + view);
    for (const [k, v] of Object.entries(fields)) assert.equal(s[k], v, search + ' keeps ' + k);
    const p = s.deepLinkParams(new URLSearchParams());
    assert.equal(p.get('view'), view === 'docs' ? 'context' : view, search + ' leaves under its view\'s address');
    assert.equal(p.has('tab'), false, search + ' leaves without a tab');
    assert.equal(p.has('held'), false, search + ' leaves without the retired Held pick');
    const item = fields.docsCall || fields.propsCall;
    if (item) assert.equal(p.get('item'), item, 'the marked document rides along as the item');
  }
  for (const search of ['?view=calls', '?view=calls&group=inquiry', '?view=calls&tab=merge']) {
    const { shell: s } = makeShell({ search });
    s.syncUrl = () => {};
    await s.routeFromUrl(s.parseUrl());
    assert.equal(s.view, 'calls', search + ' stays in Calls');
  }
  const { shell: s } = makeShell({ search: '?view=calls' });
  s.syncUrl = () => {};
  await s.routeFromUrl(s.parseUrl());
  assert.equal(s.waitingTab, 'decision', 'a bare Calls address opens Decisions');
  s.goWaiting('d0c5e001-readme', 'docs');
  assert.deepEqual([s.view, s.propsCall], ['props', 'd0c5e001-readme'], "Calls' old Docs tab opens in Props");
  s.goMapItem('docs', 'docs/loader.md');
  assert.deepEqual([s.view, s.docsCall], ['docs', 'doc:mehrlander/web-tools:docs/loader.md'], 'a document\'s entry opens it among every document');
});

// The Map's Docs group (Growth, Policy, Themes, Glossary, Comments and
// Categories) left for the Docs view on 2026-12-08 (inquiry
// doc-release-u24wev, phase 3). Each old Map address, with the sub-address
// its tab keeps (growthrepo, h, about), lands on the same section in the Docs
// view and leaves as ?view=docs&tab=<section> with that key.
test('the Map\'s old Docs addresses land on the same section in the Docs view, keeping their keys', async () => {
  const cases = [
    ['?view=map&tab=growth', 'growth', {}],
    ['?view=map&tab=growth&growthrepo=mehrlander/home', 'growth', { growthrepo: 'mehrlander/home' }],
    ['?view=map&tab=policy', 'policy', {}],
    ['?view=map&tab=policy&h=show', 'policy', { h: 'show' }],
    ['?view=map&tab=themes', 'themes', {}],
    ['?view=map&tab=glossary', 'glossary', {}],
    ['?view=map&tab=comments&about=loader', 'comments', { about: 'loader' }],
    // Zoning, once Categories, gave way to Classes on 2026-12-30.
    ['?view=map&tab=zoning', 'classes', {}],
    ['?view=context&tab=zoning', 'classes', {}],
    ['?view=map&tab=categories', 'classes', {}],
    ['?view=context&tab=types', 'classes', {}],
    ['?view=docs&tab=policy&h=bold', 'policy', { h: 'bold' }],
    // Skills left Map › Harness for the Context view on 2026-12-16.
    ['?view=map&tab=skills', 'skills', {}],
    ['?view=map&tab=skills&skill=naming', 'skills', { skill: 'naming' }],
  ];
  for (const [search, tab, keys] of cases) {
    const { shell: s } = makeShell({ search });
    s.syncUrl = () => {};
    const url = s.parseUrl();
    assert.deepEqual([url.view, url.tab], ['docs', tab], search + ' parses as the Docs view');
    await s.routeFromUrl(url);
    assert.deepEqual([s.view, s.docsTab, s.docsSectionSeen], ['docs', tab, true], search + ' opens the section');
    for (const [k, v] of Object.entries(keys)) assert.equal(s.mapCtx[k], v, search + ' keeps &' + k + '=');
    const p = s.deepLinkParams(new URLSearchParams());
    assert.equal(p.get('view'), 'context', search + ' leaves as the Context view (?view=context since 2026-12-14)');
    assert.equal(p.get('tab'), tab, search + ' leaves naming its section');
    for (const [k, v] of Object.entries(keys)) assert.equal(p.get(k), v, search + ' leaves with &' + k + '=');
    for (const k of ['held', 'item', 'group', 'session']) assert.equal(p.has(k), false, search + ' stamps nothing of the list\'s (&' + k + '=)');
    // The address it leaves with opens the same place.
    const { shell: again } = makeShell({ search: '?' + p });
    again.syncUrl = () => {};
    await again.routeFromUrl(again.parseUrl());
    assert.deepEqual([again.view, again.docsTab], ['docs', tab], '?' + p + ' reopens the section');
  }

  // A section's key rides with that section alone.
  const { shell: s } = makeShell({ search: '?view=map&tab=policy&h=show' });
  s.syncUrl = () => {};
  await s.routeFromUrl(s.parseUrl());
  s.goDocs('growth');
  assert.equal(s.deepLinkParams(new URLSearchParams()).has('h'), false, '&h= does not ride onto Growth');
  // The list, Documents, is the view's home: no section, the list's keys.
  s.goDocs('list');
  assert.equal(s.docsTab, '');
  assert.equal(s.deepLinkParams(new URLSearchParams()).has('tab'), false, 'the list names no section');
  // The nav's call keeps whichever is in view.
  s.goDocs('themes'); s.goDocs();
  assert.equal(s.docsTab, 'themes', 'the Docs entry keeps the section in view');
  // In-app callers that named the Map land in the Docs view too.
  s.goMap('glossary');
  assert.deepEqual([s.view, s.docsTab], ['docs', 'glossary'], 'goMap of a moved tab opens it in the Docs view');
  s.goMap('zoning');
  assert.deepEqual([s.view, s.docsTab], ['docs', 'classes'], 'goMap of a retired section key opens the section it became');
  s.goMapTab('comments');
  assert.deepEqual([s.view, s.docsTab], ['docs', 'comments'], 'goMapTab of a moved tab opens it in the Docs view');
  s.goPolicy('bold');
  assert.deepEqual([s.view, s.docsTab, s.mapCtx.h], ['docs', 'policy', 'bold'], 'a house policy citation opens on its card in the Docs view');
  // Map addresses that did not move stay in the Map.
  for (const search of ['?view=map&tab=peeves&peeve=x', '?view=map&tab=agents', '?view=map&tab=forms', '?view=map']) {
    const { shell: m } = makeShell({ search });
    assert.equal(m.parseUrl().view, 'map', search + ' stays in the Map');
  }
});

test('a session\'s tab rides &itemtab= (read from &pane=) and its turn &at=, on Turns alone', () => {
  const T = '2026-12-02T18:59:00Z';
  const stamp = (search) => {
    const { shell: s } = makeShell({ search });
    s.view = 'sessions';
    return s.deepLinkParams(new URLSearchParams(search));
  };
  let p = stamp('?view=sessions&session=2bf8fcae&pane=turns&at=' + T);
  assert.equal(p.get('item'), '2bf8fcae');
  assert.equal(p.get('itemtab'), 'turns');
  assert.equal(p.get('at'), T);
  p = stamp('?view=sessions&item=2bf8fcae&itemtab=overview&at=' + T);
  assert.equal(p.get('itemtab'), 'overview');
  assert.equal(p.has('at'), false, 'a turn rides only with the Turns tab');
  p = stamp('?view=sessions&itemtab=turns&at=' + T);
  assert.equal(p.has('itemtab'), false, 'no session open, no record tab');
  assert.equal(p.has('at'), false);
});

// The Sessions view's Repos tab named its repo with `&item=` before the
// convention, so there a session open over the tab keeps `&session=`.
test('on the Sessions Repos tab, &item= stays the repo and an open session keeps &session=', () => {
  const search = '?view=sessions&tab=repos&item=home&session=2bf8fcae';
  const { shell: s } = makeShell({ search });
  assert.equal(s.sessionReposItem, 'home');
  assert.equal(s.sessionSpec, '2bf8fcae');
  s.view = 'sessions';
  const p = s.deepLinkParams(new URLSearchParams(search));
  assert.equal(p.get('item'), 'home');
  assert.equal(p.get('session'), '2bf8fcae');
});

// The guard on that convention (record-addresses-j78nq4, question 5): no
// VIEWS row stamps a record under a key of its own. `detail`, `call` and
// `pane` are read on arrival only. `session` is stamped in two places alone:
// the Calls view's session filter, which names no open record, and a session
// open over the Sessions Repos tab, where `item` is the tab's repo.
test('no view stamps its open record under a key of its own', () => {
  const RETIRED = ['detail', 'call', 'pane'];
  // Calls and Props filter their list to a session's items by &session=.
  const SESSION_OK = ['calls', 'props', 'sessions'];
  const { shell: s } = makeShell({ browserStore: homeStore() });
  // Every record, filter and tab the shell can hold, held at once.
  for (const [name, d] of Object.entries(Object.getOwnPropertyDescriptors(s))) if (d.value === '') s[name] = 'held';
  const stamped = {};
  for (const row of s.VIEWS) {
    s.view = row.key;
    SEED[row.key]?.(s);
    stamped[row.key] = [...s.deepLinkParams(new URLSearchParams()).keys()];
    for (const k of RETIRED) assert.ok(!stamped[row.key].includes(k), `${row.key} stamps &${k}=; an open record rides &item=`);
    if (stamped[row.key].includes('session')) assert.ok(SESSION_OK.includes(row.key), `${row.key} stamps &session=; an open session rides &item=`);
  }
  for (const view of ['calls', 'props', 'sessions', 'branches', 'docs']) assert.ok(stamped[view].includes('item'), view + ' held no record');
});

test('?footer=0 rides every stamp, the ref switch\'s empty base included, and absent stays absent (floor-footer-xquzyv question 2)', () => {
  const { shell: s, location: loc } = makeShell({ search: '?view=docs&footer=0', browserStore: { repo: '' } });
  s.syncUrl = () => {};
  s.VIEWS.find((v) => v.key === 'docs').open.call(s, s.parseUrl());
  assert.equal(s.deepLinkParams(new URLSearchParams()).get('footer'), '0', 'kept from an empty base');
  loc.search = '?view=docs';
  assert.equal(s.deepLinkParams(new URLSearchParams('footer=1')).has('footer'), false, 'only 0 is stamped');
});

test('a key a view writes itself stays on its own address and leaves with the view', () => {
  const { shell: s } = makeShell({ browserStore: { repo: '' } });
  const from = q => s.deepLinkParams(new URLSearchParams(q));
  s.view = 'code';
  assert.equal(from('view=code&form=radial&family=kits').get('form'), 'radial');
  assert.equal(from('view=map&tab=forms&form=answer:label').get('form'), null, 'the Map\'s form is not Code\'s');
  s.view = 'map'; s.mapTab = 'tests';
  const left = from('view=code&form=radial&family=kits');
  assert.deepEqual([left.get('form'), left.get('family')], [null, null]);
});

// ── Back and Forward: an address is the whole state ─────────────────────────
// A shell over a history of its own, `at` the address each restore reads.
function overHistory(first) {
  const h = makeShell({ search: '', browserStore: homeStore('mehrlander/web-tools') });
  const go = (qs) => { h.location.search = qs; h.location.hash = ''; return h.shell.restoreFromUrl(); };
  const entries = [];
  const move = (kind) => (s, t, u) => { entries.push(kind + ' ' + String(u).split('?')[1]); h.location.search = '?' + (String(u).split('?')[1] || ''); };
  h.history.pushState = move('push'); h.history.replaceState = move('replace');
  h.shell.ensureBrowser = async () => {};
  h.shell.hasToken = () => false;
  return { ...h, go, entries, now: () => h.location.search };
}
// A value for each key that takes only certain ones; the rest take any text.
const VALUES = { window: '7', grain: 'edge', order: 'recent', group: 'inquiry', tab: '', view: '', file: '', project: 'projects/a', program: 'sessions',
  session: 'aaaa1111', app: '', on: '', repo: '', ref: '', at: '2026-12-01T00:00:00Z', itemtab: 'turns', floor: '' };
const TABS = { sessions: ['', 'table', 'repos', 'compactions', 'gemini'], map: ['set', 'skills', 'harness'], docs: ['', 'policy', 'default'], program: ['', 'areas'], lists: ['jot'], here: ['usage'], branches: ['table'] };

test('Back to a view\'s bare address undoes every key the address before it carried', async () => {
  const kept = [];
  for (const row of rows) {
    if (['app', 'public'].includes(row.key)) continue;
    const bare = '?view=' + (row.addr || row.key) + (row.key === 'project' ? '&project=projects/a' : row.key === 'program' ? '&program=sessions' : '');
    const plain = overHistory();
    await plain.go(bare);
    for (const tab of TABS[row.key] || ['']) {
      const h = overHistory(), p = new URLSearchParams(bare);
      for (const k of shell.VIEW_KEYS) if (VALUES[k] !== '' && !p.has(k)) p.set(k, VALUES[k] || 'x');
      if (tab) p.set('tab', tab);
      await h.go('?' + p);
      await h.go(bare);
      // Calls and Props always have an item in view, and stamp it.
      const now = ['calls', 'props'].includes(row.key) ? h.now().replace('&item=x', '') : h.now();
      if (now !== plain.now()) kept.push(row.key + (tab && ' on ' + tab) + ': ' + now);
    }
  }
  assert.deepEqual(kept, [], 'read the key in the row\'s open()');
});

test('an address inside the app narrows Sessions and opens a program\'s board as a cold load does', async () => {
  const h = overHistory();
  for (const at of ['?view=sessions&list=aaaa1111&topic=x&tab=table', '?view=program&program=surfacing&pick=abc', '?view=program&program=surfacing&board=b1']) {
    await h.go(at);
    assert.equal(h.now(), at);
  }
});

test('a filter leaves the address with the view it filters', async () => {
  const h = overHistory();
  await h.go('?view=docs&in=mehrlander/home&watch=x&author=claude');
  h.shell.goLists();
  assert.equal(h.now(), '?view=lists');
  await h.go('?view=pages&q=draft&filter=all');
  assert.equal(h.now(), '?q=draft&filter=all&view=pages');
  h.shell.goLists();
  assert.equal(h.now(), '?view=lists');
});

test('two Backs in quick succession end on the second, and a view opened during the wait stays', async () => {
  const h = overHistory(), waits = [];
  h.shell.ensureBrowser = () => new Promise((done) => waits.push(done));
  const first = h.go('?view=config'), second = h.go('?view=code');
  waits[1](); await second;
  waits[0](); await first;
  assert.deepEqual([h.shell.view, h.now(), h.shell._restoring], ['code', '?view=code', false]);
  const third = h.go('?view=config');
  h.shell.goLists();
  waits[2](); await third;
  assert.deepEqual([h.shell.view, h.now()], ['lists', '?view=lists']);
  assert.ok(!h.entries.some((e) => e.startsWith('push')), 'and the entries ahead are kept: ' + h.entries);
});

test('a change within a view restamps its entry, and one that the caller names adds one', () => {
  const h = overHistory();
  h.shell.view = 'map'; h.shell.mapTab = 'set';
  h.shell.setMapCtx({ setintent: 'a' });
  h.shell.setMapCtx({ setintent: 'b' }, { push: true });
  assert.deepEqual(h.entries.map((e) => e.split(' ')[0]), ['replace', 'push']);
});

test('a pasted session link opens the session from a view with no estate, one entry on', async () => {
  const h = overHistory();
  h.shell.view = 'map';
  assert.equal(h.shell.openSessionRow({ id: '2bf8fcae', day: '2026-12-01' }), true);
  assert.deepEqual(h.entries, ['push view=sessions&item=2bf8fcae']);
});

test('the Visited list names an open file by its name', () => {
  const h = overHistory();
  h.shell.goFiles('docs', 'docs/loader.md');
  assert.match(h.shell.navLabel(), /· loader\.md$/);
});

test('a Tending link shows its finding whatever repository a card had left as the filter', async () => {
  const h = overHistory();
  h.shell.goTending({ repo: 'me/a' });
  await h.go('?view=tending&item=f1');
  assert.deepEqual([h.shell.tendingRepo, h.shell.tendingItem], ['', 'f1']);
});

test('each stop a swipe walks to lights its own entry', () => {
  const h = overHistory();
  for (const stop of h.shell.swipeStops) { stop.go(); assert.ok(h.shell.navActive(stop), stop.label); }
});

test('the address keeps its separators plain whoever writes it', () => {
  const h = overHistory();
  h.location.search = '?app=a%40claude%2Fx%3Ab';
  h.shell._dockStamp();
  assert.equal(h.now(), '?app=a@claude/x:b');
});

test('what is picked inside a view is in its address: opening one is an entry, moving between them is not', () => {
  const h = overHistory(), s = h.shell;
  s.checkCache = async () => {};
  const walk = (...steps) => { h.entries.length = 0; steps.forEach(([name, ...given]) => s[name](...given)); return h.entries.splice(0).filter((e) => !e.endsWith('undefined')); };   // less the mark an opened row leaves on its entry
  const push = { push: true };
  assert.deepEqual(walk(['goBranches'], ['setDetail', 'me/a@x', push], ['setDetail', 'me/a@x'], ['setDetail', 'me/a@y'], ['setDetail', '']),
    ['push view=branches', 'push view=branches&item=me/a@x', 'replace view=branches&item=me/a@y', 'replace view=branches']);
  assert.deepEqual(walk(['setDeck', 'me/a@x,me/b@y'], ['setDeck', ''], ['setBranchWindow', 1 / 24], ['setBranchWindow', 1]),
    ['push view=branches&branches=me/a@x,me/b@y', 'push view=branches', 'push view=branches&window=1h', 'push view=branches']);
  assert.deepEqual(walk(['goSessions'], ['setSessionList', 'a,b'], ['setSessionTopic', 'maps'], ['setSessionList', ''], ['setSessionTopic', '']),
    ['push view=sessions', 'push view=sessions&list=a,b', 'push view=sessions&list=a,b&topic=maps', 'push view=sessions&topic=maps', 'push view=sessions']);
  assert.deepEqual(walk(['goInquiries'], ['setInquiriesGroup', 'program'], ['setInquiriesPicks', { status: 'open' }], ['setInquiriesItem', 'q1'], ['setInquiriesPicks', {}]),
    ['push view=inquiries', 'replace view=inquiries&group=program', 'replace view=inquiries&group=program&status=open',
     'replace view=inquiries&group=program&status=open&item=q1', 'replace view=inquiries&group=program&item=q1']);
  assert.deepEqual(walk(['goState'], ['setStateItem', 'pins', push], ['setStateItem', 'looks'], ['setStateItem', '']),
    ['push view=state', 'push view=state&item=pins', 'replace view=state&item=looks', 'replace view=state']);
  assert.deepEqual(walk(['goRendered'], ['setRendered', { item: 'view/map' }], ['setRendered', { tab: 'walkthroughs', item: '' }], ['setRendered', { tab: 'walkthroughs', item: 'view/map' }]),
    ['push view=rendered', 'replace view=rendered&item=view/map', 'replace view=rendered&tab=walkthroughs', 'replace view=rendered&tab=walkthroughs&item=view/map']);
  assert.deepEqual(walk(['goProgram', 'surfacing'], ['setProgramBoard', 'reach'], ['setProgramBoard']),
    ['push view=program&program=surfacing', 'push view=program&program=surfacing&board=reach', 'push view=program&program=surfacing']);
  // A pane off screen settling on a row leaves the address of the view that is on.
  assert.deepEqual(walk(['goResearch'], ['setResearchItem', 'r1'], ['setInquiriesItem', 'q2'], ['setRendered', { item: 'view/lists', tab: '' }]),
    ['push view=research', 'replace view=research&item=r1']);
});
