// The two section editors a reader is given (lib/kits/md-edit-tabs.js, the default,
// and lib/kits/md-edit-studio.js), each used from the heading to the saved file: what
// they say while the reader types, how a warning is reached, and that text is not lost
// on the way out or from one editor to the other. What gets written, and the refusals
// before an editor opens, are md-edit.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Diff from 'diff';
import createDOMPurify from 'dompurify';
import { marked } from 'marked';
import { loadKit, makeWindow, runLib, until } from './bootstrap.mjs';
import { fakeLayout } from './fake-browser.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window } = makeWindow();
const { document } = window;
Object.assign(window, { marked, Diff, DOMPurify: createDOMPurify(window) });
fakeLayout(window, { width: 900 });
globalThis.localStorage = window.localStorage;
globalThis.location = window.location;
let narrow = false;
globalThis.matchMedia = () => ({ matches: narrow });
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event('close')); };
window.Element.prototype.scrollIntoView = () => {};
window.scrollTo = () => {};
const copied = [];
window.copy = { text: async (t) => { copied.push(t); return true; } };
window.gh = { load: async (p) => { runLib(window, 'lib/' + p); } };
for (const kit of ['csv', 'src-doc', 'md-doc', 'md-edit']) loadKit(kit, { window });
const { mdDoc, mdEdit } = window;
// The receipt reads the checks 4 seconds after a save; here at once. A label that
// goes back after some seconds does not hold the run open.
const later = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms, ...a) => { const id = later(fn, ms === 4000 ? 0 : ms, ...a); return ms > 1000 ? id.unref() : id; };

const AT = 'docs/x.md', KEY = 'mdEdit:o/r@main:docs/x.md#second';
const FULL = '---\nstatus: draft\n---\n# Title\n\nOpening, before [the second](#second).\n\n## Second\n\nClosing words.\n';
const SECOND = '## Second\n\nClosing words.\n';
const ADDR = { repo: 'o/r', ref: 'main', path: AT };
const text = (el) => el.textContent.replace(/\s+/g, ' ').trim();
const send = (el, type, init = {}) => {
  const e = Object.assign(new window.Event(type, { bubbles: true, cancelable: true }), init);
  el.dispatchEvent(e);
  return e;
};

// Opens § Second in `editor`, over a file that is read and saved as GitHub does.
const open = async (t, editor, { phone = false, answers = {}, address = '?' } = {}) => {
  const gh = fakeGH({ files: { [AT]: FULL, 'docs/y.md': 'Y' },
    answers: { '': { permissions: { push: true }, default_branch: 'main' }, 'docs/commit-rules.csv': 404, 'commits/*/check-runs': { check_runs: [] }, ...answers } });
  const { save } = gh.GH.prototype;
  gh.GH.prototype.save = async function (...a) { return { ...await save.apply(this, a), commit: { sha: 'abc1234def', html_url: 'https://github.com/o/r/commit/abc1234def' } }; };
  window.GH = gh.GH;
  window.ghAuth = { resolve: () => 'tok' };
  narrow = phone;
  window.history.replaceState(null, '', address);
  window.localStorage.setItem('mdEdit:editor', editor);
  const host = document.body.appendChild(document.createElement('div'));
  const body = mdDoc.withoutFront(FULL), shown = [];
  mdDoc.render(host, body, { addr: ADDR, edit: { full: FULL } });
  mdEdit.open({ sec: mdDoc.split(body).find((s) => s.title === 'Second'), head: [...host.querySelectorAll('h2')].at(-1), edit: { full: FULL }, rerender: (b) => shown.push(b) });
  const at = (sel) => document.querySelector(sel);
  const ui = () => at('[data-md-edit-variant]');
  await until(ui, 'the editor');
  t.after(async () => {
    if (ui()) { at('[data-md-edit-cancel]').click(); at('[data-md-edit-cancel]')?.click(); }
    host.remove();
    document.querySelectorAll('dialog, [data-md-edit-receipt]').forEach((d) => d.remove());
    window.localStorage.clear();
  });
  const ta = () => at('[data-md-edit-source]');
  const type = (v) => { ta().value = v; send(ta(), 'input'); };
  const button = (label) => [...ui().querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === label || text(b) === label);
  const tab = (id) => at(`[data-md-edit-tab="${id}"]`);
  const picked = () => ta().value.slice(ta().selectionStart, ta().selectionEnd);
  return { gh, shown, at, ui, ta, type, button, tab, picked };
};

test('Wikipedia: the text is written, previewed, compared and published, and the page shows it saved', async (t) => {
  const e = await open(t, 'tabs', { answers: { 'commits/*/check-runs': { check_runs: [{ name: 'test', status: 'completed', conclusion: 'failure' }] } } });
  assert.equal(e.ui().dataset.mdEditVariant, 'tabs');
  assert.equal(e.ta().value, SECOND.trimEnd());
  assert.match(text(e.ui()), /No changes/);
  assert.equal(e.at('[data-md-edit-publish]').disabled, true, 'nothing to publish yet');
  e.tab('changes').click();
  assert.match(text(e.ui()), /No changes.*No changes/);
  e.tab('write').click();
  e.type('## Second\n\nClosing **bold** words.');
  assert.match(text(e.ui()), /\+1 ?−1/);
  e.tab('preview').click();
  assert.equal(text(e.ui().querySelector('[id$="-preview"] strong')), 'bold');
  e.tab('changes').click();
  await until(() => e.ui().querySelector('ins'), 'the change marked');
  assert.equal(text(e.ui().querySelector('ins')), 'bold');
  await until(() => window.localStorage.getItem(KEY), 'the draft');
  e.at('[data-md-edit-publish]').click();
  const sheet = e.at('dialog[data-md-edit-sheet]');
  assert.match(text(sheet), /o\/r · main · docs\/x\.md ?§ Second\+1 ?−1/);
  sheet.querySelector('[data-md-edit-commit]').click();
  await until(() => e.at('[data-md-edit-receipt]'), 'the receipt');
  assert.deepEqual(e.gh.writes.map((w) => [w.path, w.branch, w.message]), [[AT, 'main', 'Edit docs/x.md § Second']]);
  assert.equal(e.gh.files[AT], FULL.replace('Closing words', 'Closing **bold** words'));
  assert.match(e.shown.at(-1), /^# Title[^]*Closing \*\*bold\*\* words\.\n$/, 'the page is drawn from the saved text');
  assert.equal(e.ui(), null);
  assert.equal(window.localStorage.getItem(KEY), null, 'the draft is gone');
  await until(() => /Committed abc1234 to main.*Checks failed: test/.test(text(e.at('[data-md-edit-receipt]'))), 'the checks');
});

test('Wikipedia: a warning is counted, marked on its line and opened from either place', async (t) => {
  const e = await open(t, 'tabs');
  e.type('## Second\n\nClosing words.\n\nOne \u2014 two.');
  await until(() => e.button('1 warning')?.classList.contains('hidden') === false, 'the count');
  const mark = e.at('[data-md-edit-mark]');
  assert.equal(mark.dataset.mdEditMark, '4');
  e.tab('preview').click();
  e.button('1 warning').click();
  assert.equal(e.tab('write').getAttribute('aria-selected'), 'true');
  assert.equal(e.picked(), 'One \u2014 two.');
  const note = e.ui().querySelector('[role="status"]');
  assert.match(text(note), /em dash/i);
  send(e.ta(), 'keydown', { key: 'Escape' });
  assert.equal(note.classList.contains('hidden'), true, 'Escape puts the note away, and the editor stays');
  mark.click();
  assert.equal(note.classList.contains('hidden'), false);
});

test('Wikipedia on a phone fills the screen, keeps the arrow keys to its tabs, and comes back to a draft', async (t) => {
  const e = await open(t, 'tabs', { phone: true });
  assert.equal(e.ui().getAttribute('role'), 'dialog');
  assert.match(text(e.ui()), /Second ?x\.md · main/);
  assert.equal(document.body.style.overflow, 'hidden');
  send(e.tab('write'), 'keydown', { key: 'End' });
  assert.equal(e.tab('changes').getAttribute('aria-selected'), 'true');
  send(e.tab('changes'), 'keydown', { key: 'ArrowRight' });
  assert.equal(e.tab('write').getAttribute('aria-selected'), 'true');
  e.type('');
  e.tab('preview').click();
  assert.match(text(e.ui().querySelector('[role="tabpanel"][id$="-preview"]')), /^Empty$/);
  e.type('## Second\n\nKept.');
  await until(() => window.localStorage.getItem(KEY), 'the draft');
  const kept = window.localStorage.getItem(KEY);
  e.at('[data-md-edit-cancel]').click();
  assert.equal(text(e.at('[data-md-edit-cancel]')), 'Discard changes', 'one tap does not lose it');
  e.at('[data-md-edit-cancel]').click();
  assert.equal(e.ui(), null);
  assert.equal(document.body.style.overflow, '');
  window.localStorage.setItem(KEY, kept);
  const again = await open(t, 'tabs', { phone: true });
  assert.equal(again.ta().value, '## Second\n\nKept.');
  assert.match(text(again.ui()), /Draft restored/);
});

test('Studio: the reading follows the typing, and the keyboard marks bold, a link, and publishes', async (t) => {
  const e = await open(t, 'studio');
  const reading = () => e.ui().querySelector('section[aria-label="Reading"]');
  assert.equal(e.ui().dataset.mdEditVariant, 'studio');
  e.type('## Second\n\nClosing new words.');
  await until(() => reading().querySelector('ins'), 'the change drawn');
  assert.equal(text(reading().querySelector('ins')), 'new');
  e.tab('clean').click();
  assert.equal(reading().querySelector('ins'), null);
  assert.match(text(reading()), /Closing new words\./);
  const ctrl = (key) => send(e.ta(), 'keydown', { key, ctrlKey: true });
  e.ta().focus(); e.ta().setSelectionRange(19, 22);
  ctrl('b');
  assert.equal(e.ta().value, '## Second\n\nClosing **new** words.');
  assert.equal(e.picked(), 'new');
  ctrl('k');
  assert.equal(e.ta().value, '## Second\n\nClosing **[new](url)** words.');
  assert.equal(e.picked(), 'url');
  ctrl('Enter');
  assert.ok(e.at('dialog[data-md-edit-sheet]'));
  await until(() => /Nothing at url/.test(text(e.at('dialog[data-md-edit-sheet]'))), 'the link looked up');
  e.at('[data-md-edit-back]').click();
  assert.equal(e.at('dialog[data-md-edit-sheet]'), null);
  assert.equal(e.gh.writes.length, 0);
});

test('Studio: the checks list what the text breaks, look up its links, and lead to each', async (t) => {
  const e = await open(t, 'studio');
  e.type('## Second\n\nOne \u2014 two, [there](y.md), [gone](z.md).');
  const chip = () => e.ui().querySelector('button[aria-expanded][data-title-tip="Checks"]');
  assert.equal(chip().getAttribute('aria-label'), 'Checks: 1 warning');
  chip().click();
  const list = () => e.ui().querySelector('[role="dialog"][aria-label="Checks"]');
  assert.match(text(list()), /Checking 2 new links/);
  await until(() => /Nothing at z\.md/.test(text(list())), 'the missing file');
  assert.equal(chip().getAttribute('aria-label'), 'Checks: 2 warnings');
  const row = (re) => [...list().querySelectorAll('li button')].find((b) => re.test(text(b)));
  row(/Nothing at/).click();
  assert.equal(e.picked(), 'z.md');
  row(/dash/i).click();
  assert.match(e.picked(), /^One/);
  send(document, 'keydown', { key: 'Escape' });
  assert.equal(list().hidden, true, 'Escape closes the checks first');
  send(document, 'keydown', { key: 'Escape' });
  assert.equal(text(e.at('[data-md-edit-cancel]')), 'Discard changes');
  send(document, 'keydown', { key: 'Escape' });
  assert.ok(e.ui(), 'a third Escape does not lose the text');
});

test('the switch from one editor to the other takes the text along', async (t) => {
  const e = await open(t, 'tabs', { address: '?editor=tabs' });
  e.type('## Second\n\nCarried.');
  e.at('[data-md-edit-switch-to="studio"]').click();
  await until(() => e.ui()?.dataset.mdEditVariant === 'studio', 'the other editor');
  assert.equal(e.ta().value, '## Second\n\nCarried.');
  assert.equal(document.querySelectorAll('[data-md-edit-variant]').length, 1);
});

test('a section changed elsewhere since is not overwritten, and the reader can take their text away', async (t) => {
  const e = await open(t, 'tabs');
  e.type('## Second\n\nMine.');
  const theirs = e.gh.files[AT] = FULL.replace('Closing words', 'Theirs');
  e.at('[data-md-edit-publish]').click();
  const sheet = e.at('dialog[data-md-edit-sheet]');
  sheet.querySelector('[data-md-edit-commit]').click();
  await until(() => /This section changed on main since you opened it; nothing was written/.test(text(sheet)), 'the conflict');
  assert.equal(e.gh.files[AT], theirs);
  [...sheet.querySelectorAll('button')].find((b) => /Copy my section/.test(b.textContent)).click();
  await until(() => copied.length, 'the copy');
  assert.equal(copied.at(-1), '## Second\n\nMine.');
  assert.ok(e.ui(), 'the editor stays open under it');
});

test('a save on a new branch says when its pull request was not opened, and links the branch', async (t) => {
  // A new branch starts with the file as it is on main.
  const branched = ({ body }) => { e.gh.files[`o/r@${body.ref.replace('refs/heads/', '')}:${AT}`] = FULL; return {}; };
  const e = await open(t, 'tabs', { answers: { 'git/ref/heads/main': { object: { sha: 'base' } }, 'POST git/refs': branched, 'POST pulls': 422 } });
  runLib(window, 'lib/gh-transfer.js');
  e.type('## Second\n\nOn a branch.');
  e.at('[data-md-edit-publish]').click();
  const sheet = e.at('dialog[data-md-edit-sheet]');
  const pr = sheet.querySelector('input[value="pr"]');
  pr.checked = true; send(pr, 'change');
  sheet.querySelector('[data-md-edit-commit]').click();
  await until(() => e.at('[data-md-edit-receipt]') , 'the save');
  assert.match(text(e.at('[data-md-edit-receipt]')), /Committed abc1234 to edit\/x-\d+.*The pull request was not opened/);
  assert.equal(e.gh.files[AT], FULL, 'main is as it was');
  assert.equal(e.shown.length, 0);
});
