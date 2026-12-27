// kits/session-marks.js — a branch's sessions as one Claude mark: the plain
// mark for one session, and past one the mark with its count and a menu of
// every session. The branch takeover and the Activity row both draw it, so
// these assertions hold for both.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, makeWindow } from './bootstrap.mjs';
import { bareEstate } from './estate-source.mjs';

const read = (rel) => readFileSync(path.join(repoRoot, rel), 'utf8');

const load = () => {
  const { window } = makeWindow();
  window.eval(read('lib/vanilla-bundle.js'));
  window.eval(read('lib/kits/repo-address.js'));
  window.eval(read('lib/kits/claude-mark.js'));
  window.eval(read('lib/kits/session-marks.js'));
  return window;
};

const url = (id) => 'https://claude.ai/code/session_' + id;
const URLS = [url('01Newest'), url('01Middle'), url('01Oldest')];
const ROWS = [
  { id: 'aaaa1111', agent: URLS[0], title: 'Newest <work>', day: '2026-12-02' },
  { id: 'bbbb2222', agent: URLS[1], title: 'Middle work', day: '2026-11-30' },
];

test('one session is the plain mark, a link to it, with no count and no menu', () => {
  const w = load();
  const out = w.sessionMarks.html([URLS[0]], { rows: ROWS, title: 'Open the session' });
  assert.match(out, /^<a href="https:\/\/claude\.ai\/code\/session_01Newest" target="_blank"/);
  assert.ok(out.includes(w.claudeMark.PATH), 'draws the mark');
  assert.ok(!out.includes('<details'), 'no menu');
  assert.match(out, /data-title-tip="Open the session"/);
});

test('no sessions draws nothing', () => {
  assert.equal(load().sessionMarks.html([], {}), '');
});

test('two or more sessions are one mark with the count, opening a menu of each, in order', () => {
  const w = load();
  const box = w.document.createElement('div');
  box.innerHTML = w.sessionMarks.html(URLS, { rows: ROWS, programs: [] });
  const el = box.firstElementChild;
  assert.equal(el.tagName, 'DETAILS');
  const summary = el.querySelector('summary');
  assert.equal(summary.querySelectorAll('svg').length, 1, 'one mark');
  assert.equal(summary.textContent.trim(), '3');
  const items = [...el.querySelectorAll('ul > li')];
  assert.equal(items.length, 3);
  const first = items[0].querySelectorAll('a');
  assert.equal(first[0].getAttribute('href'), URLS[0]);
  assert.equal(first[0].getAttribute('target'), '_blank');
  assert.match(first[0].textContent, /Newest <work>/, 'the title, escaped into text');
  assert.match(first[0].textContent, /2026-12-02/);
  assert.equal(first[1].getAttribute('href'),
    'https://mehrlander.github.io/web-tools/pages/session.html#id=aaaa1111');
  // A session the cache does not hold is named by position, with no record link.
  const last = items[2].querySelectorAll('a');
  assert.equal(last.length, 1);
  assert.match(last[0].textContent, /Session 3 of 3/);
});

test("a program's standing session is named by its seat", () => {
  const w = load();
  const [e] = w.sessionMarks.entries([URLS[1]], { rows: ROWS, programs: [{ label: 'Sessions', session: URLS[1] }] });
  assert.equal(e.label, 'Sessions standing session');
  assert.equal(e.day, '2026-11-30');
});

test('the takeover and the Activity row both draw through the kit', async () => {
  const w = load(), made = {};
  w.Alpine = { data: (name, fn) => { made[name] = fn; }, store() {}, directive() {}, magic() {} };
  w.eval(read('lib/alpineComponents/branch-brief.js'));
  w.document.dispatchEvent(new w.Event('alpine:init'));
  const brief = made.branchBrief({ repo: 'o/r', branch: 'b', sessionRows: () => ROWS });
  brief.brief = { sessions: URLS, sessionsExact: true };
  const row = await bareEstate(w);
  row.sessionRows_ = ROWS;
  for (const out of [brief.sessionMarksHtml('btn', 'w-4'), row.branchSessionMarks({ sessions: URLS, sessionsExact: true })]) {
    const box = w.document.createElement('div');
    box.innerHTML = out;
    assert.equal(box.querySelectorAll('details ul > li').length, 3, 'a menu of every session');
    assert.match(box.textContent, /Newest <work>/, 'named from the host\'s rows');
  }
  assert.match(read('lib/gh-boot.js'), /^\s*\{ path: 'kits\/session-marks\.js' \}/m);
});
