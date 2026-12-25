// headlines.test.mjs — what newly works (inquiry reflect-progress-qskjlm,
// questions 6 and 7): kits/headlines.js checks a week file, groups lines by
// program and keeps acknowledged lines out of the open set. The FAB's floor
// panel leads with a New page whose unit is a page (PAGES_BODY in
// lib/kits/fab-new.js): its merged source is GitHub's search, never
// these lines; a line only rides under a page a pull request it cites
// changed, the pill shows no count of them, and a right-click acknowledges
// through the New badge's review store. The week files live in
// web-tools-private; where a checkout sits beside this one, each is checked
// too.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { privateDir, privateSkip } from '../private-root.mjs';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const win = { esc: s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]) };
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/repo-address.js'), 'utf8'))(win);
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/headlines.js'), 'utf8'))(win);
const H = win.Headlines;

const WEEK = {
  schema: 'progress-headlines/1', week: '2026-W49', from: '2026-11-30', to: '2026-12-06',
  headlines: [
    { id: 'docs-view', program: 'content', date: '2026-12-06', line: 'A Docs view lists every document.', prs: ['mehrlander/web-tools#1860'] },
    { id: 'digest', program: 'sessions', date: '2026-12-03', line: 'A progress digest by `day`.', prs: ['mehrlander/web-tools#1743', 'mehrlander/web-tools-private#262'] },
    { id: 'dock', program: 'content', date: '2026-12-04', line: 'Any view can dock.', prs: ['mehrlander/web-tools#1779'], look: 'https://mehrlander.github.io/web-tools/app/?view=docs' },
    { id: 'wiki', program: 'zeta', date: '2026-12-01', line: 'An unlisted program sorts last.', prs: ['mehrlander/web-tools#1'] },
  ],
};

test('a sound week file has no problems, and each kind of fault is named', () => {
  assert.deepEqual(H.check(WEEK), []);
  const bad = H.check({ ...WEEK, headlines: [
    { id: 'Bad Id', program: 'content', date: '2026-12-06', line: 'Fine.', prs: ['mehrlander/web-tools#1'] },
    { id: 'late', program: 'content', date: '2026-12-09', line: 'Outside the week.', prs: ['mehrlander/web-tools#1'] },
    { id: 'dash', program: 'content', date: '2026-12-01', line: 'One idea — then another.', prs: ['mehrlander/web-tools#1'] },
    { id: 'nopr', program: 'content', date: '2026-12-01', line: 'No pull request', prs: [] },
    { id: 'nopr', program: 'content', date: '2026-12-01', line: 'Twice.', prs: ['web-tools 12'] },
    { id: 'odd', program: 'My program', date: 'December', line: 'Fine.', prs: ['mehrlander/web-tools#1'], look: 'http://example.org/' },
  ] });
  for (const want of ['Bad Id: id is not a slug', 'late: date is outside the week', 'dash: line has an em dash',
    'nopr: line is not one sentence', 'nopr: no pull request', 'nopr: duplicate id', 'web-tools 12 is not owner/repo#n',
    'odd: program is not a key', 'odd: date is not a date', 'odd: look is not an address'])
    assert.ok(bad.some(b => b.includes(want)), `names "${want}" in ${JSON.stringify(bad)}`);
  assert.ok(H.check({}).length >= 3, 'an empty object fails schema, week and dates');
});

test('lines flatten with their week and key, group by program in the declared order, and leave the open set once acknowledged', () => {
  const list = H.flatten([WEEK]);
  assert.equal(list.length, 4);
  assert.equal(list[0].key, 'headline 2026-W49/docs-view');
  assert.equal(list[0].from + ' ' + list[0].to, '2026-11-30 2026-12-06', 'each line carries its week\'s bounds');
  const groups = H.byProgram(list);
  assert.deepEqual(groups.map(g => g.program), ['content', 'sessions', 'zeta']);
  assert.equal(groups[0].label, 'Content');
  assert.equal(H.byProgram([{ id: 'x' }])[0].program, 'other', 'a line that names no program');
  assert.deepEqual(groups[0].rows.map(h => h.id), ['docs-view', 'dock'], 'newest first within a program');
  const open = H.open(list, { 'headline 2026-W49/dock': '2026-12-07T00:00:00Z' });
  assert.deepEqual(open.map(h => h.id), ['docs-view', 'digest', 'wiki']);
  assert.equal(H.pull('mehrlander/web-tools#1743').url, 'https://github.com/mehrlander/web-tools/pull/1743');
  assert.equal(H.prLabel('mehrlander/web-tools#1743'), '#1743');
  assert.equal(H.prLabel('mehrlander/web-tools-private#262'), 'private#262');
  assert.equal(H.lineHtml('a `b` <c>'), 'a <code>b</code> &lt;c&gt;');
});

test('load reads the newest week files from the registry folder, and a missing folder is an empty list', async () => {
  const older = { ...WEEK, week: '2026-W48', from: '2026-11-23', to: '2026-11-29', headlines: [{ ...WEEK.headlines[0], date: '2026-11-25' }] };
  const files = { '2026-W49.json': WEEK, '2026-W48.json': older, '2026-W47.json': older };
  const gh = {
    async req(p) { assert.match(p, /^contents\/progress\/headlines\?ref=main$/); return [...Object.keys(files), 'README.md'].map(name => ({ name })); },
    async get(p) { return { text: JSON.stringify(files[p.split('/').pop()]) }; },
  };
  const list = await H.load({ gh, weeks: 2 });
  assert.deepEqual([...new Set(list.map(h => h.week))], ['2026-W49', '2026-W48'], 'the two newest, newest first');
  const missing = { async req() { const e = new Error('Not Found'); e.status = 404; throw e; } };
  assert.deepEqual(await H.load({ gh: missing }), []);
  assert.deepEqual(await H.load({}), []);
});

const SIBLING = privateDir('progress/headlines');
test('each week file in a web-tools-private checkout beside this one is sound', { skip: !SIBLING && privateSkip('progress/headlines') }, () => {
  const names = readdirSync(SIBLING).filter(n => /^\d{4}-W\d{2}\.json$/.test(n));
  assert.ok(names.length);
  for (const n of names) {
    const doc = JSON.parse(readFileSync(path.join(SIBLING, n), 'utf8'));
    assert.deepEqual(H.check(doc), [], n);
    assert.equal(doc.week + '.json', n, `${n}: the week names the file`);
  }
});

// ── The floor panel's New page: the merged source ─────────────────────
const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/peek.js', 'lib/kits/swipe-deck.js',
  'lib/kits/repo-address.js', 'lib/kits/doc-kinds.js', 'lib/kits/recent-renders.js', 'lib/kits/new-material.js', 'lib/kits/headlines.js',
  'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
]);

// What GitHub's search finds merged in each repo, and what each changed.
// #1860 reaches the Docs view, the Branch page and the document docs/fab.md;
// #1779 the Branch page too, but earlier; #1900, which no headline cites, the
// Standing page; the registry's #262 no page and no document (a data file the
// Docs view does not list), with a Walkthrough in its guide; #1743 and #1
// neither, so they are left out.
const guide = (walk) => '[//]: # (guide)\n\n## What this PR does\nX.\n👁️‍🗨️ [Walkthrough](' + walk + ')\n[//]: # (/guide)\n';
const SEARCH = {
  'mehrlander/web-tools': { total_count: 5, items: [
    { number: 1900, title: 'Standing', pull_request: { merged_at: '2026-12-07T09:00:00Z' },
      body: '[//]: # (guide)\n\n## What this PR does\n\nThe **Standing** page lists each standing session.\n👁️‍🗨️ [Walkthrough](https://mehrlander.github.io/web-tools/pages/standing.html#look=st1)\n## Why this branch exists\nX.\n[//]: # (/guide)\n' },
    { number: 1860, title: 'Docs view', body: '', pull_request: { merged_at: '2026-12-06T10:00:00Z' } },
    { number: 1779, title: 'Dock', body: '', pull_request: { merged_at: '2026-12-04T10:00:00Z' } },
    { number: 1743, title: 'Digest', body: '', pull_request: { merged_at: '2026-12-03T10:00:00Z' } },
    { number: 1, title: 'Wiki', body: '', pull_request: { merged_at: '2026-12-01T10:00:00Z' } },
  ] },
  'mehrlander/web-tools-private': { total_count: 1, items: [
    { number: 262, title: 'Digest data', body: guide('https://mehrlander.github.io/web-tools/pages/branch.html#look=261203-dg1abc'), pull_request: { merged_at: '2026-12-03T11:00:00Z' } },
  ] },
};
const FILES = {
  'mehrlander/web-tools#1900': ['pages/standing.html'],
  'mehrlander/web-tools#1860': ['lib/alpineComponents/docs-view.js', 'pages/branch.html', 'docs/fab.md', 'dist/app.js'],
  'mehrlander/web-tools#1779': ['pages/branch.html'],
  'mehrlander/web-tools#1743': ['python/progress-digest.py'],
  'mehrlander/web-tools-private#262': ['progress/daily.json'],
  'mehrlander/web-tools#1': [],
};
// A fake GH that answers the registry's headlines and reviews and the
// search, and records every search query it was sent.
const searched = [];
const fakeGH = (state) => {
  const G = class {
    constructor(o) { this.o = o; }
    async req(p) {
      if (p.startsWith('contents/progress/headlines')) return [{ name: '2026-W49.json' }];
      if (p.startsWith('/search/issues?')) {
        const q = decodeURIComponent(/[?&]q=([^&]+)/.exec(p)[1]);
        searched.push(q);
        return SEARCH[/repo:(\S+)/.exec(q)[1]] || { total_count: 0, items: [] };
      }
      throw Object.assign(new Error('no'), { status: 404 });
    }
    async get(p) {
      if (p === 'progress/headlines/2026-W49.json') return { text: JSON.stringify(WEEK) };
      if (p === 'reviews/new-material.json') return { text: JSON.stringify({ reviewed: state.stored }) };
      // The Docs view's list for web-tools: docs/fab.md is a listed document.
      if (p === 'docs/docs.csv') return { text: 'path,words\ndocs/fab.md,900\n' };
      // #262's stored walkthrough: two steps on its start page, one on a
      // document shown by data-view, one app view, and a note card.
      if (p === 'looks/2026/12/261203-dg1abc.json') { state.looksRead = (state.looksRead || 0) + 1; return { text: JSON.stringify({ id: '261203-dg1abc', page: 'pages/branch.html', steps: [
        { at: 'files', say: 'a' }, { at: 'css:.x', say: 'b' },
        { at: 'pages/data-view.html?src=mehrlander/web-tools@main:docs/fab.md!text:Floor', say: 'c' },
        { at: 'app/?view=map&tab=kits!kits', say: 'd' }, { say: 'e' }] }) }; }
      throw Object.assign(new Error('no'), { status: 404 });
    }
    async save(p, body, msg) { state.saved.push({ p, msg, o: this.o }); state.stored = { ...body.reviewed }; }
  };
  G.FRESH = { cache: 'no-store' };
  return G;
};
const stubMerged = (d) => {
  d._prFiles = async (pr) => FILES[pr] || [];
  d._routeManifest = async () => ({ shell: 'app/index.html', routes: [
    { key: 'docs', label: 'Docs', files: ['lib/alpineComponents/docs-view.js'], tabs: [] },
    { key: 'map', label: 'Map', files: ['lib/alpineComponents/map.js'], tabs: [] }] });
  window.routeActivity = {
    routesTouched: (m, paths) => ({ on: m.routes.filter(r => r.files.some(f => paths.includes(f))), near: [] }),
    viewUrl: (r) => 'https://mehrlander.github.io/web-tools/app/?view=' + r.key };
  d._repoTone = async (repo) => repo === 'mehrlander/budget-drs' ? 'emerald' : '';
  d._hubPageTitles = async () => ({ 'pages/branch.html': 'Branch' });
  d._repoPageTitles = async (repo) => repo === 'mehrlander/budget-drs' ? { 'app/view/app.html': 'Budget DRS' } : {};
  d._needGuideKit = async () => {};
  // The open source is recent-renders.test.mjs's; here it names the repos
  // the merged search covers and lists no open pull request.
  d.loadRecent = async () => { d._recentRepos = { 'mehrlander/web-tools': {}, 'mehrlander/web-tools-private': {} }; d.recentAt = Date.now(); };
};
const mount = async () => {
  for (const k of Object.keys(window.localStorage)) if (k.startsWith('wt:mergedSearch:')) window.localStorage.removeItem(k);
  const host = window.document.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  return { host, d: Alpine.$data(host.firstElementChild) };
};

test('the New page lists the search\'s merged pull requests, cited or not, one row per pull request with a pill per page, a change with no page included', async () => {
  const state = { saved: [], stored: { 'headline 2026-W49/dock': '2026-12-07T00:00:00Z' } };
  window.GH = fakeGH(state);
  searched.length = 0;
  const { host, d } = await mount();
  try {
    d._savedToken = () => 'tok';
    stubMerged(d);
    // The fixtures carry fixed merge dates from 2026-12-01 on, and the search
    // keeps what merged in the last MERGED_DAYS days, so the window reaches
    // back to the oldest fixture from whatever day the test runs.
    d.MERGED_DAYS = Math.ceil((Date.now() - Date.parse('2026-12-01T00:00:00Z')) / 86400000) + 1;
    d.openFloor('new'); await tick(3);
    await d.loadPages(true); await tick(3);
    assert.equal(searched.length, 2, 'one search per repo the activity cache covers');
    assert.match(searched[0], /^is:pr is:merged merged:>=\d{4}-\d{2}-\d{2} repo:mehrlander\/web-tools$/);
    assert.equal(d.mergedCapped, 0, 'one short page holds every merged pull request, so nothing is capped');
    assert.deepEqual([...d.mergedCappedRepos], []);
    assert.deepEqual({ ...d.mergedPaging['mehrlander/web-tools'] }, { pages: 1, prs: 5, total: 5, capped: false });
    assert.equal(d.newsKind, 'shared', 'with a token, acknowledgements go to the registry');
    const page = host.querySelector('[data-fab-floor-page="new"]');
    const rows = [...page.querySelectorAll('[data-fab-page-row]')];
    assert.deepEqual([...d.pageRows.map(r => r.id + ':' + r.items.map(t => t.id).join(','))],
      ['mehrlander/web-tools#1900:mehrlander/web-tools:pages/standing.html',
       'mehrlander/web-tools#1860:view:docs,mehrlander/web-tools:pages/branch.html',
       'mehrlander/web-tools#1779:mehrlander/web-tools:pages/branch.html',
       'mehrlander/web-tools-private#262:',
       'mehrlander/web-tools#1743:',
       'mehrlander/web-tools#1:'],
      'one row per merged pull request, cited or not; a page two changed is a pill under each; a change with no page, with or without a walkthrough, is a row with no pills');
    assert.equal(rows.length, 6);
    assert.ok(!d.pageItems.some(r => r.path === 'docs/fab.md' || r.path === 'dist/app.js'), 'renderables only: no document or data pill');
    assert.deepEqual(rows.map(r => r.dataset.state), ['main', 'main', 'main', 'main', 'main', 'main']);
    // A row with no walkthrough says it opens its diff; #1743 and #1, with
    // neither a page nor a walkthrough, list as rows with no pills.
    assert.deepEqual(rows.map(r => r.querySelector('[data-fab-page-diff]').style.display !== 'none'), [false, true, true, false, true, true],
      'the diff mark on each row whose guide carries no walkthrough');
    assert.deepEqual(rows.slice(4).map(r => r.querySelectorAll('[data-fab-page-pill]').length), [0, 0]);
    assert.match(rows[5].querySelector('button').dataset.titleTip, /the diff of #1$/);
    // A row reads by its PR's guide line: #1900 has one and a walkthrough.
    const line0 = rows[0].querySelector('[data-fab-page-headline]');
    assert.equal(line0.textContent, 'The Standing page lists each standing session.', 'the row shows its PR\'s "What this PR does"');
    assert.equal(line0.dataset.fabPageLine, 'summary');
    assert.notEqual(rows[0].querySelector('[data-fab-page-walk]').style.display, 'none', 'a walkthrough is marked');
    assert.equal(rows[1].querySelector('[data-fab-page-walk]').style.display, 'none', 'a PR with no walkthrough carries no mark');
    assert.equal(d.pageRows[0].at, '2026-12-07T09:00:00Z', 'a merged row\'s time is the search\'s merged_at');
    assert.equal(rows[0].querySelector('[data-fab-page-pill]').textContent.trim(), 'pages/standing.html', 'a page with no declared title says its path');
    assert.equal(rows[2].querySelector('[data-fab-page-headline]').dataset.fabPageLine, 'headline', 'with no guide line, a citing headline stands in');
    assert.deepEqual([...rows[1].querySelectorAll('[data-fab-page-pill]')].map(p => p.textContent.trim()), ['Docs', 'Branch'],
      'a view by its label, a page by its title, inline under the one line');
    assert.match(rows[1].querySelector('[data-fab-page-state]').textContent, /12\/6/, 'a row on main shows its merge date');
    const line = rows[1].querySelector('[data-fab-page-headline]');
    assert.equal(line.textContent, 'A Docs view lists every document.', 'the citing headline is the row\'s line');
    assert.match(line.className, /\btruncate\b/);
    assert.match(rows[0].querySelector('[data-fab-page-walk]').className, /\bph-footprints\b/, 'a walkthrough is marked as the launcher\'s walk badge marks one');
    // A change with no page is its guide line alone, with no pill and no
    // word "Walkthrough", then how many steps it has and which kinds of
    // place they land on, read once from the registry; its pull request
    // moves to the title-tip.
    assert.equal(rows[3].querySelectorAll('[data-fab-page-pill]').length, 0, 'no pill');
    const walkTitle = rows[3].querySelector('[data-fab-page-headline]');
    assert.equal(walkTitle.textContent, 'X.', 'a guide line wins over a citing headline');
    assert.doesNotMatch(walkTitle.className, /text-primary|bg-primary/, 'plain text, not a link pill');
    assert.ok(![...rows[3].querySelectorAll('*')].some(el => el.style.display !== 'none' && el.children.length === 0 && /Walkthrough/.test(el.textContent)), 'no word "Walkthrough"');
    assert.equal(rows[3].querySelector('[data-fab-walk-steps]').textContent, '5 steps');
    assert.deepEqual([...rows[3].querySelectorAll('[data-fab-walk-kind]')].map(k => k.dataset.fabWalkKind + k.textContent.trim()),
      ['page2', 'view1', 'doc1', 'note1'], 'kinds in a fixed order, each with its count');
    assert.match(rows[3].querySelector('[data-fab-walk-kind="doc"] i').className, /\bph-file-text\b/);
    assert.equal(rows[3].querySelector('[data-fab-walk-kinds]').getAttribute('aria-label'), '5 steps: 2 pages, 1 app view, 1 document, 1 note card');
    assert.match(rows[3].querySelector('button').dataset.titleTip, /the walkthrough of private#262, 5 steps/);
    assert.equal(rows[0].querySelector('[data-fab-page-walk]').dataset.titleTip, 'Opens its walkthrough', 'a walkthrough that could not be read is not counted');
    assert.equal(state.looksRead, 1);
    assert.ok(window.localStorage.getItem('fab.walkShape.261203-dg1abc'), 'a stored walkthrough is kept by id');
    const pill = host.querySelector('[data-fab-bottom-new]');
    assert.equal(pill.getAttribute('aria-selected'), 'true');
    assert.doesNotMatch(pill.textContent, /\d/, 'the pill counts no headlines');
    rows[1].dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true })); await tick(3);
    await until(() => state.saved.length, 'the acknowledgement saved');
    assert.equal(state.saved.length, 1);
    assert.equal(state.saved[0].p, 'reviews/new-material.json');
    assert.equal(state.saved[0].o.repo, 'mehrlander/web-tools-private');
    assert.ok(state.stored['headline 2026-W49/docs-view'], 'the line is in the store');
    assert.ok(state.stored['headline 2026-W49/dock'], 'and the earlier acknowledgement is kept');
    assert.ok(d.newsReviewed['headline 2026-W49/docs-view'], 'the acknowledgement shows at once');
    // A second read within MERGED_TTL takes each repo's answer from this
    // browser, not from search's own rate limit.
    d.mergedAt = 0; await d.loadPages(true);
    assert.equal(searched.length, 2, 'the search is kept for a few minutes');
    assert.equal(d.pagesUnreviewed.length, d.pageRows.length - 1, 'the row acknowledged is no longer counted as new');
    d._newsStore.add = async () => { throw new Error('offline'); };
    await d.newsAck([{ key: 'k' }]);
    assert.equal(d.newsError, 'Not saved as acknowledged: offline');
  } finally { host.remove(); delete window.__app; }
});

// A search that answers in pages: `n` merged pull requests, newest update
// first, the first `inWindow` merged inside the window and the rest before it.
const pagedGH = (n, inWindow, total = n) => {
  const asked = [];
  const G = class {
    constructor(o) { this.o = o; }
    async req(p) {
      if (!p.startsWith('/search/issues?')) throw Object.assign(new Error('no'), { status: 404 });
      const page = +/[?&]page=(\d+)/.exec(p)[1], per = +/[?&]per_page=(\d+)/.exec(p)[1];
      asked.push(page);
      const items = [];
      for (let k = (page - 1) * per; k < Math.min(n, page * per); k++)
        items.push({ number: 10000 - k, title: 'PR ' + k, body: '',
          pull_request: { merged_at: new Date(Date.now() - (k < inWindow ? 3600000 : 20 * 86400000)).toISOString() } });
      return { total_count: total, items };
    }
  };
  G.FRESH = { cache: 'no-store' };
  return { G, asked };
};

test('New batches only cold merges, falls back per missing list and reuses both sources', async () => {
  const { host, d } = await mount();
  const repo = 'owner/example';
  const batches = [], reads = [];
  const clear = () => {
    for (const k of Object.keys(window.localStorage))
      if (k.startsWith('wt:prFiles:' + repo)) window.localStorage.removeItem(k);
  };
  try {
    const realRead = d._prFiles;
    stubMerged(d);
    d._prFiles = realRead;
    d._recentRepos = { [repo]: {} };
    const { G } = pagedGH(29, 29);
    const lib = { GH: function GH() {} };
    new Function('window', readFileSync(path.join(repoRoot, 'lib/gh-fetch.js'), 'utf8'))(lib);
    window.GH = class extends G {
      async req(p) {
        if (p.startsWith('/search/')) {
          const result = await super.req(p);
          for (const item of result.items) item.node_id = 'pr' + item.number;
          delete result.items[0].node_id;
          return result;
        }
        reads.push(p);
        return [{ filename: 'pages/a.html' }, { filename: 'gone', status: 'removed' }];
      }
      mergedFiles(ids) { return lib.GH.prototype.mergedFiles.call(this, ids); }
      async graphql(query, { ids }) {
        batches.push([...ids]);
        return { nodes: ids.map(id => {
          const number = Number(id.slice(2));
          if (number === 9998) return null;
          return { number, repository: { nameWithOwner: repo },
            files: { pageInfo: { hasNextPage: number === 9997 }, totalCount: number === 9996 ? 3 : 2,
              nodes: [{ path: 'gone', changeType: 'DELETED' }, { path: 'pages/a.html', changeType: 'RENAMED' }] } };
        }).reverse() };
      }
    };
    d._keepPrFiles(repo + '#9999', []);
    await d._mergedLoad('tok');
    assert.deepEqual(batches.map(b => b.length), [25, 2]);
    assert.equal(reads.length, 4, 'legacy ID, missing node, truncated and incomplete');
    assert.equal(d.mergedChanges.length, 29);
    for (const m of d.mergedChanges)
      assert.deepEqual([...m.paths], m.number === 9999 ? [] : ['pages/a.html']);
    await d._mergedLoad('tok');
    assert.equal(batches.length, 2);
    assert.equal(reads.length, 4);
    clear();
    let attempts = 0;
    window.GH.prototype.graphql = async () => { attempts++; throw new Error('blocked'); };
    await d._mergedLoad('tok');
    assert.equal(attempts, 1);
    assert.equal(reads.length, 4 + 29);
    assert.equal(d.mergedChanges.length, 29);
  } finally { clear(); host.remove(); }
});

test('the merged search pages until a page reaches back past the window, or ten pages, and names a repo the page limit stopped', async () => {
  const { host, d } = await mount();
  try {
    // 250 in the window, then older merges on page 3: three pages, and the
    // older ones dropped.
    let s = pagedGH(400, 250);
    window.GH = s.G;
    let out = await d._mergedSearch('mehrlander/web-tools', 'tok');
    assert.deepEqual([...s.asked], [1, 2, 3], 'stops on the page whose oldest merge is before the window');
    assert.equal(out.items.length, 250, 'only the merges in the window are kept');
    assert.equal(out.capped, false);
    // Search exhausted: a short last page ends it.
    window.localStorage.removeItem('wt:mergedSearch:mehrlander/web-tools');
    s = pagedGH(130, 130);
    window.GH = s.G;
    out = await d._mergedSearch('mehrlander/web-tools', 'tok');
    assert.deepEqual([...s.asked], [1, 2]);
    assert.equal(out.items.length, 130);
    // 1500 in the window: ten pages and no more, and the repo is capped.
    window.localStorage.removeItem('wt:mergedSearch:mehrlander/web-tools');
    s = pagedGH(1500, 1500);
    window.GH = s.G;
    out = await d._mergedSearch('mehrlander/web-tools', 'tok');
    assert.equal(s.asked.length, 10, 'ten pages at most');
    assert.equal(out.items.length, 1000);
    assert.equal(out.capped, true);
    // Kept for MERGED_TTL: a second read asks nothing.
    await d._mergedSearch('mehrlander/web-tools', 'tok');
    assert.equal(s.asked.length, 10);
    // Through _mergedLoad, the capped repo is named and its remainder counted.
    stubMerged(d);
    d._prFiles = async () => [];
    d._recentRepos = { 'mehrlander/web-tools': {} };
    await d._mergedLoad('tok');
    assert.deepEqual([...d.mergedCappedRepos], ['mehrlander/web-tools']);
    assert.equal(d.mergedCapped, 500);
    assert.deepEqual({ ...d.mergedPaging['mehrlander/web-tools'] }, { pages: 10, prs: 1000, total: 1500, capped: true });
  } finally { host.remove(); }
});

test('the merged rows come from the search alone: with no headline at all, every merged page still lists', async () => {
  const state = { saved: [], stored: {} };
  window.GH = fakeGH(state);
  const { host, d } = await mount();
  try {
    d._savedToken = () => 'tok';
    stubMerged(d);
    d.loadNews = async () => { d.newsList = []; d.newsAt = Date.now(); };
    // Every fixture inside the window, whatever day the test runs, as above.
    d.MERGED_DAYS = Math.ceil((Date.now() - Date.parse('2026-12-01T00:00:00Z')) / 86400000) + 1;
    await d.loadPages(true);
    assert.equal(d.pageRows.length, 6, 'every merged pull request, a page or not');
    assert.ok(d.pageRows.every(r => !r.headline), 'no line without a headline');
  } finally { host.remove(); }
});

test('a row says where its page is: a view by its label, a page by its title or its repo-relative path, another repo\'s with its name first', async () => {
  const { host, d } = await mount();
  try {
    d._hubTitles = { 'pages/branch.html': 'Branch' };
    d.repoTitles = { 'mehrlander/budget-drs': { 'app/view/app.html': 'Budget DRS' } };
    const L = (r) => d.pageLabel(r);
    assert.equal(L({ kind: 'view', label: 'Docs' }), 'Docs');
    assert.equal(L({ kind: 'page', repo: 'mehrlander/web-tools', path: 'pages/branch.html' }), 'Branch');
    assert.equal(L({ kind: 'page', repo: 'mehrlander/web-tools', path: 'app/index.html' }), 'app/index.html');
    assert.equal(L({ kind: 'page', repo: 'mehrlander/web-tools', path: 'pages/index.html' }), 'pages/index.html', 'two index.html files read apart');
    assert.equal(L({ kind: 'doc', repo: 'mehrlander/web-tools', path: 'docs/fab.md' }), 'docs/fab.md');
    assert.equal(L({ kind: 'app', repo: 'mehrlander/budget-drs', path: 'cem/x.html' }), 'budget-drs · cem/x.html');
    assert.equal(L({ kind: 'app', repo: 'mehrlander/budget-drs', path: 'app/view/app.html' }), 'budget-drs · Budget DRS');
    assert.equal(L({ kind: 'doc', repo: 'mehrlander/web-tools-private', path: 'progress/README.md' }), 'web-tools-private · progress/README.md');
  } finally { host.remove(); }
});

test('a page pill is coloured by kind: a view the route chip\'s blue, a page of this app neutral, another repo\'s app its tone', async () => {
  const { host, d } = await mount();
  try {
    assert.match(d.newsPillClass({ kind: 'view' }), /bg-primary\/10 text-primary/);
    assert.match(d.newsPillClass({ kind: 'app', tone: 'emerald' }), /emerald/);
    assert.match(d.newsPillClass({ kind: 'page' }), /bg-base-200/);
    assert.match(d.newsPillClass({ kind: 'doc' }), /bg-base-200/);
    stubMerged(d);
    // The fixture's merge date is fixed, so the window reaches back to it.
    d.MERGED_DAYS = Math.ceil((Date.now() - Date.parse('2026-12-05T00:00:00Z')) / 86400000) + 1;
    window.GH = fakeGH({ saved: [], stored: {} });
    SEARCH['mehrlander/budget-drs'] = { total_count: 1, items: [{ number: 7, title: 'CEM', body: '', pull_request: { merged_at: '2026-12-05T10:00:00Z' } }] };
    FILES['mehrlander/budget-drs#7'] = ['cem/x.html', 'data/b.csv'];
    d._recentRepos = { 'mehrlander/budget-drs': {} };
    await d._mergedLoad('tok');
    await d._labelsFill('tok');
    const r = d.pageItems.find(x => x.kind === 'app');
    assert.equal(d.pageLabel(r), 'budget-drs · cem/x.html');
    assert.equal(r.tone, 'emerald');
  } finally { host.remove(); delete FILES['mehrlander/budget-drs#7']; delete SEARCH['mehrlander/budget-drs']; }
});

test('a tap on a view row routes the app to it in place, and a page on main opens through its plan; the panel stays', async () => {
  const { host, d } = await mount();
  const pushed = [];
  const push = window.history.pushState.bind(window.history);
  window.history.pushState = (s, t, href) => { pushed.push(href); };
  let restored = 0;
  const rowsOpened = [], plans = [];
  window.__app = { restoreFromUrl() { restored++; }, linkRoute() { return null; }, async openLinkRoute() {} };
  try {
    stubMerged(d);
    // The fixtures' merge dates are fixed, so the window reaches back to them.
    d.MERGED_DAYS = Math.ceil((Date.now() - Date.parse('2026-12-01T00:00:00Z')) / 86400000) + 1;
    window.GH = fakeGH({ saved: [], stored: {} });
    d._recentRepos = { 'mehrlander/web-tools': {} };
    d.recentAt = Date.now();
    await d._mergedLoad('tok');
    d.openFloor('new'); await tick(3);
    d.openRecentRow = async (r, plan) => { rowsOpened.push(r); plans.push(plan?.href); };
    const view = d.pageItems.find(r => r.kind === 'view');
    await d.pagesGo(view);
    assert.match(pushed[0], /\?view=docs$/);
    assert.equal(restored, 1);
    assert.equal(d.bottom, 'new', 'the panel stays up on its page');
    const branch = d.pageItems.find(r => r.path === 'pages/branch.html');
    d.recentPlans[branch.key] = { href: 'its plan' };
    await d.pagesGo(branch);
    assert.deepEqual(rowsOpened.map(r => r.branch + ':' + r.path), ['main:pages/branch.html']);
    assert.deepEqual(plans, ['its plan']);
    // A row with no walkthrough opens its pull request's diff on the branch
    // page, not its first page; with no route from the app, the address
    // itself, written against this page's site.
    const left = [];
    d._go = (u) => left.push(u);
    await d.pagesGo(d.pageRows.find(r => r.number === 1779));
    assert.deepEqual(rowsOpened.map(r => r.branch + ':' + r.path), ['main:pages/branch.html'], 'no page opened');
    assert.deepEqual(left.map(u => u.replace(/^.*?(pages\/)/, '$1')), ['pages/branch.html#gh=mehrlander/web-tools&pr=1779']);
  } finally { host.remove(); delete window.__app; window.history.pushState = push; }
});

test('without a token the New page says why it is empty', async () => {
  const { host, d } = await mount();
  try {
    d._savedToken = () => '';
    d.openFloor('new');
    await d.loadPages(true);
    assert.match(d.pagesError, /Save a GitHub token/);
    await until(() => /Save a GitHub token/.test(host.querySelector('[data-fab-floor-page="new"]').textContent), 'the reason on the page');
  } finally { host.remove(); }
});

// ── A Markdown row opens in the Docs view ─────────────────────────────────
test('document rows retain held and read-only Docs routing after the floor Calls preview retires', async () => {
  const { host, d } = await mount();
  const pushed = [];
  const push = window.history.pushState.bind(window.history);
  window.history.pushState = (s, t, href) => { pushed.push(href); };
  let restored = 0;
  window.__app = { DEFAULT_REPO: 'mehrlander/web-tools', restoreFromUrl() { restored++; }, linkRoute() { return null; }, async openLinkRoute() {} };
  const G = class {
    constructor(o) { this.o = o; }
    async get(p) {
      if (p === 'docs/docs.csv') return { text: 'path,words\ndocs/fab.md,900\ndocs/APP.md,4000\n' };
      if (p === 'state/docs.json') return { text: JSON.stringify({ repos: {
        'mehrlander/web-tools': { dirs: { docs: { 'stale.md': [1] } } },
        'mehrlander/budget-drs': { dirs: { '': { 'README.md': [120] }, docs: { 'plan.md': [80] } } } } }) };
      throw Object.assign(new Error('no'), { status: 404 });
    }
    async req() { throw Object.assign(new Error('no'), { status: 404 }); }
  };
  G.FRESH = { cache: 'no-store' };
  window.GH = G;
  // Held documents come from the doc-release store (kits/doc-releases.js).
  window.DocReleases = { list: async () => [
    { id: '8263d4f0-fab-new-page-search', kind: 'documentation', open: true, file: 'mehrlander/web-tools@docs/docs:docs/fab.md' },
    { id: 'old-closed', kind: 'documentation', open: false, file: 'mehrlander/web-tools@docs/docs:docs/APP.md',
      closed: { at: new Date(Date.now() - 2 * 86400000).toISOString(), answer: 'Applied' }, question: 'APP?', session: 's1' },
    { id: 'gone', kind: 'documentation', open: false, file: 'mehrlander/web-tools@docs/docs:docs/fab.md',
      closed: { at: new Date(Date.now() - 86400000).toISOString(), answer: 'Replaced' } },
    { id: 'long-ago', kind: 'documentation', open: false, file: 'mehrlander/web-tools@docs/docs:docs/APP.md',
      closed: { at: new Date(Date.now() - 20 * 86400000).toISOString(), answer: 'Landed' } },
    { id: 'landed', kind: 'documentation', open: false, file: 'mehrlander/web-tools-private@main:notes/x.md',
      closed: { at: new Date(Date.now() - 3600000).toISOString(), answer: 'Landed' }, question: 'Notes?' },
    { id: 'a-decision', kind: 'decision', open: true, file: 'mehrlander/web-tools@main:docs/APP.md' },
  ] };
  try {
    d._needGuideKit = async () => {};
    const idx = await d._docsRouteLoad('tok', true);
    assert.ok(idx.listed.has('mehrlander/web-tools:docs/fab.md'));
    assert.ok(!idx.listed.has('mehrlander/web-tools:docs/stale.md'), 'the hub is listed by docs/docs.csv, as the Docs view lists it');
    const plan = (repo, path, branch = 'main') => d._planOf({ key: 'k', repo, branch, path });
    const held = await plan('mehrlander/web-tools', 'docs/fab.md', 'docs/docs');
    assert.equal(held.open, 'docs');
    assert.equal(held.item, '8263d4f0-fab-new-page-search', 'a held document opens at its release');
    assert.match(held.where, /Activity's Props/);
    const listed = await plan('mehrlander/web-tools', 'docs/APP.md');
    assert.equal(listed.item, 'doc:mehrlander/web-tools:docs/APP.md', 'a closed release or another kind does not hold it');
    assert.equal(listed.where, 'the Docs view, read only');
    assert.equal((await plan('mehrlander/budget-drs', 'docs/plan.md')).item, 'doc:mehrlander/budget-drs:docs/plan.md', 'another repo by the document index');
    const branch = await plan('mehrlander/web-tools', 'docs/APP.md', 'claude/x');
    assert.equal(branch.open, 'file', 'an unheld document on an open branch shows the branch\'s change, in the file view');
    assert.equal(branch.where, "the app's file view at claude/x, as preview", 'the file view names the kind\'s resting view (FLOOR_HOMES)');
    assert.equal((await plan('mehrlander/web-tools', 'notes/scratch.md')).open, 'file', 'a document the list lacks falls to the file view');
    assert.equal((await plan('mehrlander/web-tools', 'data/b.csv')).open, 'file', 'a data file is not a document');
    // The New list's shared document routing still opens the held reader,
    // or the main document, above the retained panel.
    d.openFloor('new'); await tick(3);
    await d.openRecentRow({ key: 'held', repo: 'mehrlander/web-tools', branch: 'docs/docs', path: 'docs/fab.md' }, held);
    assert.match(pushed.at(-1), /\?view=props&item=8263d4f0-fab-new-page-search$/);
    assert.equal(restored, 1);
    assert.equal(d.bottom, 'new', 'the panel stays up on New');
    await d.openRecentRow({ key: 'listed', repo: 'mehrlander/web-tools', branch: 'main', path: 'docs/APP.md' }, listed);
    assert.match(pushed.at(-1), /\?view=docs&item=doc:mehrlander\/web-tools:docs\/APP\.md$/, 'a listed main document stays read only');
    const unlisted = { key: 'unlisted', repo: 'mehrlander/web-tools-private', branch: 'main', path: 'notes/x.md' };
    await d.openRecentRow(unlisted, await d._planOf(unlisted));
    assert.match(pushed.at(-1), /\?repo=mehrlander\/web-tools-private&ref=main&file=notes\/x\.md$/, 'an unlisted document still uses the file view');
    // New lists no documents: a merged PR's documents make no targets.
    const targets = d._mergedTargets('mehrlander/web-tools', ['docs/APP.md', 'notes/scratch.md', 'pages/branch.html'], { routes: [] }, window.RecentRenders);
    assert.deepEqual([...targets.map(t => t.kind + ':' + t.path)], ['page:pages/branch.html']);
  } finally { host.remove(); delete window.__app; delete window.DocReleases; window.history.pushState = push; }
});
