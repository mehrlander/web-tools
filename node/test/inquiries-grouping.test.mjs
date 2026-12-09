// alpineComponents/inquiries.js, the Inquiries view's grouped list (inquiry
// list-grouping-crz1pn), with Alpine stood in for by a plain object: a second
// level's headings and rows are indented under the first's, every heading
// keeps its classes, and taking a level away redraws the list even when the
// pill that did it has left the page, as a Group row pill does once its own
// level is gone and its $refs come back empty.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const window = { esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])) };
globalThis.window = window;
let factory = null;
globalThis.document = { addEventListener: (t, f) => { if (t === 'alpine:init') f(); } };
globalThis.Alpine = { data: (name, f) => { if (name === 'inquiries') factory = f; } };
const run = (f) => new Function(readFileSync(path.join(repoRoot, 'lib', f), 'utf8'))();
run('kits/inquiry-records.js');
delete globalThis.document;   // list-facets.js wires its panel only where a document exists
run('kits/list-facets.js');
globalThis.document = { addEventListener: (t, f) => { if (t === 'alpine:init') f(); } };
run('alpineComponents/inquiries.js');
globalThis.requestAnimationFrame = (f) => f();

const rows = [
  { id: 'a', name: 'a', title: 'A', status: 'open', program: 'content', lead: 'session_x', questions: 2, opened: '2026-12-01', latest: { date: '2026-12-05' } },
  { id: 'b', name: 'b', title: 'B', status: 'open', program: 'content', lead: 'session_y', questions: 1, opened: '2026-12-02', latest: { date: '2026-12-04' } },
  { id: 'c', name: 'c', title: 'C', status: 'closed', program: '', lead: 'session_x', questions: null, opened: '2026-11-01', latest: { date: '2026-11-03' } },
];

// The component as Alpine would hold it, with the list a plain element and
// $refs empty, as it is for a handler running on a detached pill.
function mount(by) {
  const list = { innerHTML: '' };
  const c = Object.assign(factory(), { rows, by, loading: false });
  Object.assign(c, { $refs: {}, $nextTick: (f) => f(), _swiper: { mount() {} },
    _host: { querySelector: (q) => (q === '[x-ref="list"]' ? list : null) } });
  window.__app = { setInquiriesGroup: (v) => { window.__app.inquiriesGroup = v; } };
  return { c, list };
}
const heads = (html) => [...html.matchAll(/<div data-group-head="([^"]*)" data-group-level="(\d)" data-part="group" class="([^"]*)"/g)]
  .map(([, key, level, cls]) => ({ key, level: +level, cls }));

test('a second level is indented under the first, its rows with it', () => {
  const { c } = mount(['status', 'lead']);
  const html = c.listHtml(), hs = heads(html);
  assert.ok(hs.length >= 4, 'every heading keeps a quoted class list');
  const outer = hs.filter((h) => !h.level), inner = hs.filter((h) => h.level);
  assert.ok(outer.every((h) => h.key === 'status' && /\bpl-2\b/.test(h.cls) && /\bborder-l-4\b/.test(h.cls)), 'the outer heading at the edge, its band edge in the gutter');
  assert.ok(inner.length && inner.every((h) => h.key === 'lead' && /\bpl-6\b/.test(h.cls) && /\bborder-l-4\b/.test(h.cls)), 'a lead heading sits one step in');
  assert.ok(outer.every((h) => /\bsticky top-0\b/.test(h.cls) && /\bh-8\b/.test(h.cls)), 'the outer heading sticks at the top, 2rem high');
  assert.ok(inner.every((h) => /\bsticky top-8\b/.test(h.cls)), 'and the inner one sticks just under it');
  assert.ok(hs.every((h) => /\bbg-(base-200|\[color-mix)/.test(h.cls)), 'each on an opaque band, not the rows\' ground');
  const row = html.match(/<div data-inq="a"[^>]*class="([^"]*)"/)[1];
  assert.match(row, /\bpl-7\b/, 'and so do its rows');
  const flat = mount(['status']).c.listHtml().match(/<div data-inq="a"[^>]*class="([^"]*)"/)[1];
  assert.match(flat, /\bpx-3\b/, 'one level leaves its rows at the edge');
});

test('taking every level away redraws the list flat, though $refs is empty', () => {
  const { c, list } = mount(['status', 'lead']);
  c.redraw();
  assert.equal(heads(list.innerHTML).length, 5, "open and closed, with open's two leads and closed's one");
  c.toggleGroup('lead');
  assert.equal(heads(list.innerHTML).length, 2, 'status alone');
  assert.equal(window.__app.inquiriesGroup, '', 'the default, left out of the address');
  c.toggleGroup('status');
  assert.equal(heads(list.innerHTML).length, 0, 'flat: no heading');
  assert.equal(window.__app.inquiriesGroup, 'none');
  assert.match(list.innerHTML, /data-inq="a"[\s\S]*data-inq="b"[\s\S]*data-inq="c"/, 'every row, by latest action');
  c.readGroup('none');
  assert.deepEqual([...c.by], [], 'the address read back keeps it flat');
});

test("a facet's values panel lists each value with its count, no title-tips inside", () => {
  const { c } = mount(['status']);
  const v = c.facetValues('status');
  assert.equal(v.title, 'Status');
  assert.deepEqual(v.items.map((x) => x.n), [2, 1]);
  assert.match(v.items[0].html, /Open/);
  assert.ok(c.facetValues('program').items.every((x) => !/data-title-tip/.test(x.html)));
});

test('a row leaves off the mark its grouping already says, and torches a standing lead', () => {
  const rowOf = (c, id) => c.listHtml().match(new RegExp('<div data-inq="' + id + '"[\\s\\S]*?data-part="summary"'))[0];
  const seat = (by) => { const m = mount(by); Object.assign(m.c, { seat: { session_x: 'content' }, standing: { session_x: 'Content' } }); return m.c; };
  const flat = rowOf(seat(['status']), 'a');
  assert.match(flat, /data-title-tip="content: its standing session leads"[^>]*data-lead-seat>[\s\S]*?data-lead-torch/, 'the program mark, with the torch: its standing session leads');
  assert.doesNotMatch(flat, /ring-amber|ph-armchair/, 'no ring, no armchair');
  const byProg = rowOf(seat(['program']), 'a');
  assert.doesNotMatch(byProg, /data-title-tip="content/, 'grouped by program, no program mark');
  assert.match(byProg, /data-title-tip="Lead: [^"]*"[^>]*data-lead-seat><span class="flex opacity-45 grayscale">[\s\S]*?data-lead-torch/, 'the standing lead as its program icon, greyed, with the torch');
  assert.doesNotMatch(byProg, />standing</, 'not the word');
  const byLead = rowOf(seat(['status', 'lead']), 'a');
  assert.doesNotMatch(byLead, /data-lead-seat|data-lead-torch/, 'grouped by lead, no lead cue');
  assert.match(byLead, /data-title-tip="content"/, 'the program mark stays');
});

test('a row\'s counts are flair buttons that open cards, and its title runs to two lines', () => {
  const { c } = mount(['status']);
  const html = c.listHtml();
  const row = html.match(/<div data-inq="a"[\s\S]*?<\/div><\/div>/)[0];
  assert.match(row, /<button type="button" data-row-card="questions" aria-label="2 questions"[^>]*>[\s\S]*?ph-question[\s\S]*?2<\/button>/);
  assert.doesNotMatch(row, /data-title-tip="2 questions"/, 'a card, not a plain tooltip');
  assert.match(row, /data-part="summary"[^>]*>A</, 'the title');
  assert.match(row.match(/<div class="([^"]*)" data-part="summary"/)[1], /\bline-clamp-2\b/, 'clamped at two lines');
  assert.doesNotMatch(html.match(/<div data-inq="c"[\s\S]*?<\/div><\/div>/)[0], /data-row-card="questions"/, 'no questions, no flair');
});

test('the question card lists each question: number, bold title, state', () => {
  const { c } = mount(['status']);
  const text = '---\nid: a\ntitle: A\nstatus: open\n---\n# A\n\n## Questions\n\n1. **The gesture.** Drag or tap.\n2. Plain question with no title.\n\n## Positions\n\n- The lead, 2026-12-02:\n  1. (C).\n';
  const R = window.InquiryRecords, rec = R.read(text);
  c.recOf = () => rec;
  const html = c.rowCardHtml(c.rows[0], 'questions', false);
  assert.match(html, /data-card-head[\s\S]*?>2<\/span>[\s\S]*?questions/, 'the head counts them');
  assert.match(html, /data-card-q="1"[\s\S]*?>1<\/span>[\s\S]*?<span class="font-semibold">The gesture<\/span>[\s\S]*?>positioned</, 'number, bold title, and positioned');
  assert.match(html, /data-card-q="2"[\s\S]*?Plain question with no title[\s\S]*?>open</, 'an untitled question by its text, open');
});
