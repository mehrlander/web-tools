// The Sessions pane's Table tab: the grain control, what each grain counts,
// and the columns the reader can reach.
//
// The tab exists because the pane had no sort at all: three chip rows over 344
// session records and 434 branch rows, which is a query problem rather than a
// scrolling one. What it adds that no chip row can is a GRAIN: sessions,
// branches, or one row per session-and-branch pair. The pair grain is the
// reading the other two cannot give and the one that misreports if it is not
// labelled, since a filtered pair count read as a session count is wrong by
// however many repos the sessions touched.
//
// TABULATOR DRAWS IT, so the sorting, the per-column filters and the row
// virtualisation are the library's and are not re-tested here. What is tested
// is the half that is this repo's: the fold from cache rows to flat table rows,
// which grain each column set belongs to, the column store, and the counting.
// A browser is out of reach in this suite (node --test over jsdom, no layout),
// so mountTable is deliberately not exercised.
//
// The branch grain is the Branches view's Table since 2026-12-13 (inquiry
// sessions-list-table-0pgckp). One Tabulator serves both views, so its tests
// stay here, reached by putting the pane on Branches (useGrain below).
//
// ONE FILTERED SET FOR BOTH LAYOUTS. Until 2026-12-13 scope was the only chip
// the Table obeyed, its repo and state chips hidden under it. The Table now
// reads the cards' own session nodes (sessionNodes), so every chip the cards
// obey narrows it too, the chips show above it, and a stub (a session known
// only from a branch's commit trailer) is a marked row.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, readerSees, runLib, startAlpine, tick, until } from './bootstrap.mjs';
import { ESTATE_FILES, openEstateParts } from './estate-source.mjs';
import { fakeGH } from './fake-gh.mjs';
import { makeShell } from './shell.mjs';

// West of UTC, where a date read as an instant falls on the day before.
process.env.TZ = 'America/Los_Angeles';

const REGISTRY = 'me/registry';

const gh = fakeGH({ answers: { '/user/repos': [], commits: [] } });

const { window, problems } = makeWindow({
  html: `<!doctype html><html><body>
    <div id="es" x-data="estate()"></div>
  </body></html>`,
});
window.TOKEN = 'tkn';
window.GH = gh.GH;
window.__app = {
  REGISTRY_REPO: REGISTRY,
  DEFAULT_REPO: 'me/tools',
  quickLinks: [],
  hasToken: () => true,
  _authState: 'auth',
  refreshConfigCache() {},
  refreshActivity() {},
  // The address half, as app/index.html implements it: the shell holds the
  // tab and the grain because the URL is the shell's to own.
  sessionTab: '',
  sessionGrain: '',
  goSessionTab(tab, grain){
    if (tab !== undefined) this.sessionTab = tab || '';
    if (grain !== undefined) this.sessionGrain = grain || '';
  },
};

window.document.addEventListener('alpine:init', () => { window.__app = window.Alpine.reactive(window.__app); });

const Alpine = await startAlpine(window, [
  // First in the app's own boot chain, and the formatters below reach it for
  // every value they place into markup: window.esc is the repo's one escape.
  'lib/vanilla-bundle.js',
  'lib/alpine-bundle.js',
  'lib/kits/surface.js',
  // The list pane renders these fixture rows too, and it reaches BranchStatus
  // for each row's lifespan. Without it the mount logs an expression error that
  // has nothing to do with the tab under test.
  'lib/kits/branch-status.js',
  'lib/kits/closing-state.js',
  ...ESTATE_FILES,
  'lib/alpineComponents/repos-view.js', 'lib/alpineComponents/repo-folders.js',
]);

const data = Alpine.$data(window.document.getElementById('es'));
await openEstateParts(data);
// A pane mounts on its first visit. The shell here is a plain object, so setting
// its view wakes no watcher; the list panes are opened by hand.
Object.assign(data.openedPanes, { sessions: true, branches: true });
await tick(4);
// Which table stands follows the view: Branches draws the branch grain, and
// Sessions the session or pair grain its control names.
// The view is the shell's (estate's `tab` reads window.__app.view).
const useGrain = (g) => {
  if (g === 'branch') { window.__app.view = 'branches'; data.branchScope = 'all'; }
  else { window.__app.view = 'sessions'; data.sessionGrain = g; }
};

test('Discussion controls follow both of the Sessions Table\'s grains', () => {
  data.sessionTab = 'table';
  data.sessionGrain = 'edge';
  assert.equal(data.sessionDiscussionTab, true);
  data.sessionGrain = 'session';
  assert.equal(data.sessionDiscussionTab, true);
  data.sessionTab = 'compactions';
  assert.equal(data.sessionDiscussionTab, false, 'a tab with no session rows has none');
  data.sessionTab = 'list';
  assert.equal(data.sessionDiscussionTab, true);
});

test('a phone\'s Table folds its chip rows behind Filter, and keeps a row whose filter is set', () => {
  data.sessionTab = 'table';
  assert.equal(data.tableFold(''), 'max-sm:hidden');
  assert.equal(data.tableFold('web-tools'), '', 'a filter in force stays in sight');
  data.tableFiltersOpen = true;
  assert.equal(data.tableFold(''), '');
  data.tableFiltersOpen = false;
  data.sessionTab = 'list';
  assert.equal(data.tableFold(''), '', 'Cards keeps its rows');
});

// Two sessions, one of them across two repos, so the pair grain is genuinely
// wider than the session grain and the count has something to get wrong.
const NOW = Date.now();
const iso = (daysAgo) => new Date(NOW - daysAgo * 864e5).toISOString();

const SESSIONS = [
  { id: 'aaa11111', day: iso(1).slice(0, 10), started: iso(1), ended: iso(1),
    mins: 42, state: 'merged', ask: 'teach the deck to swipe', calls: 90, failures: 0,
    filesTotal: 12, exchanges: 8,
    repos: [{ name: 'web-tools', branch: 'claude/deck-swipe', lines: 154 },
            { name: 'home', branch: 'claude/deck-swipe', lines: 20 }],
    branches: ['claude/deck-swipe'] },
  { id: 'bbb22222', day: iso(2).slice(0, 10), started: iso(2), ended: iso(2),
    mins: 9, state: 'clean', ask: 'read the pdf lattice', calls: 12, failures: 3,
    filesTotal: 2, exchanges: 2,
    repos: [{ name: 'home', branch: 'claude/pdf-lattice', lines: 8 }],
    branches: ['claude/pdf-lattice'] },
];

// The branch side, keyed the way buildBranchRows keys it. Only one of the three
// pairs above has a branch row, which is the case the edge grain has to keep
// rather than drop: a record is evidence the work happened, and a crawl that
// has not reached the branch is not evidence that it did not.
data.sessionRows_ = SESSIONS;
// Named so a test that swaps in its own can restore it afterwards.
const ACTIVITY = {
  'me/web-tools': {
    defaultBranch: 'main', openPRs: [], branchPRs: [],
    scan: { branches: [
      { name: 'claude/deck-swipe', sha: 'abc1234', group: 'landed', date: iso(0.5),
        subject: 'teach the deck to swipe', aheadBy: 3, firstDate: iso(4),
        nUnique: 5, nLanded: 5, nMissing: 0, nDiffers: 0, sessions: [] },
    ] },
  },
};
data.activity = ACTIVITY;
const ENTRIES = [];
data.entries = ENTRIES;
data._activityRev = 1;
data.sessionScope = 'all';

test('mounts with no startup warnings or errors', () => {
  assert.deepEqual(problems, []);
});

test('the session grain folds one flat row per node, under every chip the cards obey', () => {
  data.sessionGrain = 'session';
  data.sessionScope = 'all';
  assert.equal(data.grainRows.length, 2);
  const first = data.grainRows.find(r => r.id === 'aaa11111');
  // Flat and scalar: Tabulator sorts, filters and formats one object per row,
  // so the join to a space-joined string happens here rather than per column.
  assert.equal(first.repos, 'web-tools home');
  assert.equal(first.lines, 174);
  assert.equal(first.state, 'merged');
  assert.ok(first._row, 'the original rides through for the deck the row opens');

  // The repo chip shows above the Table and narrows it as it narrows the cards.
  data.sessionRepoFilter = 'web-tools';
  try {
    assert.equal(data.grainRows.length, 1, 'the chip narrows the table');
    assert.equal(data.grainRows.length, data.sessionNodes.length, 'to the cards\' set');
  } finally { data.sessionRepoFilter = ''; }
  data.sessionStateFilter = 'clean';
  try {
    assert.equal(data.grainRows.map(r => r.id).join(), 'bbb22222', 'and so does the state chip');
  } finally { data.sessionStateFilter = ''; }
});

test('the pair grain fans a session out per repo-branch, and keeps a pair whose branch the crawl never reached', () => {
  data.sessionGrain = 'edge';
  const rows = data.grainRows;
  assert.equal(rows.length, 3, 'two repos on one session plus one on the other');
  const landed = rows.find(r => r.repo === 'web-tools');
  assert.equal(landed.group, 'landed', 'joined to the branch row where there is one');
  const unreached = rows.find(r => r.branch === 'claude/pdf-lattice');
  assert.equal(unreached.group, '', 'kept, with nothing claimed about it');
  assert.equal(unreached._branch, null);
});

test('the count names its unit, and says nothing the lit chip already says', () => {
  data.sessionGrain = 'session';
  assert.equal(data.tableCount, '', 'under the cards no row is counted');
  data.sessionTab = data.branchTab = 'table';
  assert.equal(data.tableCount, '', 'the lit chip counts the whole set');
  data.sessionGrain = 'edge';
  assert.equal(data.tableCount, '3 rows');
  // Every unit's plural is declared, because unit + 's' shipped "149 branchs".
  useGrain('branch');
  assert.equal(data.tableCount, '');
  Object.assign(data, { openRepoFilter: data.openRepos[0].repo, openAssistantFilter: data.openAssistants[0].key });
  assert.equal(data.tableCount, '1 branch', 'no chip counts a repo and an assistant together');
  Object.assign(data, { openRepoFilter: '', openAssistantFilter: '' });
  assert.match(data.GRAINS.map(g => g.units).join(' '), /branches/);
  // A narrowed table says how many of how many, in the same unit.
  useGrain('edge');
  data.tabulator = {};
  data.tableShown = 1;
  assert.equal(data.tableCount, '1 of 3 rows');
  data.tabulator = null;
  data.tableShown = 0;
  data.sessionGrain = 'session';
  data.sessionTab = 'list'; data.branchTab = 'cards';
});

test('reading the column set does not seed the store, because the getter runs during render', () => {
  data.tableCols_ = null;
  assert.ok(data.tableCols.length > 0);
  assert.equal(data.tableCols_, null);
});

test('every column carries a filter, which is the reason this tab is a library', () => {
  for (const g of ['session', 'branch', 'edge']) {
    useGrain(g);
    for (const c of data.tableColumns)
      assert.ok(c.headerFilter, g + ': ' + c.field + ' has no header filter');
  }
  useGrain('session');
  // A count filters as a THRESHOLD: "failures over ten" is the question, and an
  // exact match would answer a different one.
  const failed = data.tableColumns.find(c => c.field === 'failures');
  assert.equal(failed.headerFilter, 'number');
  assert.equal(failed.headerFilterFunc(10, 10), true);
  assert.equal(failed.headerFilterFunc(10, 9), false);
  assert.equal(failed.headerFilterFunc(0, 0), true);
  assert.equal(failed.headerFilterFunc(0, null), false, 'unavailable work is not zero');
  assert.equal(failed.headerFilterFunc('', null), true, 'a cleared filter keeps unavailable values');
  // A closed domain gets a select rather than free text.
  assert.equal(data.tableColumns.find(c => c.field === 'state').headerFilter, 'list');
});

test('a width set beside the shared number preset survives it', () => {
  data.sessionGrain = 'session';
  // The preset carries its own width, so spreading it AFTER an explicit one
  // silently replaced it and a column rendered at the preset's 92 instead. The
  // widths are smaller now that the bars are gone, so what this holds is the
  // ORDER: an explicit width must outlive the spread, whatever it is.
  // No literal: the figure moved twice already (92, then 84, then 72 as the
  // columns tightened for a phone), and each move broke this line while the
  // invariant it names held throughout.
  const mins = data.tableColumns.find(c => c.field === 'mins');
  assert.ok(mins.width, 'Ran sets its own width');
  assert.notEqual(mins.width, data.NUM_FILTER.width, 'the preset width did not win');
  // A column that wants the preset's width simply omits its own.
  assert.equal(data.tableColumns.find(c => c.field === 'calls').width, data.NUM_FILTER.width);
});

test('a duration reads at one unit, the way a file size does', () => {
  // The unit carries the order of magnitude, which is what retired the bar: a
  // logarithmic bar drew the median and the ninetieth percentile at nearly the
  // same length, and "52m" against "25d" separates them at a glance.
  assert.equal(data.durUnit(0), '0m');
  assert.equal(data.durUnit(13), '13m');
  assert.equal(data.durUnit(59), '59m');
  assert.equal(data.durUnit(60), '1.0h');
  // The real median across the store, 527 minutes.
  assert.equal(data.durUnit(527), '8.8h');
  // A decimal stops meaning anything once the number is big, so it goes.
  assert.equal(data.durUnit(660), '11h');
  assert.equal(data.durUnit(1439), '24h');
  assert.equal(data.durUnit(1440), '1.0d');
  assert.equal(data.durUnit(3744), '2.6d');
  // The longest span on file, a session left open for twenty-five days.
  assert.equal(data.durUnit(35826), '25d');
});

test('a count reads at a glance and still sorts on the number', () => {
  assert.equal(data.shortNum(0), '0');
  assert.equal(data.shortNum(999), '999');
  assert.equal(data.shortNum(1979), '2k');
  assert.equal(data.shortNum(44158362), '44M');
});

test('a column set survives a trip through another grain', () => {
  data.tableCols_ = null;
  data.sessionGrain = 'session';
  data.toggleCol('files');
  assert.ok(data.tableCols.includes('files'), 'files is off by default, so a toggle turns it on');
  useGrain('branch');
  useGrain('session');
  assert.ok(data.tableCols.includes('files'), 'remembered per grain, not reseeded');
});

test('the tab and the grain are addressable, and their defaults stay out of the address', async () => {
  // The render link for this pane opened it on the List tab twice while the
  // table was the thing under review, so the reply had to end "now tap Table".
  // Setting the tab must move the shell's copy, which is what the URL is
  // stamped from; setting only the component's own leaves it unlinkable while
  // looking, from inside the pane, as though it worked.
  const shell = window.__app;
  data.setSessionTab('table');
  assert.equal(data.sessionTab, 'table');
  assert.equal(shell.sessionTab, 'table');
  data.setGrain('edge');
  assert.equal(data.sessionGrain, 'edge');
  assert.equal(shell.sessionGrain, 'edge');
  // A grain change must not disturb the tab, and the reverse.
  assert.equal(shell.sessionTab, 'table');
  data.setSessionTab('list');
  assert.equal(shell.sessionGrain, 'edge');
  data.setSessionTab('table');
  data.setGrain('session');
  const { shell: app } = makeShell({ search: '?view=sessions&tab=table&grain=edge' });
  app.ensureBrowser = async () => {};
  await app.restoreFromUrl();
  assert.match(app.deepLinkParams().toString(), /tab=table&grain=edge/);
  app.goSessionTab('list', 'session');
  assert.doesNotMatch(app.deepLinkParams().toString(), /tab=|grain=/);
});

// ── The two ends of the late-rows fault ─────────────────────────────────────
// The pane opened reading `0 of 40 sessions` under the empty-state line while
// the scope chips beside it counted 40, and filled only when the reader
// switched grain and switched back. The mount effect tracks the tab, the grain
// and the scope; mountTable runs inside $nextTick, so nothing it reads is a
// dependency and the rows are not one. In the app the address supplies the tab
// at boot and the caches land a fetch later, so the first mount is regularly
// against an empty list. Two things have to hold, and they fail independently.
test('rows landing after the mount reach a built table, and not by rebuilding it', () => {
  data.sessionGrain = 'session';
  data.sessionScope = 'all';
  const fed = [];
  // Tabulator itself is out of reach here (no layout in jsdom), and the half
  // under test is not Tabulator's: it is which call this repo makes. replaceData
  // keeps the sort, the header filters and the scroll position; setData and a
  // rebuild do not, so a crawl finishing mid-read would throw the reader back to
  // the top of an unfiltered table.
  data.tabulator = {
    replaceData(rows){ fed.push(rows); return Promise.resolve(); },
    setData(){ throw new Error('setData discards the reader\'s filters'); },
    getDataCount(){ return fed.at(-1)?.length ?? 0; },
  };
  // Shut while a table builds, which a grain change makes it. Feeding the
  // outgoing table the incoming grain's rows paints a frame of blank cells
  // against columns those rows have no fields for.
  data._tableGrain = '';
  data.syncTableData();
  assert.equal(fed.length, 0, 'a shut gate feeds nothing');
  data._tableGrain = 'session';
  data.syncTableData();
  assert.equal(fed.length, 1, 'an open gate feeds');
  assert.equal(fed[0].length, data.grainRows.length,
    'the rows the component holds now, not the ones the table was built with');
  data.tabulator = null;
  data._tableGrain = '';
});

test('new rows reach the table on screen by themselves, in Sessions and in Branches', async () => {
  // Without this syncTableData has no caller, and the pane is empty on arrival.
  const fed = [], was = data.sessionRows_;
  const ids = () => fed.at(-1)?.map(r => r.id || r.name).join();
  const table = { replaceData(rows){ fed.push(rows); return Promise.resolve(); }, getDataCount(){ return 0; } };
  try {
    useGrain('session');
    data.sessionTab = 'table';
    Object.assign(data, { tabulator: table, _tableGrain: 'session' });
    data.sessionRows_ = [SESSIONS[1]];
    await until(() => ids() === 'bbb22222', 'the Sessions table to be fed');
    useGrain('branch');
    Object.assign(data, { branchTab: 'table', _tableGrain: 'branch' });
    await until(() => ids() === 'claude/deck-swipe', 'the Branches table to be fed');
  } finally { data.sessionRows_ = was; Object.assign(data, { tabulator: null, _tableGrain: '' }); useGrain('session'); }
});

test('a host feeds the table only while its own view shows it', () => {
  const fed = [];
  data.tabulator = { replaceData(rows){ fed.push(rows); return Promise.resolve(); }, getDataCount(){ return 0; } };
  useGrain('session');
  data._tableGrain = 'session';
  data.syncTableData('branches');
  assert.equal(fed.length, 0, 'the hidden Branches host is silent');
  data.syncTableData('sessions');
  assert.equal(fed.length, 1);
  data.tabulator = null;
  data._tableGrain = '';
});

// ── The mobile pass: what a phone reads, and what it costs ─────────────────
test('the session id leaves the opening set and the name column carries it', () => {
  data.sessionGrain = 'session';
  const id = data.tableColumns.find(c => c.field === 'id');
  assert.equal(id.dflt, false, '118px to identify a row you identify by tapping it');
  assert.ok(id, 'still in the menu, which is also the only way back to filtering by id');
  // 9 of 344 records have neither a title nor a branch to derive one from, so
  // labelOf returns empty and those rows would otherwise show nothing at all
  // in either of the two columns that say which session this is.
  const name = data.tableColumns.find(c => c.field === 'title');
  const cell = (title, rowId) => name.formatter({
    getValue: () => title, getRow: () => ({ getData: () => ({ id: rowId }) }) });
  assert.match(cell('deck-swipe', 'aaa11111'), /deck-swipe/);
  assert.ok(!cell('deck-swipe', 'aaa11111').includes('aaa11111'), 'a named row shows its name only');
  assert.match(cell('', 'aaa11111'), /aaa11111/, 'a nameless row falls back to its id');
  assert.match(cell('', 'aaa11111'), /font-mono/, 'drawn as an identifier, not as a name');
});

test('a repo is a glyph it declares, and the tap that names it is not a navigation', async () => {
  // Measured against the cache before this was built: 709 of 713 repo-mentions
  // across 344 records resolve to a declared icon. The column is only compact
  // because the mark is the repo's own.
  data.entries = [{ repo: 'me/web-tools', icon: 'ph-toolbox' },
                  { repo: 'me/home', icon: 'ph-house' }];
  assert.equal(data.repoIcon('me/home'), 'ph-house', 'the full name the estate holds');
  assert.equal(data.repoIcon('home'), 'ph-house', 'and the short name a table row holds');
  assert.equal(data.repoIcon('nowhere'), 'ph-bookmark-simple', 'a repo declaring none');

  const cell = data.repoIconCell('web-tools home');
  assert.match(cell, /ph-toolbox/);
  assert.match(cell, /ph-house/);
  // Every glyph carries the name, because an icon column on a phone is only
  // honest if the name is one tap away: title-tip.js opens on pointerdown, and
  // mountTable's rowClick skips a tap landing on [data-title-tip] for this reason.
  // The note carries the state too, so this matches the identity half only:
  // what must hold is that every glyph names its repo on tap.
  assert.match(cell, /data-title-tip="web-tools:/);
  assert.match(cell, /data-title-tip="home:/);
  assert.equal(data.repoIconCell(''), '<span class="text-base-content/30">–</span>');

  const on = {}, opened = [], { tableHostEl, openTableRow } = data;
  data.tableHostEl = () => window.document.createElement('div');
  data.openTableRow = (d) => opened.push(d.id);
  window.Tabulator = class { on(name, fn) { on[name] = fn; } destroy() {} getDataCount() { return 0; } setHeight() {} };
  const box = window.document.createElement('div');
  box.innerHTML = cell + '<b>name</b>';
  const tap = (sel) => on.rowClick({ target: box.querySelector(sel) }, { getData: () => ({ id: 'aaa11111' }) });
  try {
    await data.mountTable();
    const deps = window.Alpine.reactive({ table: data.tabulator });
    assert.equal(deps.table, window.Alpine.raw(data.tabulator), 'the table stays out of the proxy, so a scroll does not feed it again');
    tap('[data-title-tip]');
    assert.deepEqual(opened, []);
    tap('b');
    assert.deepEqual(opened, ['aaa11111'], 'a tap anywhere else opens the row');
  } finally { delete window.Tabulator; Object.assign(data, { tableHostEl, openTableRow, tabulator: null }); }
});

test('a repo\'s tone colours its mark, and the table\'s state colour replaces it', async () => {
  // The Table tab already spends a glyph's colour on what became of the work
  // (REPO_STATE_CLASS), so there the state wins and the tone does not show;
  // everywhere else the tone is the repo's own. The hub's drawn mark for the
  // repo is asked for first; this hub has none, so the glyph draws once the
  // read comes back, and the table's cell, which nothing redraws, draws the
  // glyph rather than waiting.
  data.entries = [{ repo: 'me/shortcut-tools', icon: 'ph-lightning', tone: 'yellow' }];
  assert.match(data.repoMarkHtml('shortcut-tools'), /^<span class="inline-block size-\[1em\]/, 'blank while the file is out');
  assert.match(data.repoIconCell('shortcut-tools'), /ph-lightning/, 'a table cell draws the glyph meanwhile');
  await tick(4);
  const row = data.repoMarkHtml('shortcut-tools');
  assert.match(row, /ph-duotone ph-lightning/);
  assert.match(row, /text-yellow-500/);
  const cell = data.repoIconCell('shortcut-tools');
  assert.match(cell, /ph-lightning/);
  assert.ok(!cell.includes('text-yellow-500'), 'the state is the colour in a table cell');
  assert.match(cell, /data-title-tip="shortcut-tools:/, 'and the tap still names the repo');
  assert.match(data.repoMarkHtml('shortcut-tools', { tint: 'text-base-content/25' }), /text-base-content\/25/,
    'an idle repo on a Sessions row is drawn faint, whatever its tone');
  assert.equal(data.repoIcon('shortcut-tools'), 'ph-lightning', 'the glyph alone, for a header that takes a class');
});

test('past six repos the overflow is counted, not clipped', () => {
  // Clipping silently would make the cell lie about what a session touched.
  const cell = data.repoIconCell('a b c d e f g h');
  // These repos declare no mark and have no parent, so each is its first
  // letter in a dashed ring (repoMarkHtml).
  assert.equal((cell.match(/border-dashed/g) || []).length, 6, 'six marks drawn');
  assert.match(cell, />\+2</, 'and the rest counted');
  assert.match(cell, /data-title-tip="g, h"/, 'the counter names who it stands for');
  assert.ok(!data.repoIconCell('a b c d e f').includes('+'), 'exactly six needs no counter');
});

test('duration magnitude is quantized to five bands, and the bands are the distribution\'s', () => {
  // A continuous bar was removed from this column once already: 74% of 344
  // records fall in the single decade from one hour to one day, so a linear
  // bar drew that 74% as a hairline and a logarithmic one drew the median
  // (527m) and the ninetieth percentile (2532m) at nearly the same length.
  // SEPARATING THOSE TWO IS THE REASON THE BAR IS BACK, so it is the thing
  // asserted rather than any particular edge: on durUnit's own boundaries they
  // came out adjacent, and the 12h edge is what moved them apart.
  assert.ok(data.durBand(2532) - data.durBand(527) >= 2,
    'the median and the ninetieth percentile are at least two steps apart');
  // Every edge lands in the band above it, and nothing falls off either end.
  const top = data.DUR_BANDS.length + 1;
  assert.equal(data.durBand(0), 1);
  assert.equal(data.durBand(59), 1);
  assert.equal(data.durBand(60), 2);
  assert.equal(data.durBand(data.DUR_BANDS.at(-1)), top);
  assert.equal(data.durBand(35826), top, 'the longest record in the cache still draws a full bar');
  // The bands are durUnit's own boundaries, so the bar and the unit can never
  // disagree about which end of the column a row belongs at: nothing reading
  // minutes may outrank something reading days.
  const mBand = Math.max(...[0, 30, 59].map(v => data.durBand(v)));
  const dBand = Math.min(...[1440, 4320, 35826].map(v => data.durBand(v)));
  assert.ok(mBand < dBand, 'a row in minutes never outranks a row in days');
  // The fill is behind the number, not instead of it: the bar compares, the
  // number states.
  const cell = data.durCell(527);
  assert.match(cell, /8\.8h/, 'the exact reading survives');
  assert.match(cell, /width:50%/, 'band 3 of 6');
  assert.match(data.durCell(35826), /width:100%/, 'the top band fills');
  assert.ok(!cell.includes('bg-primary'), 'neutral, since the accent means "control" everywhere else here');
});

test('a repo glyph takes its state from branchState, and absence is never a confident answer', () => {
  data.sessionGrain = 'session';
  data.entries = [{ repo: 'me/web-tools', icon: 'ph-toolbox' }];
  // THE PR INDEX IS CAPPED OR IT IS NOT, and that is the whole distinction the
  // colour rests on. prReach '' means every PR the repo has is in hand, so an
  // unmatched head is a real "no pull request ever". A non-empty prReach is a
  // horizon: newer than it, absence still answers; older, it cannot.
  data.activity = { 'me/web-tools': { defaultBranch: 'main', prReach: '',
    openPRs: [{ head: 'claude/live', draft: false }],
    branchPRs: [{ head: 'claude/done', state: 'merged' },
                { head: 'claude/gone', state: 'closed' }] } };
  const st = (b, at) => data.repoEntryState('web-tools', b, at || '2026-09-01T00:00:00Z');
  assert.equal(st('claude/done'), 'merged');
  assert.equal(st('claude/gone'), 'closed');
  assert.equal(st('claude/live'), 'ready');
  assert.equal(st('claude/never'), 'nopr', 'uncapped index: absence is an answer');
  // Work committed to the default branch has landed by definition and will
  // never have a PR, which branchState alone would read as `nopr`.
  assert.equal(st('main'), 'onmain');

  data.activity['me/web-tools'].prReach = '2026-08-20T00:00:00Z';
  assert.equal(st('claude/never', '2026-09-01T00:00:00Z'), 'nopr', 'newer than the horizon');
  assert.equal(st('claude/never', '2026-08-01T00:00:00Z'), 'unknown', 'older than it, and it says so');
  assert.equal(data.repoEntryState('not-crawled', 'claude/x', '2026-09-01T00:00:00Z'), 'unknown');
  assert.equal(st(''), 'nobranch', 'a repo entry with no branch says that none was recorded, not that the index falls short');
  // Put the shared fixture back: the branch-grain tests below read data.activity
  // and data.entries, and a test that leaves its own scratch behind fails the
  // next one for a reason that has nothing to do with either.
  data.entries = ENTRIES; data.activity = ACTIVITY; data._activityRev++;
});

test('every glyph state paints, and the two recessive ones stay apart', () => {
  // /45 and /25 shipped here first and compiled to NOTHING: daisyUI's theme
  // opacities run 10..90 by tens, so both fell back to full strength and the
  // two states meant to recede came out the darkest in the column, identical
  // to each other. A class list looks right when this is broken; only the
  // ramp catches it.
  const RAMP = new Set([10,20,30,40,50,60,70,80,90]);
  for (const [state, cls] of Object.entries(data.REPO_STATE_CLASS)) {
    const m = /\/(\d+)$/.exec(cls);
    if (m) assert.ok(RAMP.has(+m[1]), state + ' uses ' + cls + ', which is off the shipped ramp');
    assert.ok(data.REPO_STATE_NOTE[state], state + ' says what it means on tap');
  }
  assert.notEqual(data.REPO_STATE_CLASS.nopr, data.REPO_STATE_CLASS.unknown,
    'the index looked and found nothing is not the same claim as it cannot see that far');
  assert.equal(data.REPO_STATE_CLASS.merged, data.REPO_STATE_CLASS.onmain,
    'both are landed work, and the column is about what landed');
});

test('Last reads m/dd, and typing what you see still filters', () => {
  data.sessionGrain = 'session';
  assert.equal(data.shortDate('2026-09-08T14:03:00Z'), '9/08');
  assert.equal(data.shortDate('2026-12-01'), '12/01');
  assert.equal(data.shortDate(''), '');
  assert.equal(data.shortDate('not a date'), '');
  // SLICED, NOT PARSED. new Date('2026-09-08') is UTC midnight, which formats
  // as the 7th anywhere west of Greenwich, so a reader in Seattle would have
  // seen every session end a day early.
  assert.equal(data.shortDate('2026-01-01'), '1/01', 'no timezone in the path at all');

  // The field holds the full ISO string and the screen shows only m/dd, so a
  // plain substring filter would silently fail on the one form now visible.
  const f = data.tableColumns.find(c => c.field === 'at').headerFilterFunc;
  assert.equal(f('9/08', '2026-09-08T14:03:00Z'), true, 'what the reader sees');
  assert.equal(f('2026-09', '2026-09-08T14:03:00Z'), true, 'and what the data holds');
  assert.equal(f('9/07', '2026-09-08T14:03:00Z'), false);
  assert.equal(f('', '2026-09-08T14:03:00Z'), true, 'an empty filter narrows nothing');
});

test('Repos is second, and the two dates are adjacent and in time order', () => {
  const open = (g) => { useGrain(g); return data.tableColumns.filter(c => c.dflt).map(c => c.field); };
  // Repos precedes the name because which repos a session touched narrows a row
  // faster than its title does: four glyphs against a sentence.
  for (const [grain, repoField] of [['session', 'repos'], ['edge', 'repo']]) {
    const on = open(grain);
    assert.equal(on[0], 'state', grain + ': state leads');
    assert.equal(on[1], repoField, grain + ': repos second');
    assert.ok(on.indexOf('title') > 1, grain + ': the name follows them');
  }
  // A branch has no closing state of its own, so its repo leads.
  assert.equal(open('branch')[0], 'repo');
  // FIRST THEN LAST, TOUCHING, in all three. The pair replaced a duration, and
  // it only reads as a span if it runs the way time does with nothing wedged
  // between; reversed or separated it is two unrelated dates.
  for (const grain of ['session', 'edge', 'branch']) {
    const on = open(grain);
    const f = on.indexOf('first'), l = on.indexOf('at');
    assert.ok(f > -1 && l > -1, grain + ': both dates are opened on');
    assert.equal(l - f, 1, grain + ': First immediately precedes Last');
  }
  useGrain('session');
});

test('First is the session\'s own start, and falls back the opposite way to Last', () => {
  // A record missing one end still has the other, and showing that beats
  // showing nothing, which is why the two fallbacks are mirrored rather than
  // copied.
  assert.equal(data.sessionFirstAt({ started: 'A', ended: 'B' }), 'A');
  assert.equal(data.sessionFirstAt({ ended: 'B' }), 'B', 'no start: the end is still a date');
  assert.equal(data.sessionFirstAt({}), '');
  assert.equal(data.sessionFirstAt(null), '');
  data.sessionGrain = 'session';
  const row = data.grainRows.find(r => r.id === 'aaa11111');
  assert.ok(row.first, 'the session grain carries it');
  assert.ok(row.first <= row.at, 'and it never postdates the last event');
});

test('Ran leaves the opening set, and its bar survives in the column menu', () => {
  // Elapsed time is the weakest of the three counts here: it counts the night a
  // session was left open, where Calls counts what it did. Removing the column
  // from the opening set is not removing the measurement, and the six bands
  // still hold for a reader who turns it back on.
  data.sessionGrain = 'session';
  const ran = data.tableColumns.find(c => c.field === 'mins');
  assert.ok(ran, 'still offered');
  assert.equal(ran.dflt, false, 'but not opened on');
  assert.match(ran.formatter({ getValue: () => 527, getRow: () => ({ getData: () => ({ _row: {} }) }) }),
    /width:50%/, 'and it still draws its band');
});

test('the last column cannot be turned off', () => {
  data.tableCols_ = null;
  data.sessionGrain = 'session';
  for (const f of [...data.tableCols]) data.toggleCol(f);
  assert.equal(data.tableCols.length, 1, 'a table with no columns has no way back');
});

test('the branch grain is the Branches view\'s Table, over that view\'s own rows', () => {
  useGrain('branch');
  assert.equal(data.tableGrain, 'branch');
  assert.deepEqual(data.grainRows.map(r => r.name), data.openRows.map(r => r.name),
    'the rows the cards draw');
  // The Sessions scope windows no longer reach it; the view's own chips do.
  data.sessionScope = 'day';
  const n = data.grainRows.length;
  data.sessionScope = 'all';
  assert.equal(data.grainRows.length, n, 'a Sessions scope is not a Branches filter');
  data.branchScope = 'abandoned';
  assert.equal(data.grainRows.length, data.openRows.length);
  assert.equal(data.grainRows.length, 0, 'the scope chip narrows the table as it narrows the cards');
  data.branchScope = 'all';
  // The Sessions Table offers only its two grains.
  assert.equal(data.SESSION_GRAINS.map(g => g.key).join(), 'session,edge');
  useGrain('session');
  assert.equal(data.tableGrain, 'session');
});

test('the Branches layout follows the shell, and a tap on its row swipes the table\'s order', () => {
  const shell = window.__app;
  shell.branchesTab = '';
  shell.goBranchesTab = function (t){ this.branchesTab = t || ''; };
  data.setBranchLayout('table');
  assert.equal(data.branchTab, 'table');
  assert.equal(shell.branchesTab, 'table');
  data.setBranchLayout('cards');
  assert.equal(shell.branchesTab, '');
  useGrain('branch');
  const opened = [];
  const was = data.openBranchDetail;
  data.openBranchDetail = (row, siblings) => opened.push([row, siblings]);
  const row = data.grainRows[0];
  data.tabulator = { getData: () => [row] };
  data.openTableRow(row);
  assert.equal(opened.length, 1);
  assert.equal(opened[0][0], row._row);
  assert.deepEqual(opened[0][1], [row._row], 'the deck swipes the rows the table shows');
  data.tabulator = null;
  data.openBranchDetail = was;
  useGrain('session');
});

// A session another Claude session launched carries the robot after its name,
// the mark the List tab gives it, at both grains whose rows are sessions; a
// session the owner started carries none. Read through the column's own
// formatter, since Tabulator, which calls it, needs a layout this suite lacks.
test('the name cell marks a launched session, and only a launched one', () => {
  const cell = (row, title) => ({ getValue: () => title,
    getRow: () => ({ getData: () => ({ _row: row, id: row.id }) }) });
  const name = data.nameColumn().formatter;
  const launched = { id: 'bot00001', launched: true };
  const own = { id: 'own00001' };
  for (const title of ['A named session', '']) {
    const marked = name(cell(launched, title));
    assert.match(marked, /data-session-launched-mark/);
    assert.match(marked, /ph-robot/);
    assert.match(marked, /data-title-tip="Started by another session"/);
    assert.doesNotMatch(name(cell(own, title)), /ph-robot/, 'an owner session is not marked');
  }
  assert.ok(name(cell(launched, '')).includes('bot00001'), 'an unnamed row still shows its id');
});

// ── The node treatment (inquiry sessions-list-table-0pgckp, 2026-12-13) ────
// The session grain draws the cards' nodes: a stub (a session named only by a
// branch's Claude-Session trailer) is a marked row, a record's Branches count
// is the node's joined children, and that count opens those branches.
test('a stub is a marked row, and a record counts the branches its node joins', () => {
  useGrain('session');
  data.activity = { ...ACTIVITY, 'me/home': {
    defaultBranch: 'main', openPRs: [], branchPRs: [],
    scan: { branches: [
      { name: 'claude/trailer-only', sha: 'def5678', group: 'active', date: iso(0.2),
        subject: 'a session with no record', aheadBy: 1, firstDate: iso(1),
        nUnique: 1, nLanded: 0, nMissing: 1, nDiffers: 0,
        sessions: ['https://claude.ai/code/session_01StubOnlyXYZ'] },
    ] } } };
  data._activityRev++;
  try {
    const rows = data.grainRows;
    assert.equal(rows.length, 3, 'two records and the stub, as the cards draw them');
    const stub = rows.find(r => r.stub);
    assert.ok(stub, 'the stub is a row');
    assert.equal(stub.state, 'stub', 'and the State column can select it');
    assert.equal(stub._row, null);
    assert.equal(stub.branches, 1);
    assert.equal(stub.repos, 'home');
    assert.equal(stub.calls, null, 'a stub has nothing to count, which is not zero');
    // The cells say so rather than drawing a blank or a zero.
    const cols = data.tableColumns;
    const cell = (field, row) => cols.find(c => c.field === field).formatter({
      getValue: () => row[field], getRow: () => ({ getData: () => row }) });
    assert.match(cell('state', stub), /No record/);
    assert.match(cell('title', stub), /no record/);
    assert.match(cell('calls', stub), /nothing to count/);
    // A record's count is its node's joined children, which the trailer and
    // the name keys place, not the record's own list.
    const rec = rows.find(r => r.id === 'aaa11111');
    assert.equal(rec.branches, rec._node.children.length);
    // THE THRESHOLD CHOICE: a "≥" hides a stub, since null answers no
    // threshold; Branches is a count a stub has, so it filters normally.
    const calls = cols.find(c => c.field === 'calls');
    assert.equal(calls.headerFilterFunc(1, stub.calls), false);
    assert.equal(calls.headerFilterFunc('', stub.calls), true, 'a cleared filter keeps it');
    const branches = cols.find(c => c.field === 'branches');
    assert.equal(branches.dflt, true, 'on by default: the one count both kinds of row carry');
    assert.equal(branches.headerFilterFunc(1, stub.branches), true);
    // The count cell opens the node's branches as a deck; a stub's row does
    // the same, having no session to read.
    const opened = [];
    const was = data.openBranchDetail;
    data.openBranchDetail = (row, siblings) => opened.push([row, siblings]);
    try {
      assert.match(cell('branches', stub), /data-branch-count/);
      branches.cellClick({ target: { closest: (sel) => sel === '[data-branch-count]' ? {} : null } },
        { getRow: () => ({ getData: () => stub }) });
      assert.equal(opened.length, 1);
      assert.equal(opened[0][1].length, 1);
      assert.equal(opened[0][0].name, 'claude/trailer-only');
      data.openTableRow(stub);
      assert.equal(opened.length, 2, 'a stub row opens its branches');
    } finally { data.openBranchDetail = was; }
  } finally {
    data.activity = ACTIVITY; data._activityRev++;
  }
});

test('the repo and state chips show above the Table', async () => {
  useGrain('session');
  data.sessionTab = 'table';
  const rowOf = (sel) => until(() => window.document.querySelector(`[data-slot="frame:count-chips"] ${sel}`)?.parentElement, sel);
  const rows = [await rowOf('[aria-label="web-tools, 1"]'), await rowOf(`[data-title-tip="${data.sessionStates[0].note}"]`)];
  for (const tab of ['compactions', 'table']) {
    data.sessionTab = tab;
    await until(() => rows.every((el) => (el.style.display !== 'none') === (tab === 'table')), 'both rows on ' + tab);
  }
});

test('a Guardian review sits in the node of the session it checked, and one whose session is absent keeps its own', () => {
  const row = (id, more = {}) => ({ id, day: '2026-12-20', ended: '2026-12-20T10:00:00Z', repos: [], assistant: 'codex', kind: 'user', ...more });
  data.sessionRows_ = [...SESSIONS, row('aa11'),
    row('bb22', { kind: 'guardian_review', parent: { short: 'aa11' } }),
    row('cc33', { kind: 'guardian_review', parent: { short: 'gone' } })];
  const records = data.sessionTree.nodes.filter(n => ['aa11', 'bb22', 'cc33'].includes(n.id));
  assert.deepEqual([...records.map(n => n.id).sort()], ['aa11', 'cc33']);
  assert.deepEqual([...records.find(n => n.id === 'aa11').reviews.map(r => r.id)], ['bb22']);
  data.sessionRows_ = SESSIONS;
});

test('a Lenovo record draws one mark per repo and no branch count, since it names no branch', () => {
  const x = { name: 'me/web-tools', branch: '', lines: 0 };
  const d = data.recordGrainRow({ row: { id: 'aa11', assistant: 'codex', repos: [x, x, { ...x, name: 'home' }] }, children: [] });
  assert.equal(d.repos, 'web-tools home');
  assert.equal(d.branches, null);
  assert.equal(data.recordGrainRow({ row: { id: 'bb22', repos: [x] }, children: [] }).branches, 0);
});

test('a Gemini summary drops an ask to merge once its pull requests are settled in the index', () => {
  data.activity = { 'me/web-tools': { openPRs: [{ number: 3, head: 'c' }],
    branchPRs: [{ number: 1, state: 'merged' }, { number: 2, state: 'closed' }, { number: 3, state: 'open' }] } };
  const s = (prs, waiting) => ({ prs, waiting: [{ topic: 'Dock', waitsOn: 'owner', waiting }], headlines: [] });
  const ask = "owner's review and merge of the draft pull request";
  assert.equal(data.geminiOwnerWait(s(['web-tools#1', 'web-tools#2'], ask)), '');
  assert.equal(data.geminiOwnerWait(s(['web-tools#1', 'web-tools#3'], ask)), 'Dock: ' + ask, 'one is still open');
  assert.equal(data.geminiOwnerWait(s(['web-tools#1', 'web-tools#9'], ask)), 'Dock: ' + ask, 'one the index does not hold is not settled');
  assert.equal(data.geminiOwnerWait(s([], ask)), 'Dock: ' + ask);
  assert.equal(data.geminiOwnerWait(s(['web-tools#1'], 'a choice of name')), 'Dock: a choice of name', 'another ask stands');
  assert.equal(data.geminiOwnerWait(s(['web-tools#1'], '')), 'Waits on you');
  data.activity = ACTIVITY;
});

test('a table library that loads on the second try takes its error away', async () => {
  let fail = true;
  window.ViewRegistry = { loadAsset: async () => { if (fail) throw new Error('offline'); window.Tabulator = class {}; } };
  try {
    assert.equal(await data.ensureTabulator(), false);
    assert.equal(data.tabulatorErr, 'offline');
    fail = false;
    assert.equal(await data.ensureTabulator(), true);
    assert.equal(data.tabulatorErr, '');
  } finally { delete window.Tabulator; delete window.ViewRegistry; }
});

// ── The table a reader has on screen ─────────────────────────────────────────
// Tabulator's place is taken by one that draws the shown columns' cells with the
// formatters it is handed and answers a tap, which is what this repository gives it.
class DrawnTable {
  constructor(host, opts) {
    Object.assign(this, { host, opts, on_: {} });
    host.innerHTML = '';
    this.shown = opts.columns.filter((c) => c.visible);
    for (const d of opts.data) {
      const tr = host.appendChild(window.document.createElement('div')), row = { getData: () => d };
      tr.className = 'row';
      for (const c of this.shown) {
        const cell = { getValue: () => d[c.field], getRow: () => row }, td = tr.appendChild(window.document.createElement('span'));
        td.dataset.field = c.field;
        const drawn = c.formatter ? c.formatter(cell) : d[c.field] ?? '';
        if (typeof drawn === 'object') td.append(drawn); else td.innerHTML = String(drawn);
        td.addEventListener('click', (e) => c.cellClick?.(e, cell));
      }
      tr.addEventListener('click', (e) => this.on_.rowClick?.(e, row));
    }
    setTimeout(() => this.on_.tableBuilt?.());
  }
  on(name, fn) { this.on_[name] = fn; }
  getDataCount() { return this.opts.data.length; }
  getData() { return this.opts.data; }
  replaceData() { return Promise.resolve(); }
  setHeight() {}
  redraw() {}
  destroy() { this.host.innerHTML = ''; }
}

test('each table draws its rows in words, and a tap on a row, a count or a badge opens what it names', async () => {
  const doc = window.document, was = data.sessionRows_, opened = [];
  window.Tabulator = DrawnTable;
  runLib(window, 'lib/kits/repo-sessions-cache.js');   // a session's title
  const open = { openSessionDetail: data.openSessionDetail, openBranchDetail: data.openBranchDetail };
  data.openSessionDetail = (row, rows) => opened.push('session ' + row.id + ' of ' + (rows?.length ?? 1));
  data.openBranchDetail = (row, rows) => opened.push('branch ' + row.name + ' of ' + (rows?.length ?? 1));
  const drawn = (id) => until(() => [...doc.querySelectorAll('.row')].find((r) => r.textContent.includes(id)), id);
  const cell = (row, field) => row.querySelector('[data-field="' + field + '"]')?.textContent;
  const all = (row) => [...row.querySelectorAll('[data-field]')].map((c) => c.textContent.trim()).join(' | ');
  try {
    const named = SESSIONS.map((r, i) => ({ ...r, title: ['Swipe', 'Lattice'][i] }));
    data.sessionRows_ = [...named, { ...SESSIONS[1], id: 'review01', kind: 'guardian_review', parent: { short: 'aaa11111' } }];
    useGrain('session');
    data.setSessionTab('table');
    data.tableCols_ = null;   // the columns a reader starts with
    await data.mountTable();
    let row = await drawn('Swipe');
    assert.deepEqual([cell(row, 'branches'), cell(row, 'calls'), cell(row, 'failures')], ['1', '90', '0']);
    assert.equal(cell(await drawn('Lattice'), 'failures'), '3');
    row.click();
    row.querySelector('[data-branch-count]').click();
    assert.equal(row.querySelector('[data-reviews]').dataset.titleTip, '1 Guardian review: commands Codex checked before running them');
    row.querySelector('[data-reviews]').click();
    // One session's every column, with none of them switched off.
    for (const c of data.tableColumns) if (!data.tableCols.includes(c.field)) data.toggleCol(c.field);
    await data.mountTable();
    row = await drawn('Swipe');
    assert.match(cell(row, 'mins'), /42m/);
    assert.doesNotMatch(all(row), /undefined|NaN|\[object/);

    data.sessionTab = 'list';
    useGrain('branch');
    data.branchTab = 'table';
    data.activity = { 'me/web-tools': { ...ACTIVITY['me/web-tools'], branchPRs: [{ number: 12, head: 'claude/deck-swipe', state: 'merged', title: 'Swipe the deck' }],
      scan: { branches: [{ ...ACTIVITY['me/web-tools'].scan.branches[0], stats: { n: 5, additions: 1500, deletions: 3 } }] } } };
    for (const c of data.tableColumns) if (!data.tableCols.includes(c.field)) data.toggleCol(c.field);
    await data.mountTable();
    row = await drawn('claude/deck-swipe');
    assert.deepEqual([cell(row, 'pr'), cell(row, 'subject'), cell(row, 'ahead'), cell(row, 'files'), cell(row, 'adds'), cell(row, 'dels')], ['#12merged', 'Swipe the deck', '3', '5', '+1.5k', '−3']);
    assert.doesNotMatch(all(row), /undefined|NaN|\[object/);
    row.click();

    data.branchTab = 'cards';
    useGrain('edge');
    data.sessionTab = 'table';
    await data.mountTable();
    row = await drawn('claude/pdf-lattice');
    assert.match(all(row), /claude\/pdf-lattice/);
    row.click();
    assert.deepEqual(opened, ['session aaa11111 of 2', 'branch claude/deck-swipe of 1', 'session review01 of 1', 'branch claude/deck-swipe of 1', 'session bbb22222 of 1']);
  } finally {
    delete window.Tabulator;
    Object.assign(data, open, { sessionRows_: was, activity: ACTIVITY, tabulator: null, _tableGrain: '', sessionTab: 'list', branchTab: 'cards' });
    useGrain('session');
  }
});

// DrawnTable with the three things a reader changes in Tabulator: which columns
// show, what a header filter leaves, and the rows themselves. Like Tabulator it
// sends dataFiltered while the rows the last pass left are still the active ones,
// and hands over the rows this pass leaves.
class LiveTable extends DrawnTable {
  constructor(host, opts) { super(host, opts); LiveTable.last = this; LiveTable.building++; setTimeout(() => LiveTable.building--); this.typed = {}; this.left = opts.data; }
  redrawn() {
    const left = this.opts.data.filter((d) => this.opts.columns.every((c) => !this.typed[c.field] || c.headerFilterFunc(this.typed[c.field], d[c.field], d)));
    this.on_.dataFiltered?.([], left);
    this.left = left;
    new DrawnTable(this.host, { ...this.opts, data: this.left }).on_ = { rowClick: this.on_.rowClick };
  }
  type(field, term) { this.typed[field] = term; this.redrawn(); }
  show(field, on) { const c = this.opts.columns.find((x) => x.field === field); if (!c) throw new Error('no column ' + field); c.visible = on; this.redrawn(); }
  showColumn(field) { this.show(field, true); }
  hideColumn(field) { this.show(field, false); }
  getData(which) { return which === 'active' ? this.left : this.opts.data; }
  getDataCount(which) { return this.getData(which).length; }
  async replaceData(rows) { this.opts.data = rows; this.redrawn(); }
}
const onLiveTable = async (grain, rows, body) => {
  const doc = window.document, was = data.sessionRows_, opened = [];
  const open = { openSessionDetail: data.openSessionDetail, openBranchDetail: data.openBranchDetail };
  window.Tabulator = LiveTable;
  LiveTable.building = 0;
  data.openSessionDetail = (row, of) => opened.push('session ' + row.id + ' of ' + (of ? [...of].map((r) => r.id) : 'one'));
  data.openBranchDetail = (row) => opened.push('branch ' + row.name);
  try {
    data.sessionRows_ = rows;
    useGrain(grain);
    Object.assign(data, { tableCols_: null, _tableGrain: '' });
    data.setSessionTab('table');
    await until(() => data._tableGrain === grain && !LiveTable.building, 'the table');
    const host = data.tableHostEl(), controls = doc.querySelector('[data-at="table-controls"]');
    await body({ opened, host, controls, table: LiveTable.last, rows: () => [...host.querySelectorAll('.row')] });
  } finally {
    delete window.Tabulator;
    Object.assign(data, open, { sessionRows_: was, activity: ACTIVITY, tabulator: null, _tableGrain: '', tableCols_: null, sessionTab: 'list' });
    useGrain('session');
  }
};

test('a column ticked in the menu shows, and unticked goes', () => onLiveTable('session', SESSIONS, async ({ controls, rows }) => {
  const turns = () => rows().map((r) => r.querySelector('[data-field="exchanges"]')?.textContent ?? '');
  const item = await until(() => [...controls.querySelectorAll('li button')].find((b) => b.textContent.trim() === 'Turns'), 'the menu');
  assert.deepEqual(turns(), ['', '']);
  item.click();
  assert.deepEqual(turns(), ['8', '2']);
  item.click();
  assert.deepEqual(turns(), ['', '']);
}));

test('the count beside the table follows rows that land, and a tap lists what a filter left', () =>
  onLiveTable('session', SESSIONS, async ({ opened, controls, table, rows }) => {
    const counts = (words) => until(() => readerSees(controls).split('\n').at(-1) === words, words);
    data.sessionRows_ = [...SESSIONS, { ...SESSIONS[1], id: 'ccc33333', failures: 0 }];
    await until(() => rows().length === 3, 'the third session');
    table.type('failures', '3');
    assert.equal(rows().length, 1);
    await counts('1 of 3 sessions');
    rows()[0].click();
    assert.deepEqual(opened, ['session bbb22222 of bbb22222']);
  }));

test('the State filter offers the states on the table, a session with no record among them', () => {
  const activity = { 'me/web-tools': { defaultBranch: 'main', openPRs: [], branchPRs: [], scan: { branches: [
    { name: 'claude/ghost', sha: 'a', group: 'stranded', date: iso(1), sessions: ['https://claude.ai/code/session_ghost'] }] } } };
  data.activity = activity;
  return onLiveTable('session', SESSIONS, async ({ table }) => {
    const offered = table.opts.columns.find((c) => c.field === 'state').headerFilterParams.valuesLookup().map((v) => v.label);
    assert.equal(offered.length, 3, offered.join());
    assert.equal(offered.at(-1), 'No record');
  });
});

test('Pairs draws a branch once however many checkouts held it, and a tap opens the branch it knows', () =>
  onLiveTable('edge', [{ ...SESSIONS[0], repos: [...SESSIONS[0].repos, { ...SESSIONS[0].repos[0], lines: 9 }] }], async ({ opened, rows }) => {
    const words = () => rows().map((r) => r.querySelector('[data-field="repo"] [data-title-tip]').dataset.titleTip.split(':')[0] + ' ' + r.querySelector('[data-field="branch"]').textContent);
    assert.deepEqual(words(), ['web-tools claude/deck-swipe', 'home claude/deck-swipe']);
    for (const r of rows()) r.querySelector('[data-field="branch"]').click();
    assert.deepEqual(opened, ['branch claude/deck-swipe', 'session aaa11111 of one'], 'the crawl has not reached the second');
  }));

test('work on the default branch is said to be on it, whatever that branch is called', () => {
  data.activity = { 'me/web-tools': { ...ACTIVITY['me/web-tools'], defaultBranch: 'trunk' } };
  return onLiveTable('session', [{ ...SESSIONS[0], repos: [{ name: 'web-tools', branch: 'trunk', lines: 3 }], branches: ['trunk'] }], async ({ host }) => {
    assert.equal(host.querySelector('[data-field="repos"] [data-title-tip]').dataset.titleTip, 'web-tools: committed straight to the default branch');
  });
});

test('a session\'s Repos cell holds what the chips count it under, and its mark speaks for every branch there', () => {
  const was = data.activity;
  data.activity = { 'me/web-tools': { defaultBranch: 'main', prReach: '',
    openPRs: [{ head: 'claude/live', draft: false }], branchPRs: [{ head: 'claude/done', state: 'merged' }] } };
  const kid = (name, pr) => ({ repo: 'me/web-tools', name, ...pr });
  const node = { row: { id: 'x', repos: [] }, children: [kid('claude/live', { pr: { draft: false } }), kid('claude/done', { prLast: { state: 'merged' } })] };
  const row = data.recordGrainRow(node);
  assert.equal(row.repos, 'web-tools', 'the record names none, its branches live in one');
  assert.match(data.repoIconCell(row.repos, row), /data-title-tip="web-tools: 2 branches: 1 open, 1 merged"/);
  assert.equal(data.repoEntryState('web-tools', 'HEAD', '2026-09-01T00:00:00Z'), 'nobranch', 'a detached checkout is on no branch');
  data.activity = was; data._activityRev++;
});

test('Last gives an age inside the last day and a date before it', () => {
  assert.equal(data.lastText(new Date(Date.now() - 41 * 6e4).toISOString()), '41m');
  assert.equal(data.lastText('2026-09-08T14:03:00Z'), '9/08');
});
