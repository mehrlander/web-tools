// The Program view keeps its parts in files of their own, opened as they are shown
// (lib/alpineComponents/program.js, PROGRAM_PARTS; window.viewParts opens them).
//
// program.js is the masthead, the tab row and what their counts read. holdParts
// (part-facts.mjs) keeps it one and keeps the parts reachable. The cases after it
// start a view with none of the files in: each part opens when it is first shown,
// once, and reads what it alone draws then; a late one draws when it lands, and one
// that does not load says so and opens at the next ask. program-view.test.mjs holds
// what the parts draw, with their files in the window already.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { marked } from 'marked';
import createDOMPurify from 'dompurify';
import { makeWindow, mount, readerSees, repoRoot, runLib, startAlpine, until, STATE_FILES } from './bootstrap.mjs';
import { blobSha, fakeGH } from './fake-gh.mjs';
import { holdParts } from './part-facts.mjs';
import { PROGRAM, PROGRAM_PARTS, PROGRAMS } from './program-source.mjs';

holdParts(test, { component: PROGRAM, table: PROGRAM_PARTS, loads: ['kits/title-tip.js', 'kits/notes.js', 'kits/panel-tip.js'],
  kits: readdirSync(path.join(repoRoot, 'lib/kits')).filter(f => /^program-.*\.js$/.test(f)).map(f => 'lib/kits/' + f) });

// ── A view that starts with none of them ─────────────────────────────────────
const HOME = 'mehrlander/web-tools-private', AT = HOME + ':';
const program = (name) => ({ name, label: name, path: 'programs/' + name, watches: ['docs/a.md'], context: [AT + 'programs/' + name + '/memory.json'], measures: [HOME + '@main:state/m.json'],
  areas: [{ name: 'Forms', panels: [{ kind: 'breakdown', registry: 'docs/r.csv', by: 'kind' }, { kind: 'measure' }] }] });
const charter = ['# A charter', '', '## Plots', '', '| Plot | Covers |', '| --- | --- |', '| Forms | [a](../../docs/a.md) |', '',
  '## Measures', '', '| Area | Measure | Working means |', '| --- | --- | --- |', '| Forms | `state/m.json` | less |', ''].join('\n');
const inquiry = '---\nid: a\ntitle: An inquiry\nstatus: open\nprogram: one\n---\n';
const gh = fakeGH({
  files: Object.fromEntries(Object.entries({
    '.web-tools.json': { programs: [program('one'), program('two'), { ...program('sessions'), session: 'session_01abc' }] },
    'programs/one/README.md': charter, 'programs/two/README.md': charter, 'programs/sessions/README.md': charter,
    'programs/one/brief.json': { mission: 'What it is for.', plots: { Forms: 'A line.' } },
    'programs/one/memory.json': { insights: [], owner: [{ id: 'a1', text: 'Likes short rows.', seen: ['2026-12-24'] }], mistakes: [] },
    'state/m.json': { states: { ok: 'Closed', open: 'Open' }, days: [{ day: '2026-11-03', closings: { ok: 3, open: 1 } }] },
    'docs/r.csv': 'kind,path\nskill,a\nscript,b\n', 'inquiries/a.md': inquiry,
    'notes/notes.jsonl': JSON.stringify({ id: 'n1', at: '2026-12-24T18:00:00Z', author: 'owner', about: AT + 'programs/one/README.md', text: 'The first note' }) + '\n',
    'progress/index.json': { daily: [{ label: '2026-12-02', path: 'progress/d.json', counts: { one: 1 } }], weekly: [] },
    'progress/d.json': { items: [{ kind: 'note', at: '2026-12-02', title: 'x', text: 'Moved', programs: ['one'] }] },
  }).map(([p, v]) => [AT + p, v])),
  answers: { 'git/ref/heads/main': { object: { sha: 'b'.repeat(40) } }, '/user': { login: 'me' }, 'GET git/trees/main:inquiries': { tree: [{ type: 'blob', path: 'a.md', sha: blobSha(inquiry) }] },
    commits: [{ sha: 'a'.repeat(40), commit: { message: 'A change', committer: { date: new Date(Date.now() - 36e5).toISOString() } } }] },
});
const { window, problems } = makeWindow({ url: 'https://localhost/web-tools/app/' });
const document = window.document;
Object.assign(window, { marked, DOMPurify: createDOMPurify(window), TOKEN: 't', GH: gh.GH });
const asked = [], said = [], noted = [];
const here = async (p) => { runLib(window, 'lib/' + p); };
let load = here;
window.gh = { load: (p, o) => { asked.push([p, o]); return load(p); } };
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', ...STATE_FILES, 'lib/alpine-bundle.js', 'lib/kits/csv.js', 'lib/kits/map-ui.js',
  'lib/kits/inquiry-records.js', 'lib/kits/user-calls.js', 'lib/kits/notes.js', PROGRAMS, PROGRAM]);
Alpine.store('toast', (icon, text) => { said.push(text); });
window.__note = (e, at) => noted.push([at.where, at.why]);
const shell = window.__app = Alpine.reactive({ _authState: 'auth', programName: '', programTab: '', programArea: '', programBoard: '', programPick: '',
  estateConfigs: {}, estateHidden: [], REGISTRY_REPO: HOME, hasToken() { return this._authState === 'auth'; } });
const parts = () => asked.map(([p]) => p).filter(p => p.startsWith('kits/program-')).map(p => /program-(\w+)/.exec(p)[1]);
const read = (re) => gh.reads.filter(r => re.test(r)).length;
// A view at an address, no part's file in the window yet, and `loader` to bring one.
const open = async (name = 'one', tab = 'changes', loader = here) => {
  for (const p of Object.values(PROGRAM_PARTS)) delete window[p.ns];
  window.GH._memo?.clear();
  load = loader; asked.length = said.length = noted.length = gh.reads.length = 0;
  Object.assign(shell, { programName: name, programTab: tab, programBoard: '' });
  const m = await mount(window, 'program()'), d = m.data;
  await until(() => !d.loading && (!name || d.page && d.charterOf(d.page).state === 'ok' && d.notesOf(d.page).state === 'ok' && d.activityOf(d.page).state === 'ok'), 'the page');
  return { ...m, d, p: d.page, $: (s) => m.el.querySelector(s), sees: (s) => { const e = m.el.querySelector(s); return e ? readerSees(e).replace(/\s+/g, ' ') : ''; } };
};
const errorLine = (v) => [...v.el.querySelectorAll('[data-part-error]')].find(e => e.style.display !== 'none' && !e.closest('[style*="display: none"]'));   // one in the tab in view

test('a program opened at Changes asks for no part, and reads nothing another tab alone draws', async () => {
  const v = await open();
  try {
    await until(() => v.sees('[data-program-commits]').includes('A change'), 'the commits');
    assert.deepEqual(parts(), []);
    assert.equal(read(/brief\.json|r\.csv|m\.json|progress/), 0);
    assert.deepEqual(['changes', 'tasks'].map(k => v.d.tabCount(v.p, k)), [1, 1], 'its tabs still count');
  } finally { v.done(); }
});

test('each tab brings its part and its reads when it is first shown, once', async () => {
  const v = await open();
  const go = async (tab, drawn) => { shell.programTab = tab; await until(() => drawn(), tab); };
  try {
    await go('areas', () => v.sees('[data-program-areas]').includes('A line.') && v.$('[data-program-brief-switch]'));
    assert.deepEqual(parts(), ['plots', 'measures', 'talk'], 'the tiles draw measures too, with the messages under them');
    await until(() => v.$('[data-breakdown-group]') && v.$('[data-area-measure] [data-week]'), 'its panels');
    assert.deepEqual([read(/brief/), read(/r\.csv/), read(/m\.json/), read(/progress/)], [1, 1, 1, 0]);
    await go('measures', () => v.$('[data-program-measures] [data-program-measure]'));
    await go('progress', () => v.sees('[data-program-progress]').includes('Moved'));
    await go('memory', () => v.sees('[data-program-memory]').includes('Likes short rows.'));
    await go('areas', () => v.sees('[data-program-talk]').includes('The first note'));
    assert.deepEqual(parts(), ['plots', 'measures', 'talk', 'progress', 'memory']);
    assert.equal(read(/memory\.json/), 1);
    assert.equal(read(/brief|r\.csv|m\.json/), 3, 'and nothing is read again');
  } finally { v.done(); }
});

test('what the reader did in a tab is there when they come back to it', async () => {
  const v = await open('one', 'areas');
  try {
    await until(() => v.$('[data-program-talk]'), 'Talk');
    v.d.openCompose('new');
    v.d.compose.text = 'Half a thought';
    await until(() => v.$('[data-talk-compose-text]'), 'the composer');
    shell.programTab = 'measures';
    await until(() => v.$('[data-program-measure]') && v.d.measureView(v.p.measures[0]), 'the measures');
    v.d.measureMark[v.p.measures[0]] = 'open';
    shell.programTab = 'areas';
    await until(() => v.sees('[data-program-talk]').includes('The first note'), 'the messages again');
    assert.equal(v.$('[data-talk-compose-text]').value, 'Half a thought');
    shell.programTab = 'measures';
    await until(() => v.$('[data-program-measures] [aria-checked="true"]')?.textContent.includes('Open'), 'the marked category');
  } finally { v.done(); }
});

test('the side panel is drawn where it shows, and showing it draws no tile again', async () => {
  const v = await open('one', 'areas');
  try {
    await until(() => v.$('[data-program-area]'), 'the tile');
    assert.equal(v.$('[data-program-rail] section'), null, 'a narrow pane draws none of it');
    const tile = v.$('[data-program-area]');
    v.d.railOn = true;
    await until(() => v.$('[data-rail-commit]'), 'the commits beside the tiles');
    assert.deepEqual(parts(), ['plots', 'measures', 'talk', 'rail']);
    assert.equal(v.$('[data-program-area]'), tile, 'the same tile');
  } finally { v.done(); }
});

test('the list of programs and the session search are asked for where they are shown', async () => {
  const list = await open('');
  try {
    await until(() => list.el.querySelectorAll('[data-compare-program]').length === 3, 'the list');
    assert.deepEqual(parts().sort(), ['list', 'measures']);
  } finally { list.done(); }
  const v = await open('sessions');
  try {
    await until(() => v.$('[data-program-search-input]'), 'the search box');
    assert.deepEqual(parts(), ['search']);
  } finally { v.done(); }
});

test('a part that lands after the reader has left its tab is there when they return, asked for once', async () => {
  let arrive; const held = new Promise(r => { arrive = r; });
  const v = await open('one', 'memory', async (p) => { if (/program-memory/.test(p)) await held; return here(p); });
  try {
    await until(() => parts().includes('memory'), 'Memory to be asked for');
    shell.programTab = 'changes';
    await until(() => v.sees('[data-program-commits]').includes('A change'), 'the tab in view');
    arrive();
    await until(() => v.$('[data-program-memory]'), 'the part');
    assert.equal(v.sees('[data-program-memory]'), '', 'with none of Memory over it');
    shell.programTab = 'memory';
    await until(() => v.sees('[data-program-memory]').includes('Likes short rows.'), 'Memory');
    assert.deepEqual(parts(), ['memory']);
  } finally { arrive(); v.done(); }
});

test('a tab whose file did not load says so, and opens on the button or the next visit', async () => {
  let fail = true;
  const v = await open('one', 'areas', async (p) => { if (fail && /plots|progress/.test(p)) throw new Error('offline'); return here(p); });
  try {
    await until(() => errorLine(v), 'the line');
    assert.match(errorLine(v).textContent, /The plots did not load: offline/);
    assert.deepEqual(said, ['The plots did not load: offline']);
    assert.deepEqual(noted, [['alpineComponents/program.js', 'The plots did not load']]);
    shell.programTab = 'progress';
    await until(() => errorLine(v)?.textContent.includes('The progress digests'), 'the other failure, in its own tab');
    shell.programTab = 'areas';
    await until(() => errorLine(v)?.textContent.includes('The plots') && said.length === 3, 'a visit asks again');
    fail = false;
    errorLine(v).querySelector('button').click();
    await until(() => v.$('[data-program-area]') && !errorLine(v), 'the tiles, and the line gone');
    shell.programTab = 'progress';
    await until(() => v.sees('[data-program-progress]').includes('Moved'), 'the digest');
    assert.ok(asked.filter(([p]) => /plots/.test(p)).every(([, o]) => o?.retry), 'the loader is told it is another try');
  } finally { v.done(); }
});

test('the charter opens at the tap that brings its deck, and at the next where that failed; a board the address names opens at once', async () => {
  const opened = [];
  window.swipeDeck = { open: (o) => { opened.push(o.title); return { close() { opened.pop(); } }; } };
  window.IdeaBoard = {};
  let fail = true;
  const v = await open('one', 'changes', async (p) => { if (fail && /decks/.test(p)) throw new Error('offline'); if (!/swipe-deck/.test(p)) return here(p); });
  try {
    await until(() => v.sees('[data-program-commits]').includes('A change'), 'the commits');
    assert.deepEqual(parts(), [], 'an address with no board asks for none');
    v.$('[data-program-charter-open]').click();
    await until(() => said.length, 'the failure');
    assert.deepEqual([said[0], opened.length], ['The file reader did not load: offline', 0]);
    fail = false;
    v.$('[data-program-charter-open]').click();
    await until(() => opened.length, 'the charter');
    assert.equal(opened[0], 'one');
    shell.programBoard = 'x/y:a.json';
    await until(() => opened.length === 2, 'the board');
    assert.equal(opened[1], 'Idea board');
    shell.programBoard = '';
    await until(() => opened.length === 1, 'the board to close');
  } finally { shell.programBoard = ''; v.done(); delete window.swipeDeck; delete window.IdeaBoard; }
});

test('all of it stayed quiet', () => assert.deepEqual(problems, []));
