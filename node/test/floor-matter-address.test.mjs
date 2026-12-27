// A matter's own address in the app: ?view=inquiries&floor=matters&floor.matter=<id>
// (kits/matters.js, page). The shell reads, keeps and moves &floor.matter=
// beside the floor's other keys (app/index.html, floorSpecOf, floorParams,
// floorMoved); the Matters tab shows that matter over the view and takes it
// off on Close or Back, leaving the docket (floor-matters.js); a link that
// lands on a matter gets the docket planted beneath it (fab.js,
// floorAddress); and the matter draws from its own file and releases before
// the whole store is read (Matters.one, DocReleases.some, matter-brief.js).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { floorPartFiles } from '../build/floor-anatomy.mjs';
import { makeWindow, startAlpine, mount as mountOn, tick, until, withReads } from './bootstrap.mjs';
import { makeShell } from './shell.mjs';

test('the shell reads, keeps and moves &floor.matter= beside ?floor=matters', async () => {
  const { shell, history } = makeShell({ search: '?view=inquiries&floor=matters&floor.matter=m1' });
  assert.deepEqual({ ...shell.floorSpec }, { tab: 'matters', session: '', matter: 'm1' }, 'seeded from the address');
  let p = shell.deepLinkParams(new URLSearchParams());
  assert.equal(p.get('floor'), 'matters');
  assert.equal(p.get('floor.matter'), 'm1', 'kept by every stamp');

  const fab = { bottom: '', pagesSession: '', floorMatter: '', got: [], FLOOR_SUBJECTS: ['new', 'matters'],
                floorAddress(spec) { this.got.push(spec); this.bottom = spec.tab; this.floorMatter = spec.matter || ''; } };
  shell._fabData = () => fab;
  const calls = [];
  history.pushState = (...a) => calls.push(['push', a[2]]);
  history.replaceState = (...a) => calls.push(['replace', a[2]]);

  await shell.readFloorParams(new URLSearchParams('view=inquiries&floor=matters&floor.matter=m2'));
  assert.deepEqual(fab.got.at(-1), { tab: 'matters', session: '', matter: 'm2' }, 'handed to the launcher');
  await shell.readFloorParams(new URLSearchParams('view=inquiries&floor=matters'));
  assert.deepEqual(fab.got.at(-1), { tab: 'matters', session: '' }, 'an address without it takes the matter off');
  const { shell: s2 } = makeShell({ search: '?view=inquiries&floor=new&floor.matter=m1' });
  assert.deepEqual({ ...s2.floorSpec }, { tab: 'new', session: '' }, 'it means nothing beside another floor page');

  // The launcher moves: the matter's key follows, in place.
  calls.length = 0;
  fab.bottom = 'matters'; fab.floorMatter = 'm3';
  shell.floorMoved();
  assert.match(calls.at(-1)[1], /floor=matters&floor\.matter=m3/);
  fab.floorMatter = '';
  shell.floorMoved();
  assert.doesNotMatch(calls.at(-1)[1], /floor\.matter/, 'closed, its key goes');
  assert.equal(shell.floorParams(new URLSearchParams('floor.matter=m3')).has('floor.matter'), false, 'off the address that held it too');
  p = shell.deepLinkParams(new URLSearchParams('floor=matters&floor.matter=x'));
  assert.equal(p.has('floor.matter'), false, 'and no stamp carries it on');
});

test('Matters.page names the app address, standalone the page; one and some read only what one matter needs', async () => {
  const win = withReads({ TOKEN: 't' });
  const reads = [];
  const FILES = {
    'matters/m1.json': { schema: 'matter/1', id: 'm1', title: 'One', why: 'Why', status: 'open', created: '2026-12-01', updated: '2026-12-02', sessions: ['aaaa1111'], releases: [{ id: 'aaaa1111-a' }] },
    'doc-holds/aaaa1111-a.json': { id: 'aaaa1111-a', status: 'held', file: 'mehrlander/web-tools:docs/a.md', edits: [] },
    'doc-holds/aaaa1111-a.decisions.jsonl': '',
  };
  win.GH = class { async get(p) { reads.push(p); if (!(p in FILES)) throw Object.assign(new Error('404'), { status: 404 });
                                  const v = FILES[p]; return { text: typeof v === 'string' ? v : JSON.stringify(v) }; } };
  for (const f of ['lib/kits/matters.js', 'lib/kits/doc-releases.js']) new Function('window', readFileSync(path.join(repoRoot, f), 'utf8'))(win);
  const M = win.Matters, R = win.DocReleases;
  assert.equal(M.page({ id: 'm1' }), 'https://mehrlander.github.io/web-tools/app/?view=inquiries&floor=matters&floor.matter=m1');
  assert.equal(M.standalone({ id: 'm1' }), 'https://mehrlander.github.io/web-tools/pages/matter.html?standalone=1#id=m1');
  const m = await M.one('m1', { token: 't' });
  assert.equal(m?.title, 'One');
  assert.deepEqual(reads.splice(0), ['matters/m1.json'], 'its own file and no other');
  assert.equal(await M.one('nope', { token: 't' }), null, 'an unknown id is null, not an error');
  reads.length = 0;
  assert.equal(await M.one('../x', { token: 't' }), null);
  assert.deepEqual(reads, [], 'only a matter id is read');
  const rels = await R.some(['aaaa1111-a'], { token: 't' });
  assert.deepEqual(rels.map((r) => [r.id, r.status, r.open]), [['aaaa1111-a', 'held', true]]);
  assert.deepEqual(reads.sort(), ['doc-holds/aaaa1111-a.decisions.jsonl', 'doc-holds/aaaa1111-a.json'], 'only that release, from the first folder holding it');
});

// The Matters tab in a panel: a row tap pushes the matter's address and
// shows it over the view; Close is Back, onto the docket; a link that lands
// on a matter (floorAddress) is given the docket beneath it, so Close and
// Back land there too.
const FAB = readFileSync(path.join(repoRoot, 'lib/alpineComponents/fab.js'), 'utf8');
const { window } = makeWindow({ url: 'https://localhost/web-tools/app/?view=inquiries' });
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/peek.js', 'lib/kits/swipe-deck.js',
  'lib/kits/repo-address.js', 'lib/kits/kept-files.js', 'lib/kits/matter-docket.js', 'lib/kits/watch-feed.js', 'lib/kits/repo-sessions-cache.js',
  'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js', ...floorPartFiles(FAB), 'lib/alpineComponents/matter-brief.js',
]);

const MATTERS = [{ id: 'm1', title: 'First', why: 'Why one', status: 'open', updated: '2026-12-15', releases: [] },
                 { id: 'm2', title: 'Second', why: 'Why two', status: 'open', updated: '2026-12-14', releases: [] }];
const stubs = () => {
  window.Matters = { list: async () => MATTERS, one: async (id) => MATTERS.find((m) => m.id === id) || null,
                     href: () => '#docs', page: (m) => 'https://x.test/app/?floor.matter=' + m.id, standalone: (m) => 'https://x.test/matter#id=' + m.id,
                     edits: () => null, byRelease: () => new Map() };
  window.GH = class { async get() { return { text: '' }; } };
  window.DocReleases = { list: async () => [], some: async () => [], href: () => '' };
  window.WordCounts = { edits: () => [], ops: () => [] };
  window.__app = { floorMoved() {} };
  window.MatterDocket.clear();
};
const mount = async () => {
  const { el: host, data: fab } = await mountOn(window, '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>');
  fab._savedToken = () => 'token';
  // The Matters part's scope (it merges the panel's), once it is mounted.
  const scope = () => { const el = host.querySelector('[data-fab-floor-part="matters"]'); return el ? Alpine.$data(el) : fab; };
  const d = new Proxy({}, { get: (_, k) => { const o = scope(), v = o[k]; return typeof v === 'function' ? v.bind(o) : v; },
                            set: (_, k, v) => { scope()[k] = v; return true; } });
  // The app's own read of the address on Back (readFloorParams).
  const onPop = () => d.floorAddress({ tab: 'matters', matter: new URLSearchParams(window.location.search).get('floor.matter') || '' });
  window.addEventListener('popstate', onPop);
  return { host, d, done: async () => { window.removeEventListener('popstate', onPop); host.remove(); await tick(2); } };
};
const overlay = () => window.document.querySelector('[data-fab-matter-overlay]');
const shown = () => { const o = overlay(); return !!o && o.style.display !== 'none'; };
const back = () => new Promise((r) => { window.addEventListener('popstate', () => setTimeout(r, 0), { once: true }); window.history.back(); });

test('a docket row shows its matter over the view at its own address; Close is Back, onto the docket', async () => {
  stubs();
  window.history.replaceState(null, '', '/web-tools/app/?view=inquiries');
  const { d, done } = await mount();
  try {
    d.openFloor('matters');
    await until(() => window.document.querySelector('[data-fab-matter="m1"] [data-fab-matter-link]'), 'the docket\'s rows');
    const before = window.history.length;
    window.document.querySelector('[data-fab-matter="m1"] [data-fab-matter-link]').click();
    await until(() => shown() && overlay().querySelector('[data-fab-matter-brief="m1"] [data-part="matter-page"]'), 'the matter over the view');
    assert.equal(window.history.length, before + 1, 'the tap pushes an entry');
    assert.match(window.location.search, /floor\.matter=m1/);
    assert.equal(overlay().querySelector('[data-part="standalone"]')?.getAttribute('href'), 'https://x.test/matter#id=m1', 'its head opens the page on its own');
    assert.equal(overlay().querySelector('[data-part="app-link"]')?.style.display, 'none', 'and offers no link into the app it is in');
    assert.equal(window.document.querySelector('[data-fab-matter="m1"]').getAttribute('aria-current'), 'true', 'its row is ringed');

    // A second matter over the first replaces it: one Back is enough.
    d.mattersOpen('m2');
    await until(() => overlay().querySelector('[data-fab-matter-brief="m2"] [data-part="matter-page"]') && overlay().querySelector('[data-part="matter"] [data-part="close"]'), 'the second matter');
    assert.equal(window.history.length, before + 1);

    const p = new Promise((r) => window.addEventListener('popstate', () => setTimeout(r, 0), { once: true }));
    overlay().querySelector('[data-part="matter"] [data-part="close"]').click();
    await p; await until(() => !shown(), 'the matter to go');
    assert.doesNotMatch(window.location.search, /floor\.matter/, 'Close went back to the docket\'s address');
    assert.equal(d.bottom, 'matters', 'the docket is still up');
    assert.equal(window.document.querySelector('[data-fab-matter="m2"]').getAttribute('aria-current'), 'true', 'the row stays ringed');
  } finally { await done(); }
});

test('a link that lands on a matter gets the docket beneath it; Escape and Back land there', async () => {
  stubs();
  // The whole store, still being read when the matter is drawn from its own file.
  let store;
  const whole = new Promise((r) => { store = () => r(MATTERS); });
  window.Matters.list = () => whole;
  window.history.replaceState(null, '', '/web-tools/app/?view=inquiries&floor=matters&floor.matter=m2');
  const { d, done } = await mount();
  try {
    d.floorAddress({ tab: 'matters', matter: 'm2' });
    await until(() => shown() && overlay().querySelector('[data-part="matter-page"]'), 'the matter over the view');
    assert.equal(window.history.state?.wtFloorMatter, 'm2', 'the matter is an entry of the panel\'s own, the docket\'s beneath it');
    assert.match(window.location.search, /floor\.matter=m2/);
    assert.ok(overlay().querySelector('[data-fab-matter-brief="m2"] [data-part="matter-page"]'), 'drawn from the matter alone');
    store();

    const p = new Promise((r) => window.addEventListener('popstate', () => setTimeout(r, 0), { once: true }));
    window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
    await p; await until(() => !shown(), 'the matter to go');
    assert.doesNotMatch(window.location.search, /floor\.matter/);
    assert.match(window.location.search, /floor=matters/, 'Escape landed on the docket');

    // An unknown id says so, with the docket still behind it.
    d.mattersOpen('nope');
    await until(() => shown() && /No proposition nope/.test(overlay().textContent), 'the reason');
    await back(); await until(() => !shown(), 'the docket');
  } finally { await done(); }
});
