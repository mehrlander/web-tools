// alpineComponents/session-brief.js — one captured session as a page.
//
// The view was inside pages/session.html until 2026-08-27, where its only
// possible host was that page. Lifting it into a component gave it a second
// host, the app's Sessions pane, which mounts one per slide so a session can
// be swiped through the way a branch already is. That is the whole reason this
// file exists, and the two things worth pinning follow from it:
//
//   The HEAD renders before the record does. A slide is handed the sessions
//   cache's row as `facts`, so its title, its strip and its closing reply are
//   right in the first frame and only the outline waits on the JSON. A view
//   that blanked until the fetch landed would flash on every swipe.
//
//   The RECORD is read once per session, not once per visit. The deck reuses
//   one mount per slide, so stepping back to a slide must not refetch, and the
//   memo lives at module scope for exactly that reason.
//
// Driven over a fake GitHub; no network, no pixels.

import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadKit, makeWindow, mount, tick, repoRoot, runLib, startAlpine, until } from './bootstrap.mjs';
import { blobSha, fakeGH } from './fake-gh.mjs';

process.env.TZ = 'UTC';   // the strip and the time panel say days

const STORE = 'me/private';
const PATH = 'sessions/2026/08/2026-08-05-b8fae678.json';
const TOPICS_PATH = 'sessions/topics/2026/08/2026-08-05-b8fae678.json';

const record = {
  schema: 4, short: 'b8fae678', day: '2026-08-05',
  started: '2026-08-05T13:00:00Z', ended: '2026-08-05T16:00:00Z',
  agent_session: 'https://claude.ai/code/session_01SX',
  repos: [{ name: 'web-tools', branch: 'claude/a-1' }],
  opening_ask: 'do the thing', exchanges: 2, calls_total: 40, failures: 1,
  files_total: 2, tokens: { output: 337631 },
  prompts: [{ at: '2026-08-05T13:00:00Z', text: 'do the thing' }],
  replies: [{ at: '2026-08-05T13:30:00Z', text: 'partway through' },
            { at: '2026-08-05T15:59:00Z', text: 'and here is what came of it' }],
  calls: [],
};

// What the Sessions pane lends a slide: the cache's own row, which holds every
// number on the strip.
const facts = {
  id: 'b8fae678', day: '2026-08-05', title: 'a named session',
  started: record.started, ended: record.ended, repos: record.repos,
  ask: 'do the thing', reply: 'a closing reply the cache carried', replyCut: '',
  exchanges: 2, calls: 40, failures: 1, filesTotal: 2, schema: 4,
  tokens: { output: 337631 }, agent: record.agent_session,
};

// The record is in every store here, so a case that must read it for itself
// names a store of its own: the component keeps what it read.
const gh = fakeGH({ files: { [PATH]: (r) => ({ ...record, readFrom: r.repo }) } });
const readsOf = (repo) => gh.reads.filter(r => r.startsWith(repo + '@')).map(r => r.slice(repo.length + 1));
// What a store was asked for that is a record: the file, or the list of all.
const recordReads = (repo) => gh.requests.filter(r => r.repo === repo && (r.path === 'contents/' + PATH || r.path.startsWith('git/trees/'))).map(r => r.path);
const plain = (x) => JSON.parse(JSON.stringify(x));   // the view's objects are the jsdom realm's

const { window, problems } = makeWindow();
window.GH = gh.GH;
window.TOKEN = 'tkn';
// Where a record is, which gh.load would fetch and this file's stub does not.
new window.Function('window', readFileSync(path.join(repoRoot, 'lib/kits/session-record.js'), 'utf8'))(window);
// The loader, as a log.
const loads = [];
window.gh = { load: async (k) => { loads.push(k); } };
// The kit chain the component reads. Stubbed rather than loaded: what the deck
// DOES with a record is session-render.js's own test, and the outline is
// session-export.js's.

const opened = [];
window.sessionRender = {
  describe: (r) => ({ title: 'described ' + r.short, subtitle: '' }),
  turns: (r) => (r.replies || []),
  groups: (t) => t.map(x => [x]),
  open: async (r, o) => { opened.push({ short: r.short, ...o }); return { close(){} }; },
};
window.sessionExport = { index: () => ({ el: window.document.createElement('div') }) };
window.chatRender = { block: () => window.document.createElement('pre') };
window.swipeDeck = { top: () => null };

// pathOf lives in the sessions cache kit, and the component reads it there
// rather than deriving a second copy. The Sessions pane always has it loaded;
// a cold pages/session.html does not, which is the case the listing covers.
runLib(window, 'lib/vanilla-bundle.js', 'lib/kits/closing-state.js', 'lib/kits/repo-sessions-cache.js');
const Alpine = await startAlpine(window, ['lib/alpine-bundle.js', 'lib/alpineComponents/session-brief.js']);

// Mount a brief and wait for its record, or for the failure to read it. It goes
// when the case ends.
const made = [];
async function brief(props) {
  const m = await mount(window, 'sessionBrief', { props });
  made.push(m);
  await until(() => !m.data.loading, 'the brief to have read its record');
  await tick(3);
  return m;
}
afterEach(() => { for (const m of made.splice(0)) m.done(); });

// Five that stay for the whole file, all in one store.
// A slide is handed its row; a cold page is handed an id and nothing else.
let meta;
const LENT = await brief({ id: 'b8fae678', day: '2026-08-05', repo: STORE, framed: true, facts, onMeta: (m) => { meta = m; } });
const COLD = await brief({ id: 'b8fae678', repo: STORE });
// The same session addressed by the whole filename stem, which is what the
// store's directory listing shows and therefore what a hand-built link tends to
// carry. Both forms have to land on one record.
const STEM = await brief({ id: '2026-08-05-b8fae678', repo: STORE });
// The first characters of the short id, as a link carrying the first eight
// of a sixteen-character Codex id does: one record starts with them.
const PREFIX = await brief({ id: 'b8fae6', repo: STORE });
// A row whose record cannot be read. It is the state every slide passes through
// on its way to loaded, and it is also a real end state: the store is private,
// so a reader whose token cannot reach it still gets everything the cache knew.
const UNREAD = await brief({ id: 'nosuch', day: '2026-08-05', repo: STORE, framed: true, facts: { ...facts, id: 'nosuch' } });
made.length = 0;

const lent = () => LENT.data;
const strip = (d) => Object.fromEntries(d.strip.map(f => [f.k, f.v]));

test('mounting is quiet', () => {
  assert.deepEqual(problems, []);
});

// ── The head, before the record ─────────────────────────────────────────────

test('a lent row renders the strip and the title without waiting on the record', async () => {
  // The record's read is held, so every value here comes from `facts`: a slide
  // that blanked until its fetch landed would flash the head on every swipe.
  let answer;
  const held = new Promise(r => { answer = r; });
  gh.files[`me/held:${PATH}`] = async () => { await held; return record; };
  const m = await mount(window, 'sessionBrief', { props: { id: 'b8fae678', day: '2026-08-05', repo: 'me/held', framed: true, facts } });
  made.push(m);
  const d = m.data;
  assert.equal(d.record, null, 'the record is still being read');
  assert.equal(d.head.title, 'a named session');
  const s = strip(d);
  assert.equal(m.el.querySelector('[data-session-facts] [data-fact="calls"]').textContent.trim(), '40', 'the count is drawn');
  assert.equal(s.calls, 40);
  assert.equal(d.strip.find(f => f.k === 'calls').t, 'tool calls, 1 failed',
    'the one failure rides the wrench');
  assert.equal(d.timeFacts.span, '3h', 'how long it ran is the time panel\'s');
  assert.equal(s.repos, 'web-tools');
  // Short and friendly (owner, 2026-10-22), with the year only past a year
  // ago, so this holds whichever side of that line the suite runs on.
  assert.match(s.day, /^Aug 5(, 2026)?$/);
  answer();
  await until(() => d.record, 'the record');
});

test('the strip carries three facts and no more, and names which', () => {
  // A CEILING, not a list for its own sake. Nine facts wrapped the strip to
  // three lines at 430px, half of a phone's head, and two of the nine were
  // printed again 44px below as the Outline and Files tab counts. `asks` and
  // `files` went for that duplication, `schema` because it is the record
  // FORMAT's version rather than a fact about the session, and `out tokens`
  // because nothing reads differently for a large one. `ran` went into the
  // start date's panel on 2026-10-22, beside when the session last moved.
  // `failures` folded into the wrench on 2026-11-02, as on the Sessions row.
  // Array.from, because a getter's return reaches a test through Alpine's
  // reactive proxy and deepEqual compares prototypes.
  assert.deepEqual(Array.from(lent().strip, f => f.k),
    ['day', 'calls', 'repos']);
});

test('a count is a glyph that opens its panel; only the self-naming values are text', () => {
  const f = Object.fromEntries(lent().strip.map(x => [x.k, x]));
  assert.equal(f.calls.icon, 'ph-wrench');
  assert.equal(f.calls.panel, 'tools', 'the list where a failing tool is named');
  assert.equal(f.day.panel, 'time', 'the date opens when it ran');
  assert.equal(f.day.icon, '', 'and draws no glyph: the date names itself');
});

test('a zero failure count is stated in the tools panel, not on the strip', async () => {
  // "no failures" and "not captured" are different answers, and the panel is
  // where the first one is said: its header reads "none failed". The strip
  // follows the Sessions row, where failures ride the tools card and never
  // take a place of their own. Measured zero calls still count, which is why
  // the filter tests `v === 0`.
  const bare = { id: 'x', day: '2026-08-05', exchanges: 0, calls: 0, failures: 0 };
  const { el, data } = await brief({ id: 'x', repo: STORE, facts: bare, record: null });
  const d = data;
  const s = Object.fromEntries(d.strip.map(f => [f.k, f.v]));
  assert.equal(s.calls, 0, 'measured zero calls is a fact');
  assert.ok(!('failures' in s), 'a zero failure count leaves the strip');
  assert.equal(d.toolTally.failures, 0, 'and the panel has it to state');
  assert.equal(d.timeFacts.span, '', 'a duration nothing could compute is absent, not zero');
  assert.ok(!('agents' in s), 'and so is a fan-out nobody ran');
});

test('the Look row groups its chips by branch, from a lent list', async () => {
  // Each chip is a kits/guide-render.js target and names its repo and ref, so
  // a session whose work spans two branches draws two groups, each led by its
  // branch, as each branch tile under a Sessions card carries its own chips.
  const chip = (repo, ref, path) => ({ kind: 'render', repo, ref, path, label: path.split('/').pop(),
                                       addr: repo + '@' + ref + ':' + path, url: 'u:' + repo + '@' + ref + ':' + path,
                                       title: 'Render ' + path + ' at ' + ref });
  const pages = [chip('me/web-tools', 'claude/a', 'pages/one.html'), chip('me/home', 'claude/a', 'app/index.html'),
                 chip('me/web-tools', 'claude/a', 'pages/two.html')];
  const { el, data } = await brief({ id: 'x', repo: STORE, facts: { id: 'x', day: '2026-08-05' }, pages, record: null });
  const g = data.pageGroups;
  assert.deepEqual(plain(g.map(x => [x.key, x.repoShort, x.chips.map(c => c.label)])),
    [['me/web-tools@claude/a', 'web-tools', ['one.html', 'two.html']], ['me/home@claude/a', 'home', ['index.html']]],
    'one group per repo and branch, in arrival order, the same branch name in two repos kept apart');
});

test('a standalone page draws no Look row: its views are the Views tab', async () => {
  // Nothing is lent outside the app, and the page's own branch reads fill the
  // Views tab, whose contents list groups the same pages by branch. A row of
  // chips above the tabs would list them twice (owner, 2026-11-02).
  const { el, data } = await brief({ id: 'y', repo: STORE, facts: { id: 'y', day: '2026-08-05' }, record: null });
  const d = data;
  d.work.views = [{ kind: 'html', path: 'pages/p.html', slug: 'me/web-tools', branch: 'claude/b', url: 'u:p' }];
  assert.equal(d.pageChips.length, 0);
  assert.equal(d.pageGroups.length, 0);
});

test('an unreadable record costs the outline and nothing else', () => {
  // The store is private, so a reader whose token cannot reach it still gets
  // everything the cache knew. What it loses is the record, and therefore the
  // outline; the head is the row's the whole time and does not blank.
  const d = UNREAD.data;
  assert.equal(d.record, null, 'this record could not be read');
  assert.match(d.err, /Could not open nosuch/, 'and it says so rather than reading as empty');
  assert.equal(Object.fromEntries(d.strip.map(f => [f.k, f.v])).calls, 40);
});

// ── The read ────────────────────────────────────────────────────────────────

test('a lent day derives the store path, so a slide never reads the tree', async () => {
  // The guess is right for every row the sessions cache built, and the listing
  // behind it is a recursive tree read of a private store. A deck of twenty
  // sessions must not pay for it twenty times, or once.
  const { data } = await brief({ id: 'b8fae678', day: '2026-08-05', repo: 'me/deck', framed: true, facts });
  assert.deepEqual(recordReads('me/deck'), ['contents/' + PATH], 'its own file, and no listing');
  assert.equal(data.path, PATH);
});

test('a cold mount with no day resolves the id against the store listing', () => {
  assert.equal(COLD.data.path, PATH);
  // Once for the whole store, however many mounts need it: this fixture has
  // two (the cold one, and the one whose derived path 404s and falls through).
  // Asked for only when no folder of a likely month has it, each of those read once too.
  const lists = recordReads(STORE).filter(p => p.startsWith('git/trees/'));
  assert.equal(lists.filter(p => p === 'git/trees/main').length, 1, 'the whole list once');
  assert.deepEqual(lists, [...new Set(lists)]);
});

test('the dated stem resolves to the same record as the bare id', () => {
  // The two names are in front of a reader in different places: every surface
  // PRINTS b8fae678, and the store's own directory listing SHOWS
  // 2026-08-05-b8fae678.json. A link built from the listing used to reach the
  // "No record" error on a record that was sitting in the tree, and the error
  // called the id a filename stem while refusing one (2026-09-05).
  assert.equal(STEM.data.path, PATH);
  assert.equal(STEM.data.err, '', 'the stem form is not an error state');
});

test('a prefix of the short id resolves when one record starts with it', () => {
  const d = PREFIX.data;
  assert.equal(d.path, PATH);
  assert.equal(d.err, '');
});

test('the record is read once, however many mounts ask for it', () => {
  // Four of the components mounted above land on this path.
  assert.equal(recordReads(STORE).filter(p => p === 'contents/' + PATH).length, 1);
});

test('record reads share a promise per repository and path without crossing stores', async () => {
  // The memo holds the PROMISE, not the settled record: caching after the
  // await would let two concurrent slides both miss and fetch.
  const props = { path: PATH, repo: 'another/private', framed: true, compact: true };
  const pair = await Promise.all([brief(props), brief(props)]);
  assert.equal(recordReads('another/private').length, 1);
  assert.ok(pair.every(m => m.data.record.readFrom === 'another/private'));
  assert.equal(lent().record.readFrom, STORE);});

test('the record overwrites what the row lent', () => {
  const d = lent();
  assert.equal(d.record.short, 'b8fae678');
  assert.equal(d.head.title, 'described b8fae678', 'describe owns the name once the record is here');
  assert.equal(LENT.el.querySelector('[data-at="cards"]').getAttribute('data-title-tip'),
    'Read 2 cards one at a time', 'one card per exchange, counted on the button');
});

test('the host is told what only a finished read knows', () => {
  // The deck header names a session before its record is here, off the row. The
  // title a record carries can differ, and the Claude session link exists only
  // on a record written after 2026-08-07, so both come back this way.
  assert.equal(meta.title, 'described b8fae678');
  assert.equal(meta.agent, 'https://claude.ai/code/session_01SX');
  assert.equal(meta.path, PATH);
});

// ── The deck door ───────────────────────────────────────────────────────────

test('the cards button opens the record at the card it was asked for', async () => {
  opened.length = 0;
  await lent().openDeck(7);
  assert.equal(opened.length, 1);
  assert.equal(opened[0].short, 'b8fae678');
  assert.equal(opened[0].start, 7, 'an outline row hands over which card it was');
});

test('an open deck becomes the parent, so the cards drill rather than stack', async () => {
  // Opened from a deck of sessions, the cards are one level DOWN: Back returns
  // to the session rather than closing the reader out of everything. The same
  // seam branch-brief's file deck takes one object over.
  opened.length = 0;
  const parent = { id: 'parent-deck' };
  window.swipeDeck.top = () => parent;
  try {
    await lent().openDeck();
    assert.equal(opened[0].parent, parent);
    assert.ok(!('start' in opened[0]), 'no card named means no start, not slide 0 forced');
  } finally { window.swipeDeck.top = () => null; }
});

// ── The Files pane ──────────────────────────────────────────────────────────
// The strip counted the files a session opened and nothing routed to them. The
// record holds the whole map, so the list costs no read; what it cannot hold is
// the OWNER of each checkout, which is why the link is the host's to supply.

test('files are listed by the cache\'s own weight', async () => {
  const { el, data } = await brief({
    repo: STORE,
    record: {
      short: 'f', schema: 3,
      files: {
        'web-tools/docs/read-a-lot.md': { read: 9 },
        'web-tools/lib/edited.js': { read: 1, edit: 6 },
        'home/untouched.md': { read: 1 },
      },
    },
  });
  const rows = data.fileRows;
  // The sessions cache's fileWeight is a PLAIN SUM: every access counts one, an
  // edit the same as a read. So nine reads (9) outrank one read and six edits
  // (7). Pinned as the kit's rule rather than as a rule of this pane's, since a
  // pane that reordered would disagree with the Sessions row's hover card over
  // the same files.
  assert.equal(rows[0].path, 'web-tools/docs/read-a-lot.md');
  assert.equal(rows[1].path, 'web-tools/lib/edited.js');
  assert.equal(rows.at(-1).path, 'home/untouched.md');
  assert.deepEqual(Array.from(rows, r => r.weight), [9, 7, 1]);
});

test('an empty list says which kind of empty it is', async () => {
  const note = async (record) => (await brief({ repo: STORE, record })).data;  // "Opened nothing" and "never captured" are different answers and only one is
  // about the session, the same distinction the Sessions row draws with its
  // dimmed files glyph.
  assert.match((await note({ short: 'a', schema: 2 })).filesNote, /predates file-attention capture/);
  assert.match((await note({ short: 'b', schema: 4, files: {} })).filesNote, /No files were opened/);
  for (const format of ['local-conversation/1', 'local-conversation/2']) {
    const local = await note({ short: 'local', schema: 2, format, files: {} });
    assert.equal(local.fileRows.length, 0);
    assert.equal(local.filesNote, 'No file paths are listed in this local record.');
  }
});

test('a host resolver gives a file\'s card a real link to the file', async () => {
  const { el, data } = await brief({
    repo: STORE,
    record: { short: 'g', schema: 3, files: { 'web-tools/lib/a.js': { edit: 1 } } },
    fileHref: (path) => 'https://example.test/' + path,
  });
  const d = data;
  // THE RENDER, not just the getter: a file with no branch change to show
  // draws a card that says so and links the file (the Files tab is a list
  // over cards since 2026-11-17; session-files.test.mjs drives it).
  const card = window.document.createElement('div');
  d.diffsState = 'read';
  d.fileBody('web-tools/lib/a.js', card);
  const a = card.querySelector('a[href="https://example.test/web-tools/lib/a.js"]');
  assert.ok(a, 'the card renders an <a> carrying the resolved href');
  assert.equal(a.getAttribute('target'), '_blank');
});

test('an unresolved file\'s card draws no link, rather than a dead one', async () => {
  const { el, data } = await brief({
    repo: STORE,
    record: { short: 'i', schema: 3, files: { 'x/y.js': { read: 1 } } },
  });
  const card = window.document.createElement('div');
  data.fileBody('x/y.js', card);
  assert.ok(card.querySelector('[data-file-note]'), 'the card is still drawn');
  assert.equal(card.querySelector('a'), null, 'no link where nothing resolved');
  data.diffsState = 'read';
  data.fileBody('x/y.js', card);
  assert.match(card.textContent, /^Read, not changed\./);
});

test('a resolver that throws costs its link and nothing else', async () => {
  // The host reaches into estate state to resolve an owner, so it can fail on a
  // row the crawl has not placed. A pane that threw would take the whole brief
  // down with it for one unresolvable path.
  const { el, data } = await brief({
    repo: STORE,
    record: { short: 'h', schema: 3, files: { 'x/y.js': { read: 1 } } },
    fileHref: () => { throw new Error('no such repo'); },
  });
  assert.equal(data.fileRows.length, 1);
  assert.equal(data.fileHref('x/y.js'), '');
});

// ── Landing where the address said ──────────────────────────────────────────

test('pane picks the tab, and an unknown one falls back rather than blanking', async () => {
  const at = async (pane) => {
    // One file, so the bottom region has a Files tab to land on: a session
    // with none has no bottom region, and asking for its files falls back.
    return (await brief({ repo: STORE, record: { short: 'p', schema: 4, files: { 'x/y.js': { read: 1 } } }, pane })).data.pane;
  };  assert.equal(await at('files'), 'files');
  assert.equal(await at('record'), 'record');
  // The tabs that went on 2026-11-17 land where their content went: Log and
  // Schema are the Record tab's switch, and Cost is the Overview's cost line.
  assert.equal(await at('raw'), 'record', 'the record tab\'s oldest name still lands on it');
  assert.equal(await at('log'), 'record');
  assert.equal(await at('schema'), 'record');
  assert.equal(await at('cost'), 'overview');
  assert.equal(await at('turns'), 'turns', 'every session has its turns, with or without a topics file');
  assert.equal(await at('outline'), 'turns', 'the Outline folded into Turns');
  assert.equal(await at('nonsense'), 'overview', 'the row\'s own default');
  assert.equal(await at(undefined), 'overview');
});

test('pane=log and pane=schema set the Record tab\'s switch', async () => {
  const at = async (pane) => (await brief({ repo: STORE, record: { short: 'p', schema: 4 }, pane })).data.recView;  assert.equal(await at('schema'), 'schema');
  assert.equal(await at('log'), 'tree');
  assert.equal(await at('record'), 'tree', 'the tree by default');
});

// One tab row (owner, 2026-11-17): it opens on Calls while a call waits on the
// owner, else on the Overview, and a tab shows only when it has something.
test('the row opens on a waiting call, else on the Overview, and a tab shows only with something in it', async () => {
  const row = async (record) => (await brief({ repo: STORE, record })).data;  const bare = await row({ short: 'n', schema: 4 });
  assert.deepEqual([...bare.tabs], ['overview', 'turns', 'record'], 'no calls, views or files');
  assert.equal(bare.pane, 'overview', 'the row opens on the Overview');

  const d = await row({ short: 't', schema: 4, files: { 'x/y.js': { read: 1 } } });
  assert.deepEqual([...d.tabs], ['overview', 'turns', 'files', 'record']);
  assert.equal(d.pane, 'overview', 'files alone do not take the row');
  d.work.views = [{ name: 'a.md', key: 'a' }];
  d.calls = [{ id: 'c1', status: 'open' }];
  assert.deepEqual([...d.tabs], ['calls', 'overview', 'turns', 'views', 'files', 'record'], 'in the row\'s order');
  assert.equal(d.pane, 'calls', 'a call waiting leads');
  d.calls = [{ id: 'c1', status: 'closed' }];
  assert.equal(d.pane, 'overview', 'a closed call does not');
  d.pane = 'files';
  assert.equal(d.pane, 'files', 'a tab asked for holds');
  d.calls = [{ id: 'c2', status: 'open' }];
  assert.equal(d.pane, 'files', 'and holds when a call arrives after it');
  d.pane = 'cost';
  assert.equal(d.pane, 'overview', 'an old name lands where its content went');
  // The tabs, in one row, in that order, and the ones that went are gone.
  await tick(4);
  const el = d.$el;
  const names = [...el.querySelectorAll('[data-at="tabs"] [role="tab"]')].map((t) => t.textContent.trim().match(/^[A-Za-z]+/)?.[0]);
  assert.deepEqual(names, ['Calls', 'Overview', 'Turns', 'Views', 'Files', 'Record']);
  assert.equal(el.querySelectorAll('[role="tablist"][data-at="tabs"]').length, 1, 'one tab row');
  assert.equal(el.querySelector('[data-session-bottom]'), null, 'no second region');
});

test('start opens the deck on one card, which is what makes an exchange addressable', async () => {
  opened.length = 0;
  const { el, data } = await brief({ repo: STORE, record, start: 3 });
  assert.equal(opened.length, 1, 'the address named a card, so the deck opened on it');
  assert.equal(opened[0].start, 3);
});

// ── The kit chain, and what skipping the fetch must not skip ────────────────

test('a mount handed its record still loads the kit chain', async () => {
  // `load()` short-circuits when the record is already in hand, and until
  // 2026-09-01 it returned BEFORE `ready()`. That path is the one a reader with
  // no token takes (#gz=), and it was giving them the worst copy of the page:
  // no speaker on the deck, no markdown anywhere, markdown markers down every
  // row of the picker. The skip is of the FETCH, never of the renderers.
  loads.length = 0;
  const { data: d } = await brief({ ...{ record, repo: STORE, framed: true }, repo: 'me/handed' });  assert.equal(d.record.short, 'b8fae678');
  assert.deepEqual(recordReads('me/handed'), [], 'and it still reads no record from the store');
  assert.ok(loads.includes('kits/read-aloud.js'),
    'the kit the deck speaks with and the picker rows reduce their previews through');
  assert.ok(loads.includes('kits/session-render.js'), 'and the one settle() renders with');
});

test('the brief fills its host, rather than drawing a phone column on a desktop', () => {
  // `mx-auto` with `max-w-2xl` on a 1280px browser draws a 672px strip down the
  // middle with the rest empty. jsdom lays nothing out, so this reads the class.
  const shell = LENT.el.querySelector('[data-session-facts]').closest('[x-data] > div');
  assert.equal(shell.parentElement, LENT.el);
  assert.doesNotMatch(shell.className, /\bmax-w-|\bmx-auto\b/);
  assert.match(shell.className, /\bw-full\b/);
});

test('the last reply is not drawn above the tabs, and no fact asks for a hover', () => {
  // The estate's Sessions card draws that reply, and here a block above the
  // tabs would stand between a phone's reader and the first card.
  const bar = LENT.el.querySelector('[data-at="tabs"]');
  const above = [...LENT.el.querySelectorAll('*')].filter(n => !n.closest('template') && !n.contains(bar)
    && n.compareDocumentPosition(bar) & window.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.ok(above.length > 5, 'the head is above the tabs');
  for (const reply of [facts.reply, record.replies.at(-1).text])
    assert.ok(!above.some(n => n.textContent.includes(reply)), reply);
  assert.equal(LENT.el.querySelectorAll('.cursor-help').length, 0);
});

test('a clamped box is never a button, because Safari sizes one from its unclipped content', () => {
  // The outline clamps each turn's line and opens it from a trigger beside it.
  // Safari sizes a <button> from its UNCLIPPED content, so it would stand as tall as the whole text; Chrome
  // sizes from the clipped child and shows nothing wrong.
  const w = { document: window.document, claudeMark: window.claudeMark, addEventListener() {} };
  for (const k of ['swipe-deck.js', 'chat-render.js', 'session-render.js']) loadKit(k, { window: w });
  const { sessionExport } = loadKit('session-export.js', { window: w });
  const { el } = sessionExport.index({ ...record, prompts: [{ at: record.started, text: 'A long ask. '.repeat(60) }] });
  const clamped = [...el.querySelectorAll('[class*="line-clamp"]')];
  assert.ok(clamped.length, 'a clamped title');
  assert.ok(clamped.every(c => !c.closest('button')), 'the trigger beside it is session-export-open.test.mjs\'s');
});

test('a fact carries its definition on data-title-tip, not in a title', () => {
  const d = lent();
  const el = LENT.el;
  // Half the facts line is exact about something the plain word is not, so the
  // definitions are load-bearing. They rode in a `title` with `cursor-help`:
  // no touch screen shows one and no screenshot captures one.
  assert.equal(el.querySelectorAll('.cursor-help').length, 0);
  // The facts line is the head's (buildHead), drawn here because this slide's
  // host lends no header; a deck host's header carries the same element.
  // Scoped to it, not the whole view: the icon-only controls carry their
  // labels too, as title-tips since 2026-10-16. What may not sit in a title is
  // a FACT.
  const strip = el.querySelector('[data-session-facts]');
  assert.ok(strip, 'the facts line');
  assert.equal(strip.querySelectorAll('[title]').length, 0, 'no fact is stranded in a title');
  // Two kinds of fact. A TEXT fact (the id, and the running ref off main) has
  // its definition on a title-tip. A GLYPH fact (the date, the counts, the
  // scope, Gemini's count) is a button whose panel names the unit, so it
  // carries an aria-label rather than a title-tip, which a hover would draw
  // over the panel it opens.
  const glyphs = d.strip.filter(f => f.panel);
  assert.deepEqual(Array.from(d.strip.filter(f => !f.panel), f => f.k), [], 'every strip fact opens its panel');
  const buttons = [...strip.querySelectorAll('[data-fact-btn]:not([data-fact="gemini"])')];
  assert.equal(buttons.length, glyphs.length, 'one button per glyph fact');
  for (const b of buttons) {
    assert.ok(!b.hasAttribute('data-title-tip'), 'a glyph fact draws no title-tip over its panel');
    assert.ok(b.getAttribute('aria-label'), 'and names itself to a reader who gets neither');
  }
  const pill = strip.querySelectorAll('[data-scope-pill]');
  assert.equal(pill.length, 1, 'one pill for the whole scope');
  assert.equal(pill[0].getAttribute('aria-label'), 'Checked out: web-tools');
  assert.ok(pill[0].hasAttribute('data-fact-btn'), 'and it opens a panel like the counts do');
  assert.equal(pill[0].querySelectorAll('i.ph').length, d.scopeRepos.length, 'a mark per repository inside it');
  // The date leads. The short id and the running ref left the line on
  // 2026-11-17 (owner): the reader knows which session is open, and the ref
  // describes the page, not the session.
  const order = [...strip.children].map((n) => n.getAttribute('data-fact'));
  assert.deepEqual(order.slice(0, 2), ['day', 'calls']);
  assert.equal(strip.querySelector('[data-fact="id"], [data-fact="running"]'), null);

  // THROUGH THE KIT, NOT A SECOND IMPLEMENTATION OF IT. `kits/title-tip.js` is
  // this estate's tier between a title and a built panel, and a fact's
  // definition is what that kit calls its own case: a string a reader looks at.
  const noted = [...el.querySelectorAll('[data-title-tip]')]
    .filter(n => !n.closest('[role="search"]') && !n.hasAttribute('data-scope-pill'));
  // The icon-only controls carry their label.
  const labels = noted.filter(n => !strip.contains(n)).map(n => n.getAttribute('data-title-tip'));
  for (const label of ['Sessions in Web Tools', 'Find in conversation', 'Read 2 cards one at a time', 'Open this session in Claude Code', 'Copy as JSON'])
    assert.ok(labels.includes(label), `${label}: ${labels.join(' | ')}`);
  assert.equal(noted.filter(n => strip.contains(n)).length, 0, 'the facts line holds no text fact: each opens its panel');
});

test('the kit that draws the title-tips is in the chain that loads them', async () => {
  // A `data-title-tip` with nothing listening says nothing when touched.
  const chain = { sessionRender: 'session-render', sessionExport: 'session-export', readAloud: 'read-aloud', TitleTip: 'title-tip', ClosingState: 'closing-state' };
  const was = Object.fromEntries(Object.keys(chain).map(k => [k, window[k]]));
  try {
    for (const k in chain) window[k] ??= {};
    loads.length = 0;
    await brief({ repo: STORE, record });
    assert.ok(!loads.includes('kits/session-render.js'), 'a host that holds them all loads none');
    // A host holding all but one still loads the rest.
    for (const [name, kit] of Object.entries(chain)) {
      const held = window[name];
      window[name] = undefined;
      loads.length = 0;
      const { data } = await brief({ repo: STORE, framed: true, short: name });
      await data.ready();
      window[name] = held;
      assert.ok(loads.includes(`kits/${kit}.js`), kit);
    }
  } finally { Object.assign(window, was); }
});

test('the page tells the brief that no embedder draws its header', async () => {
  // `framed` on the PAGE means it sits in an iframe; `framed` on the BRIEF
  // means a host draws the title and the id. The first is true of a toss and
  // the second only of the app's Sessions pane, which mounts the COMPONENT.
  // Passing one for the other leaves a tossed session with no title anywhere.
  const html = readFileSync(path.join(repoRoot, 'pages/session.html'), 'utf8');
  const dom = new window.DOMParser().parseFromString(html, 'text/html');
  const src = [...dom.querySelectorAll('script:not([src])')].map(s => s.textContent).find(t => /Alpine\.data\(/.test(t));
  let make;
  new Function('window', 'document', 'location', 'addEventListener', 'Alpine', 'gh', src)(window, { addEventListener: (_, f) => f(), getElementById: () => null },
    { search: '', hash: '#id=b8fae678&pane=files' }, () => {}, { data: (_, f) => { make = f; } }, window.gh);
  const page = Object.assign(make(), { framed: true, $nextTick: () => {} });
  await page.open(page.resolve());
  assert.deepEqual([page.target.id, page.target.pane, page.target.framed], ['b8fae678', 'files', false]);
  // The address bar is the way in, shown only while no session is named.
  const bar = [...dom.querySelectorAll('[x-show="!target"]')].find(n => n.querySelector('input'));
  assert.ok(bar, 'the address field is under !target');
});// ── The scope ───────────────────────────────────────────────────────────────
// The checkouts the session stood in, drawn as one pill on the strip. A
// microphone beside it opened a follow-up session on the same scope until
// 2026-10-22; it went unused and came off, and its tests with it.

test('the wider `attached` list wins where the record carries it', () => {
  // Record schema 8. `repos` is where the shell stood and misses a checkout
  // worked entirely through absolute paths; `attached` is what the container
  // held. The union is what the pill draws.
  const d = lent();
  const was = d.rec;
  try {
    d.record = { ...was, attached: ['home', 'web-tools'] };
    assert.deepEqual([...d.scopeRepos], ['home', 'web-tools']);
  } finally { d.record = was; }
});

test('the checkouts panel lists every branch with work on it, under its repository', () => {
  // Best evidence first: a push the record names (schema 15), else commits
  // past main at the last stop that never left the container. A branch with
  // neither is only the checkout's name and is not listed; the repository
  // says "no commits" instead. A record older than both fields says nothing.
  const d = lent();
  const was = d.record;
  const shape = () => Object.fromEntries(Array.from(d.scopeRows, g =>
    [g.name, g.branches.length ? Array.from(g.branches, b => b.branch + ': ' + b.word) : g.word]));
  try {
    d.record = { ...d.rec, schema: 15, attached: ['home', 'web-tools', 'web-tools-private'],
      repos: [{ name: 'home', branch: 'claude/a-1', ahead_base: 2 },
              { name: 'web-tools', branch: 'claude/a-1', ahead_base: 0 },
              { name: 'web-tools-private', branch: 'claude/a-1', ahead_base: 0 }],
      pushed: [{ name: 'web-tools', branch: 'claude/a-1' }, { name: 'web-tools', branch: 'claude/b-2' },
               { name: 'wt-extra', branch: 'claude/c-3' }] };
    assert.deepEqual(shape(), {
      home: ['claude/a-1: 2 commits, not pushed'],
      'web-tools': ['claude/a-1: pushed', 'claude/b-2: pushed'],
      'web-tools-private': 'no commits',
      'wt-extra': ['claude/c-3: pushed'],
    }, 'two pushed branches in one repository are two lines, a bare checkout branch is none, '
       + 'and a checkout the session only pushed from is still a checkout');
    assert.equal(d.scopePushed, 3, 'the header counts branches pushed');
    assert.match(d.scopeRows[0].branches[0].url, /branch\.html#gh=me\/home@claude\/a-1$/);
    // What the page read live, once loadWork has run: the PR, the branch's
    // place in the branch deck, and how many files it changed (files, not
    // renderable views, since 2026-10-22).
    const work = d.work.branches;
    d.work.branches = [{ repoShort: 'web-tools', branch: 'claude/z-9', ahead: 1 },
                       { repoShort: 'home', branch: 'claude/a-1', pr: 7, prState: 'open', prUrl: 'pr7', ahead: 2,
                         files: 5, url: 'live-url' }];
    const home = d.scopeRows[0].branches[0];
    assert.deepEqual([home.pr, home.prState, home.files, home.word, home.url, home.n],
                     [7, 'open', 5, 'pushed', 'live-url', 1]);
    assert.equal(d.scopeRows.find(g => g.name === 'web-tools-private').branches.length, 0);
    d.work.branches = work;
    d.record = { ...d.rec, schema: 4, attached: undefined, pushed: undefined,
      repos: [{ name: 'web-tools', branch: 'claude/a-1' }] };
    assert.deepEqual(shape(), { 'web-tools': '' }, 'an old record makes no claim about commits');
  } finally { d.record = was; }
});

test('a document is read when its card asks, once', async () => {
  const d = lent();
  const was = window.marked, wasPurify = window.DOMPurify;
  window.marked = { parse: (t) => '<p>' + t.length + '</p>' };
  window.DOMPurify = { sanitize: (h) => h };   // what it strips is markdown-sanitize.test.mjs's
  runLib(window, 'lib/alpineComponents/user-call-form.js');
  try {
    const views = [{ kind: 'md', repo: STORE, ref: 'main', path: PATH, html: '' },
                   { kind: 'html', repo: STORE, ref: 'main', path: 'x.html', html: '' }];
    const before = gh.reads.length;
    for (const v of views) await d.fillView(v);
    assert.match(views[0].html, /^<p>\d+<\/p>$/, 'the document is read and rendered');
    assert.equal(views[1].html, '', 'a page is left to its frame');
    await d.fillView(views[0]);
    assert.equal(gh.reads.length, before + 1, 'and a second ask reads nothing again');
  } finally { window.marked = was; window.DOMPurify = wasPurify; }
});

test('one container: the views are a tab and the calls are the Calls tab\'s alone', async () => {
  const { el, data } = await brief({ repo: STORE, record });
  await until(() => data.work.loaded, 'the page to have read its branches');
  data.calls = [{ id: 'c1', status: 'open', question: 'Which of the two?' }];
  data.work.views = [{ kind: 'md', name: 'plan.md', key: 'k', slug: 'me/web-tools', repo: 'me/web-tools', repoShort: 'web-tools', branch: 'claude/a-1', short: 'a-1', ref: 'claude/a-1', path: 'docs/plan.md', url: 'u:p', html: '' }];
  const inPane = (name) => el.querySelector(`[data-session-${name}]`);
  const holding = (text) => [...el.querySelectorAll('*')].filter(n => ![...n.children].some(c => c.textContent.includes(text)) && n.textContent.includes(text));
  await until(() => !inPane('views-tab').style.display, 'a tab for the views, once there is one');
  const overview = inPane('overview');
  assert.ok(overview, 'the Overview');
  assert.doesNotMatch(overview.textContent, /Which of the two|plan\.md/, 'neither is listed on the Overview');
  const bar = el.querySelector('[data-at="tabs"]');
  for (const n of [...holding('Which of the two?'), ...holding('plan.md')])
    assert.ok(bar.compareDocumentPosition(n) & window.Node.DOCUMENT_POSITION_FOLLOWING, 'nor above the tabs');
  assert.doesNotMatch(el.innerHTML, /h-\[calc\(100dvh/, 'nothing above the tabs is sized to the screen');
});

test('the FAB is told what a note is about, in the notes store\'s locators', () => {
  // docs/APP.md's `about`, read by fab.js: the page subject is the session's
  // record, the selection is the view on screen in the Views tab, and both are
  // labelled with the session's name.
  const d = lent();
  const was = { pane: d.pane, views: d.work.views, vAt: d.vAt, facts: d.facts, topics: d.topics };
  try {
    d.pane = 'outline';
    d.topics = null;
    assert.equal(d.about.subject.about, STORE + ':' + PATH);
    assert.equal(d.about.subject.label, 'a named session', 'the host\'s label first');
    d.facts = null;
    d.topics = { title: 'What Gemini called it' };
    assert.equal(d.about.subject.label, 'What Gemini called it', 'then the topics file');
    d.topics = null;
    assert.equal(d.about.subject.label, d.head.title, 'then the opening ask');
    assert.equal(d.about.title, d.about.subject.label, 'the About title and the note label agree');
    assert.equal(d.about.selection, null, 'the selection is empty outside the Views tab');
    assert.equal(d.about.sources[0].path, PATH, 'the record is the source');
    d.pane = 'views';
    d.work.views = [{ name: 'a.md', repoShort: 'web-tools', short: 'x', slug: 'me/web-tools', branch: 'claude/x', path: 'docs/a.md' }];
    d.vAt = 0;
    assert.deepEqual(plain(d.about.selection), { about: 'me/web-tools@claude/x:docs/a.md', label: 'a.md · web-tools' });
  } finally {
    Object.assign(d, was);
  }
});

test('the time panel reads a long span in days and counts the days the owner spoke', () => {
  const d = lent();
  const was = d.record;
  try {
    d.record = { ...d.rec, started: '2026-10-11T16:55:00Z', ended: '2026-10-21T01:28:00Z',
      prompts: [{ at: '2026-10-11T17:00:00Z' }, { at: '2026-10-11T18:00:00Z' }, { at: '2026-10-15T18:00:00Z' }] };
    const t = d.timeFacts;
    assert.equal(t.span, '9d 8h', '224h 33m is exact and reads as nothing');
    assert.equal(t.turns, 3);
    assert.equal(t.days, 2);
    assert.match(t.started, /Oct 11/);
  } finally { d.record = was; }
});

test('the pill draws declared marks and counts the rest', () => {
  // Nine checkouts drew six neutral bookmarks in a row on a phone (owner,
  // 2026-10-22).
  const d = lent();
  const M = window.RepoMark;
  const was = { record: d.record, marks: d.marks };
  try {
    d.record = { ...d.rec, attached: ['home', 'web-tools', 'wtp-a', 'wtp-b'] };
    d.marks = { home: M.spec({ icon: 'ph-house' }), 'web-tools': M.spec({ icon: 'ph-toolbox' }), 'wtp-a': '', 'wtp-b': '' };
    assert.deepEqual(Array.from(d.scopeMarked), ['home', 'web-tools']);
    assert.equal(d.scopeRepos.length - d.scopeMarked.length, 2, 'drawn as +2');
  } finally { d.record = was.record; d.marks = was.marks; }
});

test('the pill and the checkouts panel draw a repository one way, in its tone', async () => {
  // One renderer for both (kits/repo-mark.js), so the two cannot drift: a
  // toned glyph is duotone in its tone in each, an untoned one keeps the plain
  // weight and takes the colour around it, as every mark did before tones.
  const d = lent();
  const M = window.RepoMark;
  const was = { record: d.record, marks: d.marks };
  try {
    d.record = { ...d.rec, repos: [], attached: ['home', 'shortcut-tools', 'wtp-a'] };
    d.marks = { home: M.spec({ icon: 'ph-house' }), 'shortcut-tools': M.spec({ icon: 'ph-lightning', tone: 'yellow' }), 'wtp-a': '' };
    await tick(2);
    const pill = LENT.el.querySelector('[data-scope-pill]');
    const bolt = pill.querySelector('i.ph-lightning');
    assert.deepEqual([...bolt.classList].filter(c => Object.values(M.WEIGHTS).includes(c)), ['ph-duotone'],
      'one weight class, never `ph` beside another');
    assert.ok(bolt.classList.contains('text-yellow-500'), 'in its tone');
    const house = pill.querySelector('i.ph-house');
    assert.ok(house.classList.contains('ph'), 'an untoned glyph keeps its weight');
    assert.ok(![...house.classList].some(c => c.startsWith('text-') && c !== 'text-base'),
      'and carries no colour of its own, so the pill\'s grey and its hover reach it');
    assert.equal(pill.textContent.replace(/\s+/g, ''), '+1', 'the undeclared one is counted');
    // The panel's row: the same mark at the panel's size, its tone over the
    // panel's grey, and the neutral glyph for the repository that declares none.
    const row = d.markHtml('shortcut-tools', { cls: 'text-lg', color: 'text-base-content/60' });
    assert.match(row, /ph-duotone ph-lightning/);
    assert.match(row, /text-yellow-500/);
    assert.ok(!row.includes('text-base-content/60'), 'one colour: the tone replaces the panel\'s');
    assert.match(d.markHtml('home', { cls: 'text-lg', color: 'text-base-content/60' }), /text-base-content\/60/);
    assert.match(d.markHtml('wtp-a'), /ph-bookmark-simple/, 'none declared: the neutral glyph');
  } finally { d.record = was.record; d.marks = was.marks; }
});

test('marks come from the app\'s estate list, else from each manifest at the page\'s selection', async () => {
  // In the app the list is already read (no manifest read at all); on a cold
  // page each repository's .web-tools.json is read once, without naming a ref,
  // so a preview link's refs= decides which branch's manifest draws.
  const d = lent();
  const was = { record: d.record, marks: d.marks, shell: window.__app, refs: window.__refFor };
  try {
    window.__app = { estateRepos: [{ repo: 'me/home', icon: 'ph-house', tone: 'orange' }] };
    window.__refFor = (repo) => repo === 'me/mark-cold' ? 'draft' : '';   // refs= in a preview link
    gh.files['me/mark-cold@draft:.web-tools.json'] = { icon: 'ph-lightning', tone: 'yellow', weight: 'fill' };
    d.record = { ...d.rec, repos: [], attached: ['home', 'mark-cold', 'mark-none'] };
    d.marks = {};
    d.loadMarks();
    await tick(4);
    assert.equal(d.marks.home.tone, 'orange', 'the estate list\'s answer');
    assert.deepEqual(readsOf('me/home'), [], 'and nothing read for it');
    assert.deepEqual([d.marks['mark-cold'].glyph, d.marks['mark-cold'].tone, d.marks['mark-cold'].weight],
                     ['ph-lightning', 'yellow', 'fill'], 'the manifest\'s, weight as declared');
    assert.deepEqual(readsOf('me/mark-cold'), ['draft:.web-tools.json'], 'read at the selection, not pinned to main');
    assert.equal(d.marks['mark-none'], '', 'a manifest that cannot be read declares nothing');
  } finally {
    d.record = was.record; d.marks = was.marks; window.__app = was.shell; window.__refFor = was.refs;
  }
});

test('a session that names no checkout draws no pill', () => {
  const d = lent();
  const was = d.record;
  try {
    d.record = { ...d.rec, repos: [], attached: [] };
    assert.deepEqual([...d.scopeRepos], []);
    assert.ok(!d.strip.some(f => f.k === 'repos'), 'absent rather than an empty pill');
  } finally { d.record = was; }
});

test('branchGroups groups session fileRows by repository and branch', async () => {
  const { el, data } = await brief({
    repo: STORE,
    record: {
      short: 'bg1',
      schema: 4,
      repos: [
        { name: 'web-tools', branch: 'feat/json-explorer' },
        { name: 'other-repo', branch: 'main' },
      ],
      files: {
        'web-tools/lib/kits/json-explorer.js': { edit: 2, read: 5 },
        'web-tools/test/json-explorer.test.mjs': { write: 1 },
        'other-repo/README.md': { read: 1 },
        'unassigned/notes.txt': { read: 1 },
      },
    },
  });
  const groups = data.branchGroups;
  assert.equal(groups.length, 3);
  assert.equal(groups[0].repo, 'web-tools');
  assert.equal(groups[0].branch, 'feat/json-explorer');
  assert.equal(groups[0].files.length, 2);

  assert.equal(groups[1].repo, 'other-repo');
  assert.equal(groups[1].branch, 'main');
  assert.equal(groups[1].files.length, 1);

  assert.equal(groups[2].repo, 'other');
  assert.equal(groups[2].files.length, 1);
});

test('mountRaw mounts JsonExplorer on demand and destroy cleans it up', async () => {
  let mountedWith = null;
  let destroyed = false;
  window.JsonExplorer = {
    mount: (box, opts) => {
      mountedWith = { box, opts };
      const expEl = window.document.createElement('div');
      expEl.className = 'json-explorer';
      box.append(expEl);
      return {
        destroy: () => { destroyed = true; expEl.remove(); },
      };
    },
  };

  const { el, data } = await brief({
    repo: STORE,
    record: { short: 'raw1', schema: 4, day: '2026-08-05' },
  });
  await data.mountRaw();

  assert.ok(mountedWith, 'JsonExplorer.mount was called');
  assert.equal(mountedWith.opts.name, 'raw1.json');
  assert.equal(mountedWith.opts.data.short, 'raw1');
  assert.ok(el.querySelector('.json-explorer'), '.json-explorer DOM mounted');

  data.destroy();
  assert.equal(destroyed, true, 'destroy cleans up _rawExplorer');
});

// ── Gemini's topics file ────────────────────────────────────────────────────
// Read by the form itself, from `background`, because the host's rollup row
// carries no turns and a deep-linked slide was mounted before that row had
// even been joined. The summary prefers it; the outline's notes come from it.
// Each test names its own store: the reads are memoised per store and path for
// a minute, which is the behaviour, so a shared key would hand one test the
// file another test served.
const mountTopics = async (doc, repo, facts) => {
  if (doc) gh.files[`${repo}@background:${TOPICS_PATH}`] = doc;
  const { data } = await brief({ repo, path: PATH, facts });
  await until(() => gh.reads.includes(`${repo}@background:${TOPICS_PATH}`) && (!doc || data.topics), 'the topics file to be read');
  await tick(3);
  return data;
};
const TOPICS_DOC = {
  format: 6, title: 'Gemini title', summary: 'What Gemini made of it.', topics: ['The thing'],
  agenda: [{ topic: 'The thing', kind: 'new', turns: [0, 0], at: record.prompts[0].at }],
  turns: [{ turn: 0, summary: 'The owner asked for the thing, and got it.', headline: 'The thing' }],
};

test('the topics file is read from background and outranks the row for the summary', async () => {
  const data = await mountTopics(TOPICS_DOC, 'me/topics-a', { ...facts, topicSummary: 'What the row carried.' });
  assert.equal(data.gist.summary, 'What Gemini made of it.');
  assert.deepEqual(plain(data.turnNotes()),
    { [record.prompts[0].at]: { summary: 'The owner asked for the thing, and got it.', headline: 'The thing' } },
    'each note is keyed by the instant its turn was sent, which is what an outline row carries');

});

test('a session with no topics file reads as it did before there were any', async () => {
  const data = await mountTopics(null, 'me/topics-b');
  assert.equal(data.topics, null);
  assert.equal(data.turnNotes(), null);
  assert.equal(data.gist.summary, '');
});

test('a topics file GitHub refuses is said to be unread, not absent', async () => {
  gh.files[`me/topics-refused@background:${TOPICS_PATH}`] = 403;
  const data = await mountTopics(null, 'me/topics-refused');
  assert.equal(data.gemini.tip, "Gemini's summaries for this session could not be read");
  delete gh.files[`me/topics-refused@background:${TOPICS_PATH}`];
  assert.equal((await mountTopics(null, 'me/topics-none')).gemini.tip, 'Gemini has not summarized this session');
});

test('an old record whose turn count disagrees gets no notes, rather than notes on the wrong rows', async () => {
  // Schema 4 predates the recorder separating injected prompts, so the file's
  // turn numbering and the record's prompts can differ, and here they do.
  const doc = { ...TOPICS_DOC, turns: [...TOPICS_DOC.turns, { turn: 1, summary: 'A second turn.' }] };
  const data = await mountTopics(doc, 'me/topics-c');
  assert.equal(data.record.schema, 4);
  assert.equal(data.turnNotes(), null);
  assert.equal(data.gist.summary, 'What Gemini made of it.', 'the session-level summary still applies');

});

test('an old record gets its notes when the file states when each turn was sent', async () => {
  // The same disagreement as above, but each turn carries its own `at`, so
  // pairing needs no count: the note goes to the row sent at that instant.
  const later = '2026-08-05T14:00:00Z';
  const doc = { ...TOPICS_DOC, turns: [{ ...TOPICS_DOC.turns[0], at: record.prompts[0].at },
                                       { turn: 1, at: later, summary: 'A second turn.', headline: 'Second' }] };
  const data = await mountTopics(doc, 'me/topics-c2');
  assert.equal(data.record.schema, 4);
  assert.deepEqual(Object.keys(data.turnNotes()), [record.prompts[0].at, later]);
  assert.equal(data.turnNotes()[later].summary, 'A second turn.');

});

test('turns sent at one instant keep both notes, in turn order', async () => {
  // The recorder stores a message and the image sent with it as two prompts at
  // one instant; keyed by instant alone, the second note overwrote the first.
  const at = record.prompts[0].at;
  const doc = { ...TOPICS_DOC, turns: [{ turn: 0, at, summary: 'The message.', headline: 'M' },
                                       { turn: 1, at, summary: 'The image.', headline: 'I' }] };
  const data = await mountTopics(doc, 'me/topics-c3');
  assert.deepEqual(plain(data.turnNotes()[at]).map((n) => n.summary),
    ['The message.', 'The image.']);

});

test('outside the compact reader no outline is built: Turns reads the turn notes itself', async () => {
  // The outline was built at settle for every slide, three at a time in the
  // swiper. Turns took it in on 2026-11-17, and reads Gemini's notes for its
  // rows and cards from the same file; the outline is the compact reader's.
  const calls = [];
  const was = window.sessionExport.index;
  window.sessionExport.index = (rec, opts) => { calls.push(opts); return { el: window.document.createElement('div') }; };
  try {
    const data = await mountTopics(TOPICS_DOC, 'me/topics-d');
    assert.equal(calls.length, 0, 'no outline built');
    assert.equal(data.outlineBuilt, false);
    assert.ok(data.turnNotes()?.[record.prompts[0].at], 'and the notes are there for the Turns tab');
  } finally {
    window.sessionExport.index = was;
  }
});

// ── How far Gemini has read ─────────────────────────────────────────────────
// The poller's staleness test, as far as a page can run it: no file yet, or a
// file made from another version of the record. Each test serves a schema 8
// record, where turn i is prompts[i], and names its own store for the memo.
const TWO = [{ at: '2026-08-05T13:00:00Z', text: 'do the thing' },
             { at: '2026-08-05T15:00:00Z', text: 'and one more' }];
const at8 = (patch) => ({ ...record, schema: 8, ...patch });
const mountRead = (doc, repo, patch) => {
  gh.files[`${repo}:${PATH}`] = at8(patch);
  return mountTopics(doc, repo);
};

test('every turn summarized from this version of the record reads as current', async () => {
  const doc = { ...TOPICS_DOC, turn_count: 1, source_ended: record.ended, source_blob: blobSha(at8()) };
  const d0 = await mountRead(doc, 'me/gemini-a');
  const g = d0.gemini && { ...d0.gemini, ...d0.geminiDetail };
  assert.equal(g.state, 'current');
  assert.equal(g.icon, 'ph-check');
  assert.deepEqual(plain(g.head), { count: '1/1', unit: 'turns summarized' });
});

test('a session that went on after Gemini read it is behind, by the turns it missed', async () => {
  // The case that prompted this (2026-10-22): six turns in the record, five in
  // the file, and nothing on the page said so.
  const doc = { ...TOPICS_DOC, turn_count: 1, source_ended: record.ended, source_blob: 'aaa' };
  const d0 = await mountRead(doc, 'me/gemini-b', { prompts: TWO, ended: '2026-08-05T15:30:00Z' });
  const g = d0.gemini && { ...d0.gemini, ...d0.geminiDetail };
  assert.equal(g.state, 'behind');
  assert.equal(g.head.count, '1/2', 'the strip shows how far it got');
  assert.ok(g.lines.some(l => /has moved since/.test(l)), 'and the panel says the record moved');
});

test('the blob decides where both sides have one, even when the end stamp agrees', async () => {
  // The last exchange can grow without a new turn: replies land, `ended` is
  // rewritten. The blob is the poller's own test, so it is this one's too.
  const doc = { ...TOPICS_DOC, turn_count: 1, source_ended: record.ended, source_blob: 'aaa' };
  const d0 = await mountRead(doc, 'me/gemini-c');
  const g = d0.gemini && { ...d0.gemini, ...d0.geminiDetail };
  assert.equal(g.state, 'behind');
  assert.equal(g.icon, 'ph-arrows-clockwise', 'no turn to count, so a mark says it moved');
});

test('a file from before per-turn summaries reads as topics only, not as turns skipped', async () => {
  // Format 4 has the summary and the topics and no `turns` at all; 95 of the
  // 150 files on background were that shape on 2026-10-22.
  const { turns, ...doc } = { ...TOPICS_DOC, format: 4, turn_count: 1, source_ended: record.ended };
  const d0 = await mountRead(doc, 'me/gemini-d');
  const g = d0.gemini && { ...d0.gemini, ...d0.geminiDetail };
  assert.equal(g.state, 'topics');
  assert.equal(g.head.unit, 'turns read');
});

test('a turn step 1 skipped is a gap, named as skipped', async () => {
  const doc = { ...TOPICS_DOC, turn_count: 2, source_ended: record.ended,
                turns: [...TOPICS_DOC.turns, { turn: 1, summary: null, headline: null }] };
  const d0 = await mountRead(doc, 'me/gemini-e', { prompts: TWO });
  const g = d0.gemini && { ...d0.gemini, ...d0.geminiDetail };
  assert.equal(g.state, 'gaps');
  assert.equal(g.head.count, '1/2');
});

test('no file is "not yet", and a record with no path makes no claim at all', async () => {
  const d0 = await mountRead(null, 'me/gemini-f');
  const g = d0.gemini && { ...d0.gemini, ...d0.geminiDetail };
  assert.equal(g.state, 'none');
  // A #gz= record was never in the store, so there is nothing to look for.
  const { el, data } = await brief({ record: { ...record, short: 'gz1' } });
  assert.equal(data.gemini, null);
});

// ── The tools panel ─────────────────────────────────────────────────────────
test('the tools panel lists every tool, its failures, and the subagents by task', async () => {
  const { el, data } = await brief({ record: { ...record, short: 'tl1', calls_total: 4, failures: 1,
    tools: { Bash: 3, Agent: 1 },
    calls: [{ name: 'Bash', ok: true }, { name: 'Bash', ok: false }, { name: 'Bash', ok: true }, { name: 'Agent', ok: true }],
    agents: [{ label: 'Fetch the docs', type: 'web-fetch', tools: { WebFetch: 4 } }] } });
  const t = plain(data.toolTally);
  assert.deepEqual(t.rows, [{ name: 'Bash', n: 3, failed: 1 }, { name: 'Agent', n: 1, failed: 0 }]);
  assert.deepEqual(t.agents, [{ label: 'Fetch the docs', type: 'web-fetch', calls: 4 }]);
  assert.equal(t.note, '');
  // A call list shorter than the count cannot say which tool failed.
  const d = data;
  d.record = { ...d.record, calls: d.record.calls.slice(0, 2) };
  assert.equal(d.toolTally.rows[0].failed, 0);
  assert.match(d.toolTally.note, /Which tools failed is not in this record/);
});

test('a supplied packed record is hydrated before the tools and raw views read it', async () => {
  const previous = window.SessionEvidence;
  let decoded = 0;
  window.SessionEvidence = { async decode(input) {
    decoded++;
    assert.ok(input.evidence_encoding);
    const full = { ...input, calls: [{ name: 'Read', ok: true, arg: 'source.py', body: 'Exact source evidence' }] };
    delete full.evidence_encoding;
    return full;
  } };
  const { calls, ...unpacked } = record;
  try {
    const { data } = await brief({ record: { ...unpacked, short: 'packed-reader', calls_total: 1, failures: 0,
      tools: { Read: 1 }, evidence_encoding: { format: 'local-evidence-gzip/1', fields: ['calls'] } } });
    assert.equal(decoded, 1);
    assert.equal(data.err, '');
    assert.equal(data.record.calls[0].body, 'Exact source evidence');
    assert.equal('evidence_encoding' in data.record, false);
    assert.equal(data.toolTally.rows[0].n, 1);
    assert.ok(data.rawJson.includes('Exact source evidence'));
  } finally {
    window.SessionEvidence = previous;  }
});

test('warming a packed neighbour defers evidence inflation until that session opens', async () => {
  const previousCodec = window.SessionEvidence;

  let decoded = 0;
  window.SessionEvidence = { async decode(input) {
    decoded++;
    const full = { ...input, calls: [{ name: 'Read', ok: true, body: 'Verified neighbouring evidence' }] };
    delete full.evidence_encoding;
    return full;
  } };
  gh.files[`me/warm-packed:${PATH}`] = { ...record, evidence_encoding: { format: 'local-evidence-gzip/1', fields: ['calls'] } };
  try {
    await brief({ repo: 'me/warm-packed', record: { ...record, short: 'warmer' }, warm: [{ path: PATH }] });
    const reads = () => recordReads('me/warm-packed').length;
    await until(reads, 'the neighbour to be read ahead');
    await tick(3);    assert.equal(decoded, 0);
    assert.equal(reads(), 1);
    const { data } = await brief({ repo: 'me/warm-packed', path: PATH });    assert.equal(decoded, 1);
    assert.equal(reads(), 1, 'opening uses the intact warmed archive without another fetch');
    assert.equal(data.record.calls[0].body, 'Verified neighbouring evidence');
  } finally {
    window.SessionEvidence = previousCodec;  }
});

// A STANDING SESSION IS NAMED BY ITS ROLE. Its first message is the brief that
// handed the role over, which would otherwise be its title.
test("a standing session's header names the role and the days it was held, now or before", async () => {
  const url = (id) => 'https://claude.ai/code/' + id, NOW = 'session_01NowHoldsTheRole00000000', WAS = 'session_01HeldItBefore0000000000';
  const put = (short, agent) => ({ id: short, repo: STORE, framed: true, record: { ...record, short, agent_session: url(agent) } });
  const HOME = 'mehrlander/web-tools-private';
  gh.files[HOME + ':.web-tools.json'] = JSON.stringify({ programs: [], standing: [{ name: 'feneon', label: 'F\u00e9n\u00e9on', emoji: '\u{1F93A}',
    session: NOW, since: '2026-12-23T12:00:00Z', past: [{ session: WAS, since: '2026-12-01T12:00:00Z', to: '2026-12-23T12:00:00Z' }] }] });
  let told;
  const now = await brief({ ...put('aaaa0001', NOW), onMeta: (m) => { told = m; } });
  await until(() => now.data.seat, 'the declaration');
  assert.equal(now.data.head.title, '\u{1F93A} F\u00e9n\u00e9on');
  assert.equal(told.title, '\u{1F93A} F\u00e9n\u00e9on', "the host's header is told");
  assert.equal(strip(now.data).day, 'since Dec 23');
  const was = await brief(put('aaaa0002', WAS));
  await until(() => was.data.seat);
  assert.equal(strip(was.data).day, 'Dec 1 \u2192 Dec 23');
  const other = await brief(put('aaaa0003', 'session_01NoRoleAtAll000000000000'));
  await other.data.loadSeat();
  assert.equal(other.data.seat, null);
  assert.equal(other.data.head.title, 'described aaaa0003');
});
