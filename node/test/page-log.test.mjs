// A page's versions: the files in pages/logs/ and the FAB sidebar's section
// that shows them (kits/fab-guide.js).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { makeWindow, startAlpine, mount, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const dir = path.join(repoRoot, 'pages/logs');
const names = readdirSync(dir).map(f => f.replace(/\.json$/, '')).sort();
const read = n => JSON.parse(readFileSync(path.join(dir, n + '.json'), 'utf8'));

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
await startAlpine(window, ['lib/kits/guide-render.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js']);
const mounted = [], { GH } = window;
afterEach(() => { while (mounted.length) mounted.pop()(); window.GH = GH; delete window.__tossNavigate; });
async function launcher() {
  const m = await mount(window, '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/inspection.html"></div>');
  mounted.push(m.done);
  return m;
}

test('each list names a page that exists, is complete, and gives each line its day, kind, words and commit', async () => {
  const { data } = await launcher();
  assert.deepEqual([...data.PAGE_LOGS].sort(), names, 'PAGE_LOGS lists the files of pages/logs/');
  for (const n of names) {
    const d = read(n);
    assert.equal(d.schema, 'page-log/1');
    assert.equal(d.page, `pages/${n}.html`);
    assert.ok(existsSync(path.join(repoRoot, d.page)));
    for (const k of ['job', 'lately']) assert.ok(d[k] && d[k].length <= 90 && !d[k].includes('\n'), `${n}: ${k} is a line or two on a phone, 90 characters`);
    assert.ok(d.versions.length, n);
    for (const v of d.versions) {
      assert.match(v.on, /^\d{4}-\d\d-\d\d$/);
      assert.ok(data.LOG_KINDS.includes(v.kind), `${n}: ${v.kind}`);
      assert.ok(v.what.length <= 30 && !/[.;]$/.test(v.what), `${n}: a line fits a phone, 30 characters with no full stop: ${v.what}`);
      assert.match(v.at, /^[0-9a-f]{12}$/);
    }
    assert.equal(new Set(d.versions.map(v => v.what)).size, d.versions.length, n + ': the words tell the lines apart without the kind');
    const days = d.versions.map(v => v.on);
    assert.deepEqual(days, [...days].sort().reverse(), n + ' is newest first');
  }
});

test('the list is read at main while an older commit is on screen, and that commit is marked', async () => {
  const { data: d } = await launcher(), gh = fakeGH({ files: { 'pages/logs/inspection.json': read('inspection') } });
  window.GH = gh.GH;
  const sha = read('inspection').versions[0].at;
  d.viaToss = true; d.ref = sha; d.subjectBranch = 'main'; d.defaultBranch = 'main';
  await d.loadPageLog(true);
  assert.deepEqual(gh.reads, ['mehrlander/web-tools@main:pages/logs/inspection.json']);
  assert.equal(d.atVersion(sha), true);
  assert.deepEqual([...d.pageLog.versions.filter(v => d.atVersion(v.at)).map(v => v.at)], [sha]);
});

test('a version opens on the same content, in place inside the renderer', async () => {
  const { data: d } = await launcher(), went = [];
  d._pageAsk = () => 'src=mehrlander/web-tools:pages/demos/inspection-bakeoff.json';
  d._go = u => went.push(u);
  d.openVersion('0689db597833');
  assert.equal(went[0], d.SITE + 'pages/toss-render.html#gh=mehrlander/web-tools@main@0689db597833:pages/inspection.html%3Fsrc%3Dmehrlander/web-tools:pages/demos/inspection-bakeoff.json');
  d.viaToss = true; window.__tossNavigate = a => went.push(a);
  d.openVersion('0689db597833');
  assert.equal(went[1], 'mehrlander/web-tools@main@0689db597833:pages/inspection.html?src=mehrlander/web-tools:pages/demos/inspection-bakeoff.json');
});

test('a list that cannot be read says so and gives the merged changes back', async () => {
  const { data: d } = await launcher();
  window.GH = fakeGH({ files: { 'pages/logs/inspection.json': 500 } }).GH;
  let changes = 0; d.loadPageChanges = () => { changes++; };
  await d.loadPageLog(true);
  assert.match(d.logNote, /^The page's changes could not be read: ./);
  assert.equal(d.logged, false);
  assert.equal(changes, 1);
});

test('a sidebar carried over from the last page reads its Render tab, as a tap on the button does', async () => {
  const { data: d } = await launcher();
  let guide = 0; d.detect = () => {}; d.loadVersion = () => {}; d.loadGuide = () => { guide++; };
  d.open = false;
  window.sessionStorage.setItem(d._DRAWER_KEY, JSON.stringify({ tab: 'render', t: Date.now() }));
  d._restoreDrawer();
  await until(() => guide);
  assert.equal(d.open, true);
  assert.equal(guide, 1);
});

test('the sidebar says what the page is for under its name, on every tab, and the Render tab says nothing of the saved file on screen', async () => {
  const { data: d } = await launcher();
  window.GH = fakeGH({ files: { 'pages/logs/inspection.json': read('inspection') } }).GH;
  d.detect = () => {}; d.open = true;
  await d.loadPageLog(true);
  await d.openData();
  d.fillingNow = { title: 'Nine passages', name: 'nine.json', added: '2026-12-27' };
  const { document } = window;
  const drawn = q => { const e = document.querySelector(q); return e && e.textContent.trim(); };
  await until(() => drawn('[data-page-log-job]') && drawn('[data-fab-filling-now]'));
  assert.equal(drawn('[data-page-log-job]'), read('inspection').job);
  assert.equal(document.querySelector('[data-fab-pane] [data-page-log-job]'), null, 'it is in no tab');
  assert.match(drawn('[data-fab-pane="data"] [data-fab-filling-now]'), /Nine passages/);
  assert.doesNotMatch(drawn('[data-fab-pane="render"]'), /Nine passages|Showing|Other examples|Branch view/);
});
