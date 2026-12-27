// The floor panel's Activity tab, on trial with &floor.activity=1
// (floor-tab-groups-ptuo4j): the New list with the workthreads in it. A pull
// request a thread claims is under that thread, the rest are listed by day, and
// the Threads tab is gone.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until, mount as mountIn } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>', url: 'https://mehrlander.github.io/web-tools/app/?floor.activity=1' });
await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/peek.js', 'lib/kits/swipe-deck.js',
  'lib/kits/repo-address.js', 'lib/kits/watch-feed.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/inquiry-records.js', 'lib/kits/recent-renders.js',
  'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
]);

const same = (a, b, why) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, why);   // the page's arrays are another realm's
const REPO = 'mehrlander/web-tools', ago = (h) => new Date(Date.now() - h * 3600000).toISOString();
const pr = (n) => ({ ref: `${REPO}#${n}`, url: `https://github.com/${REPO}/pull/${n}`, merged: false });
const row = (n, h) => ({ key: 'k' + n, id: `${REPO}#${n}`, repo: REPO, number: n, state: 'open', kind: 'pr', at: ago(h), items: [], headline: 'PR ' + n });

test('threads and the pull requests no thread claims share one list, by day', async () => {
  const { el: host, data: d } = await mountIn(window, '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>');
  try {
    assert.ok(!d.FLOOR_SUBJECTS.includes('threads') && window.FabParts.floorViews.some(v => v.label === 'Activity'), 'one tab for both');
    const R = window.InquiryRecords, list = 'mehrlander/web-tools-private@background:' + R.WORKTHREADS;
    const gh = fakeGH({ files: { 'docs/*.csv': '', 'pages/pages.csv': '', [list]: { generated_at: ago(1), workthreads: [
      { id: 'w1', title: 'Claims five', state: 'active', last_activity: ago(72), prs: [1, 2, 3, 4, 5, 90].map(pr) },
      { id: 'w2', title: 'Holds none listed', state: 'waiting', last_activity: ago(241) },
    ] } } });
    window.GH = gh.GH;
    d._savedToken = () => 'token';
    d.loadRecent = d._landedLoad = d.loadNews = d._pagesFill = async () => {};
    d.openFloor('threads');
    assert.equal(d.bottom, 'new', 'an address or a saved tab that names Threads opens it');
    await until(() => d.activityThreads.length === 2, 'the threads: ' + d.activityError);
    d._pagesEffect && window.Alpine.release(d._pagesEffect);
    d._pagesEffect = { kept: true };
    d._pagesMemo = { rows: [row(7, 0), row(5, 0.00001), row(4, 48), row(3, 49), row(2, 50), row(1, 51), row(8, 240)] };
    await until(() => d.pageRows.length === 7, 'the rows');

    const segs = d._segments(20);
    same(segs.map(s => [s.thread?.title || '', s.rows.map(r => r.number)]),
      [['', [7]], ['Claims five', [5, 4, 3]], ['', [8]], ['Holds none listed', []]], 'a claimed pull request is under its thread alone, in the day of the newest');
    assert.equal(segs[1].more, 2);
    same(segs[1].others.map(p => p.n), ['90'], 'one this list does not hold is named');
    same(segs.map(s => !!s.label), [true, false, true, false], 'a day is named once');
    assert.match(segs[0].n, /^1 thread, 1 other pull request$/);
    d.activityOpen.w1 = true;
    same(d._segments(20)[1].rows.map(r => r.number), [5, 4, 3, 2, 1], 'Show more draws the rest');
    assert.equal(d.pagesTotal, 4, 'a thread counts once');
    d.pagesSession = 'x';
    same(d.activityEntries.filter(e => e.thread).map(e => e.thread.id), ['w1'], 'one session\'s list keeps the threads that hold its work');
  } finally { host.remove(); await tick(2); }
});
