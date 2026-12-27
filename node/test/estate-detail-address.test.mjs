// alpineComponents/estate.js — the branch takeover's own address.
//
// Being inside the swiper is a state, and until 2026-08-07 it was the only
// state in this view with no address: the list had `?view=branches`, the branch
// had its standalone page, and the reader in between could be reached only by
// tapping. It now stamps `&detail=owner/repo@branch`, follows a swipe, and
// clears on close, which is what makes Back leave the takeover rather than the
// whole view.
//
// The one case worth pinning beyond the round trip is a link to a branch the
// current list does not hold (a filter hides it, or it landed since the link
// was minted). That link still has to open something, because a link that
// silently resolves to nothing is worse than one with nowhere to swipe.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, deckGeometry, until } from './bootstrap.mjs';
import { ESTATE_FILES, openEstateParts } from './estate-source.mjs';
import { fakeGH } from './fake-gh.mjs';

const SESS = 'https://claude.ai/code/session_01FEAT';

const { window, problems } = makeWindow({
  html: '<!doctype html><html><body><div id="es" x-data="estate()"></div></body></html>',
});
window.GH = fakeGH().GH;
deckGeometry(window);   // the takeover is a swipe-deck; give jsdom a track to scroll
// mountDeck pulls the branch view's kit chain through gh.load on first use.
// The kits themselves are loaded below by startAlpine, so the loader only has
// to exist and resolve; without it the whole mount is caught and abandoned.
window.gh = { load: async () => {} };
window.TOKEN = '';

// What the shell offers the estate: a sink for the spec. The real one stamps
// the URL; here it records, which is the contract the component depends on.
const stamped = [];
window.__app = {
  REGISTRY_REPO: 'me/private',
  hasToken: () => false,
  setDetail: (spec) => stamped.push(spec),
};

// branch-status.js first: the takeover's header reads lifespanTitle from it,
// unguarded, the way the shell's own load chain guarantees it.
// vanilla-bundle for window.esc, which a branch row's repository mark escapes
// through (kits/repo-mark.js); gh-boot loads it first on every page.
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js',
  'lib/kits/branch-status.js',
  // The takeover is a swipe-deck now, so the kit has to be present or
  // mountDeck falls back to gh.load, which is not wired in a unit harness.
  'lib/kits/swipe-deck.js',
  'lib/kits/repo-config-cache.js', 'lib/kits/repo-activity-cache.js', 'lib/kits/closing-state.js', 'lib/kits/repo-sessions-cache.js',
  ...ESTATE_FILES,
  'lib/alpineComponents/repos-view.js', 'lib/alpineComponents/repo-folders.js',
]);
// A slide mounts the real branch view, which is a network-reading component
// covered in its own suites. Here the deck's bookkeeping is the subject, so a
// slide is a name on a div.
Alpine.data('branchBrief', (opts) => ({ opts, init(){ this.$el.textContent = opts.branch; } }));
const data = Alpine.$data(window.document.getElementById('es'));
await openEstateParts(data);

// The list comes from the activity cache, not from a stub over the getter:
// `openRows` is a derived chain (openBranches over `activity`), and overriding
// it on the Alpine proxy silently does not take, which is how the first cut of
// this file asserted against a list of one and read it as a stepping bug.
// A FACTORY, not a literal assigned once: a later test calls loadActivity()
// against a registry that throws, which empties `activity`, and every test
// after it then opened a list of one and read the emptiness as a feature that
// had not taken.
const makeActivity = () => ({
  'me/tools': {
    defaultBranch: 'main',
    // A PR per branch: the default scope is what is IN FLIGHT, and a bare
    // scanned branch does not qualify (inScope), so a fixture without these
    // yields an empty list and every assertion below reads as a stepping bug.
    openPRs: ['a', 'b', 'c'].map((n, i) => ({
      number: 300 + i, head: 'claude/feat-' + n, draft: true, title: 'work on ' + n,
      updatedAt: '2026-08-06T00:00:00Z', aheadBy: 2, behindBy: 0,
      firstDate: '2026-08-04T00:00:00Z', sessions: [SESS], sessionsExact: true,
    })),
    scan: { branches: ['a', 'b', 'c'].map(n => ({
      name: 'claude/feat-' + n, sha: n, group: 'active',
      date: '2026-08-06T00:00:00Z', firstDate: '2026-08-04T00:00:00Z',
      subject: 'work on ' + n, aheadBy: 2, behindBy: 0,
    })) },
  },
});
data.activity = makeActivity();
const ROWS = await until(() => data.openRows.length === 3 && [...data.openRows], 'three rows');


test('opening stamps the branch, stepping follows it, closing clears it', async () => {
  stamped.length = 0;
  data.openBranchDetail(ROWS[1]);
  await until(() => data.decks.branches, 'the deck');
  assert.equal(stamped.at(-1), 'me/tools@claude/feat-b');

  // The deck owns the position now; the shell follows it. Driving the deck is
  // therefore the honest way to step, and what the swipe ends up calling.
  // The deck owns the position and the shell follows it; onDeckSlide is that
  // following, and it is what the deck's own listener calls. The scroll that
  // triggers it is the browser's, and is proven in node/render/scenarios.
  data.onDeckSlide('branches', 2);
  assert.equal(stamped.at(-1), 'me/tools@claude/feat-c', 'the address follows the swipe');

  data.closeItem('branches');
  await until(() => stamped.at(-1) !== 'me/tools@claude/feat-c', 'the close stamps');
  assert.equal(stamped.at(-1), '', 'and empties on close, so Back leaves the takeover');
});

test('a link into the swiper opens it, and lands on the branch it names', () => {
  data.closeItem('branches');
  data._fromUrl.branches = false;
  window.history.replaceState(null, '', '/?view=branches&detail=me/tools@claude/feat-c');

  data.openItemFromUrl('branches');
  assert.equal(data.items.branches.rows.length, 3, 'the whole list is the sequence');
  assert.equal(data.items.branches.i, 2);
  assert.equal(data.itemRow('branches').name, 'claude/feat-c');
});

test('a branch the list no longer holds still opens, as a list of one', () => {
  data.closeItem('branches');
  data._fromUrl.branches = false;
  window.history.replaceState(null, '', '/?view=branches&detail=me/tools@claude/long-merged');

  data.openItemFromUrl('branches');
  assert.equal(data.items.branches.rows.length, 1, 'nowhere to swipe, but somewhere to land');
  assert.equal(data.itemRow('branches').name, 'claude/long-merged');
});

// ── a link is not a claim about the current filter ──────────────────────────
// The row lookup used to run over `openRows`, the list as the reader has it
// filtered. The app's default scope is Recent inside a ONE-DAY window, so an
// open PR from last month misses it and the takeover fell back to a bare
// {repo, name}: no default branch, so the slide's compare asked for
// `compare/...branch` and 404'd, and no sessions, so the Claude mark had
// nothing to render though the cached PR row was holding one. Measured on
// web-tools #293, whose session link was in the cache the whole time.

// The keyed globals the mounted slides are holding. The deck hands a slide
// its options through one of these rather than through the x-data
// expression, so this is where a test reads what a slide was given.
const slideKeys = () => [...window.document.querySelectorAll('[x-data]')]
  .map(el => /^branchBrief\(window\.(\w+)\)$/.exec(el.getAttribute('x-data') || ''))
  .filter(Boolean).map(m => m[1]);

// The options of a slide mounted since `before`. Waiting on the MOUNT rather
// than on a count of turns is the honest wait: mountDeck awaits a six-link
// kit chain before it renders anything, and a fixed count that suffices on an
// idle machine does not under a parallel suite run, which this file produced
// once before the poll went in. Keying on a NEW slide also refuses a stale
// element left by an earlier test, which a "newest mount" read would take.
const freshSlide = (before) => until(() => window[slideKeys().find(x => !before.includes(x))], 'a slide mounted since');

test('a link opens a branch the window hides, and it arrives carrying its row', async () => {
  data.closeItem('branches');
  data._fromUrl.branches = false;
  window.__app.branchWindow = 1;                // the shell's own default
  try {
    assert.equal(data.openRows.length, 0, 'the fixture really is outside the window');
    const before = slideKeys();
    window.history.replaceState(null, '', '/?view=branches&detail=me/tools@claude/feat-b');
    data.openItemFromUrl('branches');
    assert.equal(data.itemRow('branches').name, 'claude/feat-b');
    assert.equal(data.itemRow('branches').def, 'main', 'the cached row, not a name pulled out of the address');
    assert.deepEqual(data.itemRow('branches').sessions, [SESS], 'so the session comes with it');
    const opts = await freshSlide(before);
      assert.equal(opts.base, 'main', 'and the slide has something to compare against');
    assert.deepEqual(opts.facts.sessions, [SESS]);
    assert.equal(opts.facts.sessionsExact, true,
      'the crawl read them off its own compare, so the slide is told they are exact');
  } finally { window.__app.branchWindow = 0; }
});

test('a branch no row exists for still gets a base', async () => {
  // The other half: nothing in the cache carries this branch, so the bare
  // fallback is right. It still may not be handed an empty base.
  data.closeItem('branches');
  data._fromUrl.branches = false;
  const before = slideKeys();
  window.history.replaceState(null, '', '/?view=branches&detail=me/tools@claude/never-crawled');
  data.openItemFromUrl('branches');
  assert.equal(data.itemRow('branches').name, 'claude/never-crawled');
  const opts = await freshSlide(before);
  assert.equal(opts.base, 'main', "the repo's default branch, off the same cache");
});

test('the address survives a slashed branch name and refuses a malformed one', () => {
  data.closeItem('branches');
  data._fromUrl.branches = false;
  window.history.replaceState(null, '', '/?view=branches&detail=not-a-spec');
  data.openItemFromUrl('branches');
  assert.equal(data.items.branches, null, 'a spec with no repo@branch opens nothing');

  data._fromUrl.branches = false;
  window.history.replaceState(null, '', '/?view=branches&detail=me/tools@claude/a/b/c');
  data.openItemFromUrl('branches');
  assert.equal(data.itemRow('branches').name, 'claude/a/b/c', 'slashes belong to the branch, not the split');
});

test('the copyable link names the view and the branch', () => {
  data.closeItem('branches');
  data.openBranchDetail(ROWS[0]);
  const url = data.itemLink('branches');
  assert.match(url, /view=branches/);
  assert.match(url, /[?&]item=me%2Ftools%40claude%2Ffeat-a/);
  assert.doesNotMatch(url, /[?&]detail=/);
  // And it opens what it was copied from.
  data.closeItem('branches');
  data._fromUrl.branches = false;
  const { pathname, search } = new URL(url);
  window.history.replaceState(null, '', pathname + search);
  data.openItemFromUrl('branches');
  assert.equal(data.itemRow('branches')?.name, 'claude/feat-a');
});

test('a deep link opens even when the branch list could not be read at all', async () => {
  // The registry is unreachable here (the fake has no file), which is the state
  // a viewer hits on a rate limit or a bad token. The link still has to land.
  data.closeItem('branches');
  data._fromUrl.branches = false;
  window.history.replaceState(null, '', '/?view=branches&detail=me/tools@claude/feat-b');
  await data.readCache('activity');
  await until(() => data.items.branches, 'the takeover');
  assert.equal(data.itemRow('branches').name, 'claude/feat-b');
});

// ── &pane= and &file=, the two keys a branch link points at files with ──────
// Added 2026-08-26, when a reply stopped enumerating its files in chat and
// started pointing here instead (its session detail caption only counts
// them). Both ride `_openFiles`, the seam the verdict chip has used since it
// shipped, so what these pin is the PARSING and the handing-off: what the
// slide is given. What the slide then DOES with a file is
// branch-brief-address.test.mjs, and that it really mounts a deck is
// node/render/scenarios/branch-address.mjs, since a deck is a browser gesture.

// Two traps in reading a slide's options back, and both produce the same wrong
// answer: options with nothing on them. The deck mounts the active slide AND
// its neighbours, so the branch has to be the key rather than document order.
// And a closed deck's slides are still in the document, so the query is scoped
// to the deck that is OPEN; without that, a lookup by branch finds the same
// branch's slide from a previous test and reads it as a feature that did not
// take.
const allOpts = () => [...(data.decks.branches?.deck.track
  .querySelectorAll('[x-data^="branchBrief"]') || [])].map(el => Alpine.$data(el).opts);
const slideOpts = (branch = data.itemRow('branches')?.name) =>
  allOpts().find(o => o.branch === branch) || {};

// Torn down with drop(), not closeDetail(). Close leaves through HISTORY and
// lands a tick later, so a case that closes and immediately opens the next one
// lets the old deck's popstate arrive on top of the new deck and take it down
// with it; the symptom is every other case seeing a slide with nothing on it.
// drop() is the app's own move for exactly this (openBranchDetail drops an open
// takeover rather than closing it) and touches no history at all.
const openAddress = async (qs) => {
  if (data.decks.branches) { const d = data.decks.branches; data.decks.branches = null; d.drop(); }
  data.items.branches = null;
  data.activity = makeActivity();      // see makeActivity: an earlier test empties it
  data._fromUrl.branches = false;
  data._openFiles = null;
  window.history.replaceState(null, '', qs);
  data.openItemFromUrl('branches');
  // Slides are built by the deck's own rAF, which jsdom runs at most once per
  // document, so only the first deck of the file mounted anything and every
  // later case read an empty track as a feature that had not taken. Driving
  // build() is the same honesty as driving onDeckSlide above: the gesture is
  // the browser's and is proven in node/render/scenarios/branch-address.mjs;
  // what belongs here is what the shell hands a slide once one exists. Both
  // waits are for the thing itself, the deck and then the named slide, since
  // a count of ticks that held on this file alone failed under `npm test`
  // (snag tick-count-guesses-a-chain).
  const d = await until(() => data.decks.branches?.deck, 'the takeover\'s deck'), i = data.items.branches?.i ?? 0;
  d.build(i - 1); d.build(i); d.build(i + 1);
  await until(() => slideOpts(), 'the slide for the branch the address names');
};

test('&pane=files hands the slide the pane, so a link lands on the files', async () => {
  await openAddress('/?view=branches&detail=me/tools@claude/feat-b&pane=files');
  assert.equal(data.itemRow('branches').name, 'claude/feat-b');
  assert.equal(slideOpts().pane, 'files');
  assert.equal(slideOpts().file, undefined, 'a pane link names no file');
});

test('&file= hands the slide the path, and lands the list under it on Files', async () => {
  await openAddress('/?view=branches&detail=me/tools@claude/feat-b&file=lib/kits/file-deck.js');
  assert.equal(slideOpts().file, 'lib/kits/file-deck.js');
  // Not decoration: backing out of the deck should leave the reader on the list
  // holding that file, never on a guide they did not ask for.
  assert.equal(slideOpts().pane, 'files');
});

test('&pane=guide is honoured, since a file address is not the only reason to link', async () => {
  await openAddress('/?view=branches&detail=me/tools@claude/feat-b&pane=guide');
  assert.equal(slideOpts().pane, 'guide');
});

test('&pane= and &file= together keep both, for files and for guide', async () => {
  await openAddress('/?view=branches&detail=me/tools@claude/feat-b&pane=files&file=lib/kits/file-deck.js');
  assert.equal(slideOpts().pane, 'files');
  assert.equal(slideOpts().file, 'lib/kits/file-deck.js');
  await openAddress('/?view=branches&detail=me/tools@claude/feat-b&pane=guide&file=pages/branch.html');
  assert.equal(slideOpts().pane, 'guide');
  assert.equal(slideOpts().file, 'pages/branch.html');
});

test('a junk pane is ignored rather than passed through', async () => {
  await openAddress('/?view=branches&detail=me/tools@claude/feat-b&pane=nonsense');
  assert.equal(slideOpts().pane, undefined, 'the component picks its own default');
});

test('only the slide the address named gets the pane', async () => {
  await openAddress('/?view=branches&detail=me/tools@claude/feat-b&pane=files');
  const others = allOpts().filter(o => o.branch !== 'claude/feat-b');
  assert.ok(others.length && others.every(o => !o.pane),
    'a neighbour opens on its own default, not on the pane a link named for one branch');
});

test('the copied link carries the pane the slide reported, and never the file', async () => {
  await openAddress('/?view=branches&detail=me/tools@claude/feat-b&file=lib/kits/file-deck.js');
  // The stub slide reports nothing, so the link carries no pane until one does.
  assert.doesNotMatch(data.itemLink('branches'), /pane=/);
  data.onSlideMeta('branches', data.items.branches.i, { repo: 'me/tools', branch: 'claude/feat-b', pane: 'files' });
  assert.match(data.itemLink('branches'), /pane=files/);
  assert.doesNotMatch(data.itemLink('branches'), /file=/,
    'the deck is a level below the address this button names');
});

test('a step drops the pane rather than carrying it to the next branch', async () => {
  await openAddress('/?view=branches&detail=me/tools@claude/feat-b&pane=files');
  data.onSlideMeta('branches', data.items.branches.i, { repo: 'me/tools', branch: 'claude/feat-b', pane: 'files' });
  assert.match(data.itemLink('branches'), /pane=files/);
  data.onDeckSlide('branches', 2);
  assert.doesNotMatch(data.itemLink('branches'), /pane=/,
    'the next branch reports its own; a carried pane would claim one it never chose');
});

test('mounting is quiet', () => {
  assert.deepEqual(problems, []);
});

test('an open compaction is not taken for a session, on a reload or a shared link', async () => {
  const opened = [], real = data.openItem;
  data.openItem = (kind, row) => opened.push(row.id);
  try {
    data._fromUrl.sessions = false;
    window.history.replaceState(null, '', '/?view=sessions&tab=compactions&item=2026-12-01-abcd1234-20261201T000000Z');
    data.openItemFromUrl('sessions');
    assert.deepEqual(opened, []);
    window.history.replaceState(null, '', '/?view=sessions&tab=compactions&item=x&session=aaaa1111');
    data.openItemFromUrl('sessions');
    assert.deepEqual(opened, ['aaaa1111'], 'a session open over that tab keeps its own key');
  } finally { data.openItem = real; }
});

test('an address that keeps one session\'s calls or props opens no session over them', () => {
  const opened = [], real = data.openItem;
  data.openItem = (kind, row) => opened.push(row.id);
  try {
    for (const view of ['props', 'calls', 'docs']) {
      data._fromUrl.sessions = false;
      window.history.replaceState(null, '', '/?view=' + view + '&session=aaaa1111');
      data.openItemFromUrl('sessions');
    }
    assert.deepEqual(opened, []);
  } finally { data.openItem = real; }
});

test('a copied link holds what it opens, and nothing of the view it was copied from', () => {
  const here = '/?view=sessions&tab=table&grain=edge&item=aaaa1111&itemtab=turns&at=3&aq=deck&use=claude/x', q = (url) => Object.fromEntries(new URL(url).searchParams);
  window.history.replaceState(null, '', here);
  data.items.branches = { rows: [{ repo: 'me/tools', name: 'claude/feat-a' }], i: 0, pane: 'files' };
  assert.deepEqual(q(data.itemLink('branches')), { view: 'branches', item: 'me/tools@claude/feat-a', pane: 'files', use: 'claude/x' });
  data.items.branches = null;
  window.__app.sessionListSpec = 'aaaa1111,bbbb2222';
  assert.deepEqual(q(data.sessionListLink()), { view: 'sessions', list: 'aaaa1111,bbbb2222', use: 'claude/x' }, 'the list, not the session open beside it');
  delete window.__app.sessionListSpec;
});

test('a copied session link reopens the turn it was read at, and only from the turns', () => {
  window.history.replaceState(null, '', '/?view=sessions');
  const params = (place) => {
    data.items.sessions = { rows: [{ id: 'aaaa1111' }], i: 0, find: '', finds: {}, places: { aaaa1111: place } };
    return Object.fromEntries(new URL(data.itemLink('sessions')).searchParams);
  };
  assert.deepEqual(params({ tab: 'turns', at: '7' }), { view: 'sessions', item: 'aaaa1111', itemtab: 'turns', at: '7' });
  assert.deepEqual(params({ tab: 'files', at: '7' }), { view: 'sessions', item: 'aaaa1111', itemtab: 'files' });
  data.items.sessions = null;
});
