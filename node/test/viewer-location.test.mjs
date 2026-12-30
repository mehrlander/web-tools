// alpineComponents/viewer.js: the `location` host option.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, until } from './bootstrap.mjs';

const { window } = makeWindow({
  html: `<!doctype html><html><body>
    <div id="asks" x-data="viewer({ location: true, bindStore: false })"></div>
    <div id="bare" x-data="viewer({ bindStore: false })"></div>
  </body></html>`,
});

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" d="M2 2H22V22H2Z"/></svg>';
const files = new Map([
  ['mehrlander/budget-drs:.web-tools.json', JSON.stringify({ mark: 'mark.svg' })],
  ['mehrlander/budget-drs:mark.svg', SVG],
]);
window.GH = class {
  constructor({ repo }) { this.repo = repo; }
  async get(path) {
    const key = this.repo + ':' + path;
    if (!files.has(key)) throw new Error('404');
    return { text: await files.get(key) };
  }
  async textAt(path) { return (await this.get(path)).text; }
};
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/alpineComponents/viewer.js']);
const lookups = [], realOf = window.RepoMark.of;
window.RepoMark.of = (repo) => { lookups.push(repo); return realOf(repo); };
const show = (id, file, origin) => Object.assign(Alpine.$data(window.document.getElementById(id)), { file, content: '# T\n', mode: 'raw', origin });
const row = (id = 'asks') => window.document.querySelector('#' + id + ' [data-viewer-location]');
const address = () => row().querySelector('[data-viewer-address]');
const mark = (id = 'asks') => row(id).querySelector('[data-viewer-repo-mark]');

test('the line draws the repository mark and folder while metadata retains the branch and commit', async () => {
  const d = show('asks', 'app/reversions/README.md', { repo: 'mehrlander/budget-drs', ref: 'd9706d517712', branch: 'codex/fund-reversions' });
  await until(() => mark().querySelector('[style*="--mark"]'), 'the loaded repository SVG');
  assert.equal(mark().getAttribute('role'), 'img');
  assert.equal(mark().getAttribute('aria-label'), 'mehrlander/budget-drs');
  assert.equal(mark().getAttribute('data-title-tip'), 'mehrlander/budget-drs');
  assert.equal(address().lastElementChild.textContent, 'app/reversions');
  assert.equal(d.locationLine, 'app/reversions');
  assert.equal(d.fullAddress, 'mehrlander/budget-drs@codex/fund-reversions@d9706d517712:app/reversions/README.md');
  assert.equal(address().getAttribute('data-title-tip'), d.fullAddress);
  assert.equal(d.fileContext.branch, 'codex/fund-reversions');
  assert.equal(d.fileContext.ref, 'd9706d517712');
  d.origin = { repo: 'mehrlander/budget-drs', ref: 'main' };
  assert.equal(d.locationLine, 'app/reversions', 'changing the version preserves the visible location');
  assert.equal(d.fullAddress, 'mehrlander/budget-drs@main:app/reversions/README.md');
  await until(() => address().getAttribute('data-title-tip') === d.fullAddress, 'the updated full-address tooltip');
  assert.equal(lookups.filter((repo) => repo === 'mehrlander/budget-drs').length, 1, 'a ref change reuses the repository mark');
});

test('a root file keeps its repository identity when no mark resolves', async () => {
  const d = show('asks', 'README.md', { repo: 'mehrlander/home', ref: 'main' });
  await until(() => d.repoMarks['mehrlander/home'] === '' && mark().textContent.trim() === 'home', 'the repository-name fallback');
  await until(() => row().style.display !== 'none', 'the row shown');
  assert.equal(mark().getAttribute('aria-label'), 'mehrlander/home');
  assert.equal(d.locationLine, '');
  assert.equal(address().lastElementChild.textContent, '');
  assert.equal(d.fullAddress, 'mehrlander/home@main:README.md');
});

test('a local file and an opted-out host hide the row without looking up a mark', async () => {
  const before = lookups.length;
  const store = Alpine.store('browser');
  store.repo = 'mehrlander/home';
  try {
    const local = show('asks', 'paste.md', { local: true });
    const bare = show('bare', 'app/a.md', { repo: 'mehrlander/home', ref: 'main' });
    await until(() => row().style.display === 'none' && row('bare').style.display === 'none' && mark().getAttribute('aria-label') === '', 'hidden location rows');
    assert.equal(local.locationLine, '', 'local wins even with a repo set');
    assert.equal(local.repoMarkHtml, '', 'the previous repository mark is suppressed');
    assert.equal(bare.locationLine, '');
    assert.equal(lookups.length, before);
  }
  finally { store.repo = ''; }
});

test('a missing mark kit keeps the repository name and folder visible', async () => {
  const M = window.RepoMark, before = lookups.length;
  window.RepoMark = undefined;
  try {
    const d = show('asks', 'docs/a.md', { repo: 'other/without-kit', ref: 'main' });
    await until(() => mark().textContent.trim() === 'without-kit' && address().lastElementChild.textContent === 'docs', 'the fallback without the mark kit');
    assert.equal(d.repoMarkHtml, '');
    assert.equal(mark().getAttribute('aria-label'), 'other/without-kit');
    assert.equal(lookups.length, before);
  } finally { window.RepoMark = M; }
});

test('a late mark cannot replace the current repository, and is reused on return', async () => {
  const slow = Promise.withResolvers();
  files.set('other/slow:.web-tools.json', slow.promise);
  files.set('other/fast:.web-tools.json', JSON.stringify({ icon: 'ph-leaf' }));
  const d = show('asks', 'first/a.md', { repo: 'other/slow', ref: 'main' });
  await until(() => lookups.includes('other/slow') && mark().textContent.trim() === 'slow', 'the pending mark fallback');
  show('asks', 'second/b.md', { repo: 'other/fast', ref: 'main' });
  await until(() => mark().querySelector('.ph-leaf'), 'the next repository mark');
  slow.resolve(JSON.stringify({ icon: 'ph-hourglass' }));
  await until(() => d.repoMarks['other/slow'], 'the late repository mark');
  assert.ok(mark().querySelector('.ph-leaf'));
  assert.equal(mark().querySelector('.ph-hourglass'), null);
  assert.equal(mark().getAttribute('aria-label'), 'other/fast');
  assert.equal(d.locationLine, 'second');
  show('asks', 'first/a.md', { repo: 'other/slow', ref: 'main' });
  await until(() => mark().querySelector('.ph-hourglass'), 'the cached repository mark on return');
  assert.equal(lookups.filter((repo) => repo === 'other/slow').length, 1);
});

test('the line is the header row\'s last child, under the name and the buttons', () => {
  const row = window.document.querySelector('#asks [data-sd-chrome]');
  assert.equal(row.lastElementChild.getAttribute('data-viewer-location'), '');
  assert.match(row.className, /flex-wrap/);
});

test('the figures and the Map link share the line, and a local file keeps its figures by the name', async () => {
  const d = show('asks', 'docs/a.xlsx', { repo: 'mehrlander/home', ref: 'main' });
  d.meta = '1 query · 48 KB';
  const shown = () => [...window.document.querySelectorAll('#asks [x-text="stats"]')].filter(e => e.style.display !== 'none').map(e => !!e.closest('[data-viewer-location]'));
  await until(() => shown().join() === 'true', 'the figures on the location line only');
  assert.equal(row().querySelector('[data-map-link]').style.display, 'none', 'no Map link from a host that names none');
  d.origin = { local: true };
  await until(() => shown().includes(false), 'the figures beside a local file\'s name');
  d.meta = '';
});
