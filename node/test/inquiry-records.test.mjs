// kits/inquiry-records.js, the Inquiries view's reading of inquiries/,
// against the records on disk and two made-up ones: every record parses to a
// row, the questions and the latest progress entry are read from their
// sections, a row's short name comes from name: or the id, its linked user
// calls are read from both link forms, and the list order runs seed, draft,
// open, closed, dropped, the latest action first inside each.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { privateDir, privateSkip } from '../private-root.mjs';

const window = {};
globalThis.window = window;
new Function(readFileSync(path.join(repoRoot, 'lib/kits/inquiry-records.js'), 'utf8'))();
const R = window.InquiryRecords;

// The store's records at inquiries/, or at tracker/inquiries/ until the move.
const at = privateDir(R.DIR) ? R.DIR : privateDir(R.OLD_DIR) ? R.OLD_DIR : '';
const dir = at && privateDir(at);

test('every record on disk parses to a row named by its file', { skip: !dir && privateSkip(R.DIR) }, () => {
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.md'))) {
    const row = R.parse(f, readFileSync(path.join(dir, f), 'utf8'), at);
    assert.ok(row, f);
    assert.equal(row.id + '.md', f);
    assert.equal(row.file, at + '/' + f);
  }
});

// A stand-in for window.GH: ls and get over a map of paths, a missing path
// failing as GitHub's 404 does.
const fakeGh = (files) => ({
  async ls(dir) {
    const names = Object.keys(files).filter((p) => p.startsWith(dir + '/')).map((p) => p.slice(dir.length + 1));
    if (!names.length) throw new Error('404 Not Found');
    return names.map((name) => ({ type: 'file', name }));
  },
  async get(p) { if (!(p in files)) throw new Error('404 Not Found'); return { text: files[p] }; },
});

test('list and get read inquiries/, and fall back to tracker/inquiries/ only where it is missing', async () => {
  const both = fakeGh({ 'inquiries/a-111111.md': 'new', 'tracker/inquiries/a-111111.md': 'old', 'tracker/inquiries/b-222222.md': 'old b' });
  assert.equal((await R.list(both)).dir, 'inquiries');
  assert.deepEqual(await R.get(both, 'a-111111'), { path: 'inquiries/a-111111.md', text: 'new' });
  assert.deepEqual(await R.get(both, 'b-222222'), { path: 'tracker/inquiries/b-222222.md', text: 'old b' });
  const old = fakeGh({ 'tracker/inquiries/a-111111.md': 'old' });
  const listed = await R.list(old);
  assert.equal(listed.dir, 'tracker/inquiries');
  assert.deepEqual(listed.entries.map((e) => e.name), ['a-111111.md']);
  const refused = (read) => async (p) => { if (p.startsWith('inquiries')) throw new Error('rate limited'); return read(p); };
  const broken = { ls: refused(old.ls), get: refused(old.get) };
  await assert.rejects(R.list(broken), /rate limited/);
  await assert.rejects(R.get(broken, 'a-111111'), /rate limited/);
  assert.equal(R.parse('a-111111.md', '---\nid: a-111111\n---\n', R.OLD_DIR).file, 'tracker/inquiries/a-111111.md');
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

test('order puts seeds first, then draft, open, closed and dropped', () => {
  const rows = [
    R.parse('a.md', rec('a', 'dropped', 'p', '')), R.parse('b.md', rec('b', 'open', '', '')),
    R.parse('c.md', rec('c', 'closed', 'q', '')), R.parse('d.md', rec('d', 'open', 'p', '')),
    R.parse('e.md', rec('e', 'draft', 'p', '')), R.parse('f.md', rec('f', 'seed', '', '')),
  ];
  const g = R.order(rows);
  assert.deepEqual(g.map((x) => x.status), ['seed', 'draft', 'open', 'closed', 'dropped']);
  assert.deepEqual(g[2].rows.map((r) => r.id).sort(), ['b', 'd']);
  assert.equal(R.siblingId('inquiries/b-222222.md'), 'b-222222');
  assert.equal(R.siblingId('tracker/inquiries/b-222222.md'), 'b-222222');
  assert.equal(R.siblingId('inquiries/materials/b-222222.md'), '');
  assert.equal(R.siblingId('docs/APP.md'), '');
});

test('a row is named by its name: key, else its id without the suffix', () => {
  assert.equal(R.parse('compaction-conventions-11foo9.md', rec('compaction-conventions-11foo9', 'open', '', '')).name, 'compaction conventions');
  const named = rec('a-111111', 'open', '', '').replace('status: open', 'status: open\nname: short handle');
  assert.equal(R.parse('a-111111.md', named).name, 'short handle');
});

test('callIds reads both link forms; inside a status the latest action sorts first', () => {
  const body = 'See [⚖️ one](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/fb0a43c1-default-read.json)'
    + ' and [two](https://mehrlander.github.io/web-tools/pages/session.html#id=28cc5a0f&user-call=inquiry-taken).';
  assert.deepEqual(R.callIds(body), ['28cc5a0f-inquiry-taken', 'fb0a43c1-default-read']);
  const older = R.parse('o.md', rec('o', 'open', 'p', body).replace('opened: 2026-12-01', 'opened: 2026-11-01'));
  const newer = R.parse('n.md', rec('n', 'open', 'q', ''));
  assert.deepEqual(older.calls, ['28cc5a0f-inquiry-taken', 'fb0a43c1-default-read']);
  assert.deepEqual(R.order([older, newer])[0].rows.map((r) => r.id), ['n', 'o'], 'no log: the opening date stands in');
  older.latest = { date: '2026-12-02', line: 'Next: x.' };
  assert.deepEqual(R.order([older, newer])[0].rows.map((r) => r.id), ['o', 'n'], 'a later log entry moves a record up');
});

test('a record\'s subject: names one view or page, read for its label', () => {
  const row = R.parse('s-333333.md', '---\nid: s-333333\ntitle: S\nstatus: open\nsubject: page:pages/turn.html\n---\n# S\n');
  assert.equal(row.subject, 'page:pages/turn.html');
  assert.deepEqual(R.subject(row.subject), { kind: 'page', target: 'pages/turn.html', label: 'turn' });
  assert.deepEqual(R.subject('view:calls'), { kind: 'view', target: 'calls', label: 'calls' });
  assert.equal(R.subject('calls'), null);
  assert.equal(R.subject(''), null);
  assert.equal(R.parse('t.md', rec('t', 'open', '', '')).subject, '');
});

test('byAction sorts by latest action as order() does inside a status', () => {
  const a = R.parse('a.md', rec('a', 'closed', '', '## Progress log\n\n- 2026-12-03: late.'));
  const b = R.parse('b.md', rec('b', 'open', '', '## Progress log\n\n- 2026-12-02: early.'));
  assert.deepEqual(R.byAction([b, a]).map((r) => r.id), ['a', 'b']);
  assert.ok(R.statusRank('draft') < R.statusRank('dropped') && R.statusRank('x') === R.STATUS.length);
});

test('workthreads() reads sessions/workthreads/current.json as Threads rows, newest first', () => {
  const doc = { format: 1, workthreads: [
    { id: 'wt-a', title: 'Old', state: 'stale', last_activity: '2026-12-01T00:00:00Z', next: 'x', waits_on: 'none',
      inquiries: [], prs: [{ ref: 'mehrlander/web-tools#9', url: 'https://github.com/mehrlander/web-tools/pull/9', merged: true },
                           { ref: 'mehrlander/web-tools#12', url: 'https://github.com/mehrlander/web-tools/pull/12', merged: false }], milestones: [] },
    { id: 'wt-b', title: 'New', state: 'waiting', last_activity: '2026-12-16T10:00:00Z', next: 'Owner merges.', waits_on: 'owner',
      waiting: 'a merge', inquiries: ['workthreads-15tb14'], prs: [], milestones: [{ title: 'm', events: ['e'] }] },
    { id: 'wt-c' },
    { id: 'wt-d', title: 'Sessions only', last_activity: '2026-11-01T00:00:00Z', sessions: ['bbbb2222', 'aaaa1111'] },
  ] };
  const rows = R.workthreads(doc);
  assert.deepEqual(rows.map((r) => r.id), ['wt-b', 'wt-a', 'wt-d'], 'a row without a title is left out');
  assert.equal(rows[2].href, 'pages/session.html#id=bbbb2222', 'no record or pull request: the latest session');
  assert.deepEqual(rows[2].sessions, ['bbbb2222', 'aaaa1111']);
  assert.deepEqual(rows[0].sessions, [], 'no sessions field reads as none');
  assert.equal(rows[0].href, 'pages/inquiry.html#id=workthreads-15tb14');
  assert.equal(rows[0].milestones, 1);
  assert.equal(rows[0].waitsOn, 'owner');
  assert.equal(rows[1].waitsOn, '', 'none reads as no one');
  assert.deepEqual(rows[1].prs.map((p) => p.n), ['12', '9'], 'newest pull request first');
  assert.equal(rows[1].href, 'https://github.com/mehrlander/web-tools/pull/12');
  assert.deepEqual(R.workthreads(null), []);
  assert.equal(R.WORKTHREADS, 'sessions/workthreads/current.json');
});

test('a title quoted for YAML reads without its quotes, and a quoted word inside one stays', () => {
  const title = (v) => R.parse('a.md', `---\nid: a\ntitle: ${v}\n---\n`).title;
  assert.equal(title('"Tabs: New, Threads and Matters"'), 'Tabs: New, Threads and Matters');
  assert.equal(title("'The panel''s header: a footer'"), "The panel's header: a footer");
  assert.equal(title('A "New" badge on app material'), 'A "New" badge on app material');
  assert.equal(title('"New" and "Old"'), '"New" and "Old"');
});
