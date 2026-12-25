// alpineComponents/branch-brief.js — the Look row above the tabs: which of the
// app's own views this branch changes, each one addressed AT the branch.
//
// The join is not this file's and is not re-decided here: kits/route-activity.js
// owns it, node/test/app-routes.test.mjs holds it, and the estate's Open list
// has painted its answer on branch rows since the Routes pane shipped. What is
// held here is what the branch page adds to it: the ref on the link, the pages
// that render themselves, the deferral stated rather than hidden, and the one
// caveat (?use= fetches the pre-build) that turns a working link into a lying
// one. No network, no pixels; mirrors branch-brief-groups' harness.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, startAlpine, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const HUB = 'mehrlander/web-tools';
const TIP = '0123456789abcdef0123456789abcdef01234567';

// stage.js is declared by one route, so it is narrow: a branch touching it is
// ON Stage. repo-activity-cache.js is declared by three (WIDE in kits/route-activity.js),
// so it is wide: a branch touching only that is NEAR them. Both cases in one
// changeset, plus a page that renders itself and a lib change with no rebuilt
// bundle. app-routes.test.mjs holds the real manifest.
const ROUTES = `key,address,label,stop,group,what,files,note,tabs,reads,lands
stage,?view=stage,Stage,Stage,estate,.,lib/alpineComponents/stage.js,,,,
branches,?view=branches,Branches,Activity,estate,.,lib/kits/repo-activity-cache.js,,,,
writes,?view=writes,Writes,Activity,estate,.,lib/kits/repo-activity-cache.js,,,,
lists,?view=lists,Lists,Lists,estate,.,lib/kits/repo-activity-cache.js,,,,
`;
const compare = {
  status: 'ahead', ahead_by: 1, behind_by: 0,
  commits: [{ sha: TIP, commit: { author: { date: '2026-08-22T00:00:00Z' }, message: 'work' } }],
  total_commits: 1,
  files: [
    { filename: 'lib/alpineComponents/stage.js', status: 'modified', additions: 9, deletions: 2, patch: '@@' },
    { filename: 'lib/kits/repo-activity-cache.js', status: 'modified', additions: 3, deletions: 1, patch: '@@' },
    { filename: 'pages/branch.html', status: 'modified', additions: 4, deletions: 0, patch: '@@' },
    { filename: 'pages/gone.html', status: 'removed', additions: 0, deletions: 40, patch: '@@' },
  ],
};

// One branch in this harness rebuilt the pre-build, which is what lets the
// stale-bundle warning be tested in both directions off one fixture. Only the
// deferred branch has a PR, and that is what stages the deferral: a branch with
// no pull request lands on Files, which asks for the compare on arrival, so the
// wait this row has to survive only exists behind a guide. An empty body keeps
// the markdown renderer out of jsdom.
const gh = fakeGH({
  files: {
    'docs/app-routes.csv': ROUTES,
    'docs/vocabularies.csv': 'registry,property,value,label,gloss,icon\napp-routes,group,estate,Estate,.,\n',
  },
  answers: {
    'compare/**': (r) => !/rebuilt/.test(r.path) ? compare : { ...compare, files: [...compare.files,
      { filename: 'dist/app.js', status: 'modified', additions: 200, deletions: 180, patch: '@@ -1 +1 @@' }] },
    commits: [],
    pulls: (r) => /claude\/y/.test(r.query.head) ? [{ number: 9, title: 'deferred', draft: true, state: 'open', body: '' }] : [],
  },
});
const { window } = makeWindow();
window.GH = gh.GH;
window.TOKEN = 'tkn';
await startAlpine(window, ['lib/kits/csv.js', 'lib/kits/branch-status.js', 'lib/kits/branch-brief.js',
  'lib/kits/content-registry.js', 'lib/kits/route-activity.js', 'lib/kits/guide-render.js', 'lib/kits/swipe-deck.js',
  'lib/alpine-bundle.js', 'lib/alpineComponents/file-review.js', 'lib/alpineComponents/branch-brief.js'], { plugins: ['collapse'] });

// The branch page for `branch`, once it has read what it opens with.
const page = async (branch, opts = {}) => {
  const m = await mount(window, 'branchBrief', { props: { repo: HUB, branch, base: 'main', ...opts } });
  await until(() => m.data.brief && !m.data.loading, 'the brief');
  return m;
};
const LENT = { facts: { ahead: 2, behind: 0 }, sha: TIP };

const { data, el: lookEl } = await page('claude/x');
await until(() => data.routeManifest, 'the routes');
const j = (x) => JSON.parse(JSON.stringify(x));

test('the manifest is read at the BRANCH ref, so a branch that adds a route shows it', () => {
  assert.deepEqual(j(data.routeManifest.routes.map(r => r.key)), ['stage', 'branches', 'writes', 'lists']);
  assert.deepEqual(gh.reads.filter(r => r.endsWith(':docs/app-routes.csv')), [HUB + '@claude/x:docs/app-routes.csv']);
});

test('a narrow file puts the branch ON its route; a wide one only NEAR', () => {
  const chips = j(data.routeChips);
  assert.deepEqual(chips.on.map(c => c.key), ['stage']);
  // repo-activity-cache.js carries three routes, so it dates none of them and opens none.
  assert.equal(chips.nearCount, 3, 'the wide file brushes every route it is declared by');
  assert.equal(chips.nearTitle.includes('Stage'), false, 'a route is on one side only');
  assert.ok(chips.nearTitle.includes('lib/kits/repo-activity-cache.js'),
            'the count names the file that caused it');
});

// The near set is a count rather than chips, and the reason is a measurement:
// rendered as labels, one wide file put two lines of ghosted routes above the
// one line that answers the question, at 430px. It is also not a link, since
// every route in it is one the rule says the branch cannot be claimed to
// change.
test('the shared routes collapse to one slot that opens nothing', () => {
  const chips = j(data.routeChips);
  assert.equal('near' in chips, false, 'no per-route rows for the shared set');
  assert.ok(chips.nearTitle.includes('cannot be said to change'));
  const slots = [...lookEl.querySelectorAll('*')].filter(e => !e.children.length && e.textContent === '+3 shared');
  assert.equal(slots.length, 1);
  assert.equal(slots[0].style.display, '');
  assert.equal(slots[0].closest('a, button'), null);
});

// The whole point. The Open list's chips walk the page you are already on to
// that view, which is main; here the chip is an address and the address names
// the branch's tip.
test('the chip opens the app running THIS branch, as a toss at its tip', () => {
  const stage = data.routeChips.on[0];
  assert.equal(stage.url, 'https://mehrlander.github.io/web-tools/pages/toss-render.html?top#gh=mehrlander/web-tools@' + TIP + ':app/index.html?view=stage');
});

test('the tip is a SHA where one is known, never a branch name to encode', () => {
  assert.equal(data.tipRef, TIP);
  assert.ok(data.routeChips.on.every(c => c.url.includes('@' + TIP + ':app/index.html')));
});

test('a chip says which files it stands on, and which are shared', () => {
  const stage = data.routeChips.on[0];
  assert.ok(stage.title.includes('lib/alpineComponents/stage.js'));
  assert.ok(data.routeChips.nearTitle.includes('several routes share'),
            'the shared count says why it is not offered as a link');
});

test('a changed page gets its own render link, and a deleted one gets none', () => {
  const pages = j(data.pageChips);
  assert.deepEqual(pages.map(p => p.label), ['branch.html']);
  assert.ok(pages[0].url.includes('#gh=' + HUB + '@' + TIP + ':pages/branch.html'),
            'routed through the same table every other render link uses');
});

// ?use= fetches dist/web-tools.js, so this is the difference between a link
// that shows the branch and one that resolves, renders, and shows main.
test('a lib change with no rebuilt bundle is called out on the row', () => {
  assert.equal(data.bundleStale, true);
});

// The other half of that, and the half worth pinning: the warning has to GO
// when the branch did rebuild, or it is noise on every honest branch and a
// reader learns to look past it on the one branch where it is true.
test('a branch that rebuilt the pre-build carries no warning', async () => {
  const { el, data: d, done } = await page('claude/rebuilt');
  assert.ok(d.brief.files.some(f => f.path === 'dist/app.js'), 'the fixture rebuilt');
  assert.ok(d.brief.files.some(f => f.path.startsWith('lib/')), 'and it changed lib');
  assert.equal(d.bundleStale, false);
  assert.deepEqual(j(d.routeChips).on.map(c => c.key), ['stage'], 'the chips are unaffected');
});

test('the row has something to occupy its line with', () => {
  assert.equal(data.hasLook, true);
});

// Three ways to have no chips, and they are different facts. The deferral is
// the one that must not read as "this branch changes no view": in the app the
// compare waits for a tap, so the row asks for it rather than rendering empty.
test('a deferred compare keeps the row, as the ask for the read it needs', async () => {
  const { el, data: d, done } = await page('claude/y', { ...LENT });
  assert.equal(d.brief.pending, true,
    'a lent ahead count defers the compare, and the guide is enough to open on');
  assert.equal(d.routeChips, null, 'nothing is claimed before the diff is read');
  assert.equal(d.hasLook, true, 'and the row still holds its place');
  await d.ensureCompare();
  await until(() => d.routeChips, 'the chips');
  assert.deepEqual(j(d.routeChips).on.map(c => c.key), ['stage'], 'the tap fills it in');
});

test('a repo that declares no routes is answered without a request', async () => {
  const { el, data: d, done } = await page('claude/z', { repo: 'me/other' });
  assert.equal(d.routeManifest, null);
  assert.equal(d.routeChips, null);
  assert.deepEqual(gh.reads.filter((r) => r.startsWith('me/other') && r.includes('app-routes')), [], 'routes are one page in one repo; nobody else is asked for the CSV');
});

test('lent pages populate pageChips while brief is pending', async () => {
  const { el, data: d, done } = await page('claude/y', { ...LENT, pages: ['pages/branch.html'] });
  assert.equal(d.brief.pending, true);
  assert.equal(d.pageChips.length, 1, 'lent pages populate pageChips immediately');
  assert.equal(d.pageChips[0].path, 'pages/branch.html');
});

// The arrows are swipeDeck.keys's, registered on the files section. jsdom has
// no pointer and lays nothing out, so the section is given a size and armed by
// focus, the other half of the kit's condition (swipe-deck-keys.test.mjs).
const armed = (el) => {
  const sec = el.querySelector('[data-swipe-section]');
  sec.getBoundingClientRect = () => ({ left: 0, right: 800, top: 0, bottom: 400, width: 800, height: 400 });
  return sec;
};
test('desktop arrow keys step through the swiper while focus is in it', async () => {
  const { el, data: d, done } = await page('feat/arrows', { ...LENT });
  d.brief = {
    ...d.brief,
    files: [
      { path: 'docs/a.md', status: 'modified' },
      { path: 'docs/b.md', status: 'modified' },
      { path: 'src/c.js', status: 'modified' },
    ],
  };
  await until(() => !el.querySelector('[data-swipe-section]').style.display, 'the swiper');
  assert.equal(d.swipeFiles.length, 3, 'two documents and one code file');
  assert.equal(d.at, 0, 'starts at the first file');
  const key = (k) => {
    const e = new window.KeyboardEvent('keydown', { key: k, cancelable: true, bubbles: true });
    (window.document.activeElement || window.document.body).dispatchEvent(e);
    return e;
  };

  const sec = armed(el);
  sec.tabIndex = -1;
  sec.focus();
  const right = key('ArrowRight');
  assert.equal(d.at, 1, 'ArrowRight steps to the next file');
  assert.equal(right.defaultPrevented, true, 'and prevents default');
  key('ArrowRight');
  assert.equal(d.at, 2, 'and crosses from the documents into the code');
  key('ArrowRight');
  assert.equal(d.at, 2, 'and stops at the last file');
  const left = key('ArrowLeft');
  assert.equal(d.at, 1, 'ArrowLeft steps back');
  assert.equal(left.defaultPrevented, true, 'and prevents default');
  done();
});

test('arrow keys leave the page alone when neither the pointer nor focus is in the swiper', async () => {
  const { el, data: d, done } = await page('feat/arrows-top');
  d.brief = {
    ...d.brief,
    prs: [{ number: 10, title: 'PR 10', body: 'Guide content', state: 'open' }],
    files: [{ path: 'src/app.js', status: 'modified' }, { path: 'src/b.js', status: 'modified' }],
  };
  await tick();
  armed(el);
  window.document.body.focus();
  const e = new window.KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true, bubbles: true });
  window.document.body.dispatchEvent(e);
  assert.equal(d.at, 0, 'the swiper does not move');
  assert.equal(e.defaultPrevented, false, 'and the key is not taken, so the guide can scroll');
  done();
});

