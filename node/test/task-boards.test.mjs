// kits/task-boards.js, the Tasks pane's reading of the estate's trackers:
// the trackers a manifest declares (root key, projects, addresses, switched
// off), a board.csv row read into a task row, the filters and the age bands,
// and the group order; and, where the registry is checked out beside this
// repository, the hub's board.csv read whole.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { privateDir, privateSkip } from '../private-root.mjs';

const window = {};
globalThis.window = window;
new Function(readFileSync(path.join(repoRoot, 'lib/kits/csv.js'), 'utf8'))();
new Function(readFileSync(path.join(repoRoot, 'lib/kits/repo-address.js'), 'utf8'))();
new Function(readFileSync(path.join(repoRoot, 'lib/kits/task-boards.js'), 'utf8'))();
const B = window.TaskBoards;
const NOW = Date.parse('2026-12-04T12:00:00Z');

test('the trackers a manifest declares, each board listed once', () => {
  const t = B.targets([
    { repo: 'o/hub', ref: 'main', config: { tracker: 'o/reg:tracker/board.md',
      projects: ['apps/a', { path: 'apps/b', tracker: false }, { path: 'apps/c', label: 'Cee', tracker: 'apps/c/work' }] } },
    { repo: 'o/reg', ref: 'main', config: { tracker: 'tracker/board.md' } },
  ]);
  assert.deepEqual(t.map((x) => [x.repo, x.path, x.csv, x.label]), [
    ['o/reg', 'tracker/board.md', 'tracker/board.csv', 'hub'],
    ['o/hub', 'apps/a/tracker/board.md', 'apps/a/tracker/board.csv', 'hub / a'],
    ['o/hub', 'apps/c/work/board.md', 'apps/c/work/board.csv', 'hub / Cee'],
  ]);
});

const CSV = 'id,title,status,project,size,awaiting,href,lastActivity,logEntries\n'
  + 'a-1,Alpha,in-progress,content,M,user-call 1234abcd-some-call,tasks/a-1.md,2026-12-02,3\n'
  + 'b-2,Beta,backlog,,,,tasks/b-2.md,,0\n'
  + 'c-3,Gamma,done,content,S,,tasks/c-3.md,2026-10-01,5\n'
  + 'd-4,Delta,blocked,sessions,L,owner,tasks/d-4.md,2026-11-20,1\n';
const T = { repo: 'o/reg', ref: 'main', path: 'tracker/board.md', owner: 'hub', label: 'hub' };
const rows = B.rows(window.Csv.rows(CSV), T);

test('a board row becomes a task row with its file and its call', () => {
  assert.equal(rows.length, 4);
  assert.deepEqual({ path: rows[0].path, call: rows[0].call, logEntries: rows[0].logEntries, tracker: rows[0].tracker },
    { path: 'tracker/tasks/a-1.md', call: '1234abcd-some-call', logEntries: 3, tracker: 'hub' });
  assert.equal(rows[3].call, '');
});

test('the age bands and the filters', () => {
  assert.deepEqual(rows.map((r) => B.ageBand(r, NOW)), ['week', 'never', 'quiet', 'month']);
  const ids = (f) => rows.filter((r) => B.match(r, f, NOW)).map((r) => r.id);
  assert.deepEqual(ids({ status: 'open' }), ['a-1', 'b-2', 'd-4']);
  assert.deepEqual(ids({ status: 'done' }), ['c-3']);
  assert.deepEqual(ids({ project: 'content' }), ['a-1', 'c-3']);
  assert.deepEqual(ids({ project: '-' }), ['b-2']);
  assert.deepEqual(ids({ size: '-' }), ['b-2']);
  assert.deepEqual(ids({ awaiting: 'yes', status: 'open' }), ['a-1', 'd-4']);
  assert.deepEqual(ids({ age: 'never' }), ['b-2']);
  assert.deepEqual(ids({ repo: 'elsewhere' }), []);
});

test('groups run in board order, newest activity first', () => {
  const extra = B.rows(window.Csv.rows('id,title,status,lastActivity\ne-5,Eps,in-progress,2026-12-03\n'), T);
  const g = B.groups([...rows, ...extra]);
  assert.deepEqual(g.map((x) => x.status), ['in-progress', 'blocked', 'backlog', 'done']);
  assert.deepEqual(g[0].rows.map((r) => r.id), ['e-5', 'a-1']);
});

const dir = privateDir('tracker');
test("the registry's board.csv reads whole", { skip: !dir && privateSkip('tracker') }, () => {
  const text = readFileSync(path.join(dir, 'board.csv'), 'utf8');
  const all = B.rows(window.Csv.rows(text), T);
  assert.ok(all.length > 0);
  for (const r of all) assert.ok(B.ORDER.some(([s]) => s === r.status), r.id + ' has status ' + r.status);
});

test('an inquiry links a task by naming its id, and only its whole id', () => {
  const links = B.inquiryLinks(['a-1', 'b-2', 'split-x-abc123'], [
    { id: 'q-one', name: 'one', status: 'open', text: '## Landing\n- Task a-1: open.\n- See split-x-abc1234 too.' },
    { id: 'q-two', name: 'two', status: 'closed', text: '[task](tracker/tasks/a-1.md) and xb-2' },
  ]);
  assert.deepEqual(links, { 'a-1': [
    { id: 'q-one', name: 'one', status: 'open' }, { id: 'q-two', name: 'two', status: 'closed' }] });
});
