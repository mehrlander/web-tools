// alpineComponents/inquiry-brief.js mounted: what a card shows when its reads
// answer, fail, or answer after the reader signs in, and what it does with a
// tap, Escape and the clipboard. Two cards on one page share what they read and
// nothing else.

import test from 'node:test';
import assert from 'node:assert/strict';
import { deckGeometry, makeWindow, mount, readerSees, runLib, startAlpine, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { print, toData } from '../build/inquiry-data.mjs';

const REG = 'mehrlander/web-tools-private', AT = REG + ':';
const RECORD = `---
id: sample-abc123
title: A sample inquiry
status: open
program: content
opened: 2026-12-01
---

# A sample inquiry

Goal: one page per inquiry.

## Questions

1. **First.** Which way?
2. **Second.** By when?

## Positions

- **Content standing session** ([aaaa1111](https://mehrlander.github.io/web-tools/pages/session.html#id=aaaa1111)), 2026-12-02. Question 1: this way.

## Decisions

- 2026-12-03: question 1 waits on [the call](https://mehrlander.github.io/web-tools/pages/user-call.html#src=${AT}user-calls/a1-pick.json).

## Landing

- [web-tools#12](https://github.com/mehrlander/web-tools/pull/12) from \`x\`, question 2: built.

## Related

- [The probe](../research/2026-12-02-p/README.md) and [its runs](../research/2026-12-02-p/runs.csv), after [a loose note](../research/loose.md).

## Progress log

- 2026-12-01: Opened. Next: the owner answers.
`;
const gh = fakeGH({
  files: {
    [AT + 'inquiries/sample-abc123.md']: RECORD,
    [AT + 'README.md']: '# Not a record\n',
    [AT + '.web-tools.json']: { programs: [{ name: 'content', label: 'Content', session: 'session_Content1' }], standing: [{ name: 'search', label: 'Search', session: 'session_Search1' }],
      research: [{ path: 'research/2026-12-02-p/README.md', label: 'Which way is quicker?', kind: 'exploration', lifecycle: 'concluded' }] },
    [AT + 'research/2026-12-02-p/README.md']: '# P\n\n## Question\n\nWhich **way**\nis quicker?\n\n## Findings\n\nThis one.\n',
    [AT + 'research/loose.md']: '# A loose note\n\nWhat it noted.\n',
    [AT + 'state/sessions.json']: { rows: [{ id: 'aaaa1111', agent: 'session_Content1' }, { id: 'bbbb2222', agent: 'session_Work1', started: '2026-12-02T07:00:00Z', ask: 'Read the logs.' }] },
    [REG + '@background:state/session-topics.json']: { sessions: { bbbb2222: { title: 'Reading the logs', inquiries: { 'sample-abc123': { first: '2026-12-02', last: '2026-12-02', how: 'read' } } } } },
    [AT + 'user-calls/a1-pick.json']: { id: 'a1-pick', status: 'open', question: 'Which way?', inquiry_record: 'sample-abc123#1' },
    [AT + 'state/connected-web/backlinks/inquiry.json']: { refs: { x: 'c' }, targets: { 'sample-abc123': [{ s: 'x:y', k: 'note', l: 'A note', t: 2, f: 'note text' }] } },
  },
  answers: { 'pulls/12': { number: 12, state: 'open', title: 'Build it', created_at: '2026-12-02T00:00:00Z' } },
});
const { window } = makeWindow({ url: 'https://localhost/web-tools/app/' });
deckGeometry(window);
window.TOKEN = 't';
window.GH = gh.GH;
const sized = [];   // [element, what hears that its size changed]
window.ResizeObserver = class { constructor(fn) { this.fn = fn; } observe(el) { sized.push([el, this.fn]); } disconnect() {} };
window.gh = { load: async (p) => { runLib(window, 'lib/' + p); } };
await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/kits/repo-address.js', 'lib/kits/programs.js', 'lib/alpineComponents/inquiry-brief.js']);
const sessionsPane = { id: 'sample-abc123', pane: 'sessions' };
const card = async (props = {}) => {
  const m = await mount(window, 'inquiryBrief', { props: { id: 'sample-abc123', inView: true, ...props } });
  await until(() => !m.data.loading, 'the record');
  return m;
};
const part = (m, name) => m.el.querySelector('[data-part="' + name + '"]');
const forget = () => { window.__inquiryBriefClearCache(); return window.InquiryRecords.sessions(REG, { fresh: true }); };

test('the sessions that worked a record are named, with those found addressing it and when each started', async () => {
  const m = await card(sessionsPane);
  await until(() => /Reading the logs/.test(readerSees(part(m, 'sessions'))), 'a session by its title');
  assert.match(readerSees(part(m, 'sessions')), /Content standing/);
  assert.equal(part(m, 'sessions').querySelector('[data-who="session_Work1"] a').href, 'https://mehrlander.github.io/web-tools/pages/session.html#id=bbbb2222');
  assert.ok(m.data.events().some((e) => e.kind === 'session' && /Read the logs/.test(e.html)), 'its start is on the timeline');
  m.done();
});

test('a tap on a touch screen marks a session, and a second clears it', async () => {
  const m = await card(sessionsPane);
  const row = await until(() => part(m, 'sessions').querySelector('div[data-who="session_Work1"]'), 'the session');
  const tap = () => { row.dispatchEvent(Object.assign(new window.Event('pointerover', { bubbles: true }), { pointerType: 'touch' })); row.click(); };
  tap();
  assert.equal(m.data.hot, 'session_Work1');
  tap();
  assert.equal(m.data.hot, '');
  row.dispatchEvent(Object.assign(new window.Event('pointerover', { bubbles: true }), { pointerType: 'mouse' }));
  assert.equal(m.data.hot, 'session_Work1', 'a mouse marks by standing over it');
  m.done();
});

test('Escape closes the panel with the focus on the icon that opened it', async () => {
  const m = await card();
  const icon = await until(() => m.el.querySelector('[data-row="research"]'), 'the icon');
  icon.click();
  await until(() => part(m, 'part-panel'), 'the panel');
  icon.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(m.data.part, '');
  m.done();
});

test('a card taken away leaves no listener behind, and touches no other card', async () => {
  const live = [], { addEventListener: add, removeEventListener: drop } = window;
  window.addEventListener = (name, fn, o) => { live.push(fn); add.call(window, name, fn, o); };
  window.removeEventListener = (name, fn, o) => { const i = live.indexOf(fn); if (i >= 0) live.splice(i, 1); drop.call(window, name, fn, o); };
  try {
    const one = await card(), two = await card(), both = live.length;
    one.done();
    assert.equal(live.length, both / 2);
    two.data.pane = 'timeline';
    two.done();
    assert.equal(live.length, 0);
  } finally { Object.assign(window, { addEventListener: add, removeEventListener: drop }); }
});

test('a file that is not a record says so and draws no record', async () => {
  const m = await card({ id: null, path: 'README.md' });
  assert.match(m.data.err, /not an inquiry record/);
  assert.equal(part(m, 'frame'), null);
  m.done();
});

test('a page opened signed out reads its record when the reader signs in', async () => {
  window.TOKEN = '';
  const m = await card();
  assert.match(m.data.err, /Sign in/);
  window.TOKEN = 't';
  window.dispatchEvent(new window.Event('web-tools:token-changed'));
  await until(() => m.data.rec, 'the record');
  assert.equal(m.data.err, '');
  m.done();
});

test('what did not read is said, and the next card asks again', async () => {
  const bad = [AT + '.web-tools.json', AT + 'state/sessions.json', AT + 'state/connected-web/backlinks/inquiry.json', AT + 'user-calls/a1-pick.json'];
  const was = Object.fromEntries(bad.map((k) => [k, gh.files[k]]));
  await forget();
  for (const k of bad) gh.files[k] = 500;
  window.Pulls = { state: async () => { throw Object.assign(new Error('500'), { status: 500 }); } };
  const m = await card({ pane: 'timeline', inView: false });
  await until(() => m.data.calls['a1-pick'] && m.data.backlinksErr && m.data.prsUnread, 'the reads to fail');
  await until(() => /1 pull request could not be read/.test(readerSees(part(m, 'timeline'))), 'the pull request');
  assert.match(readerSees(part(m, 'next')), /a1-pick could not be read/, 'the call is still offered');
  assert.ok(m.data.parts().some((p) => p.key === 'backlinks'));
  m.done();
  Object.assign(gh.files, was);
  delete window.Pulls;
  await forget();
  const again = await card({ pane: 'sessions' });
  await until(() => /Content standing/.test(readerSees(part(again, 'sessions'))), 'the program\'s session');
  await until(() => again.data.calls['a1-pick']?.open && again.data.backlinks?.length && !again.data.prsUnread, 'the rest');
  again.done();
});

test('Copied is said only when the browser copied', async () => {
  const m = await card();
  window.copy.text = async () => false;
  await m.data.copy();
  assert.equal(m.data.copied, false);
  window.copy.text = async (t) => t === m.data.text;
  await m.data.copy();
  assert.equal(m.data.copied, true);
  m.done();
});

test('the frame ends inside what holds it when something above the card grows', async (t) => {
  const { el: box, done } = await mount(window, '<div style="overflow-y: auto"><div class="above"></div><div x-data="inquiryBrief({ id: \'sample-abc123\', inView: true })"></div></div>');
  t.after(done);
  const [above, slot] = box.children, card = window.Alpine.$data(slot);
  let high = 0;
  Object.defineProperty(box, 'clientHeight', { value: 800 });
  slot.getBoundingClientRect = () => ({ top: high });
  window.dispatchEvent(new window.Event('resize'));
  await until(() => !card.loading && card.fit === 800, 'the frame at its full height');
  high = 182;   // the Calls panel, once the calls are read
  for (const [el, heard] of sized) if (el === above) heard();
  await until(() => card.fit === 618, 'the frame less what is above it');
});

test('the Research row lists the studies the record links, with each one\'s question once it opens', async () => {
  const m = await card();
  assert.equal(m.data.parts().find((p) => p.key === 'research').n, 2);
  m.data.part = 'research';
  const row = (path) => m.el.querySelector('[data-study="' + path + '"]');
  await until(() => row('research/loose.md') && /What it noted/.test(readerSees(row('research/loose.md'))), 'the write-ups');
  const probe = row('research/2026-12-02-p/README.md');
  assert.match(readerSees(probe), /Which way is quicker\?.*concluded.*2026-12-02.*Which way is quicker\?.*runs\.csv/s);
  assert.ok(probe.querySelector('.ph-compass[aria-label="exploration"]'));
  assert.equal(probe.querySelector('a').href, 'https://mehrlander.github.io/web-tools/pages/probe.html#src=' + AT + 'research/2026-12-02-p/README.md');
  assert.match(readerSees(row('research/loose.md')), /A loose note/);
  assert.ok(row('research/loose.md').querySelector('[aria-label="not declared"]'));
  m.done();
});

test('a record with no questions keeps its Next in one line at the frame\'s foot, and its dates with its parts', async () => {
  // Kept as data, which stands over an older Markdown copy.
  gh.files[AT + 'inquiries/seed-def456.md'] = RECORD;
  gh.files[AT + 'inquiries/seed-def456.json'] = print(toData(RECORD.replaceAll('sample-abc123', 'seed-def456').replace('A sample inquiry', 'A seed').replace(/## Questions[\s\S]*?(?=## Related)/, '## Prior discussion\n\nWhat was said.\n\n')));
  const m = await card({ id: 'seed-def456' });
  assert.ok(m.data.solo());
  assert.equal(m.data.rec.title, 'A seed');
  assert.equal(m.data.file, 'inquiries/seed-def456.json');
  const line = part(m, 'next-line');
  assert.match(line.textContent, /Next\s+.*Owner[\s\S]*the owner answers\./);
  assert.equal(line.nextElementSibling, part(m, 'next'), 'the whole of it follows, and covers the line');
  assert.match(part(m, 'parts').textContent, /12\/01/);
  const frame = part(m, 'frame'); let to = null;
  frame.scrollTo = (o) => { to = o.top; };
  line.querySelector('button').click();
  assert.equal(to, frame.scrollHeight, 'a tap goes to the end');
  const asks = await card();
  assert.equal(part(asks, 'next-line'), null, 'a record with questions keeps Next in view as it is');
});
