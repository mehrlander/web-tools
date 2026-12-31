// What the Program view (lib/alpineComponents/program.js) shows when its reads
// are refused, slow or partly refused, and what Read again asks GitHub for.
// program-view.test.mjs holds what the page draws when every read answers.

import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { marked } from 'marked';
import createDOMPurify from 'dompurify';
import { makeWindow, mount, readerSees, runLib, startAlpine, until, STATE_FILES } from './bootstrap.mjs';
import { openProgramParts, PROGRAM_FILES } from './program-source.mjs';
import { blobSha, fakeGH } from './fake-gh.mjs';

process.env.TZ = 'America/Los_Angeles';
const HOME = 'mehrlander/web-tools-private', AT = HOME + ':', HEAD = 'a'.repeat(40);
// How many cases have run: main moves for each, past every path here.
let turn = 0;
const commit = (sha, message, at = new Date(Date.now() - 36e5).toISOString()) => ({ sha: sha.padEnd(40, '0'), commit: { message, committer: { date: at } } });
const charter = (...links) => ['# A charter', '', '## Plots', '', '| Plot | Covers |', '| --- | --- |',
  '| Forms | ' + links.map(l => '[x](../../' + l + ')').join(' and ') + ' |', ''].join('\n');
const program = (name, watches) => ({ name, label: name, path: 'programs/' + name, watches });
const FILES = {
  '.web-tools.json': { programs: [program('one', ['docs/a.md', 'docs/b.md']), { ...program('two', ['docs/c.md']), icon: 'programs/two/icon.svg' }] },
  'programs/one/README.md': charter('docs/a.md', 'docs/b.md'), 'programs/two/README.md': charter('docs/c.md'),
  'programs/one/brief.json': { mission: 'What it is for.', plots: { Forms: 'A line.' } },
  'programs/two/icon.svg': '<svg xmlns="http://www.w3.org/2000/svg" fill="#0891b2"/>',
  'inquiries/a.md': '---\nid: a\ntitle: An inquiry\nstatus: open\nprogram: one\n---\n',
  'inquiries/b.json': '{ "id": "b", "title": "Another", "status": "open", "program": "one" }',
  'notes/notes.jsonl': JSON.stringify({ id: 'n1', at: '2026-12-24T03:00:00Z', author: 'owner', about: AT + 'programs/one/README.md', text: 'The first note' }) + '\n',
  'progress/index.json': { daily: [{ label: '2026-12-02', path: 'progress/d.json', counts: { one: 1 } }], weekly: [] },
  'progress/d.json': { items: [{ kind: 'note', at: '2026-12-02', title: 'x', text: 'Moved', programs: ['one'] }] },
};
const gh = fakeGH({
  files: Object.fromEntries(Object.entries(FILES).map(([p, v]) => [AT + p, v])),
  answers: { 'git/ref/heads/main': () => ({ object: { sha: String(turn).padStart(40, 'b') } }),
    'compare/**': { status: 'ahead', files: ['a', 'b', 'c'].map(f => ({ filename: 'docs/' + f + '.md' })) },
    commits: r => [commit(r.query.path.slice(5, 6) + '1', 'To ' + r.query.path)], '/user': { login: 'me' } },
});
gh.answers['GET git/trees/main:inquiries'] = { tree: Object.keys(FILES).filter(p => p.startsWith('inquiries/')).map(p => ({ type: 'blob', path: p.slice(10), sha: blobSha(FILES[p]) })) };
const { window } = makeWindow({ url: 'https://localhost/web-tools/app/' });
Object.assign(window, { marked, DOMPurify: createDOMPurify(window) });
window.TOKEN = 't';
window.GH = gh.GH;
let refusedKit = '';
window.gh = { load: async p => { if (p === refusedKit) throw new Error(p + ' did not load'); runLib(window, 'lib/' + p); } };
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', ...STATE_FILES, 'lib/alpine-bundle.js', 'lib/kits/repo-address.js', 'lib/kits/csv.js', 'lib/kits/map-ui.js',
  'lib/kits/inquiry-records.js', 'lib/kits/user-calls.js', ...PROGRAM_FILES]);
const shell = window.__app = Alpine.reactive({ _authState: 'auth', programName: 'one', programTab: '', programArea: '', programBoard: '', programPick: '',
  estateConfigs: {}, estateHidden: [], REGISTRY_REPO: HOME, hasToken(){ return this._authState === 'auth'; } });
const noted = [];
window.__note = (e, { why }) => noted.push(why);

const stored = { ...gh.files }, answered = { ...gh.answers };
let page = null;
const open = async ({ name = 'one', tab = '', ready = 'the page to be read' } = {}) => {
  Object.assign(shell, { programName: name, programTab: tab });
  page = await mount(window, 'program()');
  if (ready) await until(idle, ready);
  return page;
};
// The page is read once what its tabs count and what the shown one draws alone are.
const idle = () => {
  const d = page.data, p = d.page, own = p && { areas: 'briefOf', progress: 'progressIndex' }[d.tabOf(p)];
  if (!p || d.loading || own && !d[own]) return false;
  return [d.charterOf(p), d.commitsOf(p), d.activityOf(p), d.notesOf(p), d.inquiries(), ...own ? [d[own](p)] : []].every(x => x.state !== 'loading');
};
const sees = (part = '') => readerSees(part ? page.el.querySelector(part) : page.el).replace(/\s+/g, ' ');
afterEach(async () => {
  page?.done(); page = null; turn++; noted.length = 0; refusedKit = '';
  for (const k of Object.keys(gh.files)) delete gh.files[k];
  Object.assign(gh.files, stored); Object.assign(gh.answers, answered);
  window.GH._memo.clear();
  await window.InquiryRecords.readAll(new window.GH({ token: 't', repo: HOME }), { fresh: true }).catch(() => {});
});

test('while the declarations are read the page names no program missing, and one that is not declared is named once they are', async () => {
  let land;
  gh.files[AT + '.web-tools.json'] = () => new Promise(done => { land = () => done(stored[AT + '.web-tools.json']); });
  await open({ name: 'absent', ready: '' });
  await until(() => land, 'the read');
  assert.match(sees(), /Loading programs/);
  assert.doesNotMatch(sees(), /No program is named/);
  land();
  await until(() => /No program is named absent/.test(sees()), 'the missing program');
  assert.equal(gh.reads.filter(r => r.endsWith(':.web-tools.json')).length, 1, 'the one file that declares programs is read, once');
});

test('declarations that could not be read are said to be unread, and a tap reads them again', async () => {
  gh.files[AT + '.web-tools.json'] = 403;
  await open({ ready: '' });
  await until(() => /The programs could not be read: GitHub refused the read \(403\)/.test(sees()), 'the refusal');
  assert.doesNotMatch(sees(), /No program is named/);
  assert.equal(noted.length, 1);
  Object.assign(gh.files, stored);
  page.data.refresh();
  await until(idle, 'the page');
  assert.doesNotMatch(sees(), /could not be read/);
});

test('a brief, a digest or the inquiries that could not be read say so', async () => {
  await open();
  Object.assign(gh.files, { [AT + 'programs/one/brief.json']: 500, [AT + 'progress/d.json']: 500 });
  gh.answers['GET git/trees/main:inquiries'] = 502;
  await page.data.refresh();
  await until(idle, 'the page read again');
  await until(() => /The brief could not be read: GitHub had a fault of its own \(500\)/.test(sees()), 'the brief\'s failure');
  shell.programTab = 'progress';
  await until(() => /GitHub had a fault of its own \(500\)/.test(sees('[data-program-progress]')), 'the digest\'s failure');
  shell.programTab = 'tasks';
  await until(() => /GitHub had a fault of its own \(502\)/.test(sees('[data-program-tasks]')), 'the inquiries\' failure');
  assert.equal(page.data.tabOf(page.data.page), 'tasks', 'the tab stays');
  assert.equal(noted.length, 3);
});

test('paths that could not be read leave a count of those that were, and no plot reads as quiet for want of one', async () => {
  gh.answers.commits = r => r.query.path === 'docs/b.md' ? 403 : answered.commits(r);
  await open({ tab: 'changes' });
  const { data, el } = page, p = data.page;
  await until(() => /From 1 of 2 paths/.test(sees('[data-program-commits]')), 'the count of paths read');
  assert.match(el.querySelector('[data-program-commits] [data-title-tip]').dataset.titleTip, /docs\/b\.md: GitHub refused the read \(403\)/);
  await openProgramParts(data, 'areas');
  assert.equal(data.areaState(p, data.charterOf(p).areas[0]), 'unread');
  assert.equal(data.commitsOf(p).rows.length, 1);
  assert.deepEqual(noted, Array(2).fill('1 path could not be read: b.md'), 'once a read');
});

test('the changes run newest first over every watched path, and a commit to two of them is one row', async () => {
  const at = h => new Date(Date.now() - h * 36e5).toISOString();
  gh.answers.commits = r => r.query.path === 'docs/a.md' ? [commit('a2', 'Second', at(2)), commit('ab', 'Both', at(4))] : [commit('b1', 'First', at(1)), commit('b3', 'Third', at(3)), commit('ab', 'Both', at(4))];
  await open({ tab: 'changes' });
  const { data } = page, { rows } = data.commitsOf(data.page);
  assert.deepEqual([...rows].map(r => r.subject), ['First', 'Second', 'Third', 'Both']);
  assert.deepEqual([...rows.at(-1).paths].sort(), ['docs/a.md', 'docs/b.md']);
  await until(() => /First.*Second.*Third.*Both/s.test(sees('[data-program-commits]')), 'the rows in that order');
});

test('a note written anywhere on the page reaches the messages under the plots, on the reader\'s own day', async () => {
  await open({ tab: 'areas' });
  await until(() => page.el.querySelectorAll('[data-talk-thread]').length === 1, 'the thread');
  assert.match(sees(), /owner Wed, Dec 23/, '03:00 UTC is the evening before in Los Angeles');
  const N = window.Notes;
  await N.append(new window.GH({ token: 't', repo: HOME, ref: 'main' }), N.make({ author: 'owner', about: AT + 'programs/one/README.md', text: 'From the floor panel' }));
  await until(() => /From the floor panel/.test(sees()), 'the new note');
});

test('a note that could not be saved stays in the box, with the reason', async () => {
  await open({ tab: 'areas' });
  for (const [status, why] of [[403, /403/], [0, /Failed to fetch|did not answer/]]) {
    page.data.openCompose('new');
    page.data.compose.text = 'My words';
    gh.answers['PUT contents/notes/notes.jsonl'] = status;
    await page.data.post(page.data.page);
    assert.equal(page.data.compose.text, 'My words');
    assert.match(page.data.compose.err, why);
    assert.equal(page.data.compose.busy, false);
    page.data.openCompose('new');
  }
  delete gh.answers['PUT contents/notes/notes.jsonl'];
});

test('Read again asks GitHub itself, once for each address, whatever the page had read', async () => {
  await open();
  const from = gh.requests.length;
  turn++;
  gh.files[AT + 'programs/one/brief.json'] = { mission: 'A newer mission.' };
  await page.data.refresh();
  await until(idle, 'the page read again');
  const asked = gh.requests.slice(from).filter(r => !/git\/blobs/.test(r.path));
  const urls = asked.map(r => r.path + '?' + JSON.stringify(r.query));
  assert.deepEqual(urls.filter((u, i) => urls.indexOf(u) !== i), [], 'no address twice');
  assert.ok(asked.length > 10 && asked.every(r => r.cache === 'no-store'), 'none from a cache');
  await until(() => page.el.querySelector('[data-program-mission]').textContent === 'A newer mission.', 'the brief as it is now');
});

test('a refresh of the estate\'s config reads the open program again only where its declaration changed', async () => {
  await open();
  const from = gh.requests.length, refreshed = () => window.document.dispatchEvent(new window.CustomEvent('web-tools:configs-refreshed'));
  refreshed();
  await until(() => !page.data.loading && gh.requests.length > from, 'the declarations');
  assert.deepEqual(gh.requests.slice(from).map(r => r.path), ['contents/.web-tools.json']);
  gh.files[AT + '.web-tools.json'] = { programs: [program('one', ['docs/c.md'])] };
  refreshed();
  await until(() => idle() && page.data.commitsOf(page.data.page).rows.some(c => c.subject === 'To docs/c.md'), 'the newly watched path');
});

test('commits are asked for at the head they are kept under, and two programs keep theirs side by side', async () => {
  const P = window.Programs, kept = new Map(), heads = [], read = [];
  const store = { getMany: async ks => new Map(ks.filter(k => kept.has(k)).map(k => [k, kept.get(k)])), putMany: async es => { for (const [k, v] of es) kept.set(k, v); } };
  const run = (...paths) => P.pathReads({ key: 'k', paths, store, head: async () => HEAD, changed: async () => [], read: async (p, head) => { read.push(p); heads.push(head); return []; } });
  await run('a', 'b'); await run('c');
  assert.equal((await run('a', 'b')).reads, 0);
  assert.deepEqual([read, [...new Set(heads)]], [['a', 'b', 'c'], [HEAD]]);
});

test('a panel, a board or a mark whose first load fails opens at the next try', async () => {
  gh.files[AT + 'programs/two/icon.svg'] = 0;
  await open({ name: 'two' });
  await until(() => noted.includes('The program two shows a stock icon'), 'the mark\'s failure');
  const { data } = page, mark = page.el.querySelector('h1'), now = window.Date.now;
  refusedKit = 'kits/panel-tip.js';
  window.PanelTip = undefined;
  await data.toggleChartTip('k', mark, { title: 'A mark' });
  assert.equal(data.chartTip, null);
  assert.ok(noted.includes('The panel of a chart mark did not open'));
  refusedKit = 'kits/swipe-deck.js';
  shell.programBoard = 'x/y:a.json';
  await until(() => /The idea board did not open/.test(sees()), 'the board\'s failure');
  refusedKit = '';
  Object.assign(gh.files, stored);
  window.PanelTip = undefined;
  await Promise.all([data.toggleChartTip('a', mark, { title: 'A mark' }), data.toggleChartTip('b', mark, { title: 'Another mark' })]);
  await until(() => /Another mark/.test(sees()), 'the panel of a tap made while the kit loads');
  window.Date.now = () => now() + 61_000;
  try { await until(() => window.Programs.iconSrc(data.page), 'the mark'); } finally { window.Date.now = now; }
  let opened = 0;
  window.swipeDeck = { open: () => { opened++; return { close(){} }; } };
  window.IdeaBoard = {};
  shell.programBoard = ''; await until(() => { data.syncBoard(); return true; });
  shell.programBoard = 'x/y:a.json';
  await until(() => opened === 1, 'the board');
  delete window.swipeDeck; delete window.IdeaBoard; shell.programBoard = '';
});
