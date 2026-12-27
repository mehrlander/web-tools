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
import createDOMPurify from 'dompurify';
import { marked } from 'marked';
import { fakeSpeech, makeWindow, mount, repoRoot, runLib, startAlpine, tick, until, withMarkdown } from './bootstrap.mjs';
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
  // own way: the page's inline script, which is no file of lib/
  await new window.Function('gh', 'q', 'return (async () => {' + SCRIPT + '\n})()')(window.gh, new URLSearchParams(query));
  window.document.dispatchEvent(new window.Event('alpine:init'));
  const page = await mount(window, BODY);
  await tick();
  return { ...page, page: page.data, github, out };
}
const opened = async (query, given) => {
  const at = await open(query, given);
  await until(() => !at.page.fileLoading, 'the file to have been read');
  await tick();
  return at;
};
const draft = (key = AT) => JSON.parse(store.getItem(key) || 'null');
// A button in sight, by its words. Null compares safely where a missing one is the point.
// Alpine writes text at once but shows and hides (x-show) a frame later, so words on
// the page do not mean that the button beside them is in sight yet: wait for the button.
const button = (el, label) => [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === label && !b.closest('[style*="display: none"]')) || null;
// A line that stays above the text, by its key.
const line = (el, key) => until(() => el.querySelector(`[data-standing=${key}]`)?.textContent, 'the line about ' + key);
const BASE = 'one\n\ntwo\n\nthree\n', EDIT = 'one\n\ntwo, edited\n\nthree\n', SHA = blobSha(BASE);
const NOTE = { id: 'n1', at: '2026-12-01T00:00:00Z', o: 5, e: 8, exact: 'two', prefix: 'one\n\n', suffix: '\n\nthree\n', text: 'Is this so?' };

test('Try again after a file did not open keeps the edit this device holds', async () => {
  const { page, el, github, done } = await opened('file=me/repo:' + FILE, { files: { [FILE]: 0 }, held: { [AT]: { text: EDIT, sha: SHA, base: SHA, notes: [] } } });
  assert.match(el.querySelector('[data-file-err]').textContent, /GitHub did not answer\. What you wrote on it is kept on this device\./);
  assert.equal(notes.length, 1, 'and the failure is recorded');
  github.files[FILE] = BASE;
  (await until(() => button(el, 'Try again'), 'the way to try again')).click();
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
    assert.match(await line(el, 'notes'), /cannot be shown/);
    out.clear();
    (await until(() => button(el, 'Try again'), 'the way to try again')).click();
    await until(() => page.notes.length, 'the notes');
    assert.ok(!el.querySelector('[data-standing=notes]'));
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
  await tick();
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
    assert.match(await line(el, 'unkept'), /not kept on this device/);
    assert.equal(notes.length, 1);
  } finally { window.Storage.prototype.setItem = set; }
  page.d.insert('and eggs');
  await tick(2);
  assert.ok(!el.querySelector('[data-standing=unkept]'));
  assert.match(store.getItem('dictate:draft'), /eggs/);
  done();
});

test('the unsaved mark asks before it clears, on a file that is not markdown too', async () => {
  const at = 'dictate:file:me/repo@main:notes.txt';
  const { page, el, done } = await opened('file=me/repo:notes.txt', { files: { 'notes.txt': 'one\n' }, held: { [at]: { text: 'one\nmine\n', sha: blobSha('one\n') } } });
  el.querySelector('[data-unsaved]').click();
  await tick();
  assert.equal(page.text, 'one\nmine\n');
  assert.equal(draft(at).text, 'one\nmine\n');
  window.rowMenu.close?.();
  done();
});

// GitHub's copy moved while an edit of the one before it was held here.
const LONG = Array.from({ length: 12 }, (_, i) => 'Line ' + (i + 1) + '.').join('\n\n') + '\n';
const newer = (now, edit) => opened('file=me/repo:' + FILE, { files: { [FILE]: now, 'docs/was.md': LONG }, held: { [AT]: { text: edit, sha: blobSha(LONG), base: blobSha(LONG), confirmed: { o0: 'Line 1.' }, notes: [] } } });
test('a held edit is put onto a newer copy of the file, and the page says so', async () => {
  const theirs = LONG.replace('Line 2.\n', 'Line 2.\n\nSomebody else added this.\n');
  const { page, el, github, done } = await newer(theirs, LONG.replace('Line 11.', 'Line 11, edited.'));
  assert.equal(page.text, theirs.replace('Line 11.', 'Line 11, edited.'));
  assert.match(await line(el, 'moved'), /changed on GitHub.*now on the new copy/);
  assert.deepEqual({ ...page.confirmed }, {}, 'what was confirmed on the older copy is confirmed no more');
  await page.saveFile();
  assert.equal(github.files[FILE], page.text, 'Save is taken');
  assert.equal(draft(), null);
  await tick(2);
  assert.ok(!el.querySelector('[data-standing=moved]'));
  done();
});
test('an edit of lines that changed on GitHub too stays as it was, and is not saved over them', async () => {
  const theirs = LONG.replace('Line 6.', 'Line 6, theirs.'), mine = LONG.replace('Line 6.', 'Line 6, mine.');
  const { page, el, github, done } = await newer(theirs, mine);
  assert.equal(page.text, mine);
  assert.match(await line(el, 'moved'), /cannot be saved over it/);
  await page.saveFile();
  assert.equal(github.files[FILE], theirs);
  assert.equal(draft().sha, blobSha(LONG), 'nor on the next visit');
  assert.equal(draft().text, mine);
  done();
});
test('Undo after Clear all edits brought a newer copy is an edit of the older one again', async () => {
  const theirs = LONG.replace('Line 6.', 'Line 6, theirs.'), mine = LONG.replace('Line 6.', 'Line 6, mine.');
  const { page, github, done } = await newer(theirs, mine);
  page.clearEdits();
  await until(() => page.text === theirs, 'the newer copy');
  page.undo();
  assert.equal(page.text, mine);
  assert.equal(draft().sha, blobSha(LONG));
  await page.saveFile();
  assert.equal(github.files[FILE], theirs, 'and is not saved over the newer');
  page.redo();
  assert.equal(page.text, theirs);
  page.d.insert('Mine, below.');
  await page.saveFile();
  assert.match(github.files[FILE], /Mine, below[^]*theirs/);
  done();
});
test('an edit that is in the newer copy already is no edit', async () => {
  const mine = LONG.replace('Line 6.', 'Line 6, mine.');
  const { page, done } = await newer(mine.replace('Line 1.\n', 'Line 1, theirs.\n'), mine);
  assert.equal(page.dirty, false);
  assert.equal(page.moved, '');
  assert.equal(draft(), null);
  done();
});
test('a save GitHub refuses for a newer copy keeps the edit and says how to bring it along', async () => {
  const { page, el, github, done } = await opened('file=me/repo:' + FILE, { files: { [FILE]: BASE } });
  page.d.text = EDIT;
  github.files[FILE] = BASE + 'theirs\n';
  await page.saveFile();
  assert.equal(github.files[FILE], BASE + 'theirs\n');
  assert.equal(page.text, EDIT);
  assert.equal(draft().text, EDIT);
  assert.match(await line(el, 'moved'), /nothing was saved/);
  await until(() => button(el, 'Reload'), 'the way to bring it along');
  done();
});

test('a file is saved under its whole name, and a save whose answer was lost counts as saved', async () => {
  const at = 'docs/C# notes.md';
  const { page, github, done } = await opened('file=me/repo:' + encodeURIComponent(at), { files: { [at]: BASE } });
  page.d.text = EDIT;
  const send = github.GH.prototype._send;
  github.GH.prototype._send = async function (...a) { const got = await send.apply(this, a); if (a[2] === 'PUT') throw Object.assign(new Error('Network error'), { status: 0 }); return got; };
  await page.saveFile();
  github.GH.prototype._send = send;
  assert.equal(github.files[at], EDIT);
  assert.equal(page.dirty, false);
  assert.match(said.at(-1), /^Saved /);
  done();
});

test('a file with Windows line ends keeps them', async () => {
  const win = BASE.replace(/\n/g, '\r\n');
  const { page, github, done } = await opened('file=me/repo:' + FILE, { files: { [FILE]: win } });
  assert.equal(page.dirty, false);
  page.draft = page.text; page.edit = true; page.draft = EDIT; page.editClose();
  assert.equal(page.text, EDIT);
  page.sendOpen = true;
  await until(() => page.diffs, 'jsdiff');
  assert.equal(Diff.applyPatch(win, page.patchText.replace(/^diff --git.*\n/, '')), EDIT.replace(/\n/g, '\r\n'), 'the patch applies to the file');
  await page.saveFile();
  assert.equal(github.files[FILE], EDIT.replace(/\n/g, '\r\n'));
  done();
});

test('proposals that do not read, or stand behind an edit, are said on the page', async () => {
  const kits = { missing: ['kits/md-variants.js'] };
  let p = await opened('proposed&file=me/repo:' + FILE, { files: { [FILE]: BASE }, ...kits });
  assert.match(await line(p.el, 'proposals'), /could not be read/);
  await until(() => button(p.el, 'Try again'), 'the way to try again');
  p.page.d.text = EDIT;
  await until(() => !button(p.el, 'Try again'), 'the button to go: trying again would write over an edit');
  p.done();
  p = await opened('proposed&file=me/repo:' + FILE, { files: { [FILE]: BASE }, held: { [AT]: { text: EDIT, sha: SHA, base: SHA, notes: [] } }, ...kits });
  assert.match(await line(p.el, 'proposals'), /Your unsaved edit is shown/);
  p.done();
});

// Jot and Drop, with the save held while something else happens on the page.
const JOTS = 'lists/jot.json';
async function filing(act, meanwhile, held = { 'dictate:draft': 'Buy milk.' }) {
  let go;
  const wait = new Promise((r) => { go = r; });
  const at = await open('', { files: { [JOTS]: async () => { await wait; return { title: 'Jots', items: [] }; } }, held });
  const filed = at.page[act]();
  await tick(2);
  await meanwhile?.(at.page);
  go();
  await filed; await tick(2);
  const jot = at.github.writes.find((w) => w.path === JOTS);
  return { ...at, text: jot?.value.items[0].text };
}
test('words said while a Jot is being saved stay on the page', async () => {
  const { page, text, done } = await filing('jot', (page) => { page.d.start(); speech.last.say([{ t: 'and call the dentist', final: true }]); });
  assert.equal(text, 'Buy milk.');
  assert.match(page.text, /^And call the dentist/i);
  assert.equal(store.getItem('dictate:draft'), page.text);
  assert.match(said.at(-1), /Filed in the jots pile\. What you added since is still here/);
  page.undo();
  assert.match(page.text, /^Buy milk\. And call/i, 'and one Undo brings the filed words back');
  done();
});
test('words typed while a Jot is being saved stay in the field', async () => {
  const { page, done } = await filing('jot', async (page) => { page.editOpen(); page.draft += ' And bread.'; await tick(1); });
  assert.equal(page.draft, 'And bread.');
  page.editClose();
  assert.equal(page.text, 'And bread.');
  done();
});
test('words changed while a Jot is being saved all stay', async () => {
  const { page, done } = await filing('jot', (page) => { page.d.text = 'Buy oat milk.'; });
  assert.equal(page.text, 'Buy oat milk.');
  assert.match(said.at(-1), /keeps your words/);
  done();
});
test('a filed note leaves the page blank, and offers the draft an arrival had set aside', async () => {
  const { page, el, done } = await filing('jot', null, { 'dictate:draft': 'An older draft.', 'wt:dictate-handoff': { text: 'Carried here.', at: '/pages/x.html', sentAt: Date.now() } });
  assert.equal(page.text, '');
  assert.equal(store.getItem('dictate:aside'), 'An older draft.');
  (await until(() => button(el, 'Bring back'), 'the offer')).click();
  assert.equal(page.text, 'An older draft.');
  assert.equal(store.getItem('dictate:draft'), 'An older draft.');
  assert.equal(store.getItem('dictate:aside'), null);
  done();
  const later = await open('', { held: { 'dictate:aside': 'An older draft.' } });
  assert.ok(await until(() => button(later.el, 'Bring back'), 'the offer on the next blank page'));
  later.done();
});
test('drafts that arrivals set aside are all kept, and all offered', async () => {
  const sent = (text) => ({ 'wt:dictate-handoff': { text, at: '/pages/x.html', sentAt: Date.now() } });
  let at = await open('', { held: { 'dictate:aside': 'The first draft.', 'dictate:draft': 'The second draft.', ...sent('Carried here.') } });
  assert.equal(at.page.text, 'Carried here.');
  at.done();
  const aside = store.getItem('dictate:aside');
  // The next arrival brings the words on the page along, so they are not set aside too.
  at = await open('', { held: { 'dictate:aside': aside, 'dictate:draft': 'Carried here.', ...sent('Carried here. And more.') } });
  (await until(() => button(at.el, 'Bring back both'), 'the offer of both')).click();
  assert.equal(at.page.text, 'The first draft.\n\nThe second draft.\n\nCarried here. And more.');
  assert.equal(store.getItem('dictate:aside'), null);
  at.done();
  at = await open('', { held: { 'dictate:draft': 'ok', ...sent('okay, it looks ok') } });
  assert.equal(store.getItem('dictate:aside'), 'ok', 'a short draft that is only part of a word there');
  at.done();
});
test('an address that names where notes go is said on the page', async () => {
  const at = await open('dest=me/notes@next:in/box');
  assert.equal((await line(at.el, 'dest')).trim(), '\u201cTo box\u201d writes to me/notes@next:in/box.');
  assert.ok(button(at.el, 'To box'));
  at.done();
  const plain = await open('');
  assert.equal(plain.el.querySelector('[data-standing=dest]'), null);
  assert.ok(button(plain.el, 'To dump'));
  plain.done();
});
test('two notes of one minute with one opening are two files, dated by this device', async (t) => {
  const { page, github, done } = await open('dest=me/home:chron/dump', { files: {} });
  // Half past six in the evening, where the UTC day is already the next one.
  const zone = process.env.TZ, Own = window.Date, now = Date.parse('2026-12-27T02:30:07Z');
  t.after(() => { window.Date = Own; if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; });
  process.env.TZ = 'America/Los_Angeles';
  window.Date = class extends Own { constructor(...a) { super(...(a.length ? a : [now])); } };
  const opening = 'Note to self about the budget meeting on Monday. ';
  for (const more of ['Ask for the room.', 'Bring the figures.']) { page.d.text = opening + more; await page.drop(); }
  const paths = github.writes.map((w) => w.path);
  assert.match(paths[0], /^chron\/dump\/2026-12-26-1830-note-to-self/);
  assert.match(paths[1], /^chron\/dump\/2026-12-26-183007-note-to-self/);
  assert.deepEqual(github.writes.map((w) => w.text), ['Ask for the room.', 'Bring the figures.'].map((x) => opening + x + '\n'));
  assert.match(said.at(-1), /^Filed in me\/home:chron\/dump\//, 'and the toast names the repository');
  done();
});

// The Send sheet, and what each of its buttons hands over.
const REPOS = { '/user/repos': [{ full_name: 'me/repo', private: true }] };
const handed = (t) => {
  const out = { shared: [], opened: [], copied: [] };
  const stub = (on, name, value) => { const was = Object.getOwnPropertyDescriptor(on, name); Object.defineProperty(on, name, { value, configurable: true, writable: true });
    t.after(() => (was ? Object.defineProperty(on, name, was) : delete on[name])); };
  stub(window.navigator, 'share', async ({ text }) => { out.shared.push(text); });
  stub(window.navigator, 'clipboard', { writeText: async (text) => { out.copied.push(text); } });
  stub(window, 'open', (url) => { out.opened.push(url); });
  return out;
};
test('Share, Copy and a new session get what the sheet shows, for each of the three', async (t) => {
  const out = handed(t);
  const { page, el, done } = await opened('file=me/repo:' + FILE, { files: { [FILE]: BASE }, answers: REPOS, held: { [AT]: { text: EDIT, sha: SHA, base: SHA, notes: [NOTE] } } });
  await until(() => page.diffs, 'jsdiff');
  for (const [what, has] of [['record', /two, edited[^]*Is this so\?/], ['patch', /^\+two, edited$/m], ['file', /^one\n\ntwo, edited\n\nthree\n$/]]) {
    page.openSend(); page.sendWhat = what; page.sendTarget = 'code';
    await tick(2);
    [...el.querySelectorAll('button')].filter((b) => b.textContent.trim() === 'Copy').at(-1).click();
    (await until(() => button(el, 'Share'), 'Share')).click();
    assert.equal(page.sendOpen, false);
    page.openSend(); page.sendWhat = what; page.sendTarget = 'code';
    page.send();
    await tick(2);
    assert.match(out.shared.at(-1), has);
    assert.match(out.copied.at(-1), has);
    assert.match(new URL(out.opened.at(-1)).searchParams.get('prompt') + '\n', new RegExp(has.source.replace('^one', 'one'), has.flags), what);
  }
  assert.equal(out.shared.length, 3);
  done();
});
test('spoken words over the limit are refused in words, and are never sent as nothing', async (t) => {
  const out = handed(t);
  const { page, el, done } = await open('', { answers: REPOS });
  page.begin();
  page.openSend(); page.sendTarget = 'code';
  await tick(2);
  const say = (words, final) => speech.last.say([{ t: words, final }]);
  say('call the', false); await tick(2);
  say('call the dentist', false); await tick(2);
  assert.equal(page.text, '', 'the open sheet settles no guess of the engine');
  say('word '.repeat(1300).trim(), true);
  await until(() => /Too long to carry: 6\d{3} characters/.test(el.textContent), 'the refusal');
  assert.equal((await until(() => button(el, 'Open, prefilled'), 'the button in sight')).disabled, true);
  page.send();
  assert.deepEqual(out.opened, []);
  page.d.text = 'Call the dentist.';
  await until(() => !button(el, 'Open, prefilled').disabled, 'the button to come back');
  page.send();
  assert.equal(new URL(out.opened[0]).searchParams.get('prompt'), 'Call the dentist.');
  done();
});
test('without jsdiff the sheet offers the whole file, and no record that says nothing changed', async (t) => {
  const out = handed(t);
  const { page, el, done } = await opened('file=me/repo:' + FILE, { files: { [FILE]: BASE }, answers: REPOS, missing: ['diff'], held: { [AT]: { text: EDIT, sha: SHA, base: SHA, notes: [] } } });
  await until(() => page.noDiffs, 'jsdiff to fail');
  page.openSend(); await tick(2);
  assert.equal(page.sendWhat, 'file');
  assert.equal(el.querySelector('[data-send-what=record]').disabled, true);
  await page.share();
  assert.deepEqual(out.shared, [EDIT]);
  done();
});
test('the repositories are asked for again after a read that failed, and a cut list says so', async (t) => {
  handed(t);
  const { page, el, github, done } = await opened('file=me/repo:' + FILE, { files: { [FILE]: BASE }, answers: { '/user/repos': 502 } });
  page.openSend();
  await until(() => page.repoErr, 'the failure');
  page.sendOpen = false;
  github.answers['/user/repos'] = Array.from({ length: 40 }, (_, i) => ({ full_name: 'me/r' + i, private: false })).concat({ full_name: 'me/repo', private: true });
  page.openSend(); page.sendTarget = 'code';
  await until(() => page.repoList, 'the list');
  await tick(2);
  assert.equal(page.repoErr, '');
  assert.match(el.textContent, /15 of 41, last updated first/);
  assert.match(el.textContent, /Sends on arrival\. me\/repo is private\./);
  done();
});
test('a refused token does not take the words off the page for a list', async () => {
  const asked = [], req = function (p, opts) { asked.push([p.split('?')[0], !!opts?.quiet]); throw Object.assign(new Error('Bad credentials'), { status: 401 }); };
  const { page, el, done } = await open('', { held: { 'dictate:draft': 'said before' }, methods: { req } });
  page.openSend();
  await until(() => page.repoErr, 'the refusal');
  assert.match(page.repoErr, /refused the token/);
  assert.match(await line(el, 'token'), /GitHub refused this browser/);
  // gh-auth.js puts its form up for a refusal of any request that is not quiet.
  assert.deepEqual(asked, [['contents/lists/autocorrect.json', true], ['/user/repos', true]]);
  done();
});

// The autocorrect list, a file of the registry that others write too.
const LIST = 'lists/autocorrect.json';
test('an autocorrect entry is added to the list as it stands, beside what else the file holds', async () => {
  const { page, github, done } = await open('', { files: { [LIST]: { note: 'What this is.', items: [{ from: 'a', to: 'A' }] } } });
  await until(() => page.corrections.length === 1, 'the list');
  github.files[LIST] = { note: 'What this is.', items: [{ from: 'a', to: 'A' }, { from: 'b', to: 'B' }, { from: 'c', to: 'C' }] };
  page.autoFrom = 'js deliver'; page.autoTo = 'jsDelivr';
  await page.saveAuto();
  const held = JSON.parse(github.files[LIST]);
  assert.equal(held.note, 'What this is.');
  assert.deepEqual(held.items.map((x) => x.from), ['a', 'b', 'c', 'js deliver']);
  assert.equal(page.autoFrom + page.autoTo, '');
  await Promise.all([page.dropAuto('c'), page.dropAuto('b')]);
  assert.deepEqual(JSON.parse(github.files[LIST]).items.map((x) => x.from), ['a', 'js deliver'], 'two removals tapped quickly are both made');
  done();
});
for (const [what, answer] of [['a dropped connection', 0], ['a refused read', 403], ['a file that is not JSON', '{"items": [']]) {
  test('no autocorrect list is saved after ' + what + ', and what was typed stays', async () => {
    const { page, el, github, done } = await open('', { files: { [LIST]: answer } });
    await until(() => page.autoErr, 'the failure');
    page.openAuto(); page.autoFrom = 'js deliver'; page.autoTo = 'jsDelivr';
    await tick(2);
    assert.match(el.querySelector('[data-auto-err]').textContent, /could not be read/);
    assert.equal(notes.length, 1);
    await page.saveAuto();
    assert.deepEqual(github.writes, []);
    assert.match(said.at(-1), /Not saved/);
    assert.deepEqual([page.autoFrom, page.autoTo], ['js deliver', 'jsDelivr']);
    done();
  });
}
test('a list not begun starts with the entry', async () => {
  const { page, github, done } = await open('', { files: { [LIST]: 404 } });
  page.autoFrom = 'js deliver'; page.autoTo = 'jsDelivr';
  delete github.files[LIST];
  await page.saveAuto();
  assert.deepEqual(github.writes[0].value.items.map((x) => x.from), ['js deliver']);
  assert.equal(page.autoErr, '');
  done();
});

test('words picked up are put down again where the system interrupts the drag', async () => {
  const { page, done } = await open('', { held: { 'dictate:draft': 'one two three four' } });
  page.mover = { a: 4, b: 13, moved: true, target: { at: 18, para: false } };
  page.cancelMove();
  page.dropMove();
  assert.equal(page.text, 'one two three four');
  assert.equal(page.mover, null);
  done();
});
test('the screen lock is asked for again after the browser let it go', async (t) => {
  let asked = 0;
  Object.defineProperty(window.navigator, 'wakeLock', { configurable: true, value: { request: async () => { asked++; return { released: false, release: async () => {} }; } } });
  t.after(() => { delete window.navigator.wakeLock; });
  const { page, done } = await open('');
  await page.wake(); await page.wake();
  assert.equal(asked, 1);
  page._wake.released = true;   // as it is once the page has been hidden
  await page.wake();
  assert.equal(asked, 2);
  done();
});
test('typed words are kept as they are typed', async () => {
  const { page, done } = await open('');
  page.editOpen(); page.draft = 'Half a sentence';
  await until(() => store.getItem('dictate:draft') === 'Half a sentence', 'the draft');
  done();
  const file = await opened('file=me/repo:' + FILE, { files: { [FILE]: BASE } });
  file.page.editOpen(); file.page.draft = EDIT;
  await until(() => draft()?.text === EDIT, 'the draft of the file');
  file.done();
});

// Typing into the Rendered view. jsdom lays nothing out, so every element answers
// one box and the page draws. A key does to the sink what a browser does to it.
const TYPED = ['# Head', 'First words with **bold ones** in them.', 'Second paragraph, unedited.', '- one\n- two\n- three', '```js\nconst a = 1;\n```', 'Before last.', 'Last words.'].join('\n\n') + '\n';
async function typing(t) {
  const boxes = [[window.Element.prototype, 'getClientRects', () => [{ left: 0, top: 0, right: 9, bottom: 9, width: 9, height: 9 }]],
    [window.Range.prototype, 'getClientRects', () => []],
    [window.Range.prototype, 'getBoundingClientRect', () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 })]];
  for (const [on, name, fn] of boxes) { const was = on[name]; on[name] = fn; t.after(() => { if (was) on[name] = was; else delete on[name]; }); }
  window.marked = marked; window.DOMPurify ??= createDOMPurify(window); withMarkdown(window);
  const { page, done } = await opened('file=me/repo:' + FILE, { files: { [FILE]: TYPED }, held: { 'dictate:view': 'rendered' } });
  const md = page.$refs.md, k = page.$refs.sink, S = window.MdSurface;
  await until(() => md.querySelector('[data-md-block]') && page.diffs, 'the document drawn');
  t.after(done);
  const say = (type, kind) => { const e = new window.InputEvent(type, { bubbles: true, cancelable: true, inputType: kind }); k.dispatchEvent(e); return !e.defaultPrevented; };
  const put = (s, kind) => { k.setRangeText(s, k.selectionStart, k.selectionEnd, 'end'); say('input', kind); };
  return { page, md, S,
    at: (words, side = 'end') => { const i = page.text.indexOf(words); assert.ok(i >= 0, words); page.startTyping(i + (side === 'end' ? words.length : 0)); },
    type: (s) => { for (const c of s) if (say('beforeinput', 'insertText')) put(c, 'insertText'); },
    paste: (s) => { if (say('beforeinput', 'insertFromPaste')) put(s, 'insertFromPaste'); },
    enter: () => { say('beforeinput', 'insertParagraph'); },
    back: (n = 1) => { while (n--) if (say('beforeinput', 'deleteContentBackward')) { if (k.selectionStart === k.selectionEnd) k.selectionStart--; put('', 'deleteContentBackward'); } },
    forward: () => { if (say('beforeinput', 'deleteContentForward')) { k.selectionEnd++; put('', 'deleteContentForward'); } } };
}
// What a reader of the document counts on: each word drawn is the text's at its own
// offset, the caret is before `next`, the marks are these, and each note is on its words.
const asDrawn = ({ page, md, S }, { after, next, marks, notes = {} }, why) => {
  const text = page.text, r = page.d.range ?? { start: text.length, end: text.length };
  for (const sp of md.querySelectorAll('[data-src]')) assert.equal(text.substr(+sp.dataset.src, sp.textContent.length).replace(/\s/g, ' '), sp.textContent.replace(/\s/g, ' '), `${why}: a word drawn at its own offset`);
  if (after != null) assert.ok(text.slice(0, r.start).endsWith(after), `${why}: the caret after ${JSON.stringify(after)}, not ${JSON.stringify(text.slice(r.start - 20, r.start))}`);
  if (next != null) assert.ok(text.slice(r.start).startsWith(next), `${why}: the caret before ${JSON.stringify(next)}, not ${JSON.stringify(text.slice(r.start, r.start + 20))}`);
  const last = S._pointAt(md, Math.max(0, r.start - 1));
  if (/\S/.test(text[r.start - 1] || ' ') && last.offset < last.node.length) assert.equal(last.node.data[last.offset], text[r.start - 1], `${why}: the letter behind the caret is on screen`);
  const seen = (tag) => [...md.querySelectorAll(`[data-md-reading="inline"] ${tag}, [data-md-ghost]:not([data-md-reading])`)].filter((e) => tag === 'del' || e.tagName === 'INS').map((e) => e.textContent.trim()).filter(Boolean);
  if (marks) assert.deepEqual([seen('ins'), seen('del')], marks, `${why}: the marks`);
  assert.deepEqual([md.__units.base === page.fileBase, md.__units.text === text], [true, true], `${why}: the units are this text's`);
  const at = window.DictateRecord.place(page.notes, page.unitsNow(), text);
  for (const n of page.notes) {
    const u = at.get(n.id), el = md.querySelector(`[data-md-unit="${md.__units.indexOf(u)}"]`), words = notes[n.text] ?? n.exact.replace('- ', '');
    assert.ok(el?.textContent.includes(words), `${why}: the note "${n.text}" is on ${JSON.stringify(words)}, not ${JSON.stringify(el?.textContent)}`);
    if (u.card == null) assert.equal(el.querySelector('[data-md-block-badge]')?.textContent, 'note', `${why}: and its block says so`);
    else assert.ok(el.querySelector('[data-md-card-badge] [data-note-mark]'), `${why}: and its card says so`);
  }
};
const noteOn = ({ page }, words, text) => { const u = page.unitsNow().find((x) => page.text.slice(...x.n).includes(words)); page.notes = [...page.notes, window.DictateRecord.make(u, page.fileBase, page.text, text)]; page.paint(); };

test('the Rendered view keeps the caret, the marks and the notes through every kind of edit, and back', async (t) => {
  const at = await typing(t), { page } = at, seen = [];
  noteOn(at, 'Second paragraph', 'on the second'); noteOn(at, 'Last words', 'on the last'); noteOn(at, '- two', 'on the item');
  const holds = (want, why) => { asDrawn(at, want, why); seen.push([page.text, page.d.range?.start]); };
  asDrawn(at, { marks: [[], []] }, 'as opened');
  at.at('First words'); at.type(' typed');
  holds({ after: 'First words typed', next: ' with **bold', marks: [['typed'], []] }, 'letters typed in a paragraph');
  at.at('bold ones'); at.type('x');
  holds({ after: '**bold onesx', next: '** in them', marks: [['typed', 'onesx'], ['ones']] }, 'a letter typed at the end of bold words');
  at.back(1);
  holds({ after: '**bold ones', next: '** in them', marks: [['typed'], []] }, 'and deleted');
  at.at('First words typed'); at.back(6);
  holds({ after: 'First words', next: ' with', marks: [[], []] }, 'the words typed, deleted');
  at.at('Before last.'); at.paste(' Pasted.\n\nA paragraph more.\n\n- an item');
  holds({ after: '- an item', next: '\n\nLast words' }, 'several lines pasted');
  assert.equal(at.md.querySelectorAll('[data-md-card] li').length > 0, true, 'and drawn as what they are');
  at.at('Last words', 'start'); at.back(1);
  holds({ next: 'Last words', notes: { 'on the last': 'Last words' } }, 'two blocks joined');
  at.at('Second'); at.enter();
  holds({ after: 'Second\n\n', next: ' paragraph, unedited', notes: { 'on the second': 'paragraph, unedited' } }, 'a paragraph split');
  at.type('Now'); holds({ after: 'Now', next: ' paragraph, unedited', notes: { 'on the second': 'paragraph, unedited' } }, 'typed in the second half');
  at.at('- one'); at.enter(); at.type('one and a half');
  holds({ after: '- one and a half', next: '\n- two' }, 'an item opened in a list');
  at.at('const a'); at.type('b');
  holds({ after: 'const ab', next: ' = 1;' }, 'a letter typed in code');
  at.at('= 1;\n```', 'end'); at.back(1);
  holds({ after: '= 1;\n``', notes: { 'on the last': 'Last words', 'on the item': 'two' } }, 'a fence opened, so the code runs to the end');
  at.type('`'); holds({ after: '= 1;\n```' }, 'and closed');
  at.at('# Head', 'start'); page.d.select(0, 6); at.type('T');
  holds({ after: 'T', next: '\n\nFirst words' }, 'a heading typed over');
  // Back through every step and forward again: each text with the caret it had.
  const states = [], now = () => JSON.stringify([page.text, page.d.range]);
  const end = now();
  while (page.canUndo) { page.undo(); asDrawn(at, { notes: { 'on the last': 'Last words', 'on the second': 'aragraph', 'on the item': 'two' } }, 'undone'); states.push(now()); }
  assert.equal(page.text, TYPED); asDrawn(at, { marks: [[], []] }, 'all taken back');
  for (states.pop(); page.canRedo;) { page.redo(); asDrawn(at, { notes: { 'on the last': 'Last words', 'on the second': 'aragraph', 'on the item': 'two' } }, 'redone'); assert.equal(now(), states.pop() ?? end); }
  assert.equal(now(), end);
});

test('spoken words land where the caret was left, on the marks they make, whatever was typed before', async (t) => {
  const at = await typing(t), { page } = at;
  const hear = (words) => { page.d.start(); speech.last.say([{ t: words, final: true }]); page.d.stop(); };
  at.at('Second paragraph', 'start'); at.type('A '); page.stopTyping();
  at.at('First words'); page.stopTyping(); hear('spoken here');
  asDrawn(at, { after: 'First words spoken here', next: ' with **bold', marks: [['spoken here', 'A'], []] }, 'words spoken above an edit');
  at.at('two'); at.enter(); at.type('new'); page.stopTyping(); hear('item said');
  asDrawn(at, { after: '- new item said', next: '\n- three' }, 'words spoken into an item just made');
  page.d.select(page.text.indexOf('Before'), page.text.indexOf('Before') + 6); page.paint(); hear('just before');
  assert.match(page.text, /\n\nJust before last\.|\n\njust before last\./);
  asDrawn(at, {}, 'words spoken over a selection');
  assert.equal(page.text.slice(page.d.range.start, page.d.range.end).toLowerCase(), 'just before', 'which they take');
  page.d.caretAt(page.text.length); page.paint(); hear('the end');
  assert.match(page.text.trimEnd(), /Last words\.\s+the end\.?$/i);
  asDrawn(at, {}, 'words spoken at the end');
  while (page.canUndo) { page.undo(); asDrawn(at, {}, 'undone'); }
  assert.equal(page.text, TYPED);
});

test('what is drawn over the document has the browser style no more than itself', () => {
  // The shape only, since nothing here lays out: node/render/scenarios/dictate-typing.mjs times it.
  const body = /<body[^>]*class="([^"]*)"/.exec(PAGE)[1].split(/\s+/);
  assert.deepEqual(body.filter((c) => /^has-\[.*\]:\[&[_>]|&:has\([^)]*\)[_>]/.test(c)), [], 'the body is not asked :has() for something inside it');
  const box = window.document.createElement('div');
  box.innerHTML = BODY;
  assert.ok(!box.querySelector('[x-ref="layer"]').lastElementChild.querySelector('[x-ref="md"]'), 'the document is never the last child of the layer the caret goes into');
});
