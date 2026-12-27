// A page's living history: the files in pages/logs/ and the FAB sidebar's section
// that shows them (kits/fab-guide.js).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { makeWindow, startAlpine, mount, until } from './bootstrap.mjs';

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

test('each history names a page that exists, is complete, and links full enough commits', async () => {
  const { data } = await launcher();
  assert.deepEqual([...data.PAGE_LOGS].sort(), names, 'PAGE_LOGS lists the files of pages/logs/');
  for (const n of names) {
    const d = read(n);
    assert.equal(d.schema, 'page-log/1');
    assert.equal(d.page, `pages/${n}.html`);
    assert.ok(existsSync(path.join(repoRoot, d.page)));
    assert.ok(d.now && d.story.length && d.story.every(c => c.title && c.when && c.text.length), n);
    for (const t of d.story.flatMap(c => c.text)) {
      for (const [, to] of t.matchAll(/\]\(([^)]*)\)/g)) assert.match(to, /^@[0-9a-f]{12}$/, `${n}: ${to}`);
    }
  }
});

test('the history is read at main while an older commit is on screen, and that commit is marked', async () => {
  const { data: d } = await launcher(), asked = [];
  window.GH = class { constructor(o) { this.o = o; } static why = e => e.message;
    async get(p) { asked.push(this.o.ref + ':' + p); return { text: JSON.stringify(read('inspection')) }; } };
  const sha = /@([0-9a-f]{12})/.exec(JSON.stringify(read('inspection')))[1];
  d.viaToss = true; d.ref = sha; d.subjectBranch = 'main'; d.defaultBranch = 'main';
  await d.loadPageLog(true);
  assert.deepEqual(asked, ['main:pages/logs/inspection.json']);
  assert.equal(d.atVersion(sha), true);
  const links = d.pageLog.story.flatMap(c => c.text.flat()).filter(w => w.sha);
  assert.equal(links.filter(w => d.atVersion(w.sha)).length, 1);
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

test('a history that cannot be read says so and gives the merged changes back', async () => {
  const { data: d } = await launcher();
  window.GH = class { static why = e => e.message; async get() { throw new Error('offline'); } };
  let changes = 0; d.loadPageChanges = () => { changes++; };
  await d.loadPageLog(true);
  assert.match(d.logNote, /offline/);
  assert.equal(d.logged, false);
  assert.equal(changes, 1);
});
