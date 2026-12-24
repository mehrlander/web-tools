// pages/inquiry.html and what it reads: InquiryRecords.read, which splits a
// record's sections into the page's parts, questionState, actors and inline
// in kits/inquiry-records.js; the page's own wiring to inquiry-brief.js; and
// the Inquiries view's link to the page. Browser-free: the render is
// node/render/scenarios/inquiry-page.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { privateDir, privateSkip } from '../private-root.mjs';

const window = { esc: (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]) };
globalThis.window = window;
new Function(readFileSync(path.join(repoRoot, 'lib/kits/inquiry-records.js'), 'utf8'))();
const R = window.InquiryRecords;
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

test('the page owns the address and mounts inquiryBrief behind its ready gate', () => {
  const page = src('pages/inquiry.html');
  assert.match(page, /window\.__depsReady = new Promise/);
  assert.match(page, /await window\.__depsReady/);
  assert.match(page, /gh\.load\('kits\/inquiry-records\.js'\)/);
  assert.match(page, /inquiryBrief\(window\.__inquiryTarget\)/);
  for (const k of ['id', 'gh', 'gz', 'q', 'pane']) assert.match(page, new RegExp("pick\\('" + k + "'\\)"), k);
  const brief = src('lib/alpineComponents/inquiry-brief.js');
  assert.match(brief, /Alpine\.data\('inquiryBrief'/);
  for (const part of ['head', 'next', 'questions', 'decisions', 'landing', 'related', 'sessions', 'timeline', 'record']) {
    assert.match(brief, new RegExp('data-part="' + part + '"'), part);
  }
});

test('the Inquiries view links each row and card to the page', () => {
  const view = src('lib/alpineComponents/inquiries.js');
  assert.match(view, /pages\/inquiry\.html#id=/);
  assert.match(view, /\$\{this\.pageLink\(r\)\}<\/div>/, 'the row');
  assert.match(view, /this\.pageLink\(r, true\)/, 'the card');
});

test('a strip card, a call\'s record material and the timeline reach the page', () => {
  const view = src('lib/alpineComponents/inquiries.js');
  assert.match(view, /slot\.__inquiryOpts = \{ \.\.\.this\.briefOpts\(r\), titled: true \}/, 'a strip card is the inquiry page');
  assert.doesNotMatch(view, /swipeDeck\.open\(/, 'the strip has no takeover');
  assert.match(view, /x-data', 'inquiryBrief\(\$el\.__inquiryOpts\)'/);
  const call = src('lib/alpineComponents/user-call-form.js');
  assert.match(call, /\(\?:tracker\\\/\)\?inquiries\\\/\(\[\\w-\]\+-\[0-9a-z\]\{6\}\)\\\.md\$/, 'an inquiry record material opens its page, at either folder');
  assert.match(call, /pages\/inquiry\.html#id=' \+ inq\[1\]/);
  const brief = src('lib/alpineComponents/inquiry-brief.js');
  assert.match(brief, /kind: 'session', chip: p/, 'a taking-part session\'s start joins the timeline');
});

test('the timeline marks untimed entries, drops a brief\'s preamble, and a tap marks a session', () => {
  const brief = src('lib/alpineComponents/inquiry-brief.js');
  assert.match(brief, /\{ kind: 'day', date: d\.date \}/, 'untimed entries sit under "during the day"');
  assert.match(brief, />during the day</);
  const m = brief.match(/askOf\(ask\) \{([\s\S]*?)\n {4}\},/);
  const askOf = new Function('ask', m[1]);
  assert.equal(askOf('You are a worker session started by the lead. Build pages/inquiry.html from the record, as the session page is built.'),
               'Build pages/inquiry.html from the record, as the session page is built.');
  assert.equal(askOf('You are a worker session started by the lead. Ground rules: invoke /portable:def'), '', 'a cut fragment is dropped');
  assert.equal(askOf('You are a worker. Goal: one page per inquiry.'), 'one page per inquiry.');
  assert.equal(askOf('Okay, a plain ask.'), 'Okay, a plain ask.');
  assert.match(brief, /addEventListener\('click'[\s\S]{0,200}closest\('\[data-who\]'\)/, 'a tap marks a session on touch screens');
  assert.doesNotMatch(brief, /relative h-2 rounded-full bg-base-200" :data-title-tip/, 'the span dates are text, not a tip');
});

// Owner, 2026-12-24: "scrolling is held inside the container. I think each
// question needs a tighter height budget."
test('a question card holds its text, answers and decisions in one scrolling body under its title', () => {
  const src = readFileSync(path.join(repoRoot, 'lib/alpineComponents/inquiry-brief.js'), 'utf8');
  const card = src.slice(src.indexOf('data-part="question"'), src.indexOf('</article>'));
  const at = card.indexOf('data-part="question-body"');
  assert.ok(at > 0 && /overflow-y-auto[^>]*bodyMax[^>]*data-part="question-body"/.test(card), 'the body scrolls at the measured budget');
  assert.ok(card.indexOf('<h2') < at, 'the title stays above it');
  for (const part of ['block(qu.text)', "x-for=\"(a, i) in answersFor", 'rec.decisions.filter', 'prsFor(qu.n)"']) assert.ok(card.indexOf(part) > at, part + ' scrolls');
});
