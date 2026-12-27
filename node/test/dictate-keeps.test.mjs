// pages/dictate.html keeps what was said and typed until its reader sends it or
// lets it go: a file that does not open, a script or a kit that does not load, a
// save that answers late, a browser that stores nothing.
//
// The page's own component runs over its own markup, with the real Alpine, the
// real kits and the real client over a map of files (fake-gh.mjs). jsdom has no
// layout, so nothing is drawn: what a face looks like, and the gestures, are
// dictate-page.mjs's, in a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as Diff from 'diff';
import { fakeSpeech, makeWindow, mount, repoRoot, runLib, startAlpine, tick, until } from './bootstrap.mjs';
import { blobSha, fakeGH } from './fake-gh.mjs';

const PAGE = readFileSync(path.join(repoRoot, 'pages/dictate.html'), 'utf8');
const SCRIPT = PAGE.slice(PAGE.indexOf("  const REGISTRY = '"), PAGE.indexOf("  await gh.load('alpine-bundle.js')"));
const BODY = /<body[^>]*>([^]*)<\/body>/.exec(PAGE)[1];
const { window } = makeWindow({ url: 'https://localhost/pages/dictate.html' });
const Alpine = await startAlpine(window);
const speech = fakeSpeech(window), said = [], store = window.localStorage;
Alpine.store('toast', (icon, msg) => said.push(msg));
Alpine.store('toasts', []);
window.__note = (e, about) => notes.push(about.why);
const notes = [], loaded = new Set();
const BOOT = [...PAGE.matchAll(/^ {2}await gh\.load\('(kits\/[^']+)'\)/gm)].map((m) => m[1]);
const FILE = 'docs/a.md', AT = 'dictate:file:me/repo@main:' + FILE;

// Open the page at an address. `missing` are the scripts that do not load.
async function open(query, { files = {}, answers = {}, held = {}, missing = [], methods, token = 't' } = {}) {
  store.clear(); said.length = notes.length = 0;
  for (const [k, v] of Object.entries({ ghToken: token, 'dictate:view': 'source', ...held })) store.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  const github = fakeGH({ files: { 'lists/autocorrect.json': { items: [] }, ...files }, answers, methods });
  window.GH = github.GH;
  const out = new Set(missing);
  if (out.has('diff')) delete window.Diff;
  if (out.has('kits/dictate-record.js')) { delete window.DictateRecord; loaded.delete('kits/dictate-record.js'); }
  window.loadAsset = async (url) => {
    if (!/\/diff@/.test(url)) throw new Error('not asked for here: ' + url);
    if (out.has('diff')) throw new Error('diff.min.js did not load');
    window.Diff = Diff;
  };
  const load = async (p) => {
    if (out.has(p)) throw new Error(p + ' did not load');
    if (!loaded.has(p)) { loaded.add(p); runLib(window, 'lib/' + p); }
  };
  for (const p of BOOT) await load(p);
  window.gh = { load };
  await new window.Function('gh', 'q', 'return (async () => {' + SCRIPT + '\n})()')(window.gh, new URLSearchParams(query));
  window.document.dispatchEvent(new window.Event('alpine:init'));
  const page = await mount(window, BODY);
  await tick(3);
  return { ...page, page: page.data, github, out };
}
const opened = async (query, given) => {
  const at = await open(query, given);
  await until(() => !at.page.fileLoading, 'the file to have been read');
  await tick(3);
  return at;
};
const draft = (key = AT) => JSON.parse(store.getItem(key) || 'null');
const button = (el, label) => [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === label);
const BASE = 'one\n\ntwo\n\nthree\n', EDIT = 'one\n\ntwo, edited\n\nthree\n', SHA = blobSha(BASE);
const NOTE = { id: 'n1', at: '2026-12-01T00:00:00Z', o: 5, e: 8, exact: 'two', prefix: 'one\n\n', suffix: '\n\nthree\n', text: 'Is this so?' };

test('Try again after a file did not open keeps the edit this device holds', async () => {
  const { page, el, github, done } = await opened('file=me/repo:' + FILE, { files: { [FILE]: 0 }, held: { [AT]: { text: EDIT, sha: SHA, base: SHA, notes: [] } } });
  assert.match(el.querySelector('[data-file-err]').textContent, /GitHub did not answer\. What you wrote on it is kept on this device\./);
  assert.equal(notes.length, 1, 'and the failure is recorded');
  github.files[FILE] = BASE;
  button(el, 'Try again').click();
  await until(() => page.fileBase, 'the file');
  assert.equal(page.text, EDIT);
  assert.equal(draft().text, EDIT);
  page.clearEdits();
  await until(() => page.text === BASE, 'GitHub\'s copy');
  assert.equal(draft(), null, 'with the file on screen the same row clears the edit');
  page.undo();
  assert.equal(page.text, EDIT, 'and one Undo brings it back');
  done();
});

test('Undo stops at the text the page opened on', async () => {
  const { page, done } = await opened('file=me/repo:' + FILE, { files: { [FILE]: BASE } });
  assert.equal(page.canUndo, false, 'a file just opened has nothing to take back');
  page.undo();
  assert.equal(page.text, BASE);
  page.d.insert('four'); page.d.punct('.');
  page.undo(); page.undo();
  assert.equal(page.text, BASE);
  assert.equal(page.canUndo, false);
  page.undo();
  assert.equal(page.text, BASE);
  page.redo();
  assert.notEqual(page.text, BASE, 'and what was taken back is still there for Redo');
  assert.equal(page.canUndo, true);
  done();

  const note = await open('', { held: { 'dictate:draft': 'said before' } });
  assert.equal(note.page.text, 'said before');
  note.page.undo();
  assert.equal(note.page.text, 'said before');
  assert.equal(store.getItem('dictate:draft'), 'said before');
  note.done();
});

test('the text typed and taken back to the opening text can still be undone', async () => {
  const { page, done } = await opened('file=me/repo:' + FILE, { files: { [FILE]: BASE } });
  page.d.text = BASE + 'x'; page.d.text = BASE;
  page.undo();
  assert.equal(page.text, BASE + 'x');
  done();
});

for (const missing of [['diff'], ['kits/dictate-record.js']]) test(`the notes on a file stay where ${missing} does not load`, async () => {
  const { page, el, out, done } = await opened('file=me/repo:' + FILE, { files: { [FILE]: BASE }, missing, held: { [AT]: { text: EDIT, sha: SHA, base: SHA, notes: [NOTE] } } });
  await until(() => notes.length, 'the failure to be recorded');
  assert.equal(page.text, EDIT, 'the text does not wait for it');
  assert.deepEqual(draft().notes, [NOTE]);
  page.d.insert('and more');
  assert.deepEqual(draft().notes, [NOTE], 'an edit saved meanwhile keeps them');
  page.clearEdits();
  await until(() => page.text === BASE, 'GitHub\'s copy');
  assert.deepEqual(draft().notes, [NOTE], 'and so does Clear all edits');
  if (missing[0] !== 'diff') {
    assert.match(el.querySelector('[data-standing=notes]').textContent, /cannot be shown/);
    out.clear();
    button(el, 'Try again').click();
    await until(() => page.notes.length, 'the notes');
    assert.equal(el.querySelector('[data-standing=notes]'), null);
  }
  assert.equal(page.notes[0].text, NOTE.text);
  done();
});

test('a save lands and says so where jsdiff did not load', async () => {
  const { page, github, done } = await opened('file=me/repo:' + FILE, { files: { [FILE]: BASE }, missing: ['diff'], held: { [AT]: { text: EDIT, sha: SHA, base: SHA, notes: [NOTE] } } });
  await page.saveFile();
  assert.equal(github.files[FILE], EDIT);
  assert.match(said.at(-1), /^Saved /);
  assert.equal(page.notes.length, 1);
  done();
});

test('a view the page fell back to is not stored as the reader\'s choice', async () => {
  const { page, done } = await opened('file=me/repo:' + FILE, { files: { [FILE]: BASE }, missing: ['kits/md-doc.js'], held: { 'dictate:view': 'rendered' } });
  assert.equal(page.view, 'source');
  assert.equal(store.getItem('dictate:view'), 'rendered');
  await page.setFace('raw-after');
  assert.equal(store.getItem('dictate:view'), 'source');
  done();
});

test('no words are taken while a file is on its way, or where none came', async () => {
  let answer;
  const { page, el, github, done } = await open('file=me/repo:' + FILE, { files: { [FILE]: () => new Promise((r) => { answer = r; }) } });
  const live = () => ['Start listening', 'Type. '].map((t) => !el.querySelector(`[data-title-tip^="${t}"]`).disabled);
  await until(() => answer, 'the read');
  assert.deepEqual(live(), [false, false]);
  page.mic(); page.key('.');
  assert.equal(page.listening, false);
  assert.equal(page.text, '');
  answer(BASE);
  await until(() => !page.fileLoading, 'the file');
  await tick(3);
  assert.deepEqual(live(), [true, true]);
  github.files[FILE] = 500;
  done();
  const none = await opened('file=me/repo:' + FILE, { files: { [FILE]: 500 } });
  assert.equal(none.page.waiting, true);
  none.done();
});

test('one file has one draft, whether or not its address names main', async () => {
  const at = { files: { [FILE]: BASE } };
  let p = await opened('file=me/repo:' + FILE, at);
  p.page.d.text = EDIT; p.done();
  const kept = store.getItem(AT);
  p = await opened('file=me/repo@main:' + FILE, { ...at, held: { [AT]: kept } });
  assert.equal(p.page.text, EDIT); p.done();
  const OLD = 'dictate:file:me/repo@:' + FILE;
  p = await opened('file=me/repo@main:' + FILE, { ...at, held: { [OLD]: kept } });
  assert.equal(p.page.text, EDIT, 'a draft from before is found');
  assert.equal(draft().text, EDIT);
  assert.equal(draft(OLD), null, 'and moved'); p.done();
  p = await opened('file=me/repo:' + FILE, { ...at, held: { [AT]: kept, [OLD]: kept.replace('edited', 'other') } });
  assert.equal(p.page.text, EDIT);
  assert.match(draft(OLD).text, /other/, 'of two, the one not shown stays');
  p.done();
});

test('a browser that will not store the words is said on the page, and once', async () => {
  const { page, el, done } = await open('');
  const set = window.Storage.prototype.setItem;
  window.Storage.prototype.setItem = () => { throw new Error('the quota has been exceeded'); };
  try {
    page.d.insert('buy milk'); page.d.insert('and bread');
    await tick(2);
    assert.match(el.querySelector('[data-standing=unkept]').textContent, /not kept on this device/);
    assert.equal(notes.length, 1);
  } finally { window.Storage.prototype.setItem = set; }
  page.d.insert('and eggs');
  await tick(2);
  assert.equal(el.querySelector('[data-standing=unkept]'), null);
  assert.match(store.getItem('dictate:draft'), /eggs/);
  done();
});

test('the unsaved mark asks before it clears, on a file that is not markdown too', async () => {
  const at = 'dictate:file:me/repo@main:notes.txt';
  const { page, el, done } = await opened('file=me/repo:notes.txt', { files: { 'notes.txt': 'one\n' }, held: { [at]: { text: 'one\nmine\n', sha: blobSha('one\n') } } });
  el.querySelector('[data-unsaved]').click();
  await tick(3);
  assert.equal(page.text, 'one\nmine\n');
  assert.equal(draft(at).text, 'one\nmine\n');
  window.rowMenu.close?.();
  done();
});
