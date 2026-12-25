// alpineComponents/session-brief.js — the Calls tab: the decisions a session put
// to the owner, beside its Outline, Files and Raw (owner, 2026-10-19: "it would
// be helpful to see it with the session like that as opposed to in this
// independent placement"). A framed slide in the app's Sessions pane read no
// calls at all before this; the tab is how it shows them.
//
// Driven over a fake GH holding one session with two calls, one answered, and
// a second with two pick calls, one closed. The tab comes first, and
// since 2026-12-02 it is a list of one line a call, each opening the call in
// the app's Calls view, where every call is answered.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, tick, repoRoot, captureAlpineErrors } from './bootstrap.mjs';

const STORE = 'me/private', APP = 'https://mehrlander.github.io/web-tools/app/';
const record = {
  schema: 4, short: 'c0ffee01', day: '2026-10-15', started: '2026-10-15T10:00:00Z', ended: '2026-10-15T12:00:00Z',
  repos: [{ name: 'widget', branch: 'claude/x' }], exchanges: 1,
  prompts: [{ at: '2026-10-15T10:00:00Z', text: 'ask' }], replies: [{ at: '2026-10-15T11:00:00Z', text: 'reply' }], calls: [],
};
const CALLS = {
  'user-calls/c0ffee01-size.json': { id: 'c0ffee01-size', session: 'c0ffee01', kind: 'decision', name: 'Topic Size',
    question: 'Split topics?', brief: 'Eleven turns disagree.', recommend: 'Keep them whole', why: 'it is the key as built',
    size: 'S', confidence: 'firm', pr: 'me/widget#7', created: '2026-10-15T11:00:00Z' },
  'user-calls/c0ffee01-two.json': { id: 'c0ffee01-two', session: 'c0ffee01', kind: 'decision', question: 'Two steps?',
    recommend: 'Yes, switch', confidence: 'lean', why: 'closer on average', created: '2026-10-15T11:30:00Z' },
  'user-calls/c0ffee02-x.json': { id: 'c0ffee02-x', session: 'c0ffee02', kind: 'decision', question: 'Foreign?',
    recommend: 'No', created: '2026-10-15T12:00:00Z' },
};
// A second session's pick calls: one waiting, one closed, which has moved
// to user-calls/closed/ and is listed from there.
CALLS['user-calls/d0c5e001-readme.json'] = { id: 'd0c5e001-readme', session: 'd0c5e001', kind: 'pick', name: 'Readme Links',
  question: 'Which README links?', brief: 'Two links.', options: ['A', 'B'],
  pr: 'me/widget#7', created: '2026-10-15T11:00:00Z' };
CALLS['user-calls/closed/d0c5e001-old.json'] = { id: 'd0c5e001-old', session: 'd0c5e001', kind: 'pick', status: 'closed',
  question: 'Old pick?', options: ['A', 'B'], created: '2026-10-15T10:00:00Z', closed: { answer: 'Superseded' } };
// A third session that Gemini has read: two topics over three turns, and
// five calls, one answered and the last filed after the record ends.
const AT = (h) => '2026-10-20T' + h + ':00Z';
for (const [slug, kind, created] of [['early', 'pick', AT('10:05')], ['done', 'pick', AT('10:30')], ['mid', 'decision', AT('11:10')],
                                     ['beta', 'pick', AT('12:02')], ['late', 'pick', AT('13:00')]]) {
  CALLS['user-calls/a9e0da01-' + slug + '.json'] = { id: 'a9e0da01-' + slug, session: 'a9e0da01', kind, created,
    question: slug + '?', brief: 'The brief.', recommend: 'Yes', name: slug };
}
const ANSWERS = { 'user-calls/c0ffee01-two.answers.jsonl': '{"answer":"Take","at":"2026-10-16T00:00:00Z"}\n',
                  'user-calls/a9e0da01-done.answers.jsonl': '{"answer":"A","at":"2026-10-20T10:40:00Z"}\n' };
const listed = [];
class FakeGH {
  constructor(conf = {}) { this.repo = conf.repo || ''; }
  async get(p) {
    if (p in CALLS && this.repo === STORE) return { text: JSON.stringify(CALLS[p]) };
    if (p in ANSWERS && this.repo === STORE) return { text: ANSWERS[p] };
    throw Object.assign(new Error('404'), { status: 404 });
  }
  async req(p) {
    if (p.startsWith('contents/user-calls')) {
      listed.push(this.repo);
      if (this.repo !== STORE) throw Object.assign(new Error('404'), { status: 404 });
      const dir = p.split('?')[0].slice('contents/'.length);
      return [...Object.keys(CALLS), ...Object.keys(ANSWERS), 'user-calls/deadbeef-other.json']
        .filter((f) => f.slice(0, f.lastIndexOf('/')) === dir)
        .map((f) => ({ name: f.split('/').pop(), path: f, type: 'file' }));
    }
    return { tree: [] };
  }
  static FRESH = { cache: 'no-store' };
}

const { window, problems } = makeWindow({ html: `<!doctype html><html><body>
  <div id="slide" x-data="sessionBrief(window.__slide)"></div>
  <div id="none" x-data="sessionBrief(window.__none)"></div>
  <div id="docs" x-data="sessionBrief(window.__docs)"></div>
  <div id="topics" x-data="sessionBrief(window.__topics)"></div></body></html>` });
window.GH = FakeGH;
window.TOKEN = 'tkn';
window.gh = { load: async () => {} };
window.claudeMark = { svg: () => '<svg></svg>' };
window.sessionRender = { describe: (r) => ({ title: r.short, subtitle: '' }), turns: (r) => r.replies || [], groups: (t) => t.map((x) => [x]),
                         open: async () => ({ close(){} }) };
window.sessionExport = { index: () => ({ el: window.document.createElement('div') }) };
window.chatRender = { block: () => window.document.createElement('pre') };
for (const k of ['lib/vanilla-bundle.js']) {
  new window.Function('window', readFileSync(path.join(repoRoot, k), 'utf8'))(window);
}
// A slide of the app's Sessions pane, framed, opened on the Calls tab as a
// Waiting card's session link asks; and one whose session filed nothing.
window.__slide = { id: 'c0ffee01', repo: STORE, framed: true, record, pane: 'calls' };
window.__none = { id: 'feed0002', repo: STORE, framed: true, record: { ...record, short: 'feed0002' }, pane: 'calls' };
window.__docs = { id: 'd0c5e001', repo: STORE, framed: true, record: { ...record, short: 'd0c5e001' }, pane: 'calls' };
window.__topics = { id: 'a9e0da01', repo: STORE, framed: true, pane: 'calls',
  record: { ...record, schema: 8, short: 'a9e0da01', day: '2026-10-20', started: AT('10:00'), ended: AT('12:30'),
            prompts: [{ at: AT('10:00'), text: 'one' }, { at: AT('11:00'), text: 'two' }, { at: AT('12:00'), text: 'three' }] } };
const TOPICS = { topics: ['Alpha', 'Beta'],
  topic_status: [{ topic: 'Alpha', status: 'open', waits_on: 'owner', waiting: 'the mid call', basis: 'correction',
                   evidence: 'claude:a9e0da01 at 2026-10-20T12:10:00Z' },
                 { topic: 'Beta', status: 'done', basis: 'pr', evidence: 'widget#7 merged' }],
  agenda: [{ topic: 'Alpha', kind: 'new', area: 'Sessions', turns: [0, 1], at: AT('10:00'), state: { glyph: '🟢', name: 'Ready', line: '' } },
           { topic: 'Beta', turns: [2, 2], at: AT('12:00'), state: { glyph: '🟣', name: 'Done', line: '' } }],
  turns: [{ turn: 0, headline: 'Alpha begins' }, { turn: 1, headline: 'The mid call is shaped' }, { turn: 2, headline: 'Beta lands' }] };

const { default: Alpine } = await import('alpinejs/dist/module.esm.js');
captureAlpineErrors(Alpine);
window.Alpine = Alpine;
// repo-address.js is booted by every page; the component's GitHub links are
// built by window.RepoAddress.github.
for (const k of ['lib/kits/repo-address.js', 'lib/kits/closing-state.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/panel-tip.js', 'lib/kits/user-calls.js']) {
  new window.Function('window', readFileSync(path.join(repoRoot, k), 'utf8'))(window);
}
for (const p of ['lib/alpine-bundle.js', 'lib/kits/session-record.js', 'lib/alpineComponents/session-brief.js']) {
  new window.Function(readFileSync(path.join(repoRoot, p), 'utf8'))();
}
Alpine.start();
const el = (id) => window.document.getElementById(id);
const data = (id) => Alpine.$data(el(id));
const until = async (ok) => { for (let i = 0; i < 60 && !ok(); i++) await tick(2); return ok(); };
await until(() => data('slide').calls.length === 2 && !data('none').callsLoading);
await until(() => el('slide').querySelectorAll('[data-call-list] [data-call]').length === 2);
await until(() => data('docs').calls.length === 2);
await until(() => data('topics').calls.length === 5);

test('mounting is quiet', () => assert.deepEqual(problems, []));

test('a framed slide reads its session\'s calls, and only its own', () => {
  // c0ffee02-x shares the session's prefix but not its id, and is not listed.
  assert.deepEqual(Array.from(data('slide').calls, (c) => c.id), ['c0ffee01-size', 'c0ffee01-two']);
  assert.ok(listed.includes(STORE), 'the store\'s user-calls/ is listed');
});

// What waits on the owner is the first thing to see (owner, 2026-10-19). Since
// the view split into two regions (2026-11-09), Calls leads the bottom row,
// and that region opens on it while a call waits.
test('the Calls tab leads the one tab row, and the row opens there while a call waits', async () => {
  // One row since 2026-11-17: Calls, Overview, Turns, Outline, Views, Files,
  // Record, with Calls first and present only for a session that filed some.
  const row = el('slide').querySelector('[data-at="tabs"]');
  const tabs = [...row.querySelectorAll('[role=tab]')].map((t) => t.textContent.trim().match(/^[A-Za-z]+/)?.[0]);
  assert.equal(tabs[0], 'Calls');
  await until(() => data('slide').openCallCount === 1);
  assert.equal(data('slide').pane, 'calls');
});

test('the Calls tab shows with a count, tinted while a call waits', async () => {
  const tab = el('slide').querySelector('[data-session-calls-tab]');
  await until(() => tab.style.display !== 'none');
  assert.notEqual(tab.style.display, 'none');
  assert.match(tab.textContent, /Calls\s*2/);
  await until(() => data('slide').openCallCount === 1);
  assert.equal(data('slide').openCallCount, 1, 'one is answered');
  assert.match(tab.querySelector('span').className, /bg-warning\/30/);
  assert.equal(el('none').querySelector('[data-session-calls-tab]').style.display, 'none', 'no calls, no tab');
});

test('a closed, unanswered call does not wait: the open count and the tab tint ignore it', async () => {
  const s = data('slide'), keep = s.calls;
  s.calls = [...keep, { id: 'c0ffee01-shut', session: 'c0ffee01', kind: 'decision', question: 'Closed?', recommend: 'No', status: 'closed' }];
  try {
    await tick(2);
    assert.equal(s.openCallCount, 1);
    assert.match(el('slide').querySelector('[data-session-calls-tab] span').className, /bg-warning\/30/);
  } finally { s.calls = keep; await tick(2); }
});

test('an address asking for Calls on a session with none lands on the overview', () => {
  assert.equal(data('slide').pane, 'calls');
  assert.equal(data('none').pane, 'overview');
});

// A ROW IS ONE LINE (2026-12-02): the kind's glyph, the call's name (else its
// question), its kind, and a check in
// a slot every row keeps for a call that no longer waits, its row drawn pale.
// The row is a link to the call in the Calls view, on its tab, holding the
// session's calls, in this tab.
test('a row is one line linking to the call in the Calls view', () => {
  const rows = [...el('slide').querySelectorAll('[data-call-list] [data-call]')];
  assert.deepEqual(rows.map((r) => r.tagName), ['A', 'A']);
  assert.deepEqual(rows.map((r) => r.getAttribute('href')),
    [APP + '?view=calls&tab=decision&item=c0ffee01-size&session=c0ffee01', APP + '?view=calls&tab=decision&item=c0ffee01-two&session=c0ffee01']);
  assert.ok(rows.every((r) => !r.target), 'the same tab');
  const [size, two] = rows;
  assert.match(size.textContent, /^\s*Topic Size\s*Approval\s*$/, 'the name and the kind, no question, no Open');
  assert.equal(size.querySelector('[data-call-state]'), null, 'a waiting call is the row at full strength');
  assert.equal(size.lastElementChild.className, 'w-4 shrink-0', "the state's slot is kept empty");
  assert.match(two.textContent, /^\s*Two steps\?\s*Approval\s*$/, 'no name, so the question');
  assert.equal(two.querySelector('[data-call-state]').getAttribute('aria-label'), 'Answered: Take');
  const docs = [...el('docs').querySelectorAll('[data-call-list] [data-call]')];
  assert.deepEqual(docs.map((r) => r.dataset.call), ['d0c5e001-readme', 'd0c5e001-old']);
  assert.equal(docs[0].getAttribute('href'), APP + '?view=calls&tab=other&item=d0c5e001-readme&session=d0c5e001');
  assert.match(docs[1].textContent, /^\s*Old pick\?\s*Choice\s*$/, 'no name, so the question');
  assert.equal(docs[1].querySelector('[data-call-state]').getAttribute('aria-label'), 'Closed');
  assert.equal(docs[1].querySelectorAll('.opacity-50').length, 3, 'the glyph, the name and the kind are drawn pale');
});

test('a call whose answers could not be read is marked, and is not counted as waiting', async () => {
  const s = data('slide'), row = () => el('slide').querySelector('[data-call="c0ffee01-size"] [data-call-state]');
  const asked = s.asked, tint = () => el('slide').querySelector('[data-session-calls-tab] span').className;
  s.asked = '';
  assert.equal(s.pane, 'calls', 'the row opens where a call waits');
  s.callUnread = { 'c0ffee01-size': 'GitHub refused the read (403)' };
  s.relistCalls();
  await tick(2);
  assert.equal(s.openCallCount, 0);
  assert.equal(s.pane, 'overview');
  assert.doesNotMatch(tint(), /bg-warning/);
  s.asked = asked;
  assert.equal(row().getAttribute('aria-label'), 'Could not read its answers: GitHub refused the read (403)');
  assert.ok(row().querySelector('.ph-warning'));
  s.callUnread = {};
  s.relistCalls();
  assert.equal(row(), null);
});

test("a turn is marked by its calls that wait: not one answered, nor a request for comment", async () => {
  const s = data('topics'), keep = s.calls;
  await until(() => s.callSettled['a9e0da01-done']);
  // 'early' and 'done' were filed in the first turn, 'mid' in the second.
  const at = s.cardOfPrompt;
  s.cardOfPrompt = (i) => i;
  try {
    const marked = () => Object.fromEntries(s.openCallsByTurn());
    assert.deepEqual(marked(), { 0: 1, 1: 1, 2: 1 });
    s.calls = keep.map((c) => (c.id === 'a9e0da01-mid' ? { ...c, purpose: 'consultation' } : c));
    assert.deepEqual(marked(), { 0: 1, 2: 1 });
  } finally { s.calls = keep; s.cardOfPrompt = at; }
});

test('nothing on the tab answers a call: no card, no form, no reply box', () => {
  const pane = el('slide').querySelector('[data-session-calls]');
  assert.equal(pane.querySelector('[data-call-strip], [data-session-call], [data-session-call-note], textarea, form'), null);
});

// THE TOPICS (owner, 2026-11-21): a call is placed by the turn it was filed in
// and the topic Gemini's agenda gives that turn, never by words the session
// wrote; the list groups by topic, a heading opens its topic's panel, a card
// says which turn its call came from, and the Overview's topics lead to their
// calls and back.
test("a call's origin is its filing turn and that turn's topic, and a call past the record has neither", async () => {
  const s = data('topics');
  s.topics = TOPICS; s.topicsState = 'found';
  await tick(2);
  const o = (slug) => { const x = s.callOrigin(s.callById('a9e0da01-' + slug)); return [x.turn, x.topic]; };
  assert.deepEqual([o('early'), o('mid'), o('beta'), o('late')], [[0, 'Alpha'], [1, 'Alpha'], [2, 'Beta'], [-1, '']]);
  assert.equal(s.callPlace(s.callById('a9e0da01-late')).place, 'after', 'past the record is its own place');
});

// A LAUNCHED SESSION (owner, 2026-11-27): work before the owner's first prompt
// belongs to the launch, named for what launched it, and a session nothing
// launched keeps that time apart from the time after the record's end.
test('a call before the first prompt belongs to the launch, or to the time before the first prompt', () => {
  const s = data('topics'), early = { created: AT('09:30') };
  assert.deepEqual({ ...s.callPlace(early) }, { turn: -1, place: 'before' });
  const was = window.sessionRender.launchOf;
  window.sessionRender.launchOf = () => ({ at: AT('09:00'), session: 'session_01P', short: '83101b0b', label: 'Launched by 83101b0b' });
  try {
    assert.deepEqual({ ...s.callPlace(early) }, { turn: -1, place: 'launch' });
    assert.deepEqual({ ...s.callPlace(s.callById('a9e0da01-mid')) }, { turn: 1, place: 'turn' }, 'the prompts keep their numbers');
  } finally { window.sessionRender.launchOf = was; }
});

test('the list groups the calls under their topics, waiting calls before settled ones', async () => {
  const s = data('topics');
  s.mountCalls();
  const list = el('topics').querySelector('[data-call-list]');
  assert.deepEqual([...list.querySelectorAll('[data-call-group]')].map((h) => h.textContent),
    ['\u{1F7E2}Alpha', '\u{1F7E3}Beta', "After the record's end"]);
  assert.deepEqual([...list.querySelectorAll('[data-call]')].map((r) => r.dataset.call),
    ['a9e0da01-early', 'a9e0da01-mid', 'a9e0da01-done', 'a9e0da01-beta', 'a9e0da01-late'],
    'within a topic, the waiting calls first, then the answered one');
  assert.deepEqual([...list.querySelectorAll('button[data-call-topic]')].map((h) => h.dataset.callTopic), ['alpha', 'beta'],
    'a topic heading is a control; the heading for calls past the reading is not');
});

test("a topic's heading opens its panel: its status and what set it, its turns, and the way to Turns", async () => {
  const s = data('topics');
  const head = () => el('topics').querySelector('[data-call-list] [data-call-topic="alpha"]');
  const panel = () => el('topics').querySelector('[data-topic-panel]');
  head().click();
  await until(panel);
  assert.equal(s.factTip.kind, 'topic');
  assert.equal(s.factTip.pinned, true, 'a tap pins it');
  assert.match(panel().textContent, /Alpha/);
  assert.equal(panel().querySelector('[data-topic-pill]').textContent, 'topic', 'the panel names what it describes');
  assert.equal(panel().querySelector('[data-topic-status]').textContent.replace(/\s+/g, ' ').trim().split(' Corrected')[0], 'Waits on you: the mid call');
  assert.equal(panel().querySelector('[data-topic-basis]').textContent, 'Corrected by this session, Oct 20', 'a correction says who made it');
  assert.equal(panel().querySelector('[data-topic-meta]').textContent, 'New work \u00b7 Sessions \u00b7 2 turns: 1\u20132');
  assert.deepEqual([...panel().querySelectorAll('[data-topic-turn]')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()),
    ['1 Alpha begins', '2 The mid call is shaped']);
  assert.equal(panel().querySelector('[data-topic-first]'), null, 'the first row is the way to the first turn');
  el('topics').querySelector('[data-call-list]').dispatchEvent(new window.Event('scroll'));
  await until(() => !s.factTip);
  assert.equal(s.factTip, null, 'the list scrolling from under its heading closes it');
  head().click();
  await until(panel);
  head().click();
  await until(() => !s.factTip);
  assert.equal(s.factTip, null, 'a second tap closes it');
  head().click();
  await until(panel);
  assert.equal(panel().querySelector('[data-topic-overview]'), null, 'the panel has no way to the Overview');
});

test('a topic past six turns shows its first three and last three, a return to it opening with a rule', () => {
  const s = data('topics');
  const keep = s.topics;
  s.topics = { ...TOPICS, agenda: [{ topic: 'Long', turns: [0, 4] }, { topic: 'Other', turns: [5, 5] }, { topic: 'Long', turns: [6, 8] }],
               topic_status: [], turns: [] };
  s.factTip = { kind: 'topic', topic: 'long' };
  try {
    const rows = s.topicPanel.rows;
    assert.deepEqual(Array.from(rows, (r) => r.more || r.n), [1, 2, 3, 2, 7, 8, 9]);
    assert.deepEqual(Array.from(rows.filter((r) => r.gap), (r) => r.n), [], 'the cut, not a rule, stands between the two ends');
    assert.equal(s.topicPanel.meta, '8 turns: 1\u20135, 7\u20139');
    s.topics = { ...s.topics, agenda: [{ topic: 'Long', turns: [0, 1] }, { topic: 'Other', turns: [2, 2] }, { topic: 'Long', turns: [3, 3] }] };
    assert.deepEqual(Array.from(s.topicPanel.rows.filter((r) => r.gap), (r) => r.n), [4], 'a return opens with a rule');
  } finally { s.factTip = null; s.topics = keep; }
});

test("each topic on the Overview counts its calls, and the count opens the Calls view at the topic's first", async () => {
  const pill = (k) => el('topics').querySelector('[data-topic="' + k + '"] [data-topic-calls]');
  assert.equal(pill('alpha').textContent.trim(), '2');
  assert.equal(pill('alpha').dataset.titleTip, '2 calls waiting on you, of 3 filed in this topic');
  assert.equal(pill('beta').dataset.titleTip, '1 call waiting on you, of 1 filed in this topic');
  assert.equal(pill('alpha').tagName, 'A');
  assert.equal(pill('alpha').getAttribute('href'), APP + '?view=calls&tab=other&item=a9e0da01-early&session=a9e0da01');
  assert.equal(pill('beta').getAttribute('href'), APP + '?view=calls&tab=other&item=a9e0da01-beta&session=a9e0da01');
});

test('a session whose turns cannot be timed keeps the order the calls were read in', () => {
  const s = data('docs');
  s.topics = { ...TOPICS }; s.topicsState = 'found';
  try {
    assert.equal(s.callsPlaced, false, 'a schema 4 record and a topics file with no turn instants place nothing');
    assert.deepEqual(Array.from(s.callOrder, (c) => c.id), ['d0c5e001-readme', 'd0c5e001-old']);
  } finally { s.topics = null; s.topicsState = ''; }
});

test('an open consultation links to comments without waiting for an owner decision', () => {
  const s = data('slide');
  const c = { id: 'c0ffee01-review', session: 'c0ffee01', kind: 'decision', purpose: 'consultation', status: 'open' };
  assert.equal(s.callWaits(c), false);
  assert.equal(s.callKindLabel(c), 'RfC');
  assert.match(s.callHref(c), /tab=comment&item=c0ffee01-review/);
});
