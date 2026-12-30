// pages/inquiry.html and what it reads: InquiryRecords.read, which splits a
// record's sections into the page's parts, questionState, actors and inline
// in kits/inquiry-records.js; the page itself, drawn once over RECORD; and
// the Inquiries view's link to the page. Browser-free: the render is
// node/render/scenarios/inquiry-page.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fakeLayout, makeWindow, startAlpine, runLib, mount, until, tick, repoRoot, readerSees } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { privateDir, privateSkip } from '../private-root.mjs';

const src = (rel) => readFileSync(path.join(repoRoot, rel), 'utf8');

const RECORD = `---
id: sample-abc123
title: A sample inquiry
status: open
opened: 2026-12-01
program: sessions
---

# A sample inquiry

Goal: one page per inquiry, so the owner sees where it stands.

Some background, with [a sibling](other-def456.md).

## Questions

1. **First.** Which one?
   (A) this; (B) that.
2. **Second.** How?
3. **Third.** Not yet answered.
4. **Fourth.** Built only.

## Positions

- **Sessions standing session** (lead, [28cc5a0f](https://mehrlander.github.io/web-tools/pages/session.html#id=28cc5a0f)), 2026-12-02 08:50Z. A principle first.
  1. (B), because it is cheaper.
  2. As the record says.
- Search standing session ([a5dce315](https://mehrlander.github.io/web-tools/pages/session.html#id=a5dce315)), 2026-12-02: 1 (A). 2: by hand.

## Decisions

- 2026-12-03, 19:57Z, answering questions 1 and 2: "Please proceed."

## Landing

- [web-tools#1746](https://github.com/mehrlander/web-tools/pull/1746), question 2: built. Merged 2026-12-03.
- [web-tools#1761](https://github.com/mehrlander/web-tools/pull/1761), question 4: drafted, not merged.

## Related

- [other-def456](other-def456.md): a sibling record.

## Progress log

- 2026-12-01: Opened. Next: the Sessions standing session takes a position.
- 2026-12-03 19:57Z: Logged the go-ahead. Next: the owner signs off the wording, then a worker merges web-tools#1761.
- 2026-12-04: Linked a record. Next: unchanged.
`;

const STORE = 'mehrlander/web-tools-private';
const CALL = { id: 'c0ffee02-mats', session: 'c0ffee02', kind: 'decision', question: 'Ship it?', brief: 'Ready.', recommend: 'Ship it',
  materials: ['inquiries', 'tracker/inquiries'].map((d) => ({ kind: 'file', ref: `${STORE}@abc1234:${d}/sample-abc123.md` })) };
const gh = fakeGH({
  files: {
    [STORE + ':inquiries/sample-abc123.md']: RECORD.replace('Logged the go-ahead.', 'Logged the go-ahead ([0badcafe](https://mehrlander.github.io/web-tools/pages/session.html#id=0badcafe)).'),
    [STORE + ':user-calls/c0ffee02-mats.json']: CALL,
    [STORE + ':state/sessions.json']: { rows: [{ id: '0badcafe', agent: 'session_0Badcafe', started: '2026-12-02T07:15:00Z', ask: 'You are a worker. Goal: read the search logs.' }] },
  },
  answers: { 'pulls/1746': { number: 1746, state: 'closed', merged_at: '2026-12-03T00:00:00Z' }, 'pulls/1761': { number: 1761, state: 'open' }, '/user': { login: 'owner' } },
});
const PAGE = 'https://mehrlander.github.io/web-tools/pages/inquiry.html';
const { window } = makeWindow({ html: src('pages/inquiry.html'), url: PAGE + '#id=sample-abc123&q=1&pane=timeline' });
fakeLayout(window, { width: 1024 });
window.localStorage.setItem('ghToken', 't');
window.TOKEN = 't';
window.ResizeObserver = class { observe() {} disconnect() {} };
window.GH = gh.GH;
window.gh = { load: async (p) => { runLib(window, 'lib/' + p); } };
let ready;
window.__depsReady = new Promise((r) => { ready = r; });   // as lib/start.js does
await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpineComponents/inquiry-brief.js']);
// Run in this realm, so its lists compare with the ones written here.
new Function('window', src('lib/kits/inquiry-records.js'))(window);
const R = window.InquiryRecords;

test('read splits the sections into the page\'s parts', () => {
  const r = R.read(RECORD, { programs: ['Sessions', 'Content'] });
  assert.equal(r.id, 'sample-abc123');
  assert.equal(r.goal, 'one page per inquiry, so the owner sees where it stands.');
  assert.match(r.intro, /^Some background/);
  assert.deepEqual(r.questions.map((q) => [q.n, q.title]), [[1, 'First'], [2, 'Second'], [3, 'Third'], [4, 'Fourth']]);
  assert.match(r.questions[0].text, /\(A\) this; \(B\) that\./);
  const [keeper, search] = r.positions;
  assert.deepEqual([keeper.who, keeper.date, keeper.time], ['Sessions standing session', '2026-12-02', '08:50']);
  assert.equal(keeper.intro, 'A principle first.');
  assert.deepEqual(keeper.answers, { 1: '(B), because it is cheaper.', 2: 'As the record says.' });
  assert.deepEqual(keeper.sessions, ['28cc5a0f']);
  assert.equal(search.who, 'Search standing session');
  assert.deepEqual(Object.keys(search.answers), ['1', '2'], 'a run written inline is split by number');
  assert.equal(search.answers[2], 'by hand.');
  assert.deepEqual(r.decisions[0].qs, [1, 2]);
  assert.equal(r.decisions[0].time, '19:57');
  assert.deepEqual(r.landing.map((l) => [l.prs[0].n, l.qs, l.merged]), [[1746, [2], true], [1761, [4], false]]);
  assert.deepEqual(r.related.map((x) => x.id), ['other-def456']);
});

test('the Next is the last real one, and its actors are named in order', () => {
  const r = R.read(RECORD, { programs: ['Sessions'] });
  assert.equal(r.log.length, 3);
  assert.ok(r.log[2].same, '"unchanged" carries the earlier Next');
  assert.equal(r.next.date, '2026-12-03');
  assert.equal(r.next.time, '19:57');
  assert.equal(r.next.last, '2026-12-04');
  assert.deepEqual(r.next.actors.map((a) => a.kind), ['owner', 'worker']);
  assert.deepEqual(R.actors('the Sessions standing session briefs a worker').map((a) => [a.kind, a.label]), [['program', 'Sessions'], ['worker', 'worker']]);
  assert.deepEqual(R.actors('CI on #1768, then Content merges it', ['Content']).map((a) => a.label), ['Content']);
  assert.deepEqual(R.actors('the Domain lead opens the move').map((a) => [a.kind, a.label]), [['program', 'Domain']]);
  assert.deepEqual(R.actors('that session fixes these; the owner merges it').map((a) => a.kind), ['other', 'owner']);
  const turns = (t) => R.actors(t).map((a) => [a.label, a.then]);
  assert.deepEqual(turns('the owner decides it; the Sessions standing session then lands it. The Bach standing session reports.'), [['the owner', false], ['Sessions', true], ['Bach', false]]);
  assert.deepEqual(turns('the Alignment standing session redrafts both, then the owner approves. (Written by a worker of the Bach standing session.)'), [['Alignment', false], ['the owner', true]]);
  assert.deepEqual(turns('the owner decides the edit, then questions 2 and 3. (Written by a worker of the Bach standing session.)'), [['the owner', false]]);
});

test('a question\'s state comes from the positions, decisions and landing that name it', () => {
  const r = R.read(RECORD);
  const st = (n, merged) => R.questionState(r, n, merged);
  assert.equal(st(1), 'decided');
  assert.equal(st(2), 'landed', 'the Landing item says Merged');
  assert.equal(st(3), 'open');
  assert.equal(st(4), 'building');
  assert.equal(st(4, (p) => p.n === 1761), 'landed', 'a live merge outranks the record\'s words');
  assert.equal(st(2, () => false), 'decided', 'a live reading of unmerged outranks "Merged" too');
  // An item naming no question lands them all only on a closed record.
  const closed = R.read(RECORD.replace('status: open', 'status: closed').replace('question 2: built', 'built'));
  assert.equal(R.questionState(closed, 3), 'landed');
  assert.equal(R.questionState(R.read(RECORD.replace('question 2: built', 'built')), 3), 'open');
});

test('refs: questions, sessions, pull requests and calls are each read once', () => {
  assert.deepEqual(R.questionRefs('questions 1 to 3, and question 7 (A); questions 4 and 5'), [1, 2, 3, 4, 5, 7]);
  assert.deepEqual(R.sessionRefs('[x](https://claude.ai/code/session_01Abc) and session.html#id=28cc5a0f and again session.html#id=28cc5a0f'),
                   ['session_01Abc', '28cc5a0f']);
  assert.deepEqual(R.prRefs('web-tools#1761 and https://github.com/mehrlander/web-tools/pull/1761 and `budget-drs#82`')
    .map((p) => p.repo + '#' + p.n), ['mehrlander/web-tools#1761', 'mehrlander/budget-drs#82']);
  assert.deepEqual(R.callIds('session.html#id=b6657a7c&user-call=b6657a7c-find-session-log-step'), ['b6657a7c-find-session-log-step'],
                   'a slug that already carries the short id is not prefixed twice');
});

test('inline escapes the text, and a sibling record links to its inquiry page', () => {
  const h = R.inline('See [other](other-def456.md), `a<b>` and **bold** <script>.', { page: 'P#id=', blob: 'B/' });
  assert.match(h, /href="P#id=other-def456" data-inq="other-def456"/);
  assert.match(h, /<code[^>]*>a&lt;b&gt;<\/code>/);
  assert.match(h, /<strong>bold<\/strong>/);
  assert.doesNotMatch(h, /<script>/);
  assert.equal(R.inline('a \\"boon\\" and \\*not em\\* and `\\"`'), 'a &quot;boon&quot; and *not em* and <code class="font-mono text-[0.9em] leading-none">\\&quot;</code>', 'an escaped mark stands alone, outside code');
  assert.match(R.inline('[doc](../../docs/x.md)', { blob: 'B/' }), /href="B\/\.\.\/\.\.\/docs\/x\.md"/);
});

const dir = privateDir(R.DIR);
test('every record on disk reads whole, and each open one names a Next', { skip: !dir && privateSkip(R.DIR) }, () => {
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.md'))) {
    const r = R.read(readFileSync(path.join(dir, f), 'utf8'));
    assert.equal(r.id + '.md', f);
    for (const q of r.questions) assert.ok(Number.isInteger(q.n) && q.n >= 0, f + ' question ' + q.n);
    if (r.status === 'open' && r.log.length) assert.ok(r.next, f + ' has no Next in its log');
    for (const q of r.questions) assert.ok(['open', 'positioned', 'decided', 'building', 'landed'].includes(R.questionState(r, q.n)), f);
  }
});

const { document } = window;
const $ = (q, el = document) => el.querySelector(q);
const part = (name) => $(`[data-part="${name}"]`);
const words = (el) => el.textContent.replace(/\s+/g, ' ').trim();

test('the page owns the address and mounts inquiryBrief behind its ready gate', async () => {
  assert.equal(gh.requests.length, 0, 'nothing is read before the gate opens');
  ready();
  await until(() => part('timeline'), 'the timeline');
  for (const name of ['head', 'next', 'questions', 'timeline']) assert.ok(part(name), name);
  assert.equal(document.title, 'A sample inquiry · Inquiry');
  assert.equal($('[data-row="q1"]').getAttribute('aria-current'), 'true', 'the question the address names');
  const page = window.Alpine.$data($('[x-data="inquiryPage"], [x-data="inquiryPage()"]'));
  const at = (address) => { window.history.replaceState(null, '', PAGE + address); return structuredClone(page.resolve()); };
  assert.deepEqual(at('#gh=o/r@b:x/y.md&q=3&pane=record'), { kind: 'path', spec: 'o/r@b:x/y.md', label: 'o/r@b:x/y.md', at: { q: '3', pane: 'record' } });
  assert.deepEqual(at('?gz=abc&pane=nonsense'), { kind: 'gz', gz: 'abc', at: { q: '', pane: '' } });
  assert.deepEqual(at('?id=sample-abc123.md'), { kind: 'id', id: 'sample-abc123', label: 'sample-abc123', at: { q: '', pane: '' } });
  at('#id=sample-abc123&q=1&pane=timeline');
  const brief = window.Alpine.$data(document.getElementById('mount'));
  for (const name of ['decisions', 'landing', 'related']) {
    brief.part = name; brief.q = null;
    assert.ok(await until(() => part(name)), name);
  }
  for (const name of ['sessions', 'record']) {
    brief.pane = name;
    assert.ok(await until(() => part(name).style.display !== 'none'), name);
  }
  brief.pane = 'timeline'; brief.part = ''; brief.q = 1;
  await until(() => part('options'), 'question 1');
});

test('a link to another question or panel of the record already open turns to it', async () => {
  const mounted = document.getElementById('mount'), brief = window.Alpine.$data(mounted);
  const follow = async (hash) => { window.history.replaceState(null, '', PAGE + hash); window.dispatchEvent(new window.Event('hashchange')); await tick(); };
  await follow('#id=sample-abc123&q=4&pane=sessions');
  assert.deepEqual([brief.q, brief.pane, window.location.hash], [4, 'sessions', '#id=sample-abc123&q=4&pane=sessions']);
  await follow('#id=sample-abc123&q=1');
  assert.deepEqual([brief.q, brief.pane], [1, 'questions']);
  assert.equal(document.getElementById('mount'), mounted, 'and the record is not read again');
  brief.pane = 'timeline';
  await until(() => part('options'), 'question 1');
});

// The Inquiries view's own component, its rows given and its list not drawn.
let view;
const Stand = { data: (_, f) => { view = f; } };
new Function('window', 'document', 'Alpine', src('lib/alpineComponents/inquiries.js'))(window, { addEventListener: (_, f) => f(), createElement: (t) => document.createElement(t) }, Stand);
const inquiries = (rows) => Object.assign(view(), { rows, by: [], shut: {}, status: '', loading: false });
const ROW = { id: 'sample-abc123', name: 'sample-abc123', title: 'A sample inquiry', status: 'open', program: '', questions: 4, opened: '2026-12-01', latest: { date: '2026-12-04' }, file: 'inquiries/sample-abc123.md' };

test('the Inquiries view links each row and card to the page', () => {
  const c = inquiries([ROW]);
  for (const [html, what] of [[c.rowHtml(ROW, false), 'the row'], [c.briefOpts(ROW).tailHtml, 'the card']]) {
    const el = document.createElement('div');
    el.innerHTML = html;
    assert.equal($('a[data-inquiry-page="sample-abc123"]', el)?.href, PAGE + '?standalone=1#id=sample-abc123', what + ', on its own, not forwarded into the app');
    assert.equal($('[data-subject]', el), null, what + ' of a record about nothing in particular');
    for (const [subject, label, tip, icon] of [['view:calls', 'calls', 'About the calls view', 'ph-app-window'], ['page:pages/turn.html', 'turn', 'About pages/turn.html', 'ph-file-html']]) {
      el.innerHTML = what === 'the row' ? c.rowHtml({ ...ROW, subject }, false) : c.briefOpts({ ...ROW, subject }).headHtml;
      assert.deepEqual([words($('[data-subject]', el)), $('[data-subject]', el).dataset.titleTip], [label, tip], what);
      assert.ok($('[data-subject] i.' + icon, el), what);
    }
  }
});

test('a strip card, a call\'s record material and the timeline reach the page', async () => {
  const card = document.createElement('div');
  document.body.append(card);
  inquiries([ROW]).fill('sample-abc123', card);
  await until(() => $('[data-part="questions"]', card), 'the inquiry page on a strip card');
  assert.ok($('a[data-inquiry-page="sample-abc123"]', card), 'with its link to the page');
  card.remove();
  runLib(window, 'lib/alpine-bundle.js', 'lib/alpineComponents/user-call-form.js');
  const form = await mount(window, 'userCallForm', { props: { src: STORE + ':user-calls/c0ffee02-mats.json' } });
  await until(() => form.data.c && form.data.mats.length, "the call's materials");
  for (const m of form.data.mats) assert.equal(m.href, PAGE + '#id=sample-abc123', m.label);
  assert.equal(form.data.mats.length, 2, 'at either folder');
  form.done();
  const brief = briefOf(R.read(gh.files[STORE + ':inquiries/sample-abc123.md']));
  await brief.loadSessions();
  assert.deepEqual(brief.events().filter((e) => e.kind === 'session').map((e) => [e.time, e.chip.label, e.html.replace(/<[^>]*>/g, '')]),
    [['07:15', '0badcafe', 'started: read the search logs.']], 'a taking-part session\'s start joins the timeline');
});

test('the timeline marks untimed entries, drops a brief\'s preamble, and a tap marks a session', async () => {
  assert.match(words(part('timeline')), /08:50Z.*during the day.*Search standing.*took a position/, 'untimed entries sit under "during the day", a time is marked UTC');
  const { askOf } = briefOf(R.read(RECORD));
  assert.equal(askOf('You are a worker session started by the lead. Build pages/inquiry.html from the record, as the session page is built.'),
               'Build pages/inquiry.html from the record, as the session page is built.');
  assert.equal(askOf('You are a worker session started by the lead. Ground rules: invoke /portable:def'), '', 'a cut fragment is dropped');
  assert.equal(askOf('You are a worker. Goal: one page per inquiry.'), 'one page per inquiry.');
  assert.equal(askOf('Okay, a plain ask.'), 'Okay, a plain ask.');
  const brief = window.Alpine.$data(document.getElementById('mount'));
  const entry = [...part('timeline').querySelectorAll('li')].find((li) => li.dataset.who);
  entry.click();
  assert.equal(brief.hot, entry.dataset.who, 'a tap marks a session on touch screens');
  entry.click();
  assert.equal(brief.hot, '', 'and a second tap clears it');
  assert.ok(![...part('sessions').querySelectorAll('.h-2')].some((el) => el.dataset.titleTip), 'the span dates are text, not a tip');
});

// Owner, 2026-12-24: "scrolling is held inside the container. I think each
// question needs a tighter height budget."
test('the frame has a measured height, and the list and the open question each scroll inside it', () => {
  const brief = window.Alpine.$data(document.getElementById('mount'));
  assert.ok(brief.fit > 0);
  assert.equal(part('frame').style.height, brief.fit + 'px');
  assert.ok(part('questions').classList.contains('overflow-y-auto'), 'the list scrolls by itself');
  const title = $('[data-row="q1"] [data-part="question-title"]');
  assert.equal(words(title), 'First');
  // own way: jsdom lays nothing out, so the class is what says how many lines
  assert.ok(title.classList.contains('line-clamp-2'), 'a question takes two lines at most in the list');
  const after = (a, b) => Boolean(a.compareDocumentPosition(b) & window.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.ok(!part('next').closest('aside, main, article'), 'Next stands at the foot, outside what scrolls');
  const open = $('[data-part="detail"] [data-key="q1"]'), body = $('[data-part="detail-body"]', open), head = $('[data-ls="head"]');
  assert.ok(after(head, body) && !body.contains(head) && words(head).includes('1/' + brief.rows().length), 'the title and the count stay above what scrolls');
  for (const el of [part('options'), part('position'), ...[/Which one/, /Please proceed/].map((re) => [...open.querySelectorAll('*')].findLast((x) => re.test(x.textContent)))]) assert.ok(body.contains(el));
});

// Owner, 2026-12-27, of the panels: "I want the placement of drop downs not to
// do that kind of thing where it's thrown off into some other part of the page."
test('a part\'s panel is placed from the icon that opens it, and starts with the part\'s name', async () => {
  const brief = window.Alpine.$data(document.getElementById('mount'));
  const place = window.PanelTip.place, from = [], width = [];
  window.PanelTip.place = (el, tip, opts) => { from.push(el.dataset.row); width.push(opts.width); return place(el, tip, opts); };
  brief.pane = 'questions';
  for (const name of ['landing', 'related']) {
    $(`[data-part="parts"] [data-row="${name}"]`).click();
    await until(() => from.at(-1) === name && /top:\s*\d/.test(part('part-panel')?.style.cssText || ''), name + ' placed');
    assert.match(words(part('part-title')).toLowerCase(), new RegExp('^' + name));
    assert.equal(brief.at().key, 'q1', 'the question open keeps its place');
  }
  assert.ok(width.every((w) => w <= 360));
  const root = document.getElementById('mount'), before = from.length;
  Object.defineProperty(root, 'clientWidth', { configurable: true, value: 900 });
  window.dispatchEvent(new window.Event('resize'));
  await until(() => brief.across === 900 && from.length > before, 'placed again at the new width');
  delete root.clientWidth;
  window.dispatchEvent(new window.Event('resize'));
  await until(() => brief.across === 1024, 'the width put back');
  $('[data-part="parts"] [data-row="related"]').click();
  await until(() => !part('part-panel'), 'a second tap closes it');
  window.PanelTip.place = place;
});

test('the tabs show one thing at a time in the list\'s place', async () => {
  const brief = window.Alpine.$data(document.getElementById('mount'));
  for (const name of ['sessions', 'timeline']) {
    $(`[data-flair="${name}"]`).click();
    await until(() => part('panel') && part(name).style.display !== 'none', name);
    assert.deepEqual([...document.querySelectorAll('[role="tab"][aria-selected="true"]')].map((t) => t.dataset.flair), [name]);
    assert.ok(part('list-detail').parentElement.contains(part('panel')), 'over the list, clear of the head and Next');
  }
  $('[data-flair="questions"]').click();
  await until(() => !part('panel'), 'back to the questions');
  assert.equal(brief.at().key, 'q1', 'on the question left open');
});

// Owner, 2026-12-29: "Possibly we should give some more information along with
// the question ... do we have a position on these questions and that sort of thing?"
test('a question\'s row gives its words, what it waits on and who has answered', () => {
  const row = (n) => readerSees($(`[data-row="q${n}"]`)), brief = window.Alpine.$data(document.getElementById('mount'));
  for (const n of [1, 2]) {
    const who = [...document.querySelectorAll(`[data-row="q${n}"] [data-who]`)].map((el) => el.dataset.who);
    assert.ok(who.length && /Search/.test(row(n)), 'the sessions that answered question ' + n);
    assert.equal(who.join(), brief.answerers(n).map((c) => c.key).join(), 'marked with their chips on the card');
    assert.ok(row(n).includes(brief.wordsOf(brief.rec.questions.find((q) => q.n === n))));
  }
  assert.match(row(3), /No position yet/);
  assert.match(row(2), /Landed/);
  assert.equal($('[data-row="q2"] [data-part="waits"]'), null);
});

// Owner, 2026-12-25: "If it's a list detail concept it shouldn't need to use the
// takeover. It should have a panel bottom half for viewing each item, and then
// opportunity to break that out into takeover if desired."
test('on a phone an open row\'s card stands under the list, opens full screen in the deck, and Back undoes each step', async () => {
  const brief = window.Alpine.$data(document.getElementById('mount'));
  const was = { q: brief.q, part: brief.part, wide: brief.wide };
  const shows = () => [!part('questions').classList.contains('hidden'), !part('detail').classList.contains('hidden!'), !!deck()];
  const deck = () => [...document.querySelectorAll('[data-part="card"]')].find((el) => !document.getElementById('mount').contains(el));
  const head = () => words($('[data-ls="head"]'));
  // The key open, then the list, the card and the deck: shown or not.
  const is = (key, ...want) => until(() => brief.at().key === key && shows().join() === want.join(), key + ' open, showing ' + want);
  const high = window.innerHeight;
  const size = async (h, short) => { window.innerHeight = h; window.dispatchEvent(new window.Event('resize')); await until(() => brief.short === short, 'the frame measured'); brief.wide = false; };
  brief.wide = false;
  brief.shut();
  await is('', true, false, false);
  $('#q2').click();
  await is('q2', true, true, false);
  await until(() => head().includes('2/' + brief.rows().length), 'the card counted among all of them, as full screen counts');
  $('[data-row="landing"]').click();
  await until(() => part('part-panel'), 'a part over it');
  await is('q2', true, true, false);
  brief.closePart();
  $('[data-part="detail"] [data-swipe-cards]').click();
  await is('q2', true, true, true);
  window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  await is('q3', true, true, true);
  window.history.back();   // to the list, on the question read last
  await is('q3', true, true, false);
  assert.match(window.location.hash, /q=3/, 'and the address names it');
  window.history.back();
  await is('', true, false, false);
  await size(400, true);   // too low for the list and a card
  $('#q2').click();
  await is('q2', false, true, false);
  $('[data-part="panel-close"]').click();
  await is('', true, false, false);
  await size(high, false);
  Object.assign(brief, was);
});

const withPositions = (qs, positions, decisions = '') => R.read(`---
id: parts-abc123
title: Parts
status: open
opened: 2026-12-01
---
# Parts

## Questions

${qs}

## Positions

${positions}

## Decisions

${decisions}
`);
const QS = '1. **First.** (A) this; (B) that. Route: *owner*, after a look.\n2. **Second.** How?\n   (A) One.\n   (B) (A) and more.\n   What holds it.\n3. **Third.** Why?';

test('one position on several questions is split at its own headings, each answer once', () => {
  const [p] = withPositions(QS, `- **2026-12-18, Gemini (session \`b0b51147\`), Questions 1 to 3:**

  **Question 1: A table.** Kept whole.

  | a | b |
  | --- | --- |
  | 1 | 2 |

  **Question 2:** Recommend **(B)**.
  - a nested point

  - **Both (Questions 1 and 3):** one answer.`).positions;
  assert.deepEqual([p.who, p.date, p.by], ['Gemini', '2026-12-18', ['b0b51147']]);
  assert.deepEqual(p.parts.map((x) => x.qs), [[1], [2], [1, 3]]);
  assert.match(p.parts[0].text, /^\*\*A table\.\*\* Kept whole\.\n\n\| a \| b \|/);
  assert.doesNotMatch(p.answers[2], /A table/);
});

test('a lead with two times, a note and a colon in a time ends where its sentence does', () => {
  const [p, q, r] = withPositions(QS, `- **Content standing session**, 2026-12-22 00:10Z and 00:31Z (the turns linked above), before this. Its reply bears on question 2.
- **The lead, 2026-12-23, on question 3**: (A), as steps.
  1. One.
  2. Two.
- **The lead, 2026-12-24, on question 3**: (A), for two reasons.
  - Question 1: settled.
  - Question 2: as before.`).positions;
  assert.equal(p.note, 'and 00:31Z (the turns linked above), before this');
  assert.equal(p.body, 'Its reply bears on question 2.');
  assert.deepEqual(r.parts.map((x) => x.qs), [[3]], 'nor are bullets that name them');
  assert.deepEqual(q.parts.map((x) => x.qs), [[3]], 'steps under a one-question lead are not answers to questions 1 and 2');
});

test('an open user call under Decisions decides nothing yet', () => {
  const call = '- 2026-12-03, [Pick?](https://x.io/pages/user-call.html#src=o/r:user-calls/ab-c.json), question 1: ';
  assert.equal(R.questionState(withPositions(QS, '', call + 'open.'), 1), 'open');
  assert.equal(R.questionState(withPositions(QS, '', call + 'closed `Take`.'), 1), 'decided');
});

test('markdown renders blocks and lets no markup or script address through', () => {
  const h = R.markdown('Lead\n\n| a | `x|y` |\n| --- | --- |\n| <img src=x onerror=1> | 2 |\n\n1. one\n   - **in**\n2. two\n\n[bad](javascript:alert(1)) [ok](https://e.org)');
  assert.match(h, /<table[\s\S]*<code[^>]*>x\|y<\/code>/);
  assert.match(h, /<ol[^>]*start="1">[\s\S]*<ul[\s\S]*<strong>in<\/strong>[\s\S]*two/);
  assert.doesNotMatch(h, /<img|href="javascript/);
  assert.match(h, /href="https:\/\/e\.org"/);
});

test('questions answered in one paragraph are told apart, and a list of steps answers none', () => {
  const [p, q] = withPositions(QS, `- 2026-12-22, Bach's standing session. Question 3: one page. It is short. Question 2: (A), as before.
- **Bach**, 2026-12-22, on the plan. It has four steps:

  1. One.
  2. Two.
  3. Three.
  4. Four.`).positions;
  assert.equal(p.answers[3], 'one page. It is short.');
  assert.equal(p.answers[2], '(A), as before.');
  assert.deepEqual(q.parts, []);
  assert.match(q.body, /four steps:[\s\S]*4\. Four\./);
});

// The component itself, its methods run on a record with no page drawn.
const briefOf = (rec, programs = []) => {
  let made;
  const Alpine = { data: (_, f) => { made = f; } };
  new Function('window', 'document', 'Alpine', src('lib/alpineComponents/inquiry-brief.js'))(window, { addEventListener: (_, f) => f() }, Alpine);
  return Object.assign(made({}), { rec, programs });
};

test('an answer to several questions is written out once, under the first, and the others link to it', () => {
  const b = briefOf(withPositions(QS, `- **Content standing session**, 2026-12-02. All of it.
  - **Question 1:** (A), as built.
  - **Questions 2 and 3:** one answer to both.`));
  assert.deepEqual([1, 2, 3].map((n) => b.drawn(n).map((a) => a.text)), [['(A), as built.'], ['one answer to both.'], []]);
  assert.deepEqual(b.answersFor(3).map((a) => [a.under, a.qs]), [[2, [2, 3]]]);
  assert.match(b.cellHtml(b.answersFor(3)), /under question 2/);
});

test('options, the route and the picks are read from a question and its answers', () => {
  const r = withPositions(QS, '');
  assert.deepEqual(r.questions[0].options, [{ key: 'A', text: 'this' }, { key: 'B', text: 'that.' }]);
  assert.deepEqual(r.questions[0].route, { kind: 'owner', text: '*owner*, after a look' });
  assert.deepEqual(r.questions[1].options.map((o) => o.text), ['One.', '(A) and more.'], 'an option that names another stays whole');
  assert.equal(r.questions[1].after, 'What holds it.');
  const keys = ['A', 'B', 'C'];
  assert.deepEqual(R.picks('**The name:** (A), as before.', keys), ['A']);
  assert.deepEqual(R.picks('I recommend **(B)**.', keys), ['B']);
  assert.deepEqual(R.picks('(A) or (C), either works.', keys), []);
  assert.deepEqual(R.picks('Between (A) and (B).', keys), []);
});

test('the list keeps the record\'s order, and a wide frame opens on what waits on the owner', () => {
  const qs = QS.replace('**Third.** Why?', '**Third.** Why? Route: *owner*.');
  const b = briefOf(withPositions(qs, '', '- 2026-12-03, question 1: "Take it."'));
  assert.deepEqual(b.rec.questions.filter((x) => b.waits(x)).map((x) => x.n), [3], 'a decided question no longer waits');
  const next = (who) => briefOf(withPositions(qs, '', `- 2026-12-03, question 1: "Take it."\n\n## Progress log\n\n- 2026-12-04 09:00Z: Asked. Next: ${who} answers question 2.`));
  const waiting = (x) => x.rec.questions.filter((qu) => x.waits(qu)).map((qu) => qu.n);
  assert.deepEqual([waiting(next('the owner')), waiting(next('a worker'))], [[2, 3], [3]], 'the question the last entry leaves to the owner waits too');
  assert.deepEqual(b.rows().slice(0, 3).map((x) => x.n), [1, 2, 3]);
  assert.equal(b.at().key, '', 'a phone opens on the list');
  b.wide = true;
  assert.equal(b.at().key, 'q3');
  b.q = 2;
  assert.equal(b.at().key, 'q2');
});

test('a question numbered 0 opens, and the page opens on the list where none is named', () => {
  const b = briefOf(withPositions(QS.replace('1. **First.**', '0. **First.**'), '- **Content standing session**, 2026-12-02. All.\n  - **Questions 0 and 2:** one answer.'));
  assert.equal(b.at().key, '');
  assert.deepEqual([b.drawn(0).length, b.drawn(2).length, b.answersFor(2)[0].under], [1, 0, 0]);
  b.q = 0;
  assert.equal(b.at().key, 'q0');
});

test('Compare has a column a session and says whether their picks agree', () => {
  const b = briefOf(withPositions(QS, `- **Content standing session**, 2026-12-02. One to one.
  1. (A), it is built.
  2. (B), more.
- **Code standing session**, 2026-12-03. One to one.
  1. (B), cheaper.
  2. (A), less.
- **Content standing session**, 2026-12-04, on question 1: (B), after Code's.`));
  const t = b.table();
  assert.deepEqual(t.authors.map((a) => [a.chip.label, a.first, a.last]), [['Content standing', '2026-12-02', '2026-12-04'], ['Code standing', '2026-12-03', '2026-12-03']]);
  assert.deepEqual(t.rows.map((r) => r.verdict), ['same', 'differ', ''], 'a session is read by its newest answer');
  assert.equal(t.rows[0].cells['program:content'].length, 2);
  b.events = () => []; b.people = () => [];
  assert.ok(!b.flairs().some((x) => x.key === 'compare'), 'no table on a phone');
  b.wide = true;
  assert.ok(b.flairs().some((x) => x.key === 'compare'));
  const [q1] = b.rec.questions;
  assert.deepEqual([b.columns({ qu: q1 }, 700), b.columns({ qu: q1 }, 720), b.columns({ qu: null }, 720)], [false, true, false], 'the answers stand beside the question where its card has room');
});

test('an answer\'s first words keep what it holds and mark what is cut', () => {
  const b = briefOf(R.read(RECORD));
  assert.equal(b.opening('**Keep** all of lib/*.js and docs/*.md. The rest goes.'), 'Keep all of lib/*.js and docs/*.md. …');
  assert.equal(b.opening('Yes.'), 'Yes.');
});

test('Next shows the record\'s own words, with what it points back to before them', () => {
  const next = (n) => Object.assign(briefOf(R.read(RECORD)), { rec: { questions: [], next: n } });
  const plain = next({ next: 'the owner decides the names.', text: '', lead: '' });
  assert.equal(plain.nextWords(), 'the owner decides the names.');
  const back = next({ next: 'the owner answers those two.', text: 'An aside. Two points are open. Both are small.', lead: '' });
  assert.equal(back.nextWords(), 'Two points are open. Both are small. … the owner answers those two.');
  assert.match(back.nextHtml(), /data-part="next-lead">Two points are open\. Both are small\.<\/div>the owner answers those two\./);
});

test('every record on disk draws each answer once and loses none', { skip: !dir && privateSkip(R.DIR) }, () => {
  window.RepoAddress ||= { github: { blob: (r, ref, p) => 'https://github.com/' + r + '/blob/' + ref + '/' + p } };
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.md'))) {
    const rec = R.read(readFileSync(path.join(dir, f), 'utf8')), b = briefOf(rec);
    const known = rec.questions.map((q) => q.n), drawn = known.flatMap((n) => b.drawn(n)).length;
    assert.equal(drawn, rec.positions.flatMap((p) => p.parts.filter((a) => a.qs.some((n) => known.includes(n)))).length, f);
    b.wide = true;
    assert.ok(b.at().key, f + ' opens on nothing');
    for (const r of b.table().rows) for (const as of Object.values(r.cells)) assert.match(b.cellHtml(as), /<span/, f);
    for (const q of rec.questions) assert.doesNotMatch(b.md(q.stem) + b.answersFor(q.n).map((a) => b.md(a.text)).join(''), /<script|href="javascript/i, f);
  }
});

// A list a position numbers for itself, as in matters-gz4meg on 2026-12-16 and
// 2026-12-23, whose fifth item, "History", read as the answer to question 5.
const OWNQS = '1. **Which edits carry a matter.** (A) Every edit; (B) some.\n2. **Kinds of matter.** (A) None. (B) A small set, such as correction.\n3. **Storage.** Fields or a file per matter?';
const reads = (text) => { const [p] = withPositions(OWNQS, text).positions; return [p.parts.map((a) => [a.qs, a.text.split('\n')[0]]), p.general.length]; };

test('a list a position numbers for itself answers no question, or the one its lead names', () => {
  assert.deepEqual(reads(`- **Words standing session, 2026-12-23, on one held unit.** Counts below.
  1. **One unit: yes.** One record should carry the title.
  2. **Sizing.** Four documents change.
  3. **History:** releases replaced.`), [[], 4], 'every item stays in the whole position');
  const [p] = withPositions(OWNQS, `- **Words standing session, 2026-12-16, question 2** (its sections):
  1. **The pairs:** its title.
  2. **What landing needs:** the others.
  3. **History:** releases replaced.`).positions;
  assert.deepEqual(p.parts.map((a) => a.qs), [[2]]);
  assert.match(p.parts[0].text, /History/, 'whole, under the question the lead names');
});

test('a numbered list answers the questions where it refers to them, skips, or says so', () => {
  assert.deepEqual(reads(`- **Code standing session, 2026-12-15.**
  1. (B), as built.
  2. **Kinds.** None yet.
  3. Unchanged.`)[0].map((a) => a[0]), [[1], [2], [3]], 'an item that says nothing of its question goes with the rest');
  assert.deepEqual(reads(`- **Code standing session, 2026-12-15.** One to one.
  1. **Sizing.** Yes.
  2. **History.** No.`)[0].map((a) => a[0]), [[1], [2]]);
  assert.deepEqual(reads(`- **Code standing session, 2026-12-15.**
  1. Yes.
  3. No.`)[0].map((a) => a[0]), [[1], [3]], 'a list of one\'s own does not skip');
  assert.deepEqual(reads(`- **Code standing session, 2026-12-15.**
  1. **Sizing.** Yes.
  2. **Questions 2 and 3:** one file.`), [[[[2, 3], 'one file.']], 1], 'an item that names its questions answers those');
});

test('each written form of a pick marks its option, in the chips and in Compare', () => {
  const keys = ['A', 'B', 'C', 'D'];
  for (const [text, want] of [
    ['answered (A).', ['A']],
    ['(A)', ['A']],
    ['**(A), with a smaller phase 1.** Keep it.', ['A']],
    ['A: the owner states or cuts.', ['A']],
    ['**B:** a list.', ['B']],
    ['5: (A). The resolver is a kit.', ['A']],
    ['Answered by main as (B): it says pinned.', ['B']],
    ['**Whether to declare one.** Declared, as (A).', ['A']],
    ['Record (A) and (B), and leave (C) for later.', ['A', 'B']],
    ['A combination: (A) each session; (B) a sweep.', []],
    ['Not (B). Testing asks something else.', []],
    ['E: no such option.', []],
  ]) assert.deepEqual(R.picks(text, keys), want, text);
  const b = briefOf(withPositions(QS, '- **Words standing session**, 2026-12-15: 1, answered (A). 2, B: the second.'));
  assert.deepEqual([1, 2].map((n) => b.answersFor(n)[0].picks), [['A'], ['B']]);
  assert.match(b.cellHtml(b.answersFor(1)), /bg-sky-600[^>]*>A</);
});

// A seed has no questions: its card opened on nothing until 2026-12-25, since
// its text stands under Prior discussion, which no part of the card drew.
test('a record with no questions opens on its text', async () => {
  const SEED = '---\nid: s-abc123\ntitle: S\nstatus: seed\nopened: 2026-12-24\n---\n# S\n\n## Prior discussion\n\nOwner: "An idea."\n\nA second paragraph.\n';
  const seed = R.read(SEED);
  assert.equal(seed.prior, 'Owner: "An idea."\n\nA second paragraph.', 'prose as well as list items, whole');
  assert.equal(briefOf(seed).at().key, 'prior', 'on a phone too');
  assert.equal(briefOf(R.read(RECORD)).at().key, '', 'a record with questions opens a phone on its list');
  const { el, done } = await mount(window, 'inquiryBrief', { props: { text: SEED, inView: true } });
  assert.match(words(await until(() => $('[data-part="prior"]', el), 'its text')), /An idea.*A second paragraph/);
  done();
});
