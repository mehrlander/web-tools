// pages/reception.html, which runs a link's function over a paste: one paste runs it
// once, a result the clipboard refused is not told as sent, and a missing table reader
// is said.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import Papa from 'papaparse';
import { loadKit, repoRoot } from './bootstrap.mjs';
import { lift } from './lift.mjs';

const PAGE = readFileSync(path.join(repoRoot, 'pages/reception.html'), 'utf8');
const { GzPayload } = loadKit('gz-payload');
function open({ papa = Papa, copy = async () => {} } = {}) {
  const runs = [], opened = [];
  const window = { Papa: papa, open: (u) => { opened.push(u); } };
  const Worker = class { postMessage({ text }) { runs.push(text); } terminate() {} };
  const page = new Function('window', 'Papa', 'Worker', 'GzPayload', 'URL', 'navigator', lift(PAGE, 'PRELUDE', 'SHOW', 'reception') + 'return reception();')(
    window, papa, Worker, GzPayload, { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, { clipboard: { writeText: copy } });
  page.spec = { label: 'Counts', note: 'Paste', fn: '(rows) => rows', dest: 'me/home:dump', file: 'r.txt' };
  return { page, runs, opened };
}

test('a paste, which the page hears twice, runs the function once', () => {
  const { page, runs } = open();
  page.take('a,b\n1,2');
  page.show('the result');
  page.take('a,b\n1,2');
  assert.deepEqual([runs.length, page.hasOut], [1, true], 'and the result stays');
  page.take('a,b\n3,4');
  assert.equal(runs.length, 2, 'other text runs it again');
});

test('a long result the clipboard refused is not told as sent, and no Stage opens', async () => {
  const long = Array.from({ length: 9000 }, (_, i) => (i * 7919 % 99991).toString(36)).join(' ');
  const no = open({ copy: async () => { throw new Error('refused'); } });
  no.page.show(long);
  await no.page.send();
  assert.deepEqual(no.opened, []);
  assert.match(no.page.sent, /^Not sent: .*the clipboard refused it \(refused\)/);
  const yes = open();
  yes.page.show(long);
  await yes.page.send();
  assert.equal(yes.opened.length, 1);
  assert.match(yes.page.sent, /on the clipboard/);
});

test('a paste without the table reader says so', () => {
  const { page, runs } = open({ papa: null });
  page.take('a,b\n1,2');
  assert.match(page.err, /The table reader did not load/);
  assert.equal(runs.length, 0);
});
