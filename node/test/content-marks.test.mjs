// How long a view, a tab, the ring or a file took to show its first content, or
// the message in its place (lib/gh-boot.js, __loadPlace and __loadReady), and
// that it is told apart from `drawn`, the pane on screen with nothing read yet.
// What asks for each place: the shell's syncUrl, the launcher and the viewer.
// The places that mark nothing are docs/unmarked-content.csv, whose rows may only
// go. A browser's own painting is node/render/scenarios/floor-times.mjs's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fakeLayout, mount, repoRoot, startAlpine } from './bootstrap.mjs';
import { FLOOR_PARTS, FLOOR_ROWS, FabParts } from './fab-source.mjs';
import { browser } from './page-loads.mjs';
import { makeShell } from './shell.mjs';

const row = (text = 'a row') => `<p data-part="item">${text}</p>`;
// One page whose body the case fills, and the content rows it recorded.
async function page(t, html = '') {
  const b = browser(t, 1), p = await b.boot(0), { window } = p, body = window.document.body;
  await b.time.advance(1000);
  body.innerHTML = html;
  const marks = () => [...window.__loadTiming.views].filter((v) => v.kind === 'content').map((v) => `${v.view} ${v.outcome}`);
  return { ...p, ...b, window, body, marks, put: (h) => { body.innerHTML = h; }, last: () => window.__loadTiming.views.at(-1) };
}
const near = (ms, want) => assert.ok(ms >= want && ms <= want + 60, ms + ' ms, for ' + want);

test('a view is drawn before it is read, and has its content once a row is in sight', async (t) => {
  const p = await page(t), { window } = p;
  window.__loadAsk('docs');
  window.__loadReady('docs');
  window.__loadPlace('docs', () => p.body, { asked: true });
  await p.time.advance(700);
  p.put(`<section style="display: none;">${row()}</section>`);
  await p.time.advance(300);
  assert.deepEqual(p.marks(), [], 'neither the pane nor a row it hides is content');
  p.body.firstChild.style.display = '';
  await p.time.advance(100);
  assert.deepEqual(p.marks(), ['docs content']);
  near(p.last().ms, 1000);
  assert.equal(window.__loadTiming.views.find((v) => v.kind === 'drawn').ms, 0, 'and drawn stays what it was');
  p.window.TrafficLog.stores();
  const load = Object.values(p.window.TrafficLog.stores().hours).at(-1).load;
  assert.deepEqual([load.drawn.warm.docs.n, load.content.warm.docs.n, load.drawn.warm.docs.max], [1, 1, 0], 'the day\'s file has the two apart');
});

test('content is timed to the frame that shows it, though the page is then too busy to write it down', async (t) => {
  const p = await page(t), later = p.window.setTimeout;
  p.window.__loadPlace('docs', () => p.body);
  await p.time.advance(300);
  p.window.setTimeout = (fn, ms, ...a) => later(fn, ms + 600, ...a);
  p.put(row());
  await p.time.advance(1000);
  assert.deepEqual(p.marks(), ['docs content']);
  near(p.last().ms, 300);
});

test('a tab is not timed to what the last tab shows, and one drawn before is there at once', async (t) => {
  const p = await page(t, `<nav>${row('a rail that stays')}</nav><section>${row()}</section><section style="display: none;">${row()}</section>`), [one, two] = p.body.querySelectorAll('section');
  p.window.__loadPlace('map: new', () => p.body, { fresh: true });
  await p.time.advance(200);
  one.style.display = 'none';
  await p.time.advance(400);
  assert.deepEqual(p.marks(), []);
  p.body.insertAdjacentHTML('beforeend', row());
  await p.time.advance(100);
  near(p.last().ms, 600);
  p.window.__loadPlace('map: kept', () => p.body, { fresh: true });
  two.style.display = '';
  await p.time.advance(100);
  assert.deepEqual(p.marks(), ['map: new content', 'map: kept content']);
  near(p.last().ms, 0);
});

test('a message in the place of content is told by its outcome, and an error only once something failed and nothing loads', async (t) => {
  const p = await page(t), { window } = p, open = (k) => window.__loadPlace('floor: ' + k, () => p.body);
  open('none'); p.put('<p data-shown="empty">No find is logged.</p>');
  await p.time.advance(100);
  p.put('<p class="text-error">3 files are red</p>'); open('red');
  await p.time.advance(500);
  assert.deepEqual(p.marks(), ['floor: none empty'], 'red text alone is no failure');
  p.put('<i class="loading"></i><p class="text-error">One was not read</p><p data-shown="empty">No rows.</p>'); open('partly');
  window.__note(new Error('500'), { where: 'a.js', why: 'x' });
  await p.time.advance(500);
  assert.deepEqual(p.marks().slice(1), ['floor: partly empty']);
  p.put('<p class="text-error">Not read</p><p data-shown="empty">No rows.</p>'); open('refused');
  window.__note(new Error('500'), { where: 'a.js', why: 'x' });
  await p.time.advance(100);
  assert.equal(p.marks().at(-1), 'floor: refused failed', 'a refused read is not an empty list');
  window.TrafficLog.stores();
  const { views } = window.LoadTiming.digest(window.TrafficLog.stores().hours, new Date().toLocaleDateString('sv'));
  assert.deepEqual([Object.keys(views.empty).join(), Object.keys(views.failed).join(), views.content], ['floor: none,floor: partly', 'floor: refused', undefined], 'and the day\'s file keeps the three apart');
});

test('a table\'s row is content, and a framed page\'s own report is that of the place that shows it', async (t) => {
  const p = await page(t), { window } = p;
  window.__loadPlace('branches', () => p.body);
  p.put('<div class="tabulator-row">a row</div>');
  await p.time.advance(100);
  p.put('<iframe></iframe>');
  const frame = p.body.firstChild.contentWindow, said = { view: 'atlas', kind: 'content', outcome: 'empty', ask: 0, at: 5, ms: 5, cold: true };
  window.__loadAsk('atlas', 0);
  window.__loadPlace('atlas', () => p.body, { asked: true });
  await p.time.advance(300);
  assert.deepEqual(p.marks(), ['branches content'], 'a frame that has said nothing is no content');
  frame.__loadTiming = { views: [said] };
  window.__adoptTiming(said, 'repo-atlas.html');
  await p.time.advance(100);
  assert.deepEqual([...window.__loadTiming.views].filter((v) => v.view === 'atlas').map((v) => [v.outcome, v.frame]), [['empty', 'repo-atlas.html'], ['empty', undefined]]);
});

test('a place has one content for an opening, and the place opened next is the one timed', async (t) => {
  const p = await page(t), { window } = p, open = (k) => window.__loadPlace(k, () => p.body.querySelector('#' + k.slice(7)));
  p.put('<div id="a"></div><div id="b"></div>');
  open('floor: a'); await p.time.advance(300); open('floor: b');
  p.body.querySelector('#a').innerHTML = row(); p.body.querySelector('#b').innerHTML = row();
  await p.time.advance(100);
  assert.deepEqual(p.marks(), ['floor: b content']);
  assert.equal(window.__loadReady('floor: b', 'content', 'failed'), null);
  open('floor: b'); await p.time.advance(100);
  assert.deepEqual(p.marks(), ['floor: b content', 'floor: b content'], 'opened again, it is timed again');
});

test('an opening of a second or more is in the day\'s file with the reads under way, and a quick one only counted', async (t) => {
  const p = await page(t), { window } = p;
  window.__traffic.push({ t: Date.now() - 500, ms: 900, status: 200, url: 'https://api.github.com/a' }, { t: Date.now() + 300, ms: 0, status: 0, url: 'https://api.github.com/b' });
  window.__loadPlace('floor: prompts', () => p.body);
  await p.time.advance(1500); p.put(row()); await p.time.advance(100);
  p.window.__loadPlace('ring', () => p.body, { rows: 'p' }); await p.time.advance(100);
  const [slow, ...more] = p.today().openings;
  assert.equal(more.length, 0);
  assert.deepEqual([slow.view, slow.outcome, slow.reads, slow.visit], ['floor: prompts', 'content', 2, 'first']);
  near(slow.ms, 1500); near(slow.readMs, 1500);
});

test('the shell asks for a tab as its address changes, and not for the view that changed or the same address', () => {
  const asked = [], { shell, win } = makeShell();
  win.__loadPlace = (place, root, o) => asked.push([place, o.fresh]);
  const go = (view, mapTab) => { Object.assign(shell, { view, mapTab }); shell.syncUrl(); };
  go('map', 'tests'); go('map', 'kits'); go('map', 'kits'); go('lists', 'kits'); go('map', 'icons');
  assert.deepEqual(asked, [['map: kits', true]]);
});

test('a file is timed from the viewer\'s mount to its text, and a mode that cannot be loaded has failed', async (t) => {
  const b = browser(t, 1), { window } = await b.boot(0, { app: false });
  fakeLayout(window, { width: 300 });
  await startAlpine(window, ['lib/alpineComponents/viewer.js']);
  const files = () => [...window.__loadTiming.views].filter((v) => v.view === 'file').map((v) => [v.outcome, v.ms]);
  const { el, done } = await mount(window, "viewer({ bindStore: false, defaultMode: 'raw' })");
  await b.time.advance(800);
  const shown = el.__viewer.show('a.txt', 'some text', { repo: 'o/r', ref: 'main' });
  await b.time.advance(200); await shown; await b.time.advance(100);
  assert.equal(files()[0][0], 'content'); near(files()[0][1], 800);
  window.ViewRegistry.prepare = async () => { throw new Error('offline'); };
  const next = el.__viewer.show('b.txt', 'more', { repo: 'o/r', ref: 'main' });
  await b.time.advance(200); await next; await b.time.advance(100);
  assert.equal(files()[1][0], 'failed'); near(files()[1][1], 0);
  done();
});

// After the viewer's case: the launcher leaves timers of its own on the clock.
test('the launcher asks for each floor tab by its own rows, for the sidebar\'s tab and for the ring', async (t) => {
  const b = browser(t, 1), { window } = await b.boot(0, { app: false }), asked = [];
  window.__loadPlace = (place, root, o) => asked.push([place, o?.rows]);
  await startAlpine(window, ['lib/alpineComponents/fab.js']);
  const { data, done } = await mount(window, 'fab()');
  const tabs = [...FabParts.floorViews.map((v) => v.key), ...Object.keys(FLOOR_PARTS)].filter((k, i, a) => a.indexOf(k) === i);
  assert.deepEqual(Object.keys(FLOOR_ROWS).sort(), tabs.sort(), 'every tab of the panel says what its first content is');
  for (const k of ['new', 'finds', 'console']) data.openFloor(k);
  data.openFloor('finds');
  data.closeFloor();
  data.setTab('data');
  data.longPress();
  assert.deepEqual(asked, [['floor: new', FLOOR_ROWS.new], ['floor: finds', FLOOR_ROWS.finds], ['floor: finds', FLOOR_ROWS.finds], ['sidebar: data', undefined], ['ring', '[data-fab-radial-item]']]);
  done();
});

test('docs/unmarked-content.csv names places there are, each with a reason, and no more than before', () => {
  const csv = readFileSync(path.join(repoRoot, 'docs/unmarked-content.csv'), 'utf8').trim().split('\n').slice(1).map((l) => /^([^,]*),([^,]*),(.+)$/.exec(l));
  const declared = new Set(readFileSync(path.join(repoRoot, 'docs/view-models.csv'), 'utf8').split('\n').slice(1).map((l) => l.split(',')[0]));
  const views = new Set(readFileSync(path.join(repoRoot, 'docs/app-routes.csv'), 'utf8').split('\n').slice(1).map((l) => l.split(',')[0]));
  assert.ok(csv.every(Boolean), 'view, tab, why');
  const tools = new Set(FabParts.floorTools.map((x) => 'floor/' + x.key));
  for (const [, view, tab] of csv) {
    const place = tab === '*' ? view : view + '/' + tab;
    assert.ok(declared.has(place) || tools.has(place) || views.has(view), 'no place is ' + place);
  }
  for (const [, , , why] of csv) for (const [f] of why.matchAll(/\bpages\/[\w-]+\.html/g)) assert.ok(existsSync(path.join(repoRoot, f)), 'there is no ' + f);
  assert.ok(csv.length <= 7, csv.length + ' places mark nothing, and 7 did on 2026-12-30: mark the new one (gh-boot.js, __loadPlace)');
});
