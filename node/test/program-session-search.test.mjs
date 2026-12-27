// The Sessions program's search box (lib/alpineComponents/program.js): one box
// under the masthead of ?view=program&program=sessions, the page the session
// detail caption links from every reply. It runs no search of its own: words
// go to EstateSearch.sessions, an id, link or sha to sessionsById and
// commitSessions, and every query to the registry's finds log
// (lists/finds.json). These checks pin the pure helpers (queryKind,
// rankSessions, matchFinds), which program the box is drawn on, and what the
// answer shows: hits ranked and named by title or program seat, the field that
// matched quoted with the words marked, links to the session page at the
// match, finds with their answers' links, and the tab body hidden meanwhile.
// EstateSearch is stubbed: its own suite (estate-search.test.mjs) covers it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, tick, until, runLib, captureAlpineErrors } from './bootstrap.mjs';
import { PROGRAM_FILES } from './program-source.mjs';
import { marked } from 'marked';
import createDOMPurify from 'dompurify';

const { window, problems } = makeWindow({ html: '<div id="program" x-data="program()"></div>' });
const { default: Alpine } = await import('alpinejs/dist/module.esm.js');
captureAlpineErrors(Alpine);
window.Alpine = Alpine;
const searches = [];
window.__app = Alpine.reactive({
  _authState: 'auth', programName: 'sessions', programTab: '', programArea: '', estateConfigs: {}, estateHidden: [],
  REGISTRY_REPO: 'mehrlander/web-tools-private',
  hasToken(){ return this._authState === 'auth'; },
  goProgramTab(k){ this.programTab = k === 'areas' ? '' : k; },
  goSearch(o){ searches.push(o); },
});
window.TOKEN = 'fixture-token';
window.marked = marked;
window.DOMPurify = createDOMPurify(window);
const hub = 'mehrlander/web-tools';
const manifest = { programs: [
  { name: 'sessions', label: 'Sessions', icon: 'ph-microphone', path: 'programs/sessions', session: 'session_01SEATsessions',
    governs: ['docs/CONVERSATION.md'] },
  { name: 'content', label: 'Content', icon: 'ph-books', path: 'programs/content', session: 'session_01SEATcontent', governs: [] },
] };
const finds = { title: 'Finds', items: [
  { id: 'f-release', text: 'Calls view Release button', found: 'landed', created_at: '2026-12-01T21:57:36.000Z',
    ask: 'Which session has been updating the Calls view?',
    note: '[A worker](https://mehrlander.github.io/web-tools/pages/session.html#id=3485aecb) in [#1632](https://github.com/mehrlander/web-tools/pull/1632)' },
  { id: 'f-old', text: 'Drag and drop between lists', found: 'landed', created_at: '2026-10-24T00:00:00.000Z', ask: 'Where did drag land?', note: '' },
] };
window.GH = class {
  static FRESH = { cache: 'no-store' };
  constructor(opts){ this.opts = opts; }
  async req(){ return []; }
  async get(file){
    // Every program is declared in web-tools-private; the hub's manifest declares none.
    if (file === '.web-tools.json' && this.opts.repo === 'mehrlander/web-tools-private') return { text: JSON.stringify(manifest) };
    if (file === '.web-tools.json' && this.opts.repo === hub) return { text: '{}' };
    if (file === 'lists/finds.json' && this.opts.repo === 'mehrlander/web-tools-private') return { text: JSON.stringify(finds) };
    if (file === 'programs/sessions/README.md') return { text: '# Sessions\n\nThe charter.\n' };
    const e = new Error('Not found'); e.status = 404; throw e;
  }
};
// The shared search core, as its callers see it.
const calls = [];
const seats = { session_01SEATsessions: 'aaaa1111', session_01SEATcontent: 'cccc3333' };
window.SessionIndex = {};
let unread = false;
window.EstateSearch = {
  async sessions(o){
    calls.push(['sessions', o.q, o.older]);
    if (unread) return { indexed: 1, note: '1 month could not be read: 2026-08.', hits: [] };
    return { indexed: 3, note: '', from: '2026-10', fromAll: '2026-06', hits: [
      { id: 'bbbb2222', day: '2026-11-30', title: 'Newest, said only', where: [{ in: 'said', label: 'conversation', text: '' }] },
      { id: 'aaaa1111', day: '2026-11-01', title: 'Release <b>tools</b>',
        where: [{ in: 'title', label: 'title', text: 'Release <b>tools</b>' }, { in: 'files', label: 'file', text: 'lib/release.js' }, { in: 'said', label: 'conversation', text: '' }] },
      { id: 'dddd4444', day: '2026-11-20', title: '', ask: 'Fix the   release button',
        where: [{ in: 'ask', label: 'ask', text: 'Fix the release button' }] },
    ] };
  },
  async sessionsById({ id }){
    calls.push(['byId', id]);
    if (unread) throw Object.assign(new Error('refused'), { status: 403 });
    if (seats[id]) return [{ id: seats[id], day: '2026-11-01', title: '' }];
    return id.startsWith('3485') ? [{ id: '3485aecb', day: '2026-12-01', title: 'Calls view worker' }] : [];
  },
  async commitSessions({ sha, repos }){
    calls.push(['commit', sha, repos]);
    if (unread) return { hits: [], unread: [{ id: hub, error: 'GitHub refused the read (403)' }] };
    return { unread: [], hits: sha === 'abcdef1' ? [{ repo: hub, sha: 'abcdef1234', subject: 'Add the Release button', session: { id: 'eeee5555', day: '2026-11-28', title: 'Release work' } }] : [] };
  },
};
runLib(window, 'lib/kits/repo-address.js', 'lib/kits/csv.js', 'lib/kits/notes.js', 'lib/kits/map-ui.js', 'lib/vanilla-bundle.js', ...PROGRAM_FILES);
Alpine.start();
const el = window.document.getElementById('program'), data = Alpine.$data(el);
const shown = n => !!n && n.style.display !== 'none';
await until(() => !data.loading && data.page, 'the program page');
await tick(3);
// Values made in the page's realm compare by shape, not by prototype.
const plain = x => JSON.parse(JSON.stringify(x));
const same = (a, b, m) => assert.deepEqual(plain(a), plain(b), m);
// Alpine's x-show hides on the next animation frame when the document is
// visible, and jsdom's pretendToBeVisual runs frames on a 60 Hz wall clock, so
// tick counts alone race it: an answer that lands inside one frame still shows
// the tab body. settle() waits for the frame Alpine queued, then its promise.
const frame = () => new Promise(r => window.requestAnimationFrame(() => r()));
const settle = async () => { await tick(3); await frame(); await tick(); };
const search = async q => { data.sfQ = q; await data.sfRun(true); await settle(); };

test('queryKind tells an id, a link, a page address and a sha from words', () => {
  const K = q => window.Programs.queryKind(q);
  same(K('https://claude.ai/code/session_01Ug8CXAtTdCAqhz'), { kind: 'id', id: 'session_01Ug8CXAtTdCAqhz', sha: '' });
  same(K('https://mehrlander.github.io/web-tools/pages/session.html#id=3485AECB&find=x'), { kind: 'id', id: '3485aecb', sha: '' });
  same(K('3485aecb'), { kind: 'hex', id: '3485aecb', sha: '3485aecb' }, 'a short id may also be a sha');
  same(K('01a15a0d-77c1'), { kind: 'hex', id: '01a15a0d-77c1', sha: '' }, 'a Codex thread id is no sha');
  assert.equal(K('1234567').kind, 'text', 'digits alone are words (a PR number, a count)');
  assert.equal(K('release button').kind, 'text');
});

test('an answer some of which could not be read is not "nothing found"', async () => {
  const tally = () => el.querySelector('[data-search-tally]').textContent;
  try {
    unread = true;
    await search('zzz words');
    assert.equal(data.sf.err, '1 month could not be read: 2026-08.');
    assert.equal(tally(), 'Nothing found in what was read');
    await search('abcdef1');
    assert.match(data.sf.err, /The list of sessions could not be read: GitHub refused the read \(403\)\./);
    assert.match(data.sf.err, /Could not be read: web-tools\./);
  } finally { unread = false; }
});

test('rankSessions puts a named session over one where the words were only said, newer first on a tie', () => {
  const r = window.Programs.rankSessions([
    { id: 'said-old', day: '2026-11-01', where: [{ in: 'said' }] },
    { id: 'said-new', day: '2026-11-30', where: [{ in: 'said' }] },
    { id: 'title-old', day: '2026-01-01', where: [{ in: 'title' }, { in: 'title' }] },
  ]);
  same(r.map(h => h.id), ['title-old', 'said-new', 'said-old']);
  assert.equal(r[0].score, 8, 'a kind of field counts once');
});

test('matchFinds wants every word, in the title, question or answer, and reads the sessions the answer links', () => {
  const f = window.Programs.matchFinds(finds.items, 'calls WORKER');
  same(f.map(x => x.id), ['f-release']);
  same(f[0].sessions, ['3485aecb']);
  assert.equal(f[0].day, '2026-12-01');
  same(window.Programs.matchFinds(finds.items, 'calls drag'), []);
  same(window.Programs.matchFinds(null, 'x'), []);
});

test('the box is drawn on the Sessions program alone, as the view\'s find input', async () => {
  same(problems, []);
  const box = el.querySelector('[data-program-search]');
  assert.ok(shown(box));
  assert.ok(box.querySelector('input[data-find-input]'));
  window.__app.programName = 'content'; await tick(4);
  assert.equal(shown(el.querySelector('[data-program-search]')), false, 'another program has no box');
  window.__app.programName = 'sessions'; await tick(4);
});

test('words answer with ranked sessions named by seat or title, the match quoted, and finds, over a hidden tab body', async () => {
  calls.length = 0;
  await search('release');
  same(calls.find(c => c[0] === 'sessions'), ['sessions', 'release', false]);
  assert.equal(calls.some(c => c[0] === 'commit'), false, 'words read no commits');
  assert.equal(shown(el.querySelector('[data-program-body]')), false, 'the answer stands in for the tab');
  const res = el.querySelector('[data-program-search-results]');
  assert.ok(shown(res));
  const hits = [...res.querySelectorAll('[data-search-hit]')];
  same(hits.map(a => a.dataset.id), ['aaaa1111', 'dddd4444', 'bbbb2222'], 'title, then ask, then said only');
  assert.equal(hits[0].getAttribute('href'), 'https://mehrlander.github.io/web-tools/pages/session.html#id=aaaa1111&find=release', 'opens the session page at the match');
  assert.equal(hits[0].querySelector('[data-search-seat]')?.textContent.trim(), 'Sessions', 'a program\'s standing session is named by its seat');
  assert.equal(hits[1].querySelector('[data-search-seat]'), null);
  assert.equal(hits[0].querySelector('[data-search-label] b'), null, 'captured text is escaped');
  assert.equal(hits[0].querySelector('[data-search-label] mark').textContent, 'Release');
  assert.equal(hits[0].querySelector('[data-search-quote]').dataset.in, 'files', 'the quote skips what the name already shows');
  same([...hits[0].querySelectorAll('[data-search-kinds] [data-in]')].map(i => i.dataset.in), ['title', 'files', 'said']);
  assert.equal(hits[1].querySelector('[data-search-label]').textContent, 'Fix the release button', 'no title: the ask, its spaces folded');
  assert.match(hits[2].textContent, /Said in the conversation/);
  same([...hits[2].querySelectorAll('[data-search-kinds] [data-in]')].map(i => i.dataset.in), [], 'and no icon repeats it');
  const fnd = [...res.querySelectorAll('[data-search-find]')];
  same(fnd.map(f => f.dataset.id), ['f-release']);
  assert.equal(fnd[0].querySelector('a[href*="session.html#id=3485aecb"]')?.textContent, 'A worker', 'a find carries its answer\'s links');
  assert.equal(res.querySelector('[data-search-tally]').textContent, '3 sessions · 1 find');

  res.querySelector('[data-search-reach]').click(); await tick(); for (let i = 0; i < 10 && data.sf.busy; i++) await tick();
  same(calls.filter(c => c[0] === 'sessions').at(-1), ['sessions', 'release', true], 'the reach chip reads every month');
  res.querySelector('[data-search-open-view]').click();
  same(searches.at(-1), { q: 'release', mode: 'sessions' }, 'the floor panel\'s Search takes it on the Sessions group');
});

test('an id, a link or a sha names its session; a sha also reads the commit across the estate', async () => {
  calls.length = 0;
  await search('3485aecb');
  const named = [...el.querySelectorAll('[data-search-named-hit]')];
  same(named.map(a => a.dataset.id), ['3485aecb']);
  assert.equal(named[0].getAttribute('href'), 'https://mehrlander.github.io/web-tools/pages/session.html#id=3485aecb', 'a named session opens at its start');
  assert.match(named[0].textContent, /Calls view worker/);
  assert.ok(calls.some(c => c[0] === 'commit' && c[2].includes(hub) && c[2].includes('mehrlander/web-tools-private')));
  assert.ok(calls.some(c => c[0] === 'sessions'), 'hex may also have been said');
  same([...el.querySelectorAll('[data-search-find]')].map(f => f.dataset.id), ['f-release'], 'a find whose answer links it');

  await search('abcdef1');
  same([...el.querySelectorAll('[data-search-named-hit]')].map(a => a.dataset.id), ['eeee5555']);
  assert.match(el.querySelector('[data-search-named-hit]').textContent, /web-tools@abcdef1 · Add the Release button/);

  calls.length = 0;
  await search('https://claude.ai/code/session_01SEATcontent');
  assert.equal(calls.some(c => c[0] === 'sessions' || c[0] === 'commit'), false, 'a link is looked up, not searched for');
  assert.equal(el.querySelector('[data-search-named-hit]').dataset.id, 'cccc3333');
  assert.equal(el.querySelector('[data-search-named-hit]').getAttribute('href'), 'https://mehrlander.github.io/web-tools/pages/session.html#id=cccc3333', 'a link marks nothing');
});

test('a tab tapped over the answer clears the box and shows the tab', async () => {
  await search('release');
  el.querySelector('[data-program-tab="changes"]').click();
  await settle();
  assert.equal(data.sfQ, '');
  assert.equal(window.__app.programTab, 'changes');
  assert.ok(shown(el.querySelector('[data-program-body]')));
  window.__app.programTab = ''; await tick(3);
});

test('clearing the box returns the tab, and a stale answer is dropped', async () => {
  // The second search answers first, and the first one's answer lands on it.
  const real = window.EstateSearch.sessions, answer = {};
  window.EstateSearch.sessions = ({ q }) => new Promise(r => { answer[q] = () => r({ indexed: 1, hits: [{ id: q, day: '2026-11-30', title: q, where: [{ in: 'title', text: q }] }] }); });
  data.sfQ = 'first'; const a = data.sfRun(true);
  data.sfQ = 'second'; const b = data.sfRun(true);
  await until(() => answer.first && answer.second, 'both searches asked');
  answer.second(); await b; answer.first(); await a; await settle();
  window.EstateSearch.sessions = real;
  assert.equal(data.sf.q, 'second');
  same([...el.querySelectorAll('[data-search-hit]')].map(h => h.dataset.id), ['second']);
  data.sfClear();
  await settle();
  assert.equal(shown(el.querySelector('[data-program-search-results]')), false);
  assert.ok(shown(el.querySelector('[data-program-body]')));
  same(problems, []);
});
