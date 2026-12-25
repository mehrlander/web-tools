// Calls keep their selected kind when grouped, while Props keeps its own
// documentation items and global inquiry joins see both. Context derives from current
// inquiry records and canonical programs, independently of read order.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { repoRoot, withReads } from './bootstrap.mjs';

const plain = (x) => JSON.parse(JSON.stringify(x));
const source = (p) => readFileSync(path.join(repoRoot, p), 'utf8');
function fixture() {
  let factory;
  const window = withReads({ GH: {}, __app: {} });
  const ctx = { window, document: { addEventListener: (_, fn) => fn() },
    Alpine: { data: (_, fn) => { factory = fn; } } };
  for (const p of ['lib/vanilla-bundle.js', 'lib/kits/user-calls.js', 'lib/kits/inquiry-records.js', 'lib/alpineComponents/waiting.js'])
    vm.runInNewContext(source(p), ctx);
  const data = factory();
  data.$nextTick = () => {};
  return { window, data, docs: factory({ mode: 'props' }), U: window.UserCalls };
}
const programs = [{ name: 'content', label: 'Content', emoji: 'C' }, { name: 'sessions', label: 'Sessions' }];
const RID = 'calls-shape-abc123';
const record = { id: RID, title: 'Calls and documents', front: { program: 'content' }, questions: [{ n: 1 }, { n: 2 }] };

test('linked calls derive canonical ownership; direct program and incomplete calls remain distinguishable', () => {
  const { U } = fixture(), opts = { programs, inquiries: { [RID]: record } };
  const linked = U.context({ inquiry_record: RID + '#2,1', session: 'sessions-filer' }, opts);
  assert.equal(linked.program.name, 'content');
  assert.deepEqual(plain(linked.inquiry.questions), [1, 2]);
  assert.equal(linked.issue, '');
  assert.equal(U.context({ program: 'sessions' }, opts).scope, 'program');
  assert.equal(U.context({ session: 'content', pr: 'mehrlander/web-tools#1' }, opts).issue, 'Program not assigned');
  assert.match(U.context({ program: 'not-a-program' }, opts).issue, /Unknown program/);
  const conflict = U.context({ inquiry_record: RID, program: 'sessions' }, opts);
  assert.equal(conflict.program.name, 'content');
  assert.equal(conflict.issue, 'Program disagrees with inquiry');
  assert.equal(U.context({ inquiry_record: RID + '#3' }, opts).issue, 'Inquiry question unavailable');
  assert.equal(U.context({ inquiry_record: RID, program: 'sessions' }, { programs, inquiries: { [RID]: null } }).issue, 'Inquiry unavailable');
  assert.equal(U.context({ inquiry_record: '../bad#1', program: 'content' }, opts).issue, 'Invalid inquiry reference');
});

test('grouping preserves kind, session, selection and global documentation joins', () => {
  const { data, docs, window, U } = fixture();
  const userCalls = [
    ...Array.from({ length: 18 }, (_, i) => ({ id: 'decision-' + i, kind: 'decision', open: true, inquiry_record: RID, session: i ? 'other' : 'mine' })),
    ...Array.from({ length: 3 }, (_, i) => ({ id: 'pick-' + i, kind: 'pick', open: true, program: 'content' })),
  ];
  // Props' items are doc releases, which DocReleases labels kind
  // documentation; the Calls view reads user calls, which hold none.
  const releases = Array.from({ length: 38 }, (_, i) => ({ id: 'doc-' + i, kind: 'documentation', open: true, inquiry_record: RID, file: 'a/b@docs:x.md' }));
  const calls = [...userCalls, ...releases];
  data.calls = userCalls; docs.calls = releases;
  data.group = 'inquiry';
  data.picked.inquiry = 'doc-0'; data.ensurePick(); data.syncCount(); docs.syncCount();
  assert.equal(data.inquiryCalls.length, 18);
  assert.equal(data.rows.length, 18);
  assert.equal(data.picked.inquiry, 'decision-0');
  assert.equal(window.__app.waitingCount, 21);
  assert.equal(window.__app.propsCount, 38);
  data.tab = 'other'; data.ensurePick();
  assert.equal(data.inquiryCalls.length, 3);
  assert.equal(data.rows.length, 3);
  assert.equal(data.picked.inquiry, 'pick-0');
  assert.equal(data.calls.length, 21, 'the call source is untouched');
  assert.equal(U.byInquiry(calls).flatMap((g) => g.calls).filter((c) => c.kind === 'documentation').length, 38);
  assert.equal(docs.openCalls.length, 38);
  data.tab = 'decision'; data.session = 'mine'; data.ensurePick();
  assert.deepEqual(plain(data.rows.map((r) => r.key)), ['decision-0']);
  data.focusCall('pick-1');
  assert.equal(data.tab, 'other');
  assert.equal(data.picked.inquiry, 'pick-1');
  data.callPrograms = programs; data.inquiryContext = { [RID]: record };
  data.setGroup('program'); data.ensurePick();
  assert.equal(window.__app.waitingGroup, 'program');
  assert.equal(data.rows.length, 3, 'program grouping preserves Other');
  assert.deepEqual(plain(data.programGroups.map((g) => [g.id, g.calls.length])), [['content', 3]]);
  data.tab = 'decision'; data.ensurePick();
  assert.equal(data.rows.length, 18, 'program grouping preserves Decisions');
  assert.equal(data.picked.program, 'decision-0');
  data.session = 'mine'; data.ensurePick();
  assert.equal(data.rows.length, 1, 'program grouping preserves session scope');
});

test('program groups derive ownership through inquiries and retain invalid or unassigned calls for repair', () => {
  const { data } = fixture();
  data.callPrograms = programs; data.inquiryContext = { [RID]: record };
  data.calls = [
    { id: 'linked', kind: 'decision', open: true, inquiry_record: RID + '#1', session: 'sessions' },
    { id: 'direct', kind: 'decision', open: true, program: 'sessions' },
    { id: 'invalid', kind: 'decision', open: true, program: 'made-up' },
    { id: 'legacy', kind: 'decision', open: true },
    { id: 'broken-inquiry', kind: 'decision', open: true, inquiry_record: RID + '#99', program: 'content' },
    { id: 'documentation', kind: 'documentation', open: true, program: 'content' },
  ];
  data.group = 'program';
  assert.deepEqual(plain(data.programGroups.map((g) => [g.id, g.calls.map((c) => c.id)])),
    [['content', ['linked']], ['sessions', ['direct']], ['', ['invalid', 'legacy', 'broken-inquiry']]]);
  assert.equal(data.rows.length, 5);
  assert.match(data.programGroupHtml(data.programGroups[0]), /data-call-program="content"/);
  assert.match(data.programGroupHtml(data.programGroups[2]), /Unassigned or invalid context/);
});

test('context links are independent of row selection and safely name incomplete legacy context', () => {
  const { data, window } = fixture();
  data.callPrograms = programs;
  data.inquiryContext = { [RID]: { ...record, title: '<unsafe & title>' } };
  const html = data.callContextHtml({ inquiry_record: RID + '#2', session: 'filer' });
  assert.match(html, /data-call-program="content"/);
  assert.match(html, /data-call-inquiry="calls-shape-abc123"/);
  assert.match(html, /&lt;unsafe &amp; title&gt; · Q2/);
  assert.doesNotMatch(html, /<unsafe/);
  assert.match(data.callContextHtml({ program: 'sessions' }), /Program call/);
  assert.match(data.callContextHtml({}), /Program not assigned/);
  data.picked.decision = 'kept-call';
  let destination, prevented = false;
  window.__app.goInquiries = (x) => { destination = x; };
  data.openCallContext({ target: { closest: () => ({ dataset: { callInquiry: RID } }) }, preventDefault() { prevented = true; } });
  assert.deepEqual(plain(destination), { item: RID });
  assert.equal(prevented, true);
  assert.equal(data.picked.decision, 'kept-call');
});

test('program and inquiry reads update context whichever arrives first, from the private canonical source', async () => {
  for (const programFirst of [true, false]) {
    const { data, window } = fixture();
    const pending = new Map(), reads = [];
    window.GH = class {
      constructor(o) { assert.equal(o.repo, 'mehrlander/web-tools-private'); assert.equal(o.ref, 'main'); }
      get(p) { reads.push(p); return new Promise((resolve) => pending.set(p, resolve)); }
    };
    const c = { id: 'linked', kind: 'decision', inquiry_record: RID + '#2' };
    data.calls = [c];
    const p = data.loadCallPrograms(), r = data.loadInquiryTitles();
    const program = () => pending.get('.web-tools.json')({ text: JSON.stringify({ programs }) });
    const inquiry = () => pending.get('inquiries/' + RID + '.md')({ text: `---\nid: ${RID}\ntitle: Current inquiry\nprogram: content\n---\n# Current inquiry\n\n## Questions\n1. One?\n2. Two?\n` });
    if (programFirst) { program(); await p; assert.match(data.callContextHtml(c), /Loading inquiry/); inquiry(); await r; }
    else { inquiry(); await r; assert.match(data.callContextHtml(c), /Program context unavailable/); program(); await p; }
    assert.equal(data.callContext(c).issue, '');
    assert.match(data.callContextHtml(c), /Current inquiry · Q2/);
    assert.match(data.callContextHtml(c), /data-call-program="content"/);
    assert.equal(reads.length, 2);
  }
});

test('loadInquiryTitles batches missing records with InquiryRecords.readAll, deduplicates concurrent callers, and falls back to per-file reads', async () => {
  const makeInst = (recordsImpl, getImpl) => {
    const { data, window } = fixture();
    window.TOKEN = 'tok';
    window.GH = class {
      constructor(opts) { this.opts = opts; }
      async req() { return {}; }
      async _blobBytes() { return new Uint8Array(); }
    };
    window.GH.FRESH = { cache: 'no-store' };
    window.UserCalls = { inquiryRecord: (c) => ({ id: c.inqId }) };
    window.InquiryRecords = {
      readAll: recordsImpl,
      get: getImpl,
      read: (text) => {
        const id = /id: (\S+)/.exec(text)?.[1] || '';
        const title = /title: (.+)/.exec(text)?.[1] || '';
        return { id, title };
      },
      parse: (_n, text) => window.InquiryRecords.read(text),
    };
    data.calls = [
      { kind: 'decision', inqId: 'first-111111' },
      { kind: 'decision', inqId: 'second-222222' },
    ];
    return data;
  };

  let readAllCalls = 0, getCalls = 0;
  const inst = makeInst(
    async () => {
      readAllCalls++;
      await new Promise((r) => setTimeout(r, 10));
      return {
        dir: 'inquiries',
        records: [
          { name: 'first-111111.md', text: '---\nid: first-111111\ntitle: First Title\n---\n' },
          { name: 'second-222222.md', text: '---\nid: second-222222\ntitle: Second Title\n---\n' },
        ],
      };
    },
    async () => { getCalls++; throw new Error('should not call get'); },
  );
  await Promise.all([inst.loadInquiryTitles(), inst.loadInquiryTitles()]);
  assert.equal(readAllCalls, 1, 'overlapping batch calls share one InquiryRecords.readAll request');
  assert.equal(getCalls, 0);
  assert.equal(inst.inqTitles['first-111111'], 'First Title');
  assert.equal(inst.inqTitles['second-222222'], 'Second Title');

  let fbGets = 0;
  const fallbackInst = makeInst(
    async () => { throw new Error('tree failed'); },
    async (_g, id) => { fbGets++; return { text: `---\nid: ${id}\ntitle: Fallback ${id}\n---\n` }; },
  );
  await fallbackInst.loadInquiryTitles();
  assert.equal(fbGets, 2, 'falls back to per-file InquiryRecords.get when readAll fails');
  assert.equal(fallbackInst.inqTitles['first-111111'], 'Fallback first-111111');
});

test('a row leaves out what its heading says, and names its recommendation apart from an answer', () => {
  const { data } = fixture();
  data.callPrograms = programs; data.inquiryContext = { [RID]: record };
  const c = { id: 'a', kind: 'decision', open: true, recommend: 'Keep <it>', inquiry_record: RID + '#2', answers: [] };
  assert.doesNotMatch(data.callContextHtml(c, 'program'), /data-call-program/);
  assert.match(data.callContextHtml(c, 'program'), /data-call-inquiry/);
  const under = data.callContextHtml(c, 'inquiry');
  assert.doesNotMatch(under, /data-call-(program|inquiry)/);
  assert.match(under, /Q2/);
  assert.match(data.callContextHtml({ program: 'sessions' }, 'inquiry'), /data-call-program="sessions"/, 'no record: the program still shows');
  assert.match(data.rowHtml(c), /Recommended.*Keep &lt;it&gt;/);
  assert.match(data.rowHtml({ ...c, open: false, answers: [{ answer: 'Yes' }] }), /^Answered: Yes$/);
});
