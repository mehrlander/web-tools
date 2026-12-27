// The session page when one of its reads fails. The real component and its kits
// (branch-brief.js, user-calls.js) read a fake GitHub that refuses one address
// at a time. Each part a refused read would have filled is named: left out in
// silence, a session shows no branch, no call or no answer where it has one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeLayout, makeWindow, mount, readerSettles, runLib, startAlpine, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const STORE = 'me/private', AT = '2026-10-15T10:00:00Z', RECORD = 'sessions/2026/10/2026-10-15-c0ffee01.json';
const NOW = STORE + ':' + RECORD.replace('.json', '.now.json'), ANSWERS = NOW.replace('.json', '.answers.jsonl');
const TWO = STORE + ':user-calls/c0ffee01-two.json', NOTES = 'me/widget:docs/notes.md';
const record = { schema: 13, short: 'c0ffee01', day: '2026-10-15', started: AT, ended: '2026-10-15T12:00:00Z', exchanges: 1,
  repos: [{ name: 'widget', branch: 'claude/x' }], prompts: [{ at: AT, text: 'ask' }], replies: [{ at: AT, text: 'reply' }], calls: [],
  files: { 'widget/lib/a.js': { edit: 1 } } };
const call = (slug) => ({ id: 'c0ffee01-' + slug, session: 'c0ffee01', slug, kind: 'decision', status: 'open', name: slug, question: slug + '?', created: AT });
const FILES = {
  [STORE + ':' + RECORD]: record,
  [NOW]: { headline: 'Two asks', asks: [{ id: 'q1', q: 'Merge it?', options: ['Yes', 'No'] }] },
  [ANSWERS]: '{"ask":"q1","answer":"Yes"}\n',
  [STORE + ':user-calls/c0ffee01-one.json']: call('one'),
  [TWO]: call('two'),
  [NOTES]: 'The notes.',
};
const ANSWERED = {
  'compare/**': { ahead_by: 1, behind_by: 0, total_commits: 1, commits: [], merge_base_commit: { sha: 'm' },
    files: [{ filename: 'lib/a.js', status: 'modified', additions: 1, deletions: 0, sha: 's1' }, { filename: 'docs/notes.md', status: 'added', additions: 1, deletions: 0, sha: 's2' }] },
  'pulls': [{ number: 7, title: 'The widget', state: 'open', body: '## Open threads\n\n1. 🟡 **Look at it**: now\n', html_url: 'https://github.com/me/widget/pull/7' }],
  'commits': [{ commit: { committer: { date: AT } } }],
};
const CALLS = '/repos/me/private/contents/user-calls';
const gh = fakeGH();
// What GitHub answers from here on: everything, or all but one address.
const refuse = (at) => {
  for (const o of [gh.files, gh.answers]) for (const k of Object.keys(o)) delete o[k];
  Object.assign(gh.files, FILES);
  Object.assign(gh.answers, ANSWERED);
  if (at) (at in FILES ? gh.files : gh.answers)[at] = 403;
};
const { window } = makeWindow({ html: '<html><body></body></html>' });
const notes = [];
fakeLayout(window);
Object.assign(window, { GH: gh.GH, TOKEN: 't', gh: { load: async () => {} }, claudeMark: { svg: () => '<svg></svg>' }, readAloud: {}, TitleTip: {},
  marked: { parse: (t) => '<p>' + t + '</p>' }, DOMPurify: { sanitize: (h) => h }, chatRender: { ready: async () => {} }, __note: (e, about) => notes.push(about.where + ': ' + about.why) });
const COMPONENT = 'lib/alpineComponents/session-brief.js';
await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/kits/closing-state.js', 'lib/kits/assistant-mark.js', 'lib/kits/session-render.js',
  'lib/kits/swipe-deck.js', 'lib/kits/linked-swiper.js', 'lib/kits/guide-render.js', 'lib/kits/user-calls.js', 'lib/kits/branch-status.js', 'lib/kits/branch-brief.js', 'lib/alpine-bundle.js',
  'lib/alpineComponents/file-review.js', 'lib/alpineComponents/user-call-form.js', 'lib/kits/last-write.js', 'lib/kits/call-answer.js']);
window.sessionExport = { index: () => ({ el: window.document.createElement('div') }) };

// The page over that GitHub, opened new as on a reload, and what it shows.
async function page(refused, o = {}) {
  refuse(refused); gh.requests.length = 0; notes.length = 0;
  window.BranchBrief.forget();
  runLib(window, 'lib/kits/session-record.js', COMPONENT);
  window.document.body.replaceChildren();
  const { el, data: d } = await mount(window, 'sessionBrief', { props: { id: 'c0ffee01', repo: STORE, path: RECORD, record, pane: 'overview', ...o } });
  await until(() => !d.loading && (d.err || ((o.lent || d.work.loaded) && !d.callsLoading)), 'the page to finish reading');
  return { d, el, sees: await readerSettles(el) };
}

test('a session whose reads all answer has nothing to say of them', async () => {
  const { d, sees } = await page();
  assert.doesNotMatch(sees, /could not be read|not read/i);
  assert.deepEqual([d.work.branches.length, d.work.views.length, d.work.asks.length, d.calls.length], [1, 1, 1, 2]);
  assert.match(sees, /Yes/, 'the ask shows its answer');
  assert.deepEqual(notes, []);
});

for (const [what, at, said] of [
  ['its branch\'s comparison', 'compare/**', /could not be read: x\b/i],
  ['its branch\'s pull requests', 'pulls', /could not be read: widget pull requests/i],
  ['one of its calls', TWO, /could not be read: c0ffee01-two\.json/i],
  ['the store of calls', CALLS, /could not be read: calls in private/i],
  ['the answers it was given', ANSWERS, /answers already given could not be read.*403/i],
  ['its action message', NOW, /action message could not be read.*403/i],
]) test('the page names what it lacks when GitHub refuses ' + what, async () => {
  const { sees } = await page(at);
  assert.match(sees, said);
  assert.match(sees, /403/, 'and why');
});

test('a branch whose pull requests did not read is not a branch without one', async () => {
  const line = (d) => Array.from(d.scopeRows[0].branches, (b) => [b.pr, b.word]);
  assert.deepEqual(line((await page()).d), [[7, 'pushed']]);
  assert.deepEqual(line((await page('pulls')).d), [[0, 'pull requests not read']]);
});

test('a slide of the app names the call it lacks too', async () => {
  assert.doesNotMatch((await page(undefined, { lent: true })).sees, /could not be read/i);
  assert.match((await page(TWO, { lent: true })).sees, /could not be read: c0ffee01-two\.json/i);
});

test('an answers file with a line cut short is not taken for no answer', async () => {
  const was = FILES[ANSWERS];
  FILES[ANSWERS] = was + '{"ask":"q1","ans';
  try {
    const { d, sees } = await page();
    assert.match(sees, /1 of the 2 answers already given could not be read/i);
    assert.deepEqual(Array.from(d.answers, (a) => a.answer), ['Yes'], 'the good line still answers its ask');
  } finally { FILES[ANSWERS] = was; }
});

test('a file whose last commit did not read is listed all the same', async () => {
  const { d, el } = await page('commits');
  assert.equal(d.workLeft, null, 'no date is asked for before the tab is opened');
  d.show('views');
  await until(() => el.querySelector('[data-view]'), 'the list');
  assert.match(d.workLeft.text, /could not be read: notes\.md date/i);
});

test('a document that did not read says so on its card, and is read again', async () => {
  const { d, el } = await page(NOTES);
  const card = () => el.querySelector('[data-md]')?.textContent || '';
  d.show('views');
  await until(card, 'the card');
  await until(() => /could not/i.test(card()), 'the reason');
  refuse();
  await d.fillView(d.work.views[0]);
  await until(() => /The notes\./.test(card()), 'the document');
});

test('a file whose branch did not read is not called unchanged', async () => {
  const { d, el } = await page('compare/**');
  d.show('files');
  const note = () => el.querySelector('[data-file-note]')?.textContent || '';
  await until(() => d.diffsState === 'read' && note() && !/Reading/.test(note()), 'the note');
  assert.match(note(), /could not be read/);
  assert.doesNotMatch(note(), /not in its branch/);
  refuse();
  window.BranchBrief.forget();
  d.show('files');
  await until(() => d.diffsState === 'read' && d._diffs?.has('widget/lib/a.js'), 'the change, on the next visit');
});

test('a refused record is said as refused, without a walk of the store', async () => {
  const { d } = await page(STORE + ':' + RECORD, { record: null });
  assert.match(d.err, /403/);
  assert.equal(gh.requests.some((r) => r.query.recursive), false);
  assert.deepEqual(notes, ['alpineComponents/session-brief.js: The session c0ffee01 is not shown'], 'and the page\'s record has it');
});

test('a session is timed to its first content, or to the message in its place, from its own opening in a deck', async () => {
  const marks = [];
  Object.assign(window, { __loadAsk: (v) => marks.push('ask ' + v), __loadReady: (...a) => marks.push(a.join(' ')) });
  const width = Object.getOwnPropertyDescriptor(window.Element.prototype, 'getBoundingClientRect');
  let left = 0;
  window.Element.prototype.getBoundingClientRect = () => ({ left, right: left + 390, width: 390, top: 0, bottom: 800, height: 800 });
  try {
    await page(); assert.deepEqual(marks.splice(0), ['session content content'], 'a page of its own is timed from its own opening');
    await page(null, { framed: true, lent: true }); assert.deepEqual(marks.splice(0), ['ask session', 'session content content']);
    await page(STORE + ':' + RECORD, { record: null }); assert.deepEqual(marks.splice(0), ['session content failed']);
    left = 5000;
    await page(null, { framed: true, lent: true }); assert.deepEqual(marks.splice(0), ['ask session'], 'a slide beside the one on screen is not waited for');
  } finally { Object.defineProperty(window.Element.prototype, 'getBoundingClientRect', width); delete window.__loadAsk; delete window.__loadReady; }
});

// lib/gh-auth.js puts its token form in place of the page at a refusal, unless
// the read is quiet.
test('a refused part never takes the page, and a refused record does', async () => {
  const asked = [], { req } = gh.GH.prototype;
  gh.GH.prototype.req = function (p, o) { asked.push([p, !!o?.quiet]); return req.call(this, p, o); };
  try {
    const { d } = await page(undefined, { record: null });
    d.show('views');
    await until(() => /The notes/.test(d.work.views[0]?.html), 'the document');
    d.show('files');
    await until(() => d.diffsState === 'read', 'the changes');
    const loud = asked.filter(([, quiet]) => !quiet).map(([p]) => p.split('?')[0]);
    assert.deepEqual(loud, ['contents/' + RECORD]);
    assert.ok(asked.length > 8);
  } finally { gh.GH.prototype.req = req; }
});

test('each part is read in a job that names it', async () => {
  const jobs = [];
  window.__job = (name, opts, fn) => { jobs.push(name); return (fn || opts)(); };
  try {
    await page();
    for (const what of ['open', 'topics', 'branches', 'action message', 'user calls']) assert.ok(jobs.includes('Session: ' + what), what);
  } finally { delete window.__job; }
});

test('the calls of a repository the session attached or pushed from are read too', async () => {
  gh.files['me/gadget:user-calls/c0ffee01-three.json'] = call('three');
  FILES['me/gadget:user-calls/c0ffee01-three.json'] = call('three');
  try {
    const { d } = await page(undefined, { record: { ...record, pushed: [{ name: 'gadget', branch: 'claude/y' }] } });
    assert.deepEqual(Array.from(d.calls, (c) => c.slug).sort(), ['one', 'three', 'two']);
  } finally { delete FILES['me/gadget:user-calls/c0ffee01-three.json']; }
});

test('a thread closing on content to take is an ask; one the session will do is not', async () => {
  const was = ANSWERED.pulls;
  ANSWERED.pulls = [{ ...was[0], body: '## Open threads\n\n1. ⌨️ **Paste this**: into the sheet\n2. 🟢 **Merge**: next\n3. 👁️\u200d🗨️ **Look**: at the page\n' }];
  try { assert.deepEqual(Array.from((await page()).d.work.asks, (a) => a.title), ['Paste this', 'Look']); } finally { ANSWERED.pulls = was; }
});

test('an answer that could not be saved posts no comment, and sent again posts one and links it', async () => {
  FILES[NOW].asks[0].links = [{ kind: 'pr', ref: 'me/widget#7' }];
  delete FILES[ANSWERS];
  const { d, el } = await page();
  let posts = 0, saves = 0;
  Object.assign(gh.answers, { '/user': { login: 'me' },
    'POST issues/7/comments': () => ({ html_url: 'https://github.com/me/widget/pull/7#issuecomment-' + ++posts }),
    'PUT contents/**': () => { if (!saves++) return 500; delete gh.answers['PUT contents/**']; return 409; } });
  const ask = d.now.asks[0];
  d.startAnswer(ask, 'Yes');
  await d.sendAnswer(ask);
  assert.match(d.answering.err, /Not sent/);
  assert.equal(posts, 0, 'the pull request says nothing of an answer that is not recorded');
  // Escape puts the note away and leaves whatever holds the page alone.
  await tick(2);
  const key = new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  let past = false;
  window.document.addEventListener('keydown', () => { past = true; }, { once: true });
  const field = el.querySelector('input[placeholder^="Add a note"]'), form = d.answering;
  field.dispatchEvent(key);
  assert.deepEqual([d.answering, past], [null, false]);
  d.answering = form;
  await d.sendAnswer(ask);
  assert.equal(d.answering, null);
  assert.equal(posts, 1);
  assert.match(gh.writes.at(-1).text, /"answer":"Yes"/);
  assert.match(d.answers.at(-1).comment, /issuecomment-1/);
  delete FILES[NOW].asks[0].links;
  FILES[ANSWERS] = '{"ask":"q1","answer":"Yes"}\n';
});

test('a view that is gone hears nothing more', async () => {
  const heard = [], add = window.addEventListener;
  window.addEventListener = function (type, fn, o) { if (o?.signal) heard.push([type, o.signal]); return add.call(this, type, fn, o); };
  try {
    const { d, el } = await page();
    await d.wireFactTip();
    window.Alpine.destroyTree(el);
    assert.deepEqual([...new Set(heard.map(([type]) => type))].sort(), ['keydown', 'resize']);
    assert.ok(heard.every(([, signal]) => signal.aborted));
  } finally { window.addEventListener = add; }
});
