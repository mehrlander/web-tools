// The New badge folded into the floor New page (inquiry new-badge-k5o3y2,
// question 7): each row of the page (PAGES_BODY in
// lib/kits/fab-new.js) carries a Reviewed mark kept in the review
// store (kits/new-material.js), keyed on the row's last change; the page
// counts the rows not yet reviewed (pagesUnreviewed, which the app header's
// sparkle reads) and offers Mark all reviewed.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, makeWindow, startAlpine, tick, until } from './bootstrap.mjs';

const win = {};
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/repo-address.js'), 'utf8'))(win);
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/doc-kinds.js'), 'utf8'))(win);
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/recent-renders.js'), 'utf8'))(win);
const R = win.RecentRenders;
const HUB = 'mehrlander/web-tools';

test('a New page row, one per pull request, is marked reviewed in the store, counts until then, and shows again after a later push', async () => {
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>', url: 'https://localhost/web-tools/app/?view=map' });
  window.RecentRenders = R;
  class FakeGH {
    constructor(o) { this.repo = o.repo; }
    static ago() { return '1h ago'; }
    async get() { throw new Error('404'); }
    async req() { return []; }
  }
  FakeGH.FRESH = { cache: 'no-store' };
  window.GH = FakeGH;
  const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js',
    'lib/kits/new-material.js', 'lib/kits/headlines.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js']);
  window.GH = FakeGH;
  window.__app = { DEFAULT_REPO: HUB, restoreFromUrl() {} };
  const host = window.document.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const d = Alpine.$data(host.firstElementChild);
  try {
    d.loadPages = async () => {};
    // The browser backing, as a reader without a token has it.
    d._newsStore = window.NewMaterial.reviews({});
    d.newsKind = d._newsStore.kind;
    const repos = (at7) => ({ [HUB]: { openPRs: [
      { number: 7, head: 'claude/a', updatedAt: at7, pages: ['pages/standing.html'] },
      { number: 8, head: 'claude/b', updatedAt: '2026-12-10T02:00:00Z', pages: ['pages/branch.html'] },
    ] } });
    d._recentRepos = repos('2026-12-10T03:00:00Z');
    d._recentFiles = Object.fromEntries(R.prs(d._recentRepos).map(p => [R.filesKey(p), p.pages]));
    d.openFloor('new'); await tick(4);
    const rows = () => [...host.querySelectorAll('[data-fab-page-row]')];
    await until(() => rows().length === 2, 'two rows');
    assert.equal(d.pagesUnreviewed.length, 2, 'both rows count');
    const line = host.querySelector('[data-fab-pages-review]');
    assert.match(line.textContent, /2 not yet reviewed/);
    assert.ok(line.querySelector('[data-fab-pages-review-all]'), 'Mark all reviewed, with more than one');

    const r7 = rows().find(e => e.dataset.key.includes('#7'));
    r7.querySelector('[data-fab-page-review]').click();
    await until(() => d.pagesUnreviewed.length === 1, 'one left');
    assert.equal(r7.dataset.fabReviewed, 'yes');
    const stored = JSON.parse(window.localStorage.getItem(window.NewMaterial.LOCAL));
    assert.deepEqual(Object.keys(stored), [d.pageReviewKey(d.pageRows.find(r => r.number === 7))]);
    assert.equal(Object.keys(stored)[0], 'change mehrlander/web-tools#7 2026-12-10T03:00:00Z', 'keyed on the pull request and its last change');

    // A later push to #7 is new again.
    d._recentRepos = repos('2026-12-11T03:00:00Z');
    d._recentFiles = Object.fromEntries(R.prs(d._recentRepos).map(p => [R.filesKey(p), p.pages]));
    d._recentBuild?.();
    await tick(4);
    assert.equal(d.pagesUnreviewed.length, 2, 'the later push counts again');

    // A write that fails leaves both rows unreviewed and says why.
    const kept = d._newsStore;
    d._newsStore = { kind: 'shared', add: async () => { throw new Error('offline'); } };
    await d.pagesReview(d.pagesUnreviewed);
    assert.equal(d.pagesUnreviewed.length, 2, 'a mark that was not saved does not show as saved');
    assert.match(d.newsError, /offline/);
    // Two reviews at once: whichever write ends first, both marks stay, and a
    // write that fails takes back its own alone.
    const ends = {};
    d._newsStore = { kind: 'shared', add: ([k]) => new Promise((ok, no) => { ends[k] = { ok: () => ok({ [k]: 't' }), no }; }) };
    d.newsReviewed = {};
    const both = [d.newsAck([{ key: 'a' }]), d.newsAck([{ key: 'b' }])];
    ends.b.ok(); await tick(2); ends.a.ok();
    await Promise.all(both);
    assert.deepEqual(Object.keys(d.newsReviewed).sort(), ['a', 'b']);
    d.newsReviewed = {};
    const one = [d.newsAck([{ key: 'a' }]), d.newsAck([{ key: 'b' }])];
    ends.b.ok(); await tick(2); ends.a.no(new Error('offline'));
    await Promise.all(one);
    assert.deepEqual(Object.keys(d.newsReviewed), ['b']);
    d.newsReviewed = {};
    d._newsStore = kept;
    await tick(2);

    // Mark all reviewed, by its button, marks every row it counts.
    line.querySelector('[data-fab-pages-review-all]').click();
    await until(() => !d.newsBusy && d.pagesUnreviewed.length === 0, 'every row reviewed by one press');
    await tick(2);
    assert.match(host.querySelector('[data-fab-pages-review]').textContent, /All reviewed/);

    // One pull request that changes two pages is one row with two pills. A
    // mark made before 2026-12-16 on each of its page rows (`page <row key>
    // <at>`) reads as reviewed; a mark on one of them alone does not.
    const at9 = '2026-12-12T01:00:00Z';
    d._recentRepos = { [HUB]: { openPRs: [{ number: 9, head: 'claude/c', updatedAt: at9, pages: ['pages/a.html', 'pages/b.html'] }] } };
    d._recentFiles = Object.fromEntries(R.prs(d._recentRepos).map(p => [R.filesKey(p), p.pages]));
    await tick(4);
    await until(() => rows().length === 1, 'one row for #9');
    assert.equal(rows()[0].querySelectorAll('[data-fab-page-pill]').length, 2, 'a pill per page');
    const old = (path) => 'page ' + R.filesKey(R.prs(d._recentRepos)[0]) + ':' + path + ' ' + at9;
    d.newsReviewed = { [old('pages/a.html')]: 'x' };
    await tick(2);
    assert.equal(d.pagesUnreviewed.length, 1, 'one of two old page marks leaves the change unreviewed');
    d.newsReviewed = { [old('pages/a.html')]: 'x', [old('pages/b.html')]: 'x' };
    await tick(2);
    assert.equal(d.pagesUnreviewed.length, 0, 'every old page mark reads as the change reviewed');
  } finally { host.remove(); delete window.__app; }
});
