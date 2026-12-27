// lib/kits/look.js, a step that fails (the owner, 2026-12-10 and 2026-12-25).
// A failed step should look and read as a failure, and show at once, with no
// button to press, why it failed and what someone fixing it needs, so that one
// screenshot takes it all. Copy and the Claude mark act on it.
//
// Pinned here: a miss shows as still searching first and as failed only when
// the search gives up; the failed dock says what it could not find in the
// step's own words, wears the error colour on its edge and shows its details
// unasked, each once; a walkthrough made on a branch the page is not running
// says so and offers that branch; the copied report's text; Copy; the session
// link, and its absence when none is known; and a refused copy left selected.

import test from 'node:test';
import assert from 'node:assert/strict';
import { lookPage, equip, card, said, wait } from './look-realm.mjs';

// A realm whose copies and window.open are recorded. `refuse` has the browser
// refuse a copy, as Safari does outside a tap.
function realm(body = '<main></main>', { refuse = false, at = 'https://localhost/app/?app=budget-drs' } = {}) {
  const seen = { copied: null, opened: [] };
  const w = lookPage(body, { at });
  w.copy.text = async (t) => { if (!refuse) seen.copied = t; return !refuse; };
  w.open = (...a) => { seen.opened.push(a); return null; };
  return { w, seen };
}

const area = (w) => card(w)?.querySelector('[data-look-report]');
const shown = (w) => Object.fromEntries([...area(w).querySelectorAll('dt')].map(d => [d.textContent, d.nextElementSibling.textContent]));
const AGENT = 'session_01Ug8CXCTLqQQSKDzZuXDWy6';
const source = (agent) => ({ short: '', agent, made: '', repo: '', branch: '', pr: 0, title: '', topic: '', seat: '', emoji: '' });
const step = { at: 'biennium-switch', say: 'Biennium switch: now the Requests tab\'s rail size.' };

test('a miss reads as searching first, and as a failure only when the search gives up', async () => {
  const { w } = realm();
  w.Look.start([step], { wait: 30, search: 250 });
  await wait(120);
  assert.equal(said(w), 'Looking for biennium switch…', 'named in the step\'s own words');
  assert.equal(card(w).hasAttribute('data-look-failed'), false);
  assert.equal(area(w), null, 'no details while still searching');
  assert.equal(card(w).querySelector('[data-look-anchor]').textContent, 'biennium-switch', 'the raw anchor');
  await wait(300);
  assert.equal(said(w), 'This step didn\'t work: the walkthrough couldn\'t find biennium switch.');
  assert.ok(card(w).hasAttribute('data-look-failed'));
  assert.equal(card(w).style.getPropertyValue('--look-dock-edge'), 'var(--color-error,#dc2626)', 'the edge in daisyUI\'s error colour');
  assert.match(card(w).style.background, /--color-error/, 'and a tint of it behind');
  assert.ok(area(w), 'the details, with nothing pressed');
  assert.equal(card(w).querySelectorAll('[data-look-anchor]').length, 1, 'the anchor once');
  assert.equal(card(w).querySelector('[data-report]'), null, 'no Report button');
  assert.doesNotMatch(card(w).textContent, /Tap Report/);
  assert.ok(card(w).querySelector('[data-again]'), 'Look again stays');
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

test('a failure shows its details at once, and Copy takes the whole report', async () => {
  const { w, seen } = realm();
  w.Look.start([{ at: 'a', say: 'unused' }, step], { wait: 30, search: 0, look: '261210-ai1n67', source: source(AGENT), from: 1 });
  await wait(120);
  assert.deepEqual(shown(w), { Walkthrough: '261210-ai1n67', Anchor: 'biennium-switch', Says: step.say, Page: 'https://localhost/app/?app=budget-drs' });
  assert.match(card(w).querySelector('[data-list]').textContent, /^2 of 2$/, 'the step, in the row above');
  assert.deepEqual(seen.opened, [], 'no window opened');
  assert.equal(seen.copied, null, 'nothing copied');
  const go = area(w).querySelector('a[data-look-session]');
  assert.equal(go.href, 'https://claude.ai/code/' + AGENT);
  assert.equal(go.target, '_blank');
  assert.equal(go.textContent, '', 'the mark alone, no label');
  area(w).querySelector('[data-copy]').click();
  await wait(20);
  assert.ok(area(w).querySelector('[data-copy] .ph-check'), 'a check, briefly');
  const lines = seen.copied.split('\n');
  assert.equal(lines[0], 'A walkthrough step failed and needs fixing: the walkthrough could not show its target.');
  const field = (k) => (lines.find(l => l.startsWith(k + ': ')) || '').slice(k.length + 2);
  assert.equal(field('Why'), 'the walkthrough couldn\'t find biennium switch.');
  assert.equal(field('Walkthrough'), 'look=261210-ai1n67');
  assert.equal(field('Step'), '2 of 2');
  assert.equal(field('Anchor'), 'biennium-switch');
  assert.equal(field('Says'), step.say);
  assert.equal(field('Result'), 'not found');
  assert.match(field('Address'), /^https:\/\/localhost\/app\/\?app=budget-drs/);
  assert.equal(field('Branch it was made on'), 'none named');
  assert.equal(field('Step\'s page'), 'none named (the page the walkthrough runs on)');
  assert.equal(field('Searched'), 'the top window');
  assert.match(field('Waited'), /^[\d.]+ s before the miss, then [\d.]+ s more$/);
  assert.match(field('Screen'), /^\d+ x \d+ px; .+/);
  assert.equal(field('Session that made it'), 'https://claude.ai/code/' + AGENT);
});

const onBranch = { ...source(AGENT), repo: 'mehrlander/web-tools', branch: 'claude/draft' };
const missOn = async (at, src = onBranch, body) => {
  const { w, seen } = realm(body, { at });
  w.Look.start([{ at: 'a', say: 'unused' }, step], { wait: 30, search: 0, look: '261210-ai1n67', source: src, from: 1 });
  await wait(120);
  return { w, seen, open: card(w).querySelector('[data-look-branch]') };
};

test('a walkthrough made on a branch the page is not running says so and opens it there', async () => {
  const { w, seen, open } = await missOn('https://localhost/app/?view=map');
  assert.equal(said(w), 'This step didn\'t work: the walkthrough couldn\'t find biennium switch; it was made on the branch claude/draft, and this page is running main.');
  const u = new URL(open.href);
  assert.equal(u.searchParams.get('use'), 'claude/draft');
  assert.equal(u.searchParams.get('view'), 'map');
  assert.equal(u.hash, '#look=261210-ai1n67&stop=2', 'the same walkthrough, at the same step');
  area(w).querySelector('[data-copy]').click();
  await wait(20);
  assert.match(seen.copied, /^Why: .*made on the branch claude\/draft, and this page is running main\.$/m);
  assert.match(seen.copied, /^Branch it was made on: claude\/draft$/m);
});

test('a hidden target on another branch is still called hidden', async () => {
  const { w, open } = await missOn('https://localhost/app/', onBranch, '<p data-at="biennium-switch" hidden>x</p>');
  assert.match(said(w), /found biennium switch, but it is hidden; it was made on the branch claude\/draft/);
  assert.ok(open);
});

test('no branch is blamed where the page runs it, may run it, or cannot be pinned to it', async () => {
  for (const [why, at, src] of [
    ['pinned to it', 'https://localhost/app/?use=claude/draft', onBranch],
    ['pinned to a commit', 'https://localhost/app/?use=0a1b2c3d4e', onBranch],
    ['another repository', 'https://localhost/app/', { ...onBranch, repo: 'mehrlander/home' }],
    ['a tossed page', 'https://localhost/pages/toss-render.html?top', onBranch],
  ]) {
    const { w, open } = await missOn(at, src);
    assert.equal(said(w), 'This step didn\'t work: the walkthrough couldn\'t find biennium switch.', why);
    assert.equal(open, null, why);
    w.Look.stop();
  }
});

test('the Claude mark is claude-mark.js\'s where the page has it', async () => {
  const { w } = realm();
  w.claudeMark = { el: () => { const s = w.document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.dataset.mark = 'claude'; return s; } };
  w.Look.start([step], { wait: 30, search: 0, source: source(AGENT) });
  await wait(120);
  assert.ok(area(w).querySelector('a[data-look-session] svg[data-mark="claude"]'));
});

test('with no session known, the report has Copy and no link', async () => {
  const { w, seen } = realm();
  w.Look.start([step], { wait: 30, search: 0 });
  await wait(120);
  assert.deepEqual(seen.opened, []);
  assert.equal(shown(w).Walkthrough, 'carried in the link');
  area(w).querySelector('[data-copy]').click();
  await wait(20);
  const text = seen.copied;
  assert.match(text, /^Walkthrough: steps carried in the link$/m);
  assert.match(text, /^Session that made it: unknown$/m);
  assert.ok(area(w).querySelector('[data-copy]'));
  assert.equal(area(w).querySelector('[data-look-session]'), null);
});

// A page the toss renderer shows gets lib/kits/land.js and look.js and no more
// (pages/toss-render.html, withLook), so it has no window.copy. For two days a
// tap on Copy there did nothing.
test('Copy works on a page that has this kit and nothing else', async () => {
  const { w } = realm();
  delete w.copy;
  let refuse = false, held = '';
  Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: async (t) => { if (refuse) throw new Error('NotAllowedError'); held = t; } } });
  w.Look.start([step], { wait: 30, search: 0 });
  await wait(120);
  const tap = async () => { area(w).querySelector('[data-copy]').click(); await wait(20); };
  await tap();
  assert.match(held, /biennium-switch/);
  assert.ok(area(w).querySelector('[data-copy] .ph-check'), 'and says so');
  await wait(2000);
  refuse = true;
  await tap();
  assert.equal(w.getSelection().toString(), area(w).querySelector('pre').textContent, 'refused, the report is selected');
});

test('a refused copy leaves the report selected', async () => {
  const { w } = realm('<main></main>', { refuse: true });
  w.Look.start([step], { wait: 30, search: 0, source: source(AGENT) });
  await wait(120);
  area(w).querySelector('[data-copy]').click();
  await wait(20);
  const sel = w.getSelection();
  assert.equal(sel.toString(), area(w).querySelector('pre').textContent, 'selected whole, for a copy by hand');
  assert.match(sel.toString(), /^Session that made it: /m, 'the full report, not the details alone');
  assert.ok(area(w).querySelector('[data-copy] .ph-copy'), 'no check');
});

test('the report names the frames it searched', async () => {
  const { w, seen } = realm('<iframe id="view"></iframe>');
  equip(w.document.getElementById('view').contentWindow);
  w.Look.start([step], { wait: 30, search: 0 });
  await wait(120);
  area(w).querySelector('[data-copy]').click();
  await wait(20);
  assert.match(seen.copied, /^Searched: the top window; frame 1 \(about:blank\)$/m);
});
