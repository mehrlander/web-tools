// The list of saved files each form page opens (python/form-fillings.py), and
// the FAB sidebar's Other examples section that reads it (kits/fab-guide.js).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { makeWindow, startAlpine, mount, tick, until } from './bootstrap.mjs';

function build(files, { last, untracked = {}, gone = [] } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'form-fillings-'));
  try {
    const home = path.join(dir, 'home'), out = path.join(dir, 'out.json'), none = path.join(dir, 'none');
    const put = (set) => { for (const [name, v] of Object.entries(set)) {
      mkdirSync(path.dirname(path.join(home, name)), { recursive: true });
      writeFileSync(path.join(home, name), typeof v === 'string' ? v : JSON.stringify(v));
    } };
    const git = (...a) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...a], { cwd: home });
    put(files); git('init', '-q'); git('add', '-A'); put(untracked);
    for (const f of gone) rmSync(path.join(home, f));
    if (last) writeFileSync(out, JSON.stringify({ pages: last }));
    execFileSync('python3', [path.join(repoRoot, 'python/form-fillings.py'), '--today', '2026-01-09', '--out', out, '--repo', 'home=' + home,
      ...['web-tools', 'web-tools-private', 'budget-drs'].flatMap(r => ['--repo', r + '=' + none])], { stdio: 'pipe' });
    return JSON.parse(readFileSync(out, 'utf8')).pages;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('a tracked file is listed under the page its format opens, whichever key holds the id', () => {
  const pages = build({
    'a.json': { schema: 'inspection/1', title: 'By schema', created: '2026-01-02' },
    '2026-01-03-b.json': { kind: 'inspection/1', title: 'By kind' },
    'c.json': { schema: 'flow/1' },
    'approve.json': { manifest: { profile: { name: 'approval', version: 1 }, title: 'A proposal' } },
    'board.json': { ideas: [], selection: {} },
    'propositions/40.json': { schema: 'proposition/1', title: 'Forty' },
    'plain.json': { title: 'No format' }, 'list.json': [1], 'broken.json': '{',
    'node/test/fixture.json': { schema: 'inspection/1' },
  }, { untracked: { 'loose.json': { schema: 'inspection/1' } } });
  assert.deepEqual(pages['pages/inspection.html'].map(e => [e.title, e.added, e.open]), [
    ['By kind', '2026-01-03', 'pages/inspection.html?src=mehrlander/home:2026-01-03-b.json'],
    ['By schema', '2026-01-02', 'pages/inspection.html?src=mehrlander/home:a.json'],
  ]);
  assert.deepEqual([pages['pages/flow.html'][0].title, pages['pages/flow.html'][0].added], ['c', '2026-01-09'], 'the file name and today, where it gives neither');
  assert.equal(pages['pages/approve.html'][0].title, 'A proposal');
  assert.equal(pages['pages/idea-board.html'].length, 1);
  assert.equal(pages['pages/matter.html'][0].open, 'pages/matter.html#id=40');
  assert.equal(Object.values(pages).flat().length, 6);
});

test('the last index keeps a date, and the rows of what this run cannot read', () => {
  const row = (repo, p, added) => ({ repo: 'mehrlander/' + repo, path: p, format: 'inspection/1', title: 'Old', added, open: 'x' });
  const pages = build({ 'a.json': { schema: 'inspection/1', title: 'New title' }, 'sparse.json': { schema: 'inspection/1' } }, {
    gone: ['sparse.json'],
    last: { 'pages/inspection.html': [row('home', 'a.json', '2025-05-05'), row('home', 'sparse.json', '2025-04-04'), row('home', 'deleted.json', '2025-03-03'), row('budget-drs', 'd.json', '2025-02-02')] },
  });
  assert.deepEqual(pages['pages/inspection.html'].map(e => [e.path, e.title, e.added]), [
    ['a.json', 'New title', '2025-05-05'], ['sparse.json', 'Old', '2025-04-04'], ['d.json', 'Old', '2025-02-02']]);
});

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
await startAlpine(window, ['lib/kits/guide-render.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js']);
const mounted = [];
window.GH = Object.assign(class { constructor(o) { this.repo = o.repo; } }, { why: (e) => e.message });
afterEach(() => { while (mounted.length) mounted.pop()(); });
const REG = 'mehrlander/web-tools-private';
const filling = (n) => ({ repo: REG, path: `p/${n}.json`, title: 'Filling ' + n, added: '2026-01-0' + n, open: `pages/inspection.html?src=${REG}:p/${n}.json` });

async function sidebar({ read, search = '', at = 'pages/inspection.html', token = 'tkn' }) {
  const asked = [];
  window.StateFiles = { read: async (gh, p) => { asked.push(gh.repo + ':' + p); return read(); } };
  const { el, data, done } = await mount(window, `<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="${at}"></div>`);
  mounted.push(done);
  data._savedToken = () => token; data.hasToken = !!token;
  await until(() => !!data.loadFillings);
  data._subjectWin = () => ({ location: { search, hash: '' } });
  data._fillingsFor = '';
  await data.loadFillings(); await tick(3);
  return { el, data, asked };
}

test('a form page lists its other fillings, five at first, without the one on screen', async () => {
  const doc = { pages: { 'pages/inspection.html': [7, 6, 5, 4, 3, 2, 1].map(filling), 'pages/flow.html': [filling(9)] } };
  const { data, asked } = await sidebar({ read: () => ({ doc }), search: '?src=' + encodeURIComponent(`${REG}:p/6.json`) });
  assert.deepEqual(asked, [REG + ':state/form-fillings.json']);
  assert.equal(data.fillings.map(f => f.name).join(), '7.json,5.json,4.json,3.json,2.json,1.json');
  assert.equal(data.fillingsShown.length, 5);
  data.fillingsAll = true;
  assert.equal(data.fillingsShown.length, 6);
  assert.equal(data.fillings[0].href, `https://mehrlander.github.io/web-tools/pages/inspection.html?src=${REG}:p/7.json`);
});

test('no section without a token, off a form page, or before the index exists; a failed read is said', async () => {
  const none = await sidebar({ read: () => { throw new Error('asked'); }, token: '' });
  assert.deepEqual([none.asked.length, none.data.fillingsNote], [0, '']);
  const app = await sidebar({ read: () => { throw new Error('asked'); }, at: 'app/index.html' });
  assert.equal(app.asked.length, 0);
  const early = await sidebar({ read: () => { throw Object.assign(new Error('Not Found'), { status: 404 }); } });
  assert.deepEqual([early.data.fillings.length, early.data.fillingsNote], [0, '']);
  const failed = await sidebar({ read: () => { throw Object.assign(new Error('x'), { status: 500, why: 'GitHub did not answer' }); } });
  assert.match(failed.data.fillingsNote, /could not be read: GitHub did not answer/);
});
