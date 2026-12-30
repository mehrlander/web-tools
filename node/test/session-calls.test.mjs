// alpineComponents/session-brief.js: the user calls a session filed. The page
// lists none of them (owner, 2026-12-27: calls "exist outside of their
// context"); the card of the turn that filed one links to it in the app's Calls
// view, which is where every call is answered.
//
// Driven over a fake GH holding one session with two calls, one answered, a
// second with two pick calls, one closed, and a third that Gemini has read.

import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeLayout, makeWindow, mount, startAlpine, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

process.env.TZ = 'UTC';

const STORE = 'me/private';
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
const gh = fakeGH({ files: Object.fromEntries(Object.entries({ ...CALLS, ...ANSWERS, 'user-calls/deadbeef-other.json': {} }).map(([f, v]) => [STORE + ':' + f, v])) });
const { window, problems } = makeWindow({ html: `<!doctype html><html><body>
  <div id="slide" x-data="sessionBrief(window.__slide)"></div>
  <div id="none" x-data="sessionBrief(window.__none)"></div>
  <div id="docs" x-data="sessionBrief(window.__docs)"></div>
  <div id="topics" x-data="sessionBrief(window.__topics)"></div></body></html>` });
Object.assign(window, { GH: gh.GH, TOKEN: 'tkn', gh: { load: async () => {} }, claudeMark: { svg: () => '<svg></svg>' } });
window.sessionRender = { describe: (r) => ({ title: r.short, subtitle: '' }), turns: (r) => r.replies || [], groups: (t) => t.map((x) => [x]),
                         open: async () => ({ close(){} }) };
window.sessionExport = { index: () => ({ el: window.document.createElement('div') }) };
window.chatRender = { block: () => window.document.createElement('pre') };
// Slides of the app's Sessions pane, framed, opened as an address from before
// the Calls tab went asks; one of them for a session that filed nothing.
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

fakeLayout(window, { width: 390 });
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/kits/closing-state.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/panel-tip.js',
  'lib/kits/swipe-deck.js', 'lib/kits/linked-swiper.js',
  'lib/kits/user-calls.js', 'lib/alpine-bundle.js', 'lib/kits/session-record.js', 'lib/alpineComponents/session-brief.js']);
const el = (id) => window.document.getElementById(id);
const data = (id) => Alpine.$data(el(id));

await until(() => data('slide').calls.length === 2 && !data('none').callsLoading);
await until(() => data('docs').calls.length === 2);
await until(() => data('topics').calls.length === 5);
await until(() => data('slide').openCallCount === 1, 'the answer to one of its calls');

test('mounting is quiet', () => assert.deepEqual(problems, []));

test('a framed slide reads its session\'s calls, and only its own', () => {
  // c0ffee02-x shares the session's prefix but not its id, and is not listed.
  assert.deepEqual(Array.from(data('slide').calls, (c) => c.id), ['c0ffee01-size', 'c0ffee01-two']);

});

test('the page has no Calls tab, and an address that asks for it opens the Overview', async () => {
  for (const id of ['slide', 'none', 'docs', 'topics']) {
    const row = [...el(id).querySelectorAll('[data-at="tabs"] [role=tab]')].map((t) => t.textContent.trim().match(/^[A-Za-z]+/)?.[0]);
    assert.deepEqual([row[0], row.includes('Calls'), data(id).pane], ['Overview', false, 'overview'], id);
  }
  const { pane, ...unasked } = window.__slide;
  const opened = await mount(window, 'sessionBrief', { props: unasked });
  await until(() => opened.data.openCallCount === 1);
  assert.equal(opened.data.pane, 'overview', 'a call that waits moves nothing');
  opened.done();
});

const callOf = (id, slug) => data(id).calls.find((c) => c.id.endsWith('-' + slug));
const lines = (id, k) => { const box = window.document.createElement('div'); box.innerHTML = data(id).turnCallsHtml(k); return [...box.querySelectorAll('a')]; };
const settled = (a) => a.querySelector('[data-title-tip]')?.dataset.titleTip || '';
// Every call of a session at one turn, for the links alone.
const inTurn = (id, k, run) => { const s = data(id), was = s.cardOfCall; s.cardOfCall = () => k; try { return run(); } finally { s.cardOfCall = was; } };

test('the turn that filed a call links to it where it is answered, and says when it no longer waits', () => {
  inTurn('slide', 0, () => {
    const [size, two] = lines('slide', 0);
    assert.match(size.getAttribute('href'), /app\/\?view=calls&tab=decision&item=c0ffee01-size&session=c0ffee01$/);
    assert.deepEqual([size.textContent, settled(size)], ['Topic Size', ''], 'a waiting call is its name alone');
    assert.deepEqual([two.textContent, settled(two)], ['Two steps?', 'Answered: Take'], 'no name, so the question');
    assert.deepEqual(lines('slide', 1), [], 'and no other turn has them');
  });
  inTurn('docs', 0, () => assert.equal(settled(lines('docs', 0)[1]), 'Closed'));
});

test('a call whose answers could not be read says so on its link, and is not counted as waiting', () => {
  const s = data('slide');
  s.callUnread = { 'c0ffee01-size': 'GitHub refused the read (403)' };
  try {
    assert.equal(s.openCallCount, 0);
    inTurn('slide', 0, () => assert.equal(settled(lines('slide', 0)[0]), 'Could not read its answers: GitHub refused the read (403)'));
  } finally { s.callUnread = {}; }
});

test("a turn is marked by its calls that wait: not one answered, nor a request for comment", async () => {
  const s = data('topics'), keep = s.calls;
  await until(() => s.callDone(callOf('topics', 'done')));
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

// A call is placed by the turn it was filed in and the topic Gemini's agenda
// gives that turn, never by words the session wrote (owner, 2026-11-21).
test("a call's origin is its filing turn and that turn's topic, and a call past the record has neither", async () => {
  const s = data('topics');
  s.topics = TOPICS; s.topicsState = 'found';
  await tick(2);
  const o = (slug) => { const x = s.callOrigin(callOf('topics', slug)); return [x.turn, x.topic]; };
  assert.deepEqual([o('early'), o('mid'), o('beta'), o('late')], [[0, 'Alpha'], [1, 'Alpha'], [2, 'Beta'], [-1, '']]);
  assert.equal(s.callPlace(callOf('topics', 'late')).place, 'after', 'past the record is its own place');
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
    assert.deepEqual({ ...s.callPlace(callOf('topics', 'mid')) }, { turn: 1, place: 'turn' }, 'the prompts keep their numbers');
  } finally { window.sessionRender.launchOf = was; }
});

test("each topic on the Overview counts its calls, and the count opens the turn that filed the topic's first", async () => {
  const s = data('topics'), pill = (k) => el('topics').querySelector('[data-topic="' + k + '"] [data-topic-calls]');
  assert.equal(pill('alpha').textContent.trim(), '2');
  assert.equal(pill('alpha').dataset.titleTip, '2 calls waiting on you, of 3 filed in this topic');
  assert.equal(pill('beta').dataset.titleTip, '1 call waiting on you, of 1 filed in this topic');
  const at = s.cardOfPrompt;
  s.cardOfPrompt = (i) => i;
  try {
    pill('beta').click();
    await tick(2);
    assert.deepEqual([s.pane, s.tSel], ['turns', '2']);
  } finally { s.cardOfPrompt = at; s.asked = 'overview'; await tick(2); }
});

test('an open consultation links to comments without waiting for an owner decision', () => {
  const s = data('slide');
  const c = { id: 'c0ffee01-review', session: 'c0ffee01', kind: 'decision', purpose: 'consultation', status: 'open' };
  assert.equal(s.callWaits(c), false);
  assert.equal(s.callKindLabel(c), 'RfC');
  assert.match(s.callHref(c), /tab=comment&item=c0ffee01-review/);
});
