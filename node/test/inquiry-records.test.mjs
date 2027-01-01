// kits/inquiry-records.js, the Inquiries view's reading of inquiries/,
// against the records on disk and two made-up ones: every record parses to a
// row, the questions and the latest progress entry are read from their
// sections, a row's short name comes from name: or the id, its linked user
// calls are read from both link forms, and the list order runs seed, open,
// closed, dropped, the latest action first inside each.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { privateDir, privateSkip } from '../private-root.mjs';

const window = {};
globalThis.window = window;
for (const kit of ['repo-address', 'inquiry-records']) new Function(readFileSync(path.join(repoRoot, `lib/kits/${kit}.js`), 'utf8'))();
const R = window.InquiryRecords;

const dir = privateDir(R.DIR);

test('every record on disk parses to a row named by its file', { skip: !dir && privateSkip(R.DIR) }, () => {
  for (const f of readdirSync(dir).filter((n) => /\.(?:md|json)$/.test(n))) {
    const row = R.parse(f, readFileSync(path.join(dir, f), 'utf8'));
    assert.ok(row, f);
    assert.equal(row.id, f.replace(/\.\w+$/, ''));
    assert.equal(row.file, R.DIR + '/' + f);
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

test('list and get read inquiries/, and a failure is the caller\'s, a missing record included', async () => {
  const gh = fakeGh({ 'inquiries/a-111111.md': 'new', 'tracker/inquiries/b-222222.md': 'old b' });
  assert.deepEqual((await R.list(gh)).entries.map((e) => e.name), ['a-111111.md']);
  assert.deepEqual(await R.get(gh, 'a-111111'), { path: 'inquiries/a-111111.md', text: 'new' });
  await assert.rejects(R.get(gh, 'b-222222'), /404/);
  // The data where a record has both forms, by its id or by either path.
  const both = fakeGh({ 'inquiries/a-111111.md': 'old', 'inquiries/a-111111.json': '{}', 'tracker/inquiries/b-222222.md': 'old b' });
  for (const at of ['a-111111', 'inquiries/a-111111.md', 'inquiries/a-111111.json'])
    assert.deepEqual(await R.get(both, at), { path: 'inquiries/a-111111.json', text: '{}' }, at);
  assert.equal((await R.get(both, 'tracker/inquiries/b-222222.md')).text, 'old b');
  const refused = async () => { throw new Error('rate limited'); };
  await assert.rejects(R.list({ ls: refused }), /rate limited/);
  await assert.rejects(R.get({ get: refused }, 'a-111111'), /rate limited/);
});

test('a one-digit hour is read as two, so times sort as text', () => {
  const log = '- 2026-12-01 9:15Z: Early.\n- 2026-12-01 10:00Z: Late.';
  const r = R.read(rec('t-111111', 'open', 'p', '## Positions\n\n- **Lead, 2026-12-01 9:15Z.** Yes.\n\n## Decisions\n\n- 2026-12-01 at 9:15Z: Yes.\n\n## Progress log\n\n' + log));
  assert.deepEqual([r.positions[0].time, r.decisions[0].time, ...r.log.map((e) => e.time)], ['09:15', '09:15', '09:15', '10:00']);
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

test('siblingId names a record of inquiries/ and nothing else', () => {
  assert.equal(R.siblingId('inquiries/b-222222.md'), 'b-222222');
  assert.equal(R.siblingId('tracker/inquiries/b-222222.md'), 'b-222222');
  assert.equal(R.siblingId('inquiries/b-222222.json'), 'b-222222');
  assert.equal(R.siblingId('inquiries/materials/b-222222.md'), '');
  assert.equal(R.siblingId('docs/APP.md'), '');
});

test('a row is named by its name: key, else its id without the suffix', () => {
  assert.equal(R.parse('compaction-conventions-11foo9.md', rec('compaction-conventions-11foo9', 'open', '', '')).name, 'compaction conventions');
  const named = rec('a-111111', 'open', '', '').replace('status: open', 'status: open\nname: short handle');
  assert.equal(R.parse('a-111111.md', named).name, 'short handle');
});

test('callIds reads both link forms; the latest action sorts first', () => {
  const body = 'See [⚖️ one](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/fb0a43c1-default-read.json)'
    + ' and [two](https://mehrlander.github.io/web-tools/pages/session.html#id=28cc5a0f&user-call=inquiry-taken).';
  assert.deepEqual(R.callIds(body), ['28cc5a0f-inquiry-taken', 'fb0a43c1-default-read']);
  const older = R.parse('o.md', rec('o', 'open', 'p', body).replace('opened: 2026-12-01', 'opened: 2026-11-01'));
  const newer = R.parse('n.md', rec('n', 'open', 'q', ''));
  assert.deepEqual(older.calls, ['28cc5a0f-inquiry-taken', 'fb0a43c1-default-read']);
  assert.deepEqual(R.byAction([older, newer]).map((r) => r.id), ['n', 'o'], 'no log: the opening date stands in');
  older.latest = { date: '2026-12-02', line: 'Next: x.' };
  assert.deepEqual(R.byAction([older, newer]).map((r) => r.id), ['o', 'n'], 'a later log entry moves a record up');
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

test('byAction sorts by latest action', () => {
  const a = R.parse('a.md', rec('a', 'closed', '', '## Progress log\n\n- 2026-12-03: late.'));
  const b = R.parse('b.md', rec('b', 'open', '', '## Progress log\n\n- 2026-12-02: early.'));
  assert.deepEqual(R.byAction([b, a]).map((r) => r.id), ['a', 'b']);
  assert.ok(R.statusRank('seed') < R.statusRank('open') && R.statusRank('open') < R.statusRank('dropped') && R.statusRank('x') === R.STATUS.length);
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
  const rows = R.workthreads(doc, Date.parse('2026-12-16T12:00:00Z'));
  assert.deepEqual(rows.map((r) => r.finished), [false, true, true], 'idle for 14 days is finished');
  const landed = (at) => R.workthreads({ workthreads: [{ id: 'l', title: 'L', state: 'landed', last_activity: at }] }, Date.parse('2026-12-16T12:00:00Z'))[0].finished;
  assert.deepEqual([landed('2026-12-14T00:00:00Z'), landed('2026-12-13T12:00:00Z')], [false, true], 'landed is finished after 3 days');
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

test('a record\'s research links gather by the write-up each belongs to', () => {
  const P = 'mehrlander/web-tools-private', text = [
    '[a](../research/2026-12-01-a/README.md) and [its trial](../research/2026-12-01-a/trial/README.md#runs), again [a](../research/2026-12-01-a/README.md)',
    '[b](https://github.com/mehrlander/web-tools/blob/main/research/b/README.md), [page](https://mehrlander.github.io/web-tools/pages/probe.html#src=' + P + '@main:research/note.md)',
    '[folder](../research/2026-12-01-a/), [case](../research/cases/one.md), [undeclared](../research/new/data.csv)',
    '[not research](../docs/research/x.md), plain research/z.md'].join('\n');
  const refs = R.researchRefs(text);
  assert.deepEqual(refs.map((r) => r.repo.split('/')[1] + ':' + r.path), ['web-tools-private:research/2026-12-01-a/README.md', 'web-tools-private:research/2026-12-01-a/trial/README.md',
    'web-tools-private:research/2026-12-01-a', 'web-tools-private:research/cases/one.md', 'web-tools-private:research/new/data.csv', 'web-tools:research/b/README.md', 'web-tools-private:research/note.md']);
  const declared = { [P]: [{ path: 'research/2026-12-01-a/README.md', label: 'A' }, { path: 'research/cases/one.md', label: 'One' }] };
  assert.deepEqual(R.studies(refs, declared).map((s) => [s.path, s.decl?.label || '', s.files]), [
    ['research/2026-12-01-a/README.md', 'A', ['research/2026-12-01-a/trial/README.md']],
    ['research/cases/one.md', 'One', []],
    ['research/new/README.md', '', ['research/new/data.csv']],
    ['research/b/README.md', '', []],
    ['research/note.md', '', []],
  ]);
});

test('"Pick up here" is a Next, and what it opens is kept as the lead of a Next that follows', () => {
  const rec = R.read('---\nid: x-aaaaaa\n---\n# X\n\n## Progress log\n\n'
    + '- 2026-12-26 03:40Z (Pepys standing session): wrote it. Pick up here: the owner says what to keep. Next: the owner answers those two points.\n'
    + '- 2026-12-27 00:35Z (Pepys standing session): did more. Pick up here, each on a yes: (1) complete the account.\n');
  assert.equal(rec.log[0].lead, 'the owner says what to keep.');
  assert.equal(rec.log[0].next, 'the owner answers those two points.');
  assert.equal(rec.next.next, '(1) complete the account.');
  assert.equal(rec.log[1].by, 'Pepys');
});
