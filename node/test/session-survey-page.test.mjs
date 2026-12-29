// pages/session-survey.html: one run of the Sessions survey as a list over a
// strip of cards (kits/linked-swiper.js), the way the Lists view's Snag and
// Note tabs are tested in estate-list-detail.test.mjs. What breaks without
// these: a workstream that is not the items the connections join, an item
// that belongs to no group, a grouping control that leaves the old order on
// screen or off the address, a connection on a card that cannot be followed
// to its item, rows tied to the picked one left unmarked, and a grading
// control that writes something. jsdom has no layout, so the strip's geometry
// is stubbed as the swipe-deck tests stub it. Every item here is invented.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { deckGeometry, makeWindow, repoRoot, startAlpine, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const PAGE = readFileSync(path.join(repoRoot, 'pages/session-survey.html'), 'utf8');
const script = [...PAGE.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)]
  .map(m => m[1]).find(s => s.includes('function surveyPage()'));
assert.ok(script, 'the page defines its component');
const body = PAGE.match(/<body\b[^>]*>[\s\S]*?<\/body>/i)[0].replace(/<script(?:\s[^>]*)?>[\s\S]*?<\/script>/g, '');

const SRC = 'me/store@a-branch:surveys/sessions/2026-01-02/survey.json';
const item = (id, session, o = {}) => ({
  id, session, session_url: 'https://example.test/' + session, item: 'Item ' + id, waits_on: 'owner', waits_on_text: 'owner',
  state: 'Open in [o/r#1](https://github.com/o/r/pull/1).', basis: 'checked', age: 1, links: [], initiative: null,
  initiative_basis: null, initiative_source: null, area: 'Docs', topic: 'Topic ' + id, ...o,
});
const SURVEY = {
  form: 'survey/1', source: 'survey.md', at: '2026-01-02T03:00:00Z', admitted: 3, left_out: 1,
  bases: { checked: 4, reading: 1, contradicted: 1 },
  items: [
    item('I1', 'aaaa1111', { initiative: 'beta', area: 'Hooks' }),
    item('I2', 'aaaa1111', { basis: 'contradicted', waits_on: 'nothing', waits_on_text: 'nothing', age: 6 }),
    item('I3', 'bbbb2222', { initiative: 'alpha' }),
    item('I4', 'bbbb2222', { basis: 'reading', waits_on: 'session', waits_on_text: 'this session' }),
    item('I5', 'cccc3333', { initiative: 'alpha', area: 'Hooks' }),
    item('I6', 'cccc3333'),
  ],
  connections: [
    { id: 'C1', kind: 'duplicate', items: ['I1', 'I3'], label: 'one PR', target: 'The same PR' },
    { id: 'C2', kind: 'same target', items: ['I3', 'I5'], label: 'one file', target: '`docs/x.md`' },
    { id: 'C3', kind: 'supersedes', items: ['I2', 'I6'], label: 'a closed PR', target: 'A PR closed unmerged' },
  ],
  next_steps: [
    { id: 'N1', who: 'owner', action: 'Approve [o/r#1](https://github.com/o/r/pull/1)?', closes: ['I1', 'I3'], links: [] },
    { id: 'N2', who: 'Sessions', action: 'Correct the statuses.', closes: ['I2'], links: [] },
  ],
  notes: [],
};
const INITS = 'key,name,gloss\nbeta,Zeroth aim,The second.\nalpha,First aim,"The first, with a comma."\n';

const { window, problems } = makeWindow({
  html: '<!doctype html><html>' + body + '</html>',
  url: 'https://mehrlander.github.io/web-tools/pages/session-survey.html#src=' + SRC,
});
deckGeometry(window);
window.requestAnimationFrame = global.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
window.cancelAnimationFrame = global.cancelAnimationFrame = (id) => clearTimeout(id);
window.Element.prototype.getClientRects = function () { return this.isConnected ? [{}] : []; };
window.Element.prototype.scrollIntoView = function () {};

const gh = fakeGH({ files: { [SRC]: SURVEY, 'mehrlander/web-tools:docs/aims-initiatives.csv': INITS } });
window.GH = gh.GH;window.TOKEN = 'tkn';
window.__depsReady = Promise.resolve();
const exported = new window.Function(script + '\nreturn { surveyModel, surveyPage };')();
window.surveyPage = exported.surveyPage;

window.document.addEventListener('alpine:init', () => window.Alpine.data('surveyPage', exported.surveyPage));
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/kits/swipe-deck.js', 'lib/kits/drag-splitter.js', 'lib/kits/linked-swiper.js', 'lib/kits/csv.js']);

const doc = window.document;
const page = () => Alpine.$data(doc.body);
const list = () => doc.getElementById('list');
const rowIds = () => [...list().querySelectorAll('[data-row]')].map(r => r.dataset.row);
// A group head: its name and its count.
const heads = () => [...list().querySelectorAll('.sticky')].map(h => [...h.querySelectorAll('span')].map(x => x.textContent).join(' '));
const click = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
// The card in view: the strip's slide at the picked row's place, as
// estate-list-detail.test.mjs reads it, or the detail's one card where the
// strip is not built.
const shownCard = () => {
  const t = doc.querySelector('#detail .sd-track');
  const at = rowIds().indexOf(page().sel);
  const box = t ? t.children[at] : doc.getElementById('detail');
  return t && t.scrollLeft !== at ? undefined : box?.querySelector('[data-card]')?.dataset.card;
};
const frames = (n) => new Promise(done => { const step = () => (n-- > 0 ? window.requestAnimationFrame(step) : done()); step(); });
// The strip on a card, and still on it some frames on: the kit reads the
// track's place a frame after it scrolls, so a move made inside that frame is
// answered with the card the strip just left (estate-list-detail.test.mjs).
async function shown(id) {
  const on = () => shownCard() === id && page().sel === id;
  for (;;) {
    await until(on, `the ${id} card`);
    await frames(3);
    if (on()) return;
  }
}
const hashOf = () => new URLSearchParams(window.location.hash.slice(1));
const pill = (word) => [...doc.querySelectorAll('button[aria-pressed]')].find(b => b.textContent.includes(word));

await until(() => rowIds().length === 8, 'the list to be drawn');

test('mounts with no startup warnings or errors, and reads the file at its ref', () => {
  assert.deepEqual(problems, []);
  assert.ok(gh.reads.includes(SRC), gh.reads.join('\n'));
});

test('the model: workstreams are the parts the connections join; the rest go by session', () => {
  // The page's realm makes its own arrays; compare their contents.
  const plain = x => JSON.parse(JSON.stringify(x));
  const m = exported.surveyModel(SURVEY, []);
  assert.deepEqual(plain(m.groups.workstream.map(g => g.ids)), [['I1', 'I3', 'I5'], ['I2', 'I6'], ['I4']]);
  assert.equal(m.groups.workstream[0].name, 'one PR · one file');
  assert.equal(m.groups.workstream[2].name, 'bbbb2222');
  for (const by of ['workstream', 'initiative', 'area'])
    assert.deepEqual(plain(m.order(by).filter(id => id[0] === 'I').sort()), SURVEY.items.map(i => i.id), `${by} holds every item once`);
});

test('the list: next steps first, then the items by workstream, with their chips', () => {
  assert.deepEqual(rowIds(), ['N1', 'N2', 'I1', 'I3', 'I5', 'I2', 'I6', 'I4']);
  assert.match(heads()[0], /^Next steps 2$/);
  assert.match(heads()[1], /one PR · one file 3/);
  const i2 = list().querySelector('[data-row="I2"]');
  assert.ok(i2.querySelector('[aria-label="Contradicted"].text-error'), 'a contradicted basis is marked in red');
  assert.ok(i2.querySelector('[aria-label="Waits on nothing"]'));
  assert.match(i2.textContent, /6d/);
});

test('the grouping control reorders the list and records itself in the address', async () => {
  click(pill('Initiative'));
  await until(() => heads()[1]?.startsWith('Zeroth aim'), 'the initiative groups');
  // The CSV's order, which is not the names', then the items with none.
  assert.deepEqual(heads().map(h => h.replace(/ \d+$/, '')), ['Next steps', 'Zeroth aim', 'First aim', 'No initiative']);
  assert.deepEqual(rowIds().slice(2), ['I1', 'I3', 'I5', 'I2', 'I4', 'I6']);
  assert.equal(hashOf().get('by'), 'initiative');
  assert.equal(hashOf().get('src'), SRC);
  click(pill('Area'));
  await until(() => hashOf().get('by') === 'area', 'the area grouping');
  assert.deepEqual(heads().map(h => h.replace(/ \d+$/, '')), ['Next steps', 'Docs', 'Hooks']);
  click(pill('Workstream'));
  await until(() => hashOf().get('by') === 'workstream', 'back to workstreams');
});

test('a card shows the item, follows a connection to the other item, and marks the tied rows', async () => {
  click(list().querySelector('[data-row="I3"]'));
  await shown('I3');
  const card = doc.querySelector('#detail [data-card="I3"]');
  assert.match(card.textContent, /Duplicate/);
  assert.match(card.textContent, /Same target/);
  assert.ok(card.querySelector('a[href="https://example.test/bbbb2222"]'), 'the session link');
  assert.ok(card.querySelector('[data-goto="N1"]'), 'the step that closes it');
  // Tied rows: the connected items and the closing step.
  const tied = [...list().querySelectorAll('[data-linked]')].map(r => r.dataset.row).sort();
  assert.deepEqual(tied, ['I1', 'I5', 'N1']);
  click(card.querySelector('[data-goto="I5"]'));
  await shown('I5');
  assert.equal(hashOf().get('item'), 'I5');
  assert.equal(list().querySelector('[aria-selected="true"]')?.dataset.row, 'I5');
});

test('a step card lists the items it closes, each one a link to its card', async () => {
  click(list().querySelector('[data-row="N1"]'));
  await shown('N1');
  const card = doc.querySelector('#detail [data-card="N1"]');
  assert.deepEqual([...card.querySelectorAll('[data-goto]')].map(b => b.dataset.goto), ['I1', 'I3']);
  assert.ok(card.querySelector('a[href="https://github.com/o/r/pull/1"]'), 'the action keeps its link');
});

test('a row under the pointer marks the links to it in the card', async () => {
  const link = doc.querySelector('#detail [data-card="N1"] [data-goto="I3"]'), row = list().querySelector('[data-row="I3"]');
  const over = (type) => row.dispatchEvent(new window.MouseEvent(type, { bubbles: true }));
  over('mouseover'); assert.ok(link.hasAttribute('data-hot'));
  over('mouseout'); assert.ok(!link.hasAttribute('data-hot'));
});

test('the grading control toggles on the card and saves nothing', async () => {
  click(list().querySelector('[data-row="I1"]'));
  await shown('I1');
  const btn = (k) => doc.querySelector(`#detail [data-grade-for="I1"] [data-grade="${k}"]`);
  click(btn('stale'));
  assert.equal(btn('stale').getAttribute('aria-pressed'), 'true');
  assert.equal(btn('right').getAttribute('aria-pressed'), 'false');
  click(btn('stale'));
  assert.equal(btn('stale').getAttribute('aria-pressed'), 'false');
  await tick(3);
  assert.deepEqual(gh.writes, []);
});

test('a survey GitHub refuses is said to be unread, in place of a list with nothing in it', async () => {
  gh.files[SRC] = 403;
  try {
    page().s = null;
    await page().init();
    const said = doc.querySelector('[role="alert"]');
    await until(() => said.style.display !== 'none', 'the refusal to show');
    assert.match(said.textContent, /survey\.json could not be read: GitHub refused the read \(403\)/);
  } finally { gh.files[SRC] = SURVEY; }
});

test('a file of another shape is said, in place of a spinner that does not end', async () => {
  gh.files[SRC] = { form: 'survey/2' };
  try {
    page().s = null;
    await page().init();
    assert.match(page().error, /survey\.json is not a survey\/1 file\.$/);
  } finally { gh.files[SRC] = SURVEY; }
});

test('the grouping buttons carry their counts, and unread names are said on theirs', async () => {
  const NAMES = 'mehrlander/web-tools:docs/aims-initiatives.csv';
  gh.files[NAMES] = 503;
  try {
    await page().init();
    await until(() => /Initiative\s*\d/.test(pill('Initiative').textContent), 'the counts');
    assert.match(pill('Initiative').dataset.titleTip, /names could not be read.*\(503\)/);
  } finally { gh.files[NAMES] = INITS; }
});
