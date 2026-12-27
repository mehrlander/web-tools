// fab-floor-branches.test.mjs — the floor panel's Branches page: which
// branches are Pending (their own commits change the page and are not on the
// default branch), which PRs Recently landed on it, and which branches fall
// to the collapsed older list. Fixtures only: window.GH is a stub, so no
// request leaves the test.

import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, runLib, startAlpine, tick, until, mount } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/recent-renders.js',
  'lib/kits/user-calls.js', 'lib/kits/kept-files.js', 'lib/kits/pulls.js',
  'lib/kits/swipe-deck.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
]);

const mounted = [];
async function mountFab() {
  const m = await mount(window, '<div x-data="fab()" data-repo="o/r" data-path="app/index.html"></div>');
  mounted.push(m);
  return { d: m.data, host: m.el };
}
afterEach(() => { for (const m of mounted.splice(0)) m.done(); });

// The fab's arrays belong to the jsdom realm; compare them as plain data.
const plain = (v) => JSON.parse(JSON.stringify(v));
const DAY = 86400000;
const iso = (daysAgo) => new Date(Date.now() - daysAgo * DAY).toISOString();
// The scan's rows, as classifyRows leaves them: main, then the differing tips.
const scanRows = () => [
  { name: 'main', status: 'baseline', date: iso(0), sha: 'm0' },
  { name: 'pr-touch', status: 'differs', date: iso(3), sha: 's1' },     // open PR, its files include the page
  { name: 'pr-other', status: 'differs', date: iso(2), sha: 's2' },     // open PR, page untouched
  { name: 'fresh-touch', status: 'differs', date: iso(1), sha: 's3' },  // no PR, compare lists the page
  { name: 'fresh-other', status: 'differs', date: iso(4), sha: 's4' },  // no PR, compare does not
  { name: 'was-merged', status: 'differs', date: iso(5), sha: 's5' },   // its PR merged
  { name: 'was-closed', status: 'differs', date: iso(6), sha: 's6' },   // its PR closed
  { name: 'stale', status: 'differs', date: iso(90), sha: 's7' },       // tip before the cutoff
  { name: 'landed', status: 'differs', date: iso(1), sha: 's8' },       // the crawl says landed
  { name: 'same', status: 'same', date: iso(1), sha: 's9' },
];

test('floorSort: pending holds only work that touches the page, open PRs first', async () => {
  const { d } = await mountFab();
  const open = new Map([['pr-touch', { number: 1 }], ['pr-other', { number: 2 }]]);
  const last = new Map([['was-merged', { state: 'merged' }], ['was-closed', { state: 'closed' }]]);
  const group = new Map([['landed', 'landed']]);
  const touch = {
    'pr-touch': { via: 'pr', touches: true }, 'pr-other': { via: 'pr', touches: false },
    'fresh-touch': { via: 'compare', touches: true }, 'fresh-other': { via: 'compare', touches: false },
  };
  const { pending, older } = d.floorSort(scanRows(), { open, last, group, touch, cutoff: Date.now() - 30 * DAY });
  assert.deepEqual(plain(pending.map(b => b.name)), ['pr-touch', 'fresh-touch'], 'the open PR first, then the newest tip');
  assert.deepEqual(plain(Object.fromEntries(older.map(b => [b.name, b.why]))), {
    'pr-other': 'untouched', 'fresh-other': 'untouched', 'was-merged': 'merged',
    'was-closed': 'closed', stale: 'stale', landed: 'landed',
  });
  assert.ok(!older.some(b => b.name === 'same' || b.name === 'main'), 'only differing rows are listed at all');

  const blind = d.floorSort(scanRows(), { open, cutoff: Date.now() - 30 * DAY });
  assert.equal(blind.pending.length, 0, 'with no answer yet, nothing is pending');
  assert.equal(blind.older.find(b => b.name === 'fresh-touch').why, 'unchecked');
});

test('the touch read asks PR files for open PRs and compares only fresh, PR-less candidates', async () => {
  const { d, host } = await mountFab();
  const asked = { compare: [], files: [] };
  const prev = window.GH;
  window.GH = class {
    constructor(o) { this.repo = o.repo; }
    async pulls() {
      return [{ number: 1, head: 'pr-touch', updatedAt: 'u1', title: 'Touching' },
              { number: 2, head: 'pr-other', updatedAt: 'u2', title: 'Elsewhere' },
              // A branch past the scan's 500-head cap: its PR alone puts it in Pending.
              { number: 3, head: 'unscanned', updatedAt: 'u3', title: 'Beyond the cap' }];
    }
    async req(url) {
      asked.files.push(url);
      return /^pulls\/[13]\//.test(url) ? [{ filename: 'app/index.html', status: 'modified' }] : [{ filename: 'README.md', status: 'modified' }];
    }
    async compare(base, head) {
      asked.compare.push(head);
      return { ahead_by: 2, behind_by: 9, files: head === 'fresh-touch' ? [{ filename: 'app/index.html' }] : [{ filename: 'lib/x.js' }] };
    }
  };
  try {
    d.pageBranches = scanRows();
    d.pageBranchesLoaded = true;
    d.floorAct = { scan: { branches: [{ name: 'landed', group: 'landed' }] },
                   branchPRs: [{ head: 'was-merged', number: 7, state: 'merged' }, { head: 'was-closed', number: 8, state: 'closed' }] };
    d.floorActFor = 'o/r';
    // The scan's rows count once the older expander has asked for them.
    d.floorScanFor = d.floorFirstFor = 'o/r|app/index.html';
    await d._floorTouchRead(true, 'o/r', 'app/index.html', 'tok');
    assert.deepEqual(asked.compare.sort(), ['fresh-other', 'fresh-touch'], 'no compare for an open PR, a merged or closed PR, a stale tip or a landed branch');
    assert.equal(asked.files.length, 3, 'one file list per open PR');
    assert.deepEqual(plain(d.floorBranches.map(b => b.name)), ['unscanned', 'pr-touch', 'fresh-touch']);
    assert.equal(d.floorBranches[1].prRow.label, 'Open');
    assert.equal(d.floorOlder.length, 6);

    // The page: Pending rows, the older line collapsed until tapped.
    d.openFloor('branches');
    const page = await until(() => host.querySelector('[data-fab-floor-branches]:has([data-fab-floor-older])'), 'the Branches page');
    const rows = () => [...page.querySelectorAll('[data-fab-floor-branch]')].filter(li => li.closest('ul').style.display !== 'none');
    assert.equal(rows().length, 3, 'only Pending shows');
    const more = page.querySelector('[data-fab-floor-older]');
    assert.match(more.textContent, /6 older branches/);
    more.click();
    await until(() => rows().length === 9, 'the older list to open under it');
  } finally { window.GH = prev; }
});

test('a branch with a history of its own changes nothing here, and is not a failure', async () => {
  const { d } = await mountFab();
  const refuse = (message) => ({ compare: async () => { throw Object.assign(new Error('GitHub Error 404: ' + message), { status: 404 }); } });
  assert.deepEqual(plain(await d._floorCompareFiles(refuse('No common ancestor between main and background.'), 'o/r', { name: 'background', sha: 'b1' })), []);
  await assert.rejects(d._floorCompareFiles(refuse('Not Found'), 'o/r', { name: 'gone', sha: 'g1' }), /Not Found/);
});

test('a branch is compared once on this device, until its tip moves', async () => {
  const kept = new Map(), was = window.KeptFiles, asked = [];
  window.KeptFiles = { recall: async (gh, names) => new Map(names.filter(n => kept.has(n)).map(n => [n, kept.get(n)])), remember: async (gh, all) => { for (const [n, v] of all) kept.set(n, v); } };
  const gh = { compare: async (base, head) => { asked.push(head); return { files: [{ filename: 'a.js' }] }; } };
  try {
    for (const sha of ['t1', 't1', 't2']) {   // each opened anew, as a page in another tab is
      const { d } = await mountFab();
      assert.deepEqual(plain(await d._floorCompareFiles(gh, 'o/r', { name: 'b', sha })), ['a.js']);
    }
    assert.equal(asked.length, 2);
  } finally { window.KeptFiles = was; }
});

test('what landed stops asking once GitHub refuses, and asks for the same commits next time', async () => {
  const { d } = await mountFab();
  const asked = [], prev = window.GH;
  let refuse = true;
  window.GH = class {
    constructor(o) { this.repo = o.repo; }
    async req(url) {
      if (url.startsWith('commits?')) return Array.from({ length: 60 }, (_, i) => ({ sha: 'r' + i, commit: { message: 'Work ' + i } }));
      asked.push(url);
      if (refuse) throw Object.assign(new Error('GitHub Error 403: rate limit'), { status: 403 });
      const n = 500 + Number(/r(\d+)/.exec(url)[1]);
      return [{ number: n, title: 'T' + n, merged_at: iso(1), base: { ref: 'main' }, head: { ref: 'h' + n }, body: '' }];
    }
  };
  try {
    await d._floorLandedRead(true, 'o/r', 'app/index.html', 'tok');
    assert.equal(asked.length, d.MERGED_FETCH, 'one batch, not every commit');
    assert.match(d.floorLandedError, /could not be read/);
    refuse = false;
    await d._floorLandedRead(false, 'o/r', 'app/index.html', 'tok', d.FLOOR_LANDED + 1);
    assert.ok(d.floorLanded.some(m => m.number === 500), 'the first commit is asked for again');
    assert.equal(d.floorLandedError, '');
  } finally { window.GH = prev; }
});

test('Recently landed reads one file\'s history and maps each commit to its merged PR', async () => {
  const { d, host } = await mountFab();
  const asked = [];
  const prev = window.GH;
  const pr = (n, at, extra = {}) => ({ number: n, title: 'T' + n, merged_at: at, base: { ref: 'main' }, head: { ref: 'b' + n }, body: '', ...extra });
  // Newest first, as GitHub lists them: a squash title, a PR branch's own
  // commit, a merge of main into that same branch (no request), a "Merge
  // pull request" commit, a direct push no PR brought in, and an old PR.
  const commits = [
    { sha: 'c1', commit: { message: 'Squash title (#40)\n\nbody' } },
    { sha: 'c2', commit: { message: 'Work on the ring' } },
    { sha: 'c3', commit: { message: "Merge remote-tracking branch 'origin/main' into b41" } },
    { sha: 'c4', commit: { message: 'Merge pull request #42 from o/b42\n\nx' } },
    { sha: 'c5', commit: { message: 'Direct push' } },
    { sha: 'c6', commit: { message: 'Old work' } },
  ];
  window.GH = class {
    constructor(o) { this.repo = o.repo; }
    async req(url) {
      asked.push(url);
      if (url.startsWith('commits?')) return commits;
      if (url === 'pulls/40') return pr(40, iso(1), { body: 'Squashed' });
      if (url === 'pulls/42') return pr(42, iso(3));
      if (url === 'commits/c2/pulls') return [pr(41, iso(2), { body: '## What this PR does\nMoves the ring\n👁️‍🗨️ [Walkthrough](https://x/app/#look=abc)\n' })];
      if (url === 'commits/c5/pulls') return [];
      if (url === 'commits/c6/pulls') return [pr(9, iso(40))];
      throw new Error('unexpected ' + url);
    }
  };
  try {
    window.localStorage.clear();
    await d._floorLandedRead(true, 'o/r', 'app/index.html', 'tok');
    assert.match(asked[0], /^commits\?path=app%2Findex\.html&since=.*&per_page=100&page=1$/, 'one history read about the one file');
    assert.ok(!asked.includes('commits/c3/pulls'), 'a merge of main into a found PR branch costs nothing');
    assert.ok(!asked.some(u => /search|\/files/.test(u)), 'no search and no PR file lists');
    assert.deepEqual(plain(d.floorLanded.map(m => m.number)), [40, 41, 42], 'merged in the window only, newest merge first');
    assert.equal(d.floorLandedMore, false);

    // Kept in this browser: a second cold read asks only for the history.
    asked.length = 0;
    await d._floorLandedRead(true, 'o/r', 'app/index.html', 'tok');
    assert.deepEqual(asked.filter(u => !u.startsWith('commits?')), []);

    d.openFloor('branches'); await until(() => host.querySelector('[data-fab-floor-landed]'), 'the Branches page');
    const items = host.querySelectorAll('[data-fab-floor-landed]');
    assert.equal(items.length, 3);
    assert.match(items[1].textContent, /Moves the ring/, 'the guide line stands for the title');
    assert.ok(items[1].querySelector('a[href*="look=abc"]'), 'a walkthrough link where the guide names one');
  } finally { window.GH = prev; }
});

test('Recently landed stops at one more than it shows, and Show more reads the rest', async () => {
  const { d, host } = await mountFab();
  const asked = [];
  const prev = window.GH;
  const commits = Array.from({ length: 12 }, (_, i) => ({ sha: 'k' + i, commit: { message: 'Change ' + i + ' (#' + (100 + i) + ')' } }));
  window.GH = class {
    constructor(o) { this.repo = o.repo; }
    async req(url) {
      asked.push(url);
      if (url.startsWith('commits?')) return commits;
      const n = +/^pulls\/(\d+)$/.exec(url)[1];
      return { number: n, title: 'T' + n, merged_at: iso(n - 100), base: { ref: 'main' }, head: { ref: 'h' + n }, body: '' };
    }
  };
  try {
    window.localStorage.clear();
    await d._floorLandedRead(true, 'o/r', 'app/index.html', 'tok');
    assert.equal(asked.length - 1, d.FLOOR_LANDED + 1, 'one request a commit, and not every commit up front');
    assert.ok(d.floorLanded.length > d.FLOOR_LANDED && d.floorLandedMore);
    d.openFloor('branches'); await until(() => host.querySelector('[data-fab-floor-landed]'), 'the Branches page');
    assert.equal(host.querySelectorAll('[data-fab-floor-landed]').length, d.FLOOR_LANDED);
    const more = host.querySelector('[data-fab-floor-landed-more]');
    assert.match(more.textContent, /Show more/);
    more.click();
    for (let i = 0; i < 20 && d.floorLandedBusy; i++) await tick(1);
    await tick(3);
    assert.equal(d.floorLanded.length, 12);
    assert.equal(d.floorLandedMore, false);
    assert.equal(host.querySelectorAll('[data-fab-floor-landed]').length, 12);
  } finally { window.GH = prev; }
});

test('the scan leaves sessions and ahead/behind to the ref menu, and one compare serves both readers', async () => {
  const { d } = await mountFab();
  const asked = { sessions: 0, compare: [] };
  const prev = window.GH;
  window.GH = class {
    constructor(o) { this.repo = o.repo; }
    async branches() { return []; }
    async branchesForPath() {
      return { defaultBranch: 'main', defaultOid: 'o0',
               branches: [{ name: 'main', fileOid: 'o0', date: iso(0), sha: 'm0' }, { name: 'claude/x', fileOid: 'o1', date: iso(1), sha: 'x1' }] };
    }
    async pulls() { return [{ number: 5, head: 'claude/x', title: 'X', session: 'https://claude.ai/code/session_body' }]; }
    async branchesDatedSessions() { asked.sessions++; return { sessions: { 'claude/x': 'https://claude.ai/code/session_walk' } }; }
    async compare(base, head) { asked.compare.push(head); return { ahead_by: 2, behind_by: 1, files: [{ filename: 'app/index.html' }] }; }
    async req() { return []; }
  };
  try {
    window.sessionStorage.clear();
    await d.loadPageBranches(true); await tick(3);
    const row = () => d.pageBranches.find(b => b.name === 'claude/x');
    assert.equal(asked.sessions, 0, 'no branch-history walk for a scan the ref menu does not show');
    assert.deepEqual(asked.compare, [], 'no ahead/behind either');
    assert.equal(row().session, 'https://claude.ai/code/session_body', 'the open PR still names its session');

    // The floor's touch read compares the branch for its files ...
    const files = await d._floorCompareFiles(d._branchGh, 'o/r', row());
    assert.deepEqual(plain(files), ['app/index.html']);
    // ... and the ref menu, opened, reads the walk and reuses that compare.
    d.toggleRefMenu(); await tick(3);
    for (let i = 0; i < 10 && row().divBusy; i++) await tick(1);
    assert.equal(asked.sessions, 1);
    assert.equal(row().session, 'https://claude.ai/code/session_walk');
    assert.equal(row().div.ahead, 2);
    assert.deepEqual(asked.compare, ['claude/x'], 'one compare for the pair');
  } finally { window.GH = prev; d.refMenu = false; }
});

test('the ref menu marks which copy of a document is live and which is held, and folds the rest', async () => {
  const { host, d } = await mountFab();
  const prev = window.GH, NAMES = ['main', 'claude/held', 'claude/old'];
  const tip = (i) => ({ oid: 's' + i, committedDate: iso(i), messageHeadline: '', file: { oid: 'o' + i }, history: { nodes: [] } });
  window.GH = fakeGH({ answers: {
    'POST /graphql': { data: { repository: { defaultBranchRef: { name: 'main', target: tip(0) },
      refs: { pageInfo: { hasNextPage: false }, nodes: NAMES.map((name, i) => ({ name, target: tip(i) })) } } } },
    'compare/**': { ahead_by: 0, behind_by: 0, files: [] }, pulls: [], '': { default_branch: 'main' },
  } }).GH;
  runLib(window, 'lib/kits/doc-copies.js');
  window.DocReleases = { list: async () => [{ id: 'h1', open: true, status: 'held', file: 'o/r@claude/held:docs/guide.md' }] };
  try {
    window.sessionStorage.clear();
    d.path = 'docs/guide.md';
    await d.loadPageBranches(true);
    await until(() => d.docCtx, 'which copy is held');
    d.open = true; d.activeTab = 'render';
    (await until(() => host.querySelector('[data-ref-toggle]'), 'the branch menu\'s button')).click();
    const menu = () => [...host.querySelectorAll('span')].filter((s) => ['live', 'in review'].includes(s.textContent) && s.style.display !== 'none').map((s) => [s.textContent, s.parentElement.querySelector('.truncate').textContent]);
    await until(() => menu().length === 2, 'the marks');
    assert.deepEqual(menu(), [['live', 'main'], ['in review', 'claude/held']]);
    const names = () => [...host.querySelectorAll('.truncate')].map((s) => s.textContent).filter((t) => NAMES.includes(t));
    const fold = host.querySelector('[data-unsanctioned-toggle]');
    assert.ok(!names().includes('claude/old'));
    fold.click();
    await until(() => names().includes('claude/old'), 'the copy no review holds, on asking');
  } finally { window.GH = prev; delete window.DocReleases; d.refMenu = false; d.open = false; }
});

test('opened on Branches, the panel holds the other subjects\' read until the reader moves on', async () => {
  const { d } = await mountFab();
  const calls = [];
  d.loadSubjects = async () => { calls.push('front'); };
  d.loadFloorBranches = async () => { calls.push('branches'); };
  d.loadPages = async () => { calls.push('new'); };
  d.openFloor('branches'); await tick(3);
  assert.deepEqual(calls, ['branches'], 'Branches reads only its own file');
  d.openFloor('new'); await tick(3);
  assert.deepEqual(calls, ['branches', 'new', 'front'], 'moving on reads what was held');
  d.openFloor('branches'); await tick(3);
  assert.equal(calls.filter(c => c === 'front').length, 1, 'once per opening');
});

// ── The activity cache answers first ───────────────────────────────────────
//
// The crawl stores, per branch and per open PR, the paths it changes against
// the default branch, with the tip it read them at. Where that tip is the one
// the page sees now, the touch read takes the cache's answer and asks GitHub
// nothing; a moved tip, a branch the crawl never read, or a capped list that
// does not name the page falls back to the PR's file list or a compare.

// A cold touch read as Branches opens, sized like the #2259 brief: `prs` open
// PRs and `fresh` PR-less differing tips inside the cutoff. `cache` decides
// which of them the activity entry holds paths for. Returns the request counts.
async function touchCounts({ prs, fresh, cache, tag }) {
  // `tag` keeps each case's tips apart: compares are remembered per tip pair.
  const { d } = await mountFab();
  const asked = { compare: 0, files: 0 };
  const prev = window.GH;
  const page = 'app/index.html';
  const open = Array.from({ length: prs }, (_, i) => ({ number: i + 1, head: 'pr' + i, headSha: tag + 'p' + i, updatedAt: iso(1) }));
  window.GH = class {
    async pulls() { return open; }
    async req(url) { asked.files++; return [{ filename: url.includes('/1/') ? page : 'x.js', status: 'modified' }]; }
    async compare() { asked.compare++; return { ahead_by: 1, behind_by: 0, files: [{ filename: 'x.js' }] }; }
  };
  try {
    d.pageBranches = [{ name: 'main', status: 'baseline', date: iso(0), sha: 'm0' },
      ...open.map((p, i) => ({ name: p.head, status: 'differs', date: iso(1), sha: tag + 'p' + i })),
      ...Array.from({ length: fresh }, (_, i) => ({ name: 'b' + i, status: 'differs', date: iso(2), sha: tag + i }))];
    d.pageBranchesLoaded = true;
    d.floorAct = cache ? {
      scan: { branches: Array.from({ length: fresh }, (_, i) => ({ name: 'b' + i, sha: tag + i, group: 'active', paths: i === 0 ? [page] : ['x.js'] })) },
      openPRs: open.map(p => ({ number: p.number, head: p.head, headSha: p.headSha, paths: p.number === 1 ? [page] : ['x.js'] })),
    } : { scan: { branches: [] } };
    d.floorActFor = 'o/r';
    d.floorScanFor = 'o/r|' + page;
    d._recentFiles = {};
    await d._floorTouchRead(true, 'o/r', page, 'tok');
    return { ...asked, pending: plain(d.floorBranches.map(b => b.name)) };
  } finally { window.GH = prev; }
}

test('a warm activity cache answers the touch read with no compare and no PR file list', async () => {
  for (const [label, prs, fresh] of [['Budget Lens', 7, 30], ['web-tools app/index.html', 23, 100]]) {
    const cold = await touchCounts({ prs, fresh, cache: false, tag: label + ':cold:' });
    const warm = await touchCounts({ prs, fresh, cache: true, tag: label + ':warm:' });
    assert.deepEqual({ compare: cold.compare, files: cold.files }, { compare: 20, files: prs }, `${label}: without paths`);
    assert.deepEqual({ compare: warm.compare, files: warm.files }, { compare: 0, files: 0 }, `${label}: with paths`);
    assert.deepEqual(warm.pending, ['pr0', 'b0'], `${label}: the cache's answer decides Pending`);
  }
});

test('a moved tip, an unread branch or a capped list that misses the page still asks GitHub', async () => {
  const { d } = await mountFab();
  const asked = [];
  const prev = window.GH;
  window.GH = class {
    async pulls() { return []; }
    async compare(base, head) { asked.push(head); return { files: [{ filename: head === 'capped-hit' ? 'app/index.html' : 'x.js' }] }; }
  };
  try {
    d.pageBranches = [{ name: 'main', status: 'baseline', date: iso(0), sha: 'm0' },
      ...['moved', 'unread', 'capped-miss', 'capped-hit', 'cached'].map((name, i) => ({ name, status: 'differs', date: iso(1), sha: name + '-now' }))];
    d.pageBranchesLoaded = true;
    d.floorAct = { scan: { branches: [
      { name: 'moved', sha: 'moved-then', paths: ['app/index.html'] },
      { name: 'capped-miss', sha: 'capped-miss-now', paths: ['a.js'], pathsCapped: true },
      { name: 'capped-hit', sha: 'capped-hit-now', paths: ['app/index.html'], pathsCapped: true },
      { name: 'cached', sha: 'cached-now', paths: ['b.js'] },
    ] } };
    d.floorActFor = 'o/r';
    await d._floorTouchRead(true, 'o/r', 'app/index.html', 'tok');
    assert.deepEqual(asked.sort(), ['capped-miss', 'moved', 'unread']);
    assert.deepEqual(plain(d.floorTouch), {
      'capped-hit': { via: 'cache', touches: true }, cached: { via: 'cache', touches: false },
      'capped-miss': { via: 'compare', touches: false }, moved: { via: 'compare', touches: false }, unread: { via: 'compare', touches: false },
    });
  } finally { window.GH = prev; }
});

// ── First draw, without the branch scan ────────────────────────────────────
//
// The page's first draw reads the open PRs and the activity entry only. Its
// Pending holds the open PRs whose files include the page, and the recent
// branches (tip inside FLOOR_RECENT_DAYS) whose cached path list, or a
// compare where the cache has none, includes it. The GraphQL scan runs only
// when the older expander is tapped.

test('the rows the cache answers for are drawn while GitHub is still asked about the rest', async () => {
  const { d, host } = await mountFab();
  const page = 'app/index.html', prev = window.GH;
  let answer;
  window.GH = class {
    constructor(o) { this.repo = o.repo; }
    async pulls() { return []; }
    async req() { return []; }
    compare() { return new Promise(go => { answer = () => go({ files: [{ filename: page }] }); }); }
  };
  try {
    window.localStorage.setItem('ghToken', 'tok');
    d.repo = 'o/r'; d.path = page; d.detect = () => {}; d.refreshLayers = () => {};
    d.floorAct = { scan: { branches: [
      { name: 'known', sha: 'e1', date: iso(2), group: 'active', paths: [page] },
      { name: 'asked', sha: 'e2', date: iso(1), group: 'active' },
    ] } };
    d.floorActFor = 'o/r';
    d.openFloor('branches');
    const rows = () => [...host.querySelectorAll('[data-fab-floor-branch]')].map(li => /known|asked/.exec(li.textContent)?.[0]);
    const dots = () => host.querySelector('[data-fab-floor-first-dots]').style.display !== 'none';
    await until(() => answer && rows().length === 1, 'the known row');
    assert.deepEqual(rows(), ['known']);
    assert.ok(dots(), 'and the dots say there is more to come');

    // Left before the answer: what was drawn in part is read again.
    d.path = 'other.html'; answer(); await until(() => !dots(), 'the read to end');
    assert.equal(d.floorFirstFor, '');
    d.path = page; answer = null;
    d.loadFloorBranches();
    await until(() => rows().length === 2 && !dots(), 'both rows');
    assert.deepEqual(rows(), ['asked', 'known'], 'newest first');

    // Asked for again, with a tip that moved: nothing drawn goes away meanwhile.
    d.floorAct.scan.branches[1].sha = 'e3'; d._scan = {}; answer = null;
    d._floorFirstRead(true, 'o/r', page, 'tok');
    await until(() => answer, 'the compare');
    await tick(2);
    assert.deepEqual(rows(), ['asked', 'known']);
    answer(); await until(() => !dots(), 'the end');
  } finally { window.GH = prev; }
});

test('first draw: open PRs and recent branches that change the page, no branch scan', async () => {
  const { d, host } = await mountFab();
  const page = 'app/index.html', key = 'o/r|' + page;
  const asked = { scan: 0, compare: [], files: [] };
  const prev = window.GH;
  window.GH = class {
    constructor(o) { this.repo = o.repo; }
    ago() { return 'now'; }
    async pulls() {
      return [{ number: 1, head: 'pr-touch', headSha: 'h1', updatedAt: iso(20), title: 'Old but open' },
              { number: 2, head: 'pr-other', headSha: 'h2', updatedAt: iso(1), title: 'Elsewhere' }];
    }
    async req(url) {
      asked.files.push(url);
      return /^pulls\/1\//.test(url) ? [{ filename: page, status: 'modified' }] : [{ filename: 'README.md', status: 'modified' }];
    }
    async compare(base, head) { asked.compare.push(head); return { files: [{ filename: head === 'unread-touch' ? page : 'x.js' }] }; }
    async branchesForPath() { asked.scan++; return { defaultBranch: 'main', defaultOid: 'm', branches: [] }; }
  };
  try {
    window.localStorage.setItem('ghToken', 'tok');
    d.repo = 'o/r'; d.path = page; d.open = true;
    d.floorAct = { scan: { branches: [
      { name: 'cached-touch', sha: 'c1', date: iso(2), group: 'active', paths: [page] },
      { name: 'cached-other', sha: 'c2', date: iso(3), group: 'active', paths: ['x.js'] },
      { name: 'unread-touch', sha: 'c3', date: iso(1), group: 'active' },
      { name: 'unread-other', sha: 'c4', date: iso(4), group: 'active' },
      { name: 'too-old', sha: 'c5', date: iso(20), group: 'active', paths: [page] },
      { name: 'landed', sha: 'c6', date: iso(1), group: 'landed', paths: [page] },
      { name: 'was-merged', sha: 'c7', date: iso(1), group: 'active', paths: [page] },
    ] }, branchPRs: [{ head: 'was-merged', number: 9, state: 'merged' }] };
    d.floorActFor = 'o/r';
    d._recentFiles = {};
    await d._floorFirstRead(false, 'o/r', page, 'tok');
    assert.equal(asked.scan, 0, 'no branch scan on first draw');
    assert.deepEqual(asked.compare.sort(), ['unread-other', 'unread-touch'], 'a compare only for a recent branch the cache has no list for');
    assert.equal(asked.files.length, 2, 'one file list per open PR');
    assert.deepEqual(plain(d.floorBranches.map(b => b.name)), ['pr-touch', 'unread-touch', 'cached-touch'],
      'the open PR first whatever its age, then recent branches newest first');
    assert.equal(d.floorOlder.length, 0, 'nothing older until the expander asks');
    assert.equal(d.floorOlderLabel, 'Older branches that differ from main here');

    // The expander's first tap runs the scan; Pending keeps the first draw's rows.
    d.loadPageBranches = async () => {
      asked.scan++;
      d.pageBranches = [{ name: 'main', status: 'baseline', date: iso(0), sha: 'm0' },
        { name: 'cached-touch', status: 'differs', date: iso(2), sha: 'c1' },
        { name: 'ancient', status: 'differs', date: iso(200), sha: 'a1' }];
      d.pageBranchesLoaded = true;
    };
    await d.floorOlderToggle();
    assert.equal(asked.scan, 1);
    assert.ok(d.floorOlderShown);
    assert.deepEqual(plain(d.floorBranches.map(b => b.name)), ['pr-touch', 'unread-touch', 'cached-touch']);
    assert.deepEqual(plain(d.floorOlder.map(b => b.name)), ['ancient']);
    assert.equal(d.floorOlderLabel, '1 older branch differs from main here');
    await d.floorOlderToggle();
    assert.equal(asked.scan, 1, 'folding does not scan again');
    assert.ok(!d.floorOlderShown);
  } finally { window.GH = prev; window.localStorage.removeItem('ghToken'); }
});
