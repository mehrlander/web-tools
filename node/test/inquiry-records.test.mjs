// kits/inquiry-records.js, the Inquiries view's reading of tracker/inquiries/,
// against the records on disk and two made-up ones: every record parses to a
// row, the questions and the latest progress entry are read from their
// sections, a row's short name comes from name: or the id, its linked user
// calls are read from both link forms, and the list order runs draft, open,
// closed, dropped, then by program, a row with a call waiting first.

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const window = {};
globalThis.window = window;
new Function(readFileSync(path.join(repoRoot, 'lib/kits/inquiry-records.js'), 'utf8'))();
const R = window.InquiryRecords;

const findInquiriesDir = () => {
  const parent = path.dirname(repoRoot);
  const cands = [
    process.env.WEB_TOOLS_PRIVATE_DIR,
    path.join(parent, 'web-tools-private-tracker-in-private'),
    path.join(parent, 'web-tools-private', 'main'),
    path.join(parent, 'web-tools-private-main'),
    path.join(parent, 'web-tools-private'),
    repoRoot,
  ].filter(Boolean).map((r) => path.join(r, R.DIR));
  return cands.find((d) => existsSync(d)) || '';
};

const dir = findInquiriesDir();

test('every record on disk parses to a row named by its file', { skip: !dir && 'no web-tools-private checkout beside web-tools' }, () => {
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.md'))) {
    const row = R.parse(f, readFileSync(path.join(dir, f), 'utf8'));
    assert.ok(row, f);
    assert.equal(row.id + '.md', f);
    assert.equal(row.file, R.DIR + '/' + f);
  }
});

const rec = (id, status, program, body) => `---\nid: ${id}\ntitle: T ${id}\nstatus: ${status}\nprogram: ${program}\nopened: 2026-12-01\n---\n# T\n${body}`;

test('questions and the latest progress entry come from their sections', () => {
  const row = R.parse('a-111111.md', rec('a-111111', 'open', 'p', [
    '## Questions', '', '1. **One.** first', '   continued', '2. Two', '   - nested', '',
    '## Progress log', '', '- 2026-11-30: Older.', '- 2026-12-01: Next: see [the record](b-222222.md) and `code`.', '  more',
  ].join('\n')));
  assert.equal(row.questions, 2);
  assert.deepEqual(row.latest, { date: '2026-12-01', line: 'Next: see the record and code.' });
  assert.equal(R.parse('x.md', rec('x', 'open', '', '## Progress log\n')).questions, null);
});

test('order puts drafts first, then open, closed and dropped, each by program', () => {
  const rows = [
    R.parse('a.md', rec('a', 'dropped', 'p', '')), R.parse('b.md', rec('b', 'open', '', '')),
    R.parse('c.md', rec('c', 'closed', 'q', '')), R.parse('d.md', rec('d', 'open', 'p', '')),
    R.parse('e.md', rec('e', 'draft', 'p', '')),
  ];
  const g = R.order(rows);
  assert.deepEqual(g.map((x) => x.status), ['draft', 'open', 'closed', 'dropped']);
  assert.deepEqual(g[1].programs.map((p) => p.program), ['p', '']);
  assert.equal(R.siblingId('tracker/inquiries/b-222222.md'), 'b-222222');
  assert.equal(R.siblingId('docs/APP.md'), '');
});

test('a row is named by its name: key, else its id without the suffix', () => {
  assert.equal(R.parse('compaction-conventions-11foo9.md', rec('compaction-conventions-11foo9', 'open', '', '')).name, 'compaction conventions');
  const named = rec('a-111111', 'open', '', '').replace('status: open', 'status: open\nname: short handle');
  assert.equal(R.parse('a-111111.md', named).name, 'short handle');
});

test('callIds reads both link forms; a row with a waiting call sorts first in its program', () => {
  const body = 'See [⚖️ one](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/fb0a43c1-default-read.json)'
    + ' and [two](https://mehrlander.github.io/web-tools/pages/session.html#id=28cc5a0f&user-call=inquiry-taken).';
  assert.deepEqual(R.callIds(body), ['28cc5a0f-inquiry-taken', 'fb0a43c1-default-read']);
  const older = R.parse('o.md', rec('o', 'open', 'p', body).replace('opened: 2026-12-01', 'opened: 2026-11-01'));
  const newer = R.parse('n.md', rec('n', 'open', 'p', ''));
  assert.deepEqual(older.calls, ['28cc5a0f-inquiry-taken', 'fb0a43c1-default-read']);
  assert.deepEqual(R.order([older, newer])[0].programs[0].rows.map((r) => r.id), ['n', 'o']);
  older.waiting = ['fb0a43c1-default-read'];
  assert.deepEqual(R.order([older, newer])[0].programs[0].rows.map((r) => r.id), ['o', 'n']);
});
