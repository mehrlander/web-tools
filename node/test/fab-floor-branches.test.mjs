// fab-floor-branches.test.mjs — the floor panel's Branches page: which
// branches are Pending (their own commits change the page and are not on the
// default branch), which PRs Recently landed on it, and which branches fall
// to the collapsed older list. Fixtures only: window.GH is a stub, so no
// request leaves the test.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const doc = window.document;
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/recent-renders.js',
  'lib/kits/swipe-deck.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
]);

async function mountFab() {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="o/r" data-path="app/index.html"></div>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  return { d: Alpine.$data(host.firstElementChild), host };
}

// The fab's arrays belong to the jsdom realm; compare them as plain data.
const plain = (v) => JSON.parse(JSON.stringify(v));
const DAY = 86400000;
const iso = (daysAgo) => new Date(Date.now() - daysAgo * DAY).toISOString();
// The scan's rows, as classifyRows leaves them: main, then the differing tips.
const scanRows = () => [
  { name: 'main', status: 'baseline', date: iso(0), sha: 'm0' },
  { name: 'pr-touch', status: 'differs', date: iso(3), sha: 's1' },     // open PR, its files include the page
  { name: 'pr-other', status: 'differs', date: iso(2), sha: 's2' },     // open PR, page untouched
  { name: 'fresh-touch', status: 'differs', date: iso(1), sha: 's3' },  // no PR, compare lists the page
  { name: 'fresh-other', status: 'differs', date: iso(4), sha: 's4' },  // no PR, compare does not
  { name: 'was-merged', status: 'differs', date: iso(5), sha: 's5' },   // its PR merged
  { name: 'was-closed', status: 'differs', date: iso(6), sha: 's6' },   // its PR closed
  { name: 'stale', status: 'differs', date: iso(90), sha: 's7' },       // tip before the cutoff
  { name: 'landed', status: 'differs', date: iso(1), sha: 's8' },       // the crawl says landed
  { name: 'same', status: 'same', date: iso(1), sha: 's9' },
];

test('floorSort: pending holds only work that touches the page, open PRs first', async () => {
  const { d } = await mountFab();
  const open = new Map([['pr-touch', { number: 1 }], ['pr-other', { number: 2 }]]);
  const last = new Map([['was-merged', { state: 'merged' }], ['was-closed', { state: 'closed' }]]);
  const group = new Map([['landed', 'landed']]);
  const touch = {
    'pr-touch': { via: 'pr', touches: true }, 'pr-other': { via: 'pr', touches: false },
    'fresh-touch': { via: 'compare', touches: true }, 'fresh-other': { via: 'compare', touches: false },
  };
  const { pending, older } = d.floorSort(scanRows(), { open, last, group, touch, cutoff: Date.now() - 30 * DAY });
  assert.deepEqual(plain(pending.map(b => b.name)), ['pr-touch', 'fresh-touch'], 'the open PR first, then the newest tip');
  assert.deepEqual(plain(Object.fromEntries(older.map(b => [b.name, b.why]))), {
    'pr-other': 'untouched', 'fresh-other': 'untouched', 'was-merged': 'merged',
    'was-closed': 'closed', stale: 'stale', landed: 'landed',
  });
  assert.ok(!older.some(b => b.name === 'same' || b.name === 'main'), 'only differing rows are listed at all');

  const blind = d.floorSort(scanRows(), { open, cutoff: Date.now() - 30 * DAY });
  assert.equal(blind.pending.length, 0, 'with no answer yet, nothing is pending');
  assert.equal(blind.older.find(b => b.name === 'fresh-touch').why, 'unchecked');
});

test('the touch read asks PR files for open PRs and compares only fresh, PR-less candidates', async () => {
  const { d, host } = await mountFab();
  const asked = { compare: [], files: [] };
  const prev = window.GH;
  window.GH = class {
    constructor(o) { this.repo = o.repo; }
    async pulls() {
      return [{ number: 1, head: 'pr-touch', updatedAt: 'u1', title: 'Touching' },
              { number: 2, head: 'pr-other', updatedAt: 'u2', title: 'Elsewhere' },
              // A branch past the scan's 500-head cap: its PR alone puts it in Pending.
              { number: 3, head: 'unscanned', updatedAt: 'u3', title: 'Beyond the cap' }];
    }
    async req(url) {
      asked.files.push(url);
      return /^pulls\/[13]\//.test(url) ? [{ filename: 'app/index.html', status: 'modified' }] : [{ filename: 'README.md', status: 'modified' }];
    }
    async compare(base, head) {
      asked.compare.push(head);
      return { ahead_by: 2, behind_by: 9, files: head === 'fresh-touch' ? [{ filename: 'app/index.html' }] : [{ filename: 'lib/x.js' }] };
    }
  };
  try {
    d.pageBranches = scanRows();
    d.pageBranchesLoaded = true;
    d.floorAct = { scan: { branches: [{ name: 'landed', group: 'landed' }] },
                   branchPRs: [{ head: 'was-merged', number: 7, state: 'merged' }, { head: 'was-closed', number: 8, state: 'closed' }] };
    d.floorActFor = 'o/r';
    await d._floorTouchRead(true, 'o/r', 'app/index.html', 'tok');
    assert.deepEqual(asked.compare.sort(), ['fresh-other', 'fresh-touch'], 'no compare for an open PR, a merged or closed PR, a stale tip or a landed branch');
    assert.equal(asked.files.length, 3, 'one file list per open PR');
    assert.deepEqual(plain(d.floorBranches.map(b => b.name)), ['unscanned', 'pr-touch', 'fresh-touch']);
    assert.equal(d.floorBranches[1].prRow.label, 'Open');
    assert.equal(d.floorOlder.length, 6);

    // The page: Pending rows, the older line collapsed until tapped.
    d.openFloor('branches'); await tick(3);
    const page = host.querySelector('[data-fab-floor-branches]');
    const rows = () => [...page.querySelectorAll('[data-fab-floor-branch]')].filter(li => li.closest('ul').style.display !== 'none');
    assert.equal(rows().length, 3, 'only Pending shows');
    const more = page.querySelector('[data-fab-floor-older]');
    assert.match(more.textContent, /6 older branches/);
    // Alpine reveals an x-show element on the next animation frame, not a tick.
    more.click(); await new Promise((r) => setTimeout(r, 60));
    assert.equal(rows().length, 9, 'the older list opens under it');
  } finally { window.GH = prev; }
});

test('Recently landed narrows the merged search to PRs whose files include the page', async () => {
  const { d, host } = await mountFab();
  d.mergedChanges = [
    { pr: 'o/r#10', repo: 'o/r', number: 10, at: iso(2), title: 'Ten', summary: 'Moves the ring', walk: 'https://x/app/#look=abc', paths: ['app/index.html'] },
    { pr: 'o/r#11', repo: 'o/r', number: 11, at: iso(1), title: 'Eleven', summary: '', walk: '', paths: ['docs/a.md'] },
    { pr: 'o/q#12', repo: 'o/q', number: 12, at: iso(1), title: 'Other repo', walk: '', paths: ['app/index.html'] },
    { pr: 'o/r#13', repo: 'o/r', number: 13, at: iso(1), title: 'Thirteen', walk: '', paths: ['app/index.html'] },
  ];
  assert.deepEqual(plain(d.floorLanded.map(m => m.number)), [13, 10], 'this repo and page only, newest merge first');
  d.openFloor('branches'); await tick(3);
  const items = host.querySelectorAll('[data-fab-floor-landed]');
  assert.equal(items.length, 2);
  assert.match(items[1].textContent, /Moves the ring/, 'the guide line stands for the title');
  assert.ok(items[1].querySelector('a[href*="look=abc"]'), 'a walkthrough link where the guide names one');

  // A busy page: the newest FLOOR_LANDED show, the rest behind one line.
  d.mergedChanges = Array.from({ length: 9 }, (_, i) => ({ pr: 'o/r#' + (20 + i), repo: 'o/r', number: 20 + i, at: iso(i), title: 'T' + i, walk: '', paths: ['app/index.html'] }));
  await tick(3);
  assert.equal(host.querySelectorAll('[data-fab-floor-landed]').length, d.FLOOR_LANDED);
  const all = host.querySelector('[data-fab-floor-landed-more]');
  assert.match(all.textContent, /Show all 9/);
  all.click(); await tick(3);
  assert.equal(host.querySelectorAll('[data-fab-floor-landed]').length, 9);
});
