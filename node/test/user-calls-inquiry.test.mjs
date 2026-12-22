// The inquiry a user call serves (lib/kits/user-calls.js): inquiryRecord's
// reading of a call's `inquiry_record` field ("<inquiry-id>" or
// "<inquiry-id>#1,4", docs/envelopes/user-call.md), and byInquiry's grouping,
// which the Calls view's By inquiry list and the Inquiries view's counts rest
// on. What can go wrong is a call dropped from every group, a malformed value
// read as a record, or the calls naming none placed anywhere but last.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { repoRoot } from '../repo-root.mjs';

const src = readFileSync(path.join(repoRoot, 'lib', 'kits', 'user-calls.js'), 'utf8');
const ctx = { window: {} };
vm.runInNewContext(src, ctx);
const U = ctx.window.UserCalls;
const plain = (x) => JSON.parse(JSON.stringify(x));

test('inquiryRecord reads the id and the question numbers', () => {
  assert.deepEqual(plain(U.inquiryRecord({ inquiry_record: 'call-presentation-i0de91' })), { id: 'call-presentation-i0de91', questions: [] });
  assert.deepEqual(plain(U.inquiryRecord({ inquiry_record: 'call-presentation-i0de91#1,4' })), { id: 'call-presentation-i0de91', questions: [1, 4] });
  // Spaces, repeats and order do not matter; a part that is not a number is dropped.
  assert.deepEqual(plain(U.inquiryRecord({ inquiry_record: ' x-abc123 # 4, 1,4, b ' })), { id: 'x-abc123', questions: [1, 4] });
  assert.deepEqual(plain(U.inquiryRecord({ inquiry_record: 'x-abc123#' })), { id: 'x-abc123', questions: [] });
});

test('inquiryRecord treats an absent or malformed field as naming none', () => {
  for (const c of [{}, null, undefined, { inquiry_record: '' }, { inquiry_record: '   ' }, { inquiry_record: '#1,2' },
                   { inquiry_record: ['x-abc123'] }, { inquiry_record: 7 }, { inquiry: 'q1' }]) {
    assert.equal(U.inquiryRecord(c), null, JSON.stringify(c));
  }
});

test('byInquiry groups by record in first-call order, the calls naming none last', () => {
  const calls = [
    { id: 'c1', inquiry_record: 'b-222222#2' },
    { id: 'c2' },
    { id: 'c3', inquiry_record: 'a-111111' },
    { id: 'c4', inquiry_record: 'b-222222#1,3' },
    { id: 'c5', inquiry_record: '#3' },
  ];
  const g = plain(U.byInquiry(calls));
  assert.deepEqual(g.map((x) => [x.id, x.calls.map((c) => c.id)]),
                   [['b-222222', ['c1', 'c4']], ['a-111111', ['c3']], ['', ['c2', 'c5']]]);
  // Every call lands in exactly one group.
  assert.equal(g.flatMap((x) => x.calls).length, calls.length);
});

test('byInquiry leaves out the no-inquiry group when every call names one, and handles none', () => {
  assert.deepEqual(plain(U.byInquiry([{ id: 'c1', inquiry_record: 'a-111111' }])).map((x) => x.id), ['a-111111']);
  assert.deepEqual(plain(U.byInquiry([])), []);
  assert.deepEqual(plain(U.byInquiry(undefined)), []);
});
