// headlines.test.mjs — what newly works (inquiry reflect-progress-qskjlm,
// questions 6 and 7): kits/headlines.js checks a week file, groups lines by
// program and keeps acknowledged lines out of the open set, and the FAB's
// floor panel leads with a New page that lists the lines by program, counts
// those not yet acknowledged on its pill, and acknowledges through the New
// badge's review store. The week files live in web-tools-private; where a
// checkout sits beside this one, each is checked too.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { makeWindow, startAlpine, tick } from './bootstrap.mjs';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const win = { esc: s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]) };
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/repo-address.js'), 'utf8'))(win);
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/headlines.js'), 'utf8'))(win);
const H = win.Headlines;

const WEEK = {
  schema: 'progress-headlines/1', week: '2026-W49', from: '2026-11-30', to: '2026-12-06',
  headlines: [
    { id: 'docs-view', program: 'content', date: '2026-12-06', line: 'A Docs view lists every document.', prs: ['mehrlander/web-tools#1860'] },
    { id: 'digest', program: 'sessions', date: '2026-12-03', line: 'A progress digest by `day`.', prs: ['mehrlander/web-tools#1743', 'mehrlander/web-tools-private#262'] },
    { id: 'dock', program: 'content', date: '2026-12-04', line: 'Any view can dock.', prs: ['mehrlander/web-tools#1779'], look: 'https://mehrlander.github.io/web-tools/app/?view=docs' },
    { id: 'wiki', program: 'zeta', date: '2026-12-01', line: 'An unlisted program sorts last.', prs: ['mehrlander/web-tools#1'] },
  ],
};

test('a sound week file has no problems, and each kind of fault is named', () => {
  assert.deepEqual(H.check(WEEK), []);
  const bad = H.check({ ...WEEK, headlines: [
    { id: 'Bad Id', program: 'content', date: '2026-12-06', line: 'Fine.', prs: ['mehrlander/web-tools#1'] },
    { id: 'late', program: 'content', date: '2026-12-09', line: 'Outside the week.', prs: ['mehrlander/web-tools#1'] },
    { id: 'dash', program: 'content', date: '2026-12-01', line: 'One idea — then another.', prs: ['mehrlander/web-tools#1'] },
    { id: 'nopr', program: 'content', date: '2026-12-01', line: 'No pull request', prs: [] },
    { id: 'nopr', program: 'content', date: '2026-12-01', line: 'Twice.', prs: ['web-tools 12'] },
  ] });
  for (const want of ['Bad Id: id is not a slug', 'late: date is outside the week', 'dash: line has an em dash',
    'nopr: line is not one sentence', 'nopr: no pull request', 'nopr: duplicate id', 'web-tools 12 is not owner/repo#n'])
    assert.ok(bad.some(b => b.includes(want)), `names "${want}" in ${JSON.stringify(bad)}`);
  assert.ok(H.check({}).length >= 3, 'an empty object fails schema, week and dates');
});

test('lines flatten with their week and key, group by program in the declared order, and leave the open set once acknowledged', () => {
  const list = H.flatten([WEEK]);
  assert.equal(list.length, 4);
  assert.equal(list[0].key, 'headline 2026-W49/docs-view');
  assert.equal(list[0].from + ' ' + list[0].to, '2026-11-30 2026-12-06', 'each line carries its week\'s bounds');
  assert.ok(!/^[\w.-]+\/[\w.-]+#\d+ /.test(list[0].key), 'a key cannot collide with a New badge row\'s "<pr> <unit>"');
  const groups = H.byProgram(list);
  assert.deepEqual(groups.map(g => g.program), ['content', 'sessions', 'zeta']);
  assert.equal(groups[0].label, 'Content');
  assert.deepEqual(groups[0].rows.map(h => h.id), ['docs-view', 'dock'], 'newest first within a program');
  const open = H.open(list, { 'headline 2026-W49/dock': '2026-12-07T00:00:00Z' });
  assert.deepEqual(open.map(h => h.id), ['docs-view', 'digest', 'wiki']);
  assert.equal(H.pull('mehrlander/web-tools#1743').url, 'https://github.com/mehrlander/web-tools/pull/1743');
  assert.equal(H.prLabel('mehrlander/web-tools#1743'), '#1743');
  assert.equal(H.prLabel('mehrlander/web-tools-private#262'), 'private#262');
  assert.equal(H.lineHtml('a `b` <c>'), 'a <code>b</code> &lt;c&gt;');
});

test('load reads the newest week files from the registry folder, and a missing folder is an empty list', async () => {
  const older = { ...WEEK, week: '2026-W48', from: '2026-11-23', to: '2026-11-29', headlines: [{ ...WEEK.headlines[0], date: '2026-11-25' }] };
  const files = { '2026-W49.json': WEEK, '2026-W48.json': older, '2026-W47.json': older };
  const gh = {
    async req(p) { assert.match(p, /^contents\/progress\/headlines\?ref=main$/); return [...Object.keys(files), 'README.md'].map(name => ({ name })); },
    async get(p) { return { text: JSON.stringify(files[p.split('/').pop()]) }; },
  };
  const list = await H.load({ gh, weeks: 2 });
  assert.deepEqual([...new Set(list.map(h => h.week))], ['2026-W49', '2026-W48'], 'the two newest, newest first');
  const missing = { async req() { const e = new Error('Not Found'); e.status = 404; throw e; } };
  assert.deepEqual(await H.load({ gh: missing }), []);
  assert.deepEqual(await H.load({}), []);
});

const SIBLING = path.join(repoRoot, '..', 'web-tools-private', 'progress', 'headlines');
test('each week file in a web-tools-private checkout beside this one is sound', { skip: !existsSync(SIBLING) && 'no web-tools-private checkout beside this one' }, () => {
  const names = readdirSync(SIBLING).filter(n => /^\d{4}-W\d{2}\.json$/.test(n));
  assert.ok(names.length);
  for (const n of names) {
    const doc = JSON.parse(readFileSync(path.join(SIBLING, n), 'utf8'));
    assert.deepEqual(H.check(doc), [], n);
    assert.equal(doc.week + '.json', n, `${n}: the week names the file`);
  }
});

// ── The floor panel's New page ───────────────────────────────────────────
const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/peek.js', 'lib/kits/swipe-deck.js',
  'lib/kits/repo-address.js', 'lib/kits/new-material.js', 'lib/kits/headlines.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
]);

test('the New page lists the lines by program, reads the same acknowledged or not, and a right-click acknowledges a line to the shared store', async () => {
  const saved = [];
  let stored = { 'headline 2026-W49/dock': '2026-12-07T00:00:00Z' };
  window.GH = class {
    constructor(o) { this.o = o; }
    async req(p) { if (p.startsWith('contents/progress/headlines')) return [{ name: '2026-W49.json' }]; throw Object.assign(new Error('no'), { status: 404 }); }
    async get(p) {
      if (p === 'progress/headlines/2026-W49.json') return { text: JSON.stringify(WEEK) };
      if (p === 'reviews/new-material.json') return { text: JSON.stringify({ reviewed: stored }) };
      throw Object.assign(new Error('no'), { status: 404 });
    }
    async save(p, body, msg) { saved.push({ p, msg, o: this.o }); stored = { ...body.reviewed }; }
  };
  window.GH.FRESH = { cache: 'no-store' };
  const host = window.document.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const d = Alpine.$data(host.firstElementChild);
  try {
    d._savedToken = () => 'tok';
    d.openFloor('new'); await tick(3);
    await d.loadNews(true); await tick(3);
    assert.equal(d.newsKind, 'shared', 'with a token, acknowledgements go to the registry');
    assert.equal(d.newsWeeks, '11/30 to 12/6', 'the head names the week, not the lines\' dates');
    const page = host.querySelector('[data-fab-floor-page="new"]');
    assert.deepEqual([...page.querySelectorAll('[data-fab-news-program]')].map(s => s.dataset.fabNewsProgram), ['content', 'sessions', 'zeta']);
    const rows = [...page.querySelectorAll('[data-fab-news-row]')];
    assert.equal(rows.length, 4, 'every line shows, acknowledged or not');
    assert.deepEqual(rows.map(r => r.dataset.acked), ['no', 'yes', 'no', 'no'], 'the acknowledged line is marked, in its program\'s place');
    assert.match(rows[2].innerHTML, /<code>day<\/code>/, 'code spans draw as code');
    assert.doesNotMatch(page.innerHTML, /#\d{3}/, 'no pull request numbers on the page');
    assert.equal(page.querySelectorAll('[data-fab-news-head], [data-fab-news-ack], [data-fab-news-all]').length, 0, 'nothing on the page is about acknowledging');
    assert.equal(rows[0].className, rows[1].className, 'an acknowledged row is drawn as an open one is');
    const pill = host.querySelector('[data-fab-bottom-new]');
    assert.equal(pill.getAttribute('aria-selected'), 'true');
    assert.equal(pill.querySelector('[data-fab-news-count]').textContent, '3');
    window.__app = { newsWaiting: 0 }; d._newsTell();
    assert.equal(window.__app.newsWaiting, 3, 'the FAB tells the app header how many lines wait');
    rows[0].dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true })); await tick(3);
    await new Promise(r => window.setTimeout(r, 10)); await tick(2);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].p, 'reviews/new-material.json');
    assert.equal(saved[0].o.repo, 'mehrlander/web-tools-private');
    assert.ok(stored['headline 2026-W49/docs-view'], 'the line is in the store');
    assert.ok(stored['headline 2026-W49/dock'], 'and the earlier acknowledgement is kept');
    assert.equal(pill.querySelector('[data-fab-news-count]').textContent, '2');
    await d.newsAck(d.newsOpen); await tick(3);
    await new Promise(r => window.setTimeout(r, 10)); await tick(2);
    assert.equal(d.newsOpen.length, 0, 'acknowledging the rest empties the open set');
    assert.equal(window.__app.newsWaiting, 0, 'and the header hears it');
    const count = pill.querySelector('[data-fab-news-count]');
    for (let i = 0; i < 20 && count.style.display !== 'none'; i++) { await new Promise(r => window.setTimeout(r, 10)); await tick(1); }
    assert.equal(count.style.display, 'none', 'and the count goes');
  } finally { host.remove(); delete window.__app; }
});

test('a headline\'s pills come from its pull requests\' files: app views, pages, another repo\'s app, and its look', async () => {
  const host = window.document.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const d = Alpine.$data(host.firstElementChild);
  const files = {
    'mehrlander/web-tools#1': ['lib/alpineComponents/docs-view.js', 'pages/branch.html', 'docs/fab.md', 'dist/app.js'],
    'mehrlander/web-tools#2': ['lib/alpineComponents/docs-view.js'],
    'mehrlander/budget-drs#7': ['cem/x.html', 'data/b.csv'],
  };
  try {
    d._prFiles = async (pr) => files[pr] || [];
    d._routeManifest = async () => ({ shell: 'app/index.html', routes: [
      { key: 'docs', label: 'Docs', files: ['lib/alpineComponents/docs-view.js'], tabs: [] },
      { key: 'map', label: 'Map', files: ['lib/alpineComponents/map.js'], tabs: [] }] });
    window.routeActivity = window.routeActivity || {
      routesTouched: (m, paths) => ({ on: m.routes.filter(r => r.files.some(f => paths.includes(f))), near: [] }),
      viewUrl: (r) => 'https://mehrlander.github.io/web-tools/app/?view=' + r.key };
    d._repoTone = async (repo) => repo === 'mehrlander/budget-drs' ? 'emerald' : '';
    d._hubPageTitles = async () => ({ 'pages/branch.html': 'Branch' });
    d._repoPageTitles = async () => ({});
    d.newsList = [{ key: 'headline W/a', prs: ['mehrlander/web-tools#1', 'mehrlander/web-tools#2', 'mehrlander/budget-drs#7'], look: 'https://mehrlander.github.io/web-tools/app/?view=map' }];
    await d._newsTargetsLoad('tok');
    const t = d.newsTargets['headline W/a'];
    assert.equal(t.map(x => x.kind + ':' + x.label).join(), 'view:Map,view:Docs,page:Branch,app:budget-drs · cem/x', 'a page reads by its title, and keeps its slug without one');
    assert.match(d.newsPillClass(t[1]), /bg-primary\/10/, 'a view wears the route chip\'s light blue');
    assert.match(d.newsPillClass(t[3]), /emerald/, 'another repo\'s app wears its tone');
    assert.match(d.newsPillClass(t[2]), /bg-base-200/, 'a page of this app is neutral');
  } finally { host.remove(); }
});

test('without a token the New page says why it is empty', async () => {
  const host = window.document.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const d = Alpine.$data(host.firstElementChild);
  try {
    d._savedToken = () => '';
    await d.loadNews(true); await tick(2);
    assert.match(d.newsError, /Save a GitHub token/);
  } finally { host.remove(); }
});

test('a row without pills keeps its date on the sentence line, and a row with pills on the pill line', async () => {
  const host = window.document.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const d = Alpine.$data(host.firstElementChild);
  try {
    d.loadNews = async () => {};
    const H = (id) => ({ id, program: 'content', date: '2026-12-06', line: 'A line ' + id, prs: [], week: '2026-W49', key: 'headline 2026-W49/' + id });
    d.newsList = [H('bare'), H('pilled')];
    d.newsTargets = { 'headline 2026-W49/pilled': [{ id: 'view:map', kind: 'view', label: 'Map', url: '#', title: 'Map' }] };
    d.openFloor('new');
    await tick(3); await new Promise(r => setTimeout(r, 30));
    const rows = [...host.querySelectorAll('[data-fab-news-row]')];
    const seen = (el, row) => { for (let e = el; e && e !== row; e = e.parentElement) if (e.style.display === 'none') return false; return true; };
    const shownDate = (row) => [...row.querySelectorAll('[data-fab-news-date]')].filter(el => seen(el, row));
    const [bare, pilled] = rows;
    assert.equal(shownDate(bare).length, 1);
    assert.equal(shownDate(bare)[0].parentElement, bare.firstElementChild, 'beside the sentence, not on a line of its own');
    assert.equal(bare.children[1].style.display, 'none', 'no empty pill line');
    assert.equal(shownDate(pilled).length, 1);
    assert.ok(shownDate(pilled)[0].parentElement.querySelector('[data-fab-news-pill]'), 'on the pill line');
  } finally { host.remove(); }
});
