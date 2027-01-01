// The floor panel's Threads page (inquiry workthreads-15tb14): the workthreads
// of the list on the background branch, or, where there is no list, the open
// inquiry records. One row a record, newest progress first: its title linking to pages/inquiry.html, its
// program, the age of its last Progress log entry and that entry's Next:
// clause. Read through InquiryRecords.readAll once each time the panel opens,
// again on a tap of the ring, never on the clock's tick, and not without a token.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until, mount as mountIn } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/peek.js', 'lib/kits/swipe-deck.js',
  'lib/kits/repo-address.js', 'lib/kits/watch-feed.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/inquiry-records.js',
  'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js', 'lib/alpineComponents/floor-threads.js',
]);

const rec = (id, status, program, log) => ({ name: id + '.md', text:
  `---\nid: ${id}\ntitle: Title of ${id}\nstatus: ${status}\nprogram: ${program}\n---\n# ${id}\n\n## Progress log\n\n${log}\n` });
const RECORDS = [
  rec('older-aaaaaa', 'open', 'surfacing', '- 2026-12-01: Opened. Next: read the [crawl](x.md) log.'),
  rec('newer-bbbbbb', 'open', 'sessions', '- 2026-12-02: First.\n- 2026-12-14 09:30Z: Briefed a worker.\n  Next: the worker opens a `draft` PR.'),
  rec('shut-cccccc', 'closed', 'sessions', '- 2026-12-15: Closed. Next: nothing.'),
  rec('quiet-dddddd', 'open', '', '- 2026-12-10: Waiting.'),
];

// A registry whose background branch holds no workthreads list.
class NoList {
  constructor(o) { Object.assign(this, o); }
  async get() { throw Object.assign(new Error('GitHub Error 404'), { status: 404 }); }
}
const mount = async () => {
  const { el: host, data: d } = await mountIn(window, '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>');
  return { host, d };
};
// The tab's own state lives in its component (floor-threads.js), mounted in
// the page box once the tab is shown.
const tab = (host) => { const el = host.querySelector('[data-fab-floor-part="threads"]'); return el ? Alpine.$data(el) : {}; };

test('InquiryRecords.thread reads an open record\'s last entry whole', () => {
  const R = window.InquiryRecords;
  assert.deepEqual({ ...R.thread(RECORDS[1].name, RECORDS[1].text) },
    { id: 'newer-bbbbbb', title: 'Title of newer-bbbbbb', program: 'sessions', at: '2026-12-14T09:30:00Z', next: 'the worker opens a draft PR.' });
  assert.equal(R.thread(RECORDS[0].name, RECORDS[0].text).next, 'read the crawl log.', 'links and code marks read as plain text');
  assert.equal(R.thread(RECORDS[2].name, RECORDS[2].text), null, 'a closed record is no thread');
  assert.equal(R.thread('e.md', rec('e', 'open', 'p', '- 2026-12-01: Opened. Next: read the log.\n- 2026-12-02 9:05Z: Read. Next: unchanged.').text).next, 'read the log.',
    'the last real Next, as the inquiry page says it');
  assert.equal(R.thread(RECORDS[3].name, RECORDS[3].text).next, '', 'no Next: clause, none shown');
});

test('the Threads tab replaces Topics and lists the open records, read once per opening', async () => {
  const { host, d } = await mount();
  const R = window.InquiryRecords, readAll0 = R.readAll;
  try {
    const reads = [];
    d._savedToken = () => 'token';
    window.GH = NoList;
    window.GH.agoShort = (t) => 'age:' + t.slice(0, 10);
    R.readAll = async (gh, opt) => { reads.push(!!opt?.fresh); return { dir: 'inquiries', records: RECORDS }; };
    const labels = window.FabParts.floorViews.map(v => v.label);
    assert.ok(labels.includes('Threads') && !labels.includes('Topics'), 'Threads in the bar, Topics gone: ' + labels);
    d.openFloor('topics');
    await tick(3); await new Promise(r => setTimeout(r, 30));
    assert.equal(d.bottom, 'threads', 'a saved Topics tab opens Threads');
    assert.equal(reads.length, 1, 'read on opening: ' + tab(host).floorThreadsError);
    const page = host.querySelector('[data-fab-floor-page="threads"]');
    const rows = [...page.querySelectorAll('[data-fab-thread]')];
    assert.deepEqual(rows.map(r => r.dataset.fabThread), ['newer-bbbbbb', 'quiet-dddddd', 'older-aaaaaa'], 'open only, newest progress first');
    const link = rows[0].querySelector('[data-fab-thread-link]');
    assert.equal(link.getAttribute('href'), 'https://mehrlander.github.io/web-tools/pages/inquiry.html#id=newer-bbbbbb');
    assert.equal(link.textContent, 'Title of newer-bbbbbb');
    assert.equal(rows[0].querySelector('[data-fab-thread-program]').textContent, 'sessions');
    assert.equal(rows[0].querySelector('[data-fab-thread-age]').textContent, 'age:2026-12-14');
    assert.match(rows[0].querySelector('[data-fab-thread-next]').textContent, /the worker opens a draft PR\./);

    d.openFloor('standing'); await tick(2); d.openFloor('threads'); await tick(3);
    d.floorRefresh(true); await tick(3);
    assert.equal(reads.length, 1, 'neither a return to the tab nor the clock\'s tick reads again');
    d.floorRefresh(); await tick(3); await new Promise(r => setTimeout(r, 10));
    assert.deepEqual([...reads], [false, true], 'a tap of the ring reads fresh');
    d.closeFloor(); await tick(2); d.openFloor('threads'); await tick(3); await new Promise(r => setTimeout(r, 10));
    assert.equal(reads.length, 3, 'the panel opened again reads again');
  } finally { R.readAll = readAll0; host.remove(); await tick(2); }
});

test('the background branch\'s workthreads list, where there is one, is what the tab shows', async () => {
  const { host, d } = await mount();
  const R = window.InquiryRecords, readAll0 = R.readAll, GH0 = window.GH;
  try {
    let read = 0;
    const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();
    d._savedToken = () => 'token';
    R.readAll = async () => { read++; return { dir: 'inquiries', records: RECORDS }; };
    const list = 'mehrlander/web-tools-private@background:' + R.WORKTHREADS;
    const gh = fakeGH({ files: { 'docs/*.csv': '', 'pages/pages.csv': '', [list]: { generated_at: '2026-12-16T00:00:00Z', workthreads: [
      { id: 'w1', title: 'Quieter thread', state: 'active', last_activity: ago(2) },
      { id: 'w2', title: 'Latest thread', state: 'waiting', last_activity: ago(1) },
      { id: 'w3', title: 'Landed thread', state: 'landed', last_activity: ago(5) },
    ] } } });
    window.GH = gh.GH;
    d.openFloor('threads'); await tick(3);
    const page = host.querySelector('[data-fab-floor-page="threads"]');
    await until(() => page.querySelectorAll('[data-fab-thread]').length, 'the threads');
    assert.deepEqual([...page.querySelectorAll('[data-fab-thread-link]')].map(e => e.textContent), ['Latest thread', 'Quieter thread']);
    assert.match(page.querySelector('[data-fab-threads-head]').textContent, /2 workthreads/);
    const done = page.querySelector('[data-fab-threads-done]');
    assert.equal(done.textContent, '1 finished');
    done.click(); await tick(2);
    assert.deepEqual([...page.querySelectorAll('[data-fab-thread-link]')].map(e => e.textContent), ['Landed thread'], 'the finished ones, on a tap');
    assert.equal(done.textContent, '2 open');
    assert.deepEqual(gh.reads.filter(r => r.includes('@background:')), [list]);
    assert.equal(read, 0, 'the inquiry records are not read');
  } finally { R.readAll = readAll0; window.GH = GH0; host.remove(); await tick(2); }
});

test('a workthreads read that fails is said, not replaced by the inquiry records', async () => {
  const { host, d } = await mount();
  const R = window.InquiryRecords, readAll0 = R.readAll, GH0 = window.GH;
  try {
    let read = 0;
    d._savedToken = () => 'token';
    R.readAll = async () => { read++; return { dir: 'inquiries', records: RECORDS }; };
    window.GH = class { async get() { throw Object.assign(new Error('GitHub Error 403'), { status: 403 }); } };
    d.openFloor('threads');
    await tick(3); await new Promise(r => setTimeout(r, 30));
    const page = host.querySelector('[data-fab-floor-page="threads"]');
    assert.match(page.textContent, /Could not read the threads: GitHub refused the read \(403\)/);
    assert.equal(page.querySelectorAll('[data-fab-thread]').length, 0);
    assert.equal(read, 0, 'the inquiry records are for a branch with no list');
  } finally { R.readAll = readAll0; window.GH = GH0; host.remove(); await tick(2); }
});

test('without a token the Threads tab says why and reads nothing', async () => {
  const { host, d } = await mount();
  try {
    d._savedToken = () => '';
    d.openFloor('threads'); await tick(3);
    assert.match(host.querySelector('[data-fab-floor-page="threads"]').textContent, /Save a GitHub token to read the threads/);
  } finally { host.remove(); await tick(2); }
});
