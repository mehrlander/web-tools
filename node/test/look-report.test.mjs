// lib/kits/look.js, a step that fails (the owner, 2026-12-10). Two asks:
// a failed step should look and read as a failure with one obvious next
// action. Report first copied and opened a session in one tap; the owner
// then asked to see the report instead, with Copy and the Claude mark beside
// it, and no sentence explaining either (2026-12-10).
//
// Pinned here: a miss shows as still searching first and as failed only when
// the search gives up; the failed dock says what it could not find in the
// step's own words, keeps the raw anchor, wears the error colour on its edge
// and leads with Report; Report shows the report and copies or opens
// nothing; the report's text; Copy; the session link, and its absence when
// none is known; and a refused copy left selected.

import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TextEncoder, TextDecoder } from 'node:util';
import path from 'node:path';
import { makeWindow, repoRoot, withBase64 } from './bootstrap.mjs';

const KIT = readFileSync(path.join(repoRoot, 'lib/kits/look.js'), 'utf8');
const wait = (ms) => new Promise(r => setTimeout(r, ms));

const open = [];
afterEach(() => { for (const w of open.splice(0)) { try { w.Look?.stop(); } catch {} w.close(); } });

function equip(w) {
  w.Element.prototype.getClientRects = function () { return this.closest('[hidden]') ? [] : [{}]; };
  w.Element.prototype.animate = function () { return { cancel() {} }; };
  w.Element.prototype.scrollIntoView = function () {};
  w.scrollTo = () => {};
}

// A realm whose clipboard and window.open are recorded. `refuse` makes the
// clipboard reject, as Safari does outside a tap.
function realm(body = '<main></main>', { refuse = false } = {}) {
  const { window } = makeWindow({
    html: `<!doctype html><html><head></head><body>${body}</body></html>`,
    url: 'https://localhost/app/?app=budget-drs',
  });
  equip(window);
  window.TextEncoder = TextEncoder;
  window.TextDecoder = TextDecoder;
  window.GH = withBase64({});
  const seen = { copied: null, opened: [] };
  Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: {
    writeText: (t) => refuse ? Promise.reject(new Error('NotAllowedError')) : (seen.copied = t, Promise.resolve()) } });
  window.open = (...a) => { seen.opened.push(a); return null; };
  window.console.info = () => {};
  new window.Function(KIT)();
  open.push(window);
  return { w: window, seen };
}

const card = (w) => w.document.querySelector('[data-look="dock"]');
const said = (w) => card(w)?.querySelector('[data-say]')?.textContent;
const next = (w) => card(w)?.querySelector('[data-look-next]')?.textContent;
const AGENT = 'session_01Ug8CXCTLqQQSKDzZuXDWy6';
const source = (agent) => ({ short: '', agent, made: '', repo: '', branch: '', pr: 0, title: '', topic: '', seat: '', emoji: '' });
const step = { at: 'biennium-switch', say: 'Biennium switch: now the Requests tab\'s rail size.' };

test('a miss reads as searching first, and as a failure only when the search gives up', async () => {
  const { w } = realm();
  w.Look.start([step], { wait: 30, search: 250 });
  await wait(120);
  assert.equal(said(w), 'Looking for biennium switch…', 'named in the step\'s own words');
  assert.equal(card(w).hasAttribute('data-look-failed'), false);
  assert.equal(card(w).querySelector('[data-report]'), null, 'no Report while still searching');
  await wait(300);
  assert.equal(said(w), 'This step didn\'t work: the walkthrough couldn\'t find biennium switch.');
  assert.ok(card(w).hasAttribute('data-look-failed'));
  assert.equal(card(w).style.getPropertyValue('--look-dock-edge'), 'var(--color-error,#dc2626)', 'the edge in daisyUI\'s error colour');
  assert.match(card(w).style.background, /--color-error/, 'and a tint of it behind');
  assert.equal(card(w).querySelector('[data-look-anchor]').textContent, 'biennium-switch', 'the raw anchor, for the session');
  const report = card(w).querySelector('[data-report]');
  assert.equal(report.textContent, 'Report', 'a labelled button, not an icon alone');
  assert.equal(report.parentElement.firstElementChild, report, 'Report leads the actions');
  assert.ok(card(w).querySelector('[data-again]'), 'Look again stays, after it');
  assert.equal(next(w), 'Tap Report to see what went wrong.');
});

test('a found anchor clears the searching state and lands', async () => {
  const { w } = realm();
  w.Look.start([step], { wait: 30, search: 2000 });
  await wait(120);
  w.document.querySelector('main').innerHTML = '<p data-at="biennium-switch">2025-27</p>';
  await wait(500);
  assert.equal(said(w), step.say);
  assert.equal(card(w).hasAttribute('data-look-failed'), false);
  assert.equal(card(w).style.getPropertyValue('--look-dock-edge'), '');
});

test('a message with no colon names the anchor instead', async () => {
  const { w } = realm();
  w.Look.start([{ at: 'text:Export all', say: 'Press it' }], { wait: 30, search: 0 });
  await wait(450);   // a text: anchor is looked for every 200 ms
  assert.equal(said(w), 'This step didn\'t work: the walkthrough couldn\'t find “Export all”.');
});

const area = (w) => card(w)?.querySelector('[data-look-report]');

test('Report shows the report, with Copy and the session it came from, and acts on neither', async () => {
  const { w, seen } = realm();
  w.Look.start([{ at: 'a', say: 'unused' }, step], { wait: 30, search: 0, look: '261210-ai1n67', source: source(AGENT), from: 1 });
  await wait(120);
  assert.equal(next(w), 'Tap Report to see what went wrong.');
  assert.equal(area(w), null, 'hidden until asked for');
  card(w).querySelector('[data-report]').click();
  assert.deepEqual(seen.opened, [], 'no window opened');
  assert.equal(seen.copied, null, 'nothing copied');
  assert.equal(card(w).querySelector('[data-report]').getAttribute('aria-expanded'), 'true');
  assert.equal(next(w), undefined, 'no sentence about copying, nor the prompt it answered');
  const lines = area(w).querySelector('pre').textContent.split('\n');
  assert.equal(lines[0], 'A walkthrough step failed and needs fixing: the walkthrough could not show its target.');
  const field = (k) => (lines.find(l => l.startsWith(k + ': ')) || '').slice(k.length + 2);
  assert.equal(field('Walkthrough'), 'look=261210-ai1n67');
  assert.equal(field('Step'), '2 of 2');
  assert.equal(field('Anchor'), 'biennium-switch');
  assert.equal(field('Says'), step.say);
  assert.equal(field('Result'), 'not found');
  assert.equal(field('Address'), 'https://localhost/app/?app=budget-drs');
  assert.equal(field('Step\'s page'), 'none named (the page the walkthrough runs on)');
  assert.equal(field('Searched'), 'the top window');
  assert.match(field('Waited'), /^[\d.]+ s before the miss, then [\d.]+ s more$/);
  assert.match(field('Screen'), /^\d+ x \d+ px; .+/);
  assert.equal(field('Session that made it'), 'https://claude.ai/code/' + AGENT);
  const go = area(w).querySelector('a[data-look-session]');
  assert.equal(go.href, 'https://claude.ai/code/' + AGENT);
  assert.equal(go.target, '_blank');
  assert.equal(go.textContent, '', 'the mark alone, no label');
  area(w).querySelector('[data-copy]').click();
  await wait(20);
  assert.equal(seen.copied, area(w).querySelector('pre').textContent, 'Copy copies what is shown');
  assert.ok(area(w).querySelector('[data-copy] .ph-check'), 'a check, briefly');
  card(w).querySelector('[data-report]').click();
  assert.equal(area(w), null, 'a second tap hides it');
  assert.equal(next(w), 'Tap Report to see what went wrong.', 'and the prompt returns');
});

test('the Claude mark is claude-mark.js\'s where the page has it', async () => {
  const { w } = realm();
  w.claudeMark = { el: () => { const s = w.document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.dataset.mark = 'claude'; return s; } };
  w.Look.start([step], { wait: 30, search: 0, source: source(AGENT) });
  await wait(120);
  card(w).querySelector('[data-report]').click();
  assert.ok(area(w).querySelector('a[data-look-session] svg[data-mark="claude"]'));
});

test('with no session known, the report has Copy and no link', async () => {
  const { w, seen } = realm();
  w.Look.start([step], { wait: 30, search: 0 });
  await wait(120);
  card(w).querySelector('[data-report]').click();
  assert.deepEqual(seen.opened, []);
  const text = area(w).querySelector('pre').textContent;
  assert.match(text, /^Walkthrough: steps carried in the link$/m);
  assert.match(text, /^Session that made it: unknown$/m);
  assert.ok(area(w).querySelector('[data-copy]'));
  assert.equal(area(w).querySelector('[data-look-session]'), null);
});

test('a refused copy leaves the report selected', async () => {
  const { w } = realm('<main></main>', { refuse: true });
  w.Look.start([step], { wait: 30, search: 0, source: source(AGENT) });
  await wait(120);
  card(w).querySelector('[data-report]').click();
  area(w).querySelector('[data-copy]').click();
  await wait(20);
  const sel = w.getSelection();
  assert.equal(sel.toString(), area(w).querySelector('pre').textContent, 'selected whole, for a copy by hand');
  assert.ok(area(w).querySelector('[data-copy] .ph-copy'), 'no check');
});

test('the report names the frames it searched', async () => {
  const { w } = realm('<iframe id="view"></iframe>');
  equip(w.document.getElementById('view').contentWindow);
  w.Look.start([step], { wait: 30, search: 0 });
  await wait(120);
  card(w).querySelector('[data-report]').click();
  assert.match(area(w).querySelector('pre').textContent, /^Searched: the top window; frame 1 \(about:blank\)$/m);
});
