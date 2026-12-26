// What a reader does with a file the viewer draws through a library: page and
// search a PDF, read a Word file by its pages or its words, open a deck, see a
// picture and its size, read a Markdown file's changes, copy a file's text.
//
// The libraries are stand-ins that keep what they were asked; the viewer's own
// kits are the real ones, which the page asks for through gh.load.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Diff from 'diff';
import createDOMPurify from 'dompurify';
import { marked } from 'marked';
import { makeWindow, startAlpine, mount, runLib, until } from './bootstrap.mjs';
import { fakeLayout } from './fake-browser.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window, problems } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
fakeLayout(window, { width: 400 });
const answers = { '': { default_branch: 'main' } };   // each case says what GitHub's compare finds
const gh = fakeGH({ answers, files: { 'o/r:docs/plan.pdf': 'pdf bytes', 'o/r:a.docx': 'word bytes', 'o/r:a.pptx': 'deck bytes', 'o/r:a.png': 'png' } });
window.GH = gh.GH;
window.gh = new gh.GH({ repo: 'me/page' });
// The library kits are each case's stand-ins, and the viewer asks for them ahead.
window.gh.load = async (p) => { if (!/^kits\/(pdf|docx|pptx)\.js$/.test(p)) runLib(window, 'lib/' + p); };
window.marked = marked;
window.Diff = Diff;
window.DOMPurify = globalThis.DOMPurify = createDOMPurify(window);
const noted = [];
window.__note = (e, at) => noted.push(at.why);
await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/alpineComponents/viewer.js']);
const R = window.ViewRegistry;
R.loadAsset = async () => {};

const v = await mount(window, 'viewer({ bindStore: false })');
const one = (sel) => v.el.querySelector(sel);
const body = () => one('[data-view-body]');
const text = (el) => el.textContent.replace(/\s+/g, ' ').trim();
const show = (name, content = 'PK', at = {}) => v.data.show(name, content, { repo: 'o/r', ref: 'main', ...at });
const send = (el, type, more) => el.dispatchEvent(Object.assign(new window.Event(type, { bubbles: type !== 'error', cancelable: true }), more));

// ── a PDF ────────────────────────────────────────────────────────────────────

// Three pages; the word `fund` stands twice, and a search for `broken` fails.
function fakePdf() {
  let at = 0, hits = [], hit = 0, on;
  const flow = {
    active: () => at, go: (i) => { at = i; on.onPage(i); }, fit: () => on.onZoom(1),
    find: (list) => { hits = list; }, findClear: () => { hits = []; }, findCount: () => hits.length,
    activeFind: () => hit, findGo: (i) => { hit = (i + hits.length) % hits.length; },
  };
  return { zoom: (z) => on.onZoom(z), pdf: {
    firstLook: async () => ({ pages: 3, find: async (q) => {
      if (q === 'broken') throw new Error('no text layer');
      const found = q === 'fund' ? [{}, {}] : [];
      return { hits: found, count: found.length };
    } }),
    flow: async (look, stage, opts) => { on = opts; return flow; },
  } };
}
const pdf = (k) => one(`[data-pdf="${k}"]`);

test('a PDF is turned page by page or from its list, and the workbench link follows', async () => {
  const fake = fakePdf();
  window.pdf = fake.pdf;
  await show('docs/plan.pdf');
  assert.equal(pdf('page').textContent, '1 / 3');
  assert.equal(pdf('prev').disabled, true);
  pdf('next').click();
  assert.equal(pdf('page').textContent, '2 / 3');
  const workbench = () => v.data.fileUrls.find((u) => /Workbench/.test(u.l));
  assert.match(workbench().u, /pdf-inspect\.html.*#gh=o\/r@main:docs\/plan\.pdf&page=2$/);
  pdf('jump').open = true; send(pdf('jump'), 'toggle');
  assert.deepEqual([...pdf('jumplist').querySelectorAll('a')].map(text), ['Page 1', 'Page 2', 'Page 3']);
  pdf('jumplist').querySelectorAll('a')[2].click();
  assert.equal(pdf('page').textContent, '3 / 3');
  assert.equal(pdf('next').disabled, true);
  assert.equal(pdf('jump').open, false);
  fake.zoom(1.5);
  assert.equal(text(one('.viewer-pdf-zoom:not(.hidden)')), '150%');
  pdf('zoomreset').click();
  assert.equal(one('.viewer-pdf-zoom:not(.hidden)'), null);
});

test('a PDF is searched: the matches are stepped through, none is said, and text that did not read is not none', async () => {
  const count = () => pdf('findcount').textContent, bar = () => !pdf('findbar').classList.contains('hidden');
  const type = (q) => { pdf('findinput').value = q; send(pdf('findinput'), 'input'); };
  send(pdf('stage'), 'keydown', { key: 'f', ctrlKey: true });
  assert.equal(bar(), true);
  type('fund'); await until(() => count() === '1/2', 'the matches');
  send(pdf('findinput'), 'keydown', { key: 'Enter' });
  assert.equal(count(), '2/2');
  pdf('findprev').click();
  assert.equal(count(), '1/2');
  type('nowhere'); await until(() => count() === 'None', 'the empty search');
  assert.equal(pdf('findnext').disabled, true);
  noted.length = 0;
  type('broken'); await until(() => count() === 'Not read', 'the failure');
  assert.equal(noted.length, 1);
  send(pdf('findinput'), 'keydown', { key: 'Escape' });
  assert.equal(bar(), false);
  assert.equal(count(), '');
});

// ── a Word file ──────────────────────────────────────────────────────────────

// Rectangles for what splitPage measures: a block is as tall as its data-h, and
// blocks and rows stand one under another.
const measured = () => {
  const P = window.Element.prototype, was = P.getBoundingClientRect;
  const tall = (el) => Number(el.dataset.h) || [...el.children].reduce((n, c) => n + tall(c), 0);
  const top = (el) => { const up = el.parentElement; if (!up || /^(ARTICLE|SECTION)$/.test(el.tagName)) return 0;
    return top(up) + [...up.children].slice(0, [...up.children].indexOf(el)).reduce((n, c) => n + tall(c), 0); };
  P.getBoundingClientRect = function () { return { top: top(this), bottom: top(this) + tall(this), height: tall(this), width: 600, left: 0, right: 600 }; };
  return () => { P.getBoundingClientRect = was; };
};

test('a Word file is cut into pages that lose nothing, each with its header, number and link rules', async () => {
  runLib(window, 'lib/kits/docx.js');
  const kit = window.docxKit, prepare = kit.prepare, back = measured();
  kit.prepare = async (bytes) => ({ bytes, report: { survey: { controls: [{}] } } });
  window.JSZip = globalThis.JSZip = function () {};
  window.docx = { renderAsync: async (bytes, into, styles, { className }) => {
    into.innerHTML = `<section class="${className}" style="min-height:100px"><header>Agency</header><article>
      <p data-h="60">One</p><p data-h="30">Two <a href="javascript:alert(1)">bad</a> <a href="https://ofm.wa.gov">good</a></p>
      <table><tbody>${['r1', 'r2', 'r3', 'r4'].map((t) => `<tr data-h="30"><td>${t}</td></tr>`).join('')}</tbody></table><p data-h="20">Last</p></article>
      <footer>${kit.PAGE_FIELD} of ${kit.NUMPAGES_FIELD}</footer></section>`;
  } };
  try {
    await show('a.docx');
    const pages = [...body().querySelectorAll('section')];
    assert.deepEqual(pages.map((p) => text(p.querySelector('article')).replace('bad good', '').trim()), ['OneTwo', 'r1r2r3', 'r4Last']);
    assert.deepEqual(pages.map((p) => text(p.querySelector('footer'))), ['1 of 3', '2 of 3', '3 of 3']);
    assert.ok(pages.every((p) => text(p.querySelector('header')) === 'Agency'));
    assert.deepEqual([...body().querySelectorAll('a')].map((a) => a.getAttribute('href')), [null, 'https://ofm.wa.gov']);
    assert.match(v.data.stats, /3 pages.*1 control/);
    assert.deepEqual({ ...await v.el.__doc.locate('LAST') }, { text: 'LAST', page: 3 });
    assert.equal(await v.el.__doc.locate('nowhere'), null);
    v.el.__doc.setZoom(2);
    assert.equal(text(one('.viewer-page-zoom:not(.hidden)')), '200%');
    kit.prepare = async () => { throw new Error('not a zip'); };
    await show('a.docx');
    assert.match(text(body()), /did not open as a document/);
  } finally { back(); kit.prepare = prepare; }
});

test('a Word file read for its words is cleaned, and one that does not open is said', async () => {
  window.mammoth = { images: { imgElement: (f) => f }, convertToHtml: async (input, { convertImage }) => {
    const src = async (contentType) => (await convertImage({ contentType, read: async () => 'AAAA' })).src;
    return { value: `<p onclick="x()">Dear reader</p><img src="${await src('image/png')}"><i>${await src('image/x-emf')}</i>` };
  } };
  await show('a.docx'); await v.data.switchMode('docx');
  const words = one('[data-docx="body"]');
  assert.equal(words.classList.contains('hidden'), false);
  assert.match(text(words), /Dear reader/);
  assert.equal(words.querySelector('[onclick]'), null);
  assert.equal(words.querySelector('img').getAttribute('src'), 'data:image/png;base64,AAAA');
  assert.equal(words.querySelector('i').textContent, 'undefined', 'a picture no browser draws is left out');
  window.mammoth.convertToHtml = async () => { throw new Error('not a zip'); };
  await v.data.switchMode('docx');
  assert.match(text(one('[data-docx="msg"]')), /did not open as a document/);
});

// ── a deck and a picture ─────────────────────────────────────────────────────

test('a deck says how many slides it has and goes to one, and one that does not open is said', async () => {
  const went = [];
  let open = async () => ({ slideCount: 4, goToSlide: (i) => went.push(i), destroy() {} });
  R._deckPainter = Promise.resolve({ PptxViewer: { open: (...a) => open(...a) } });
  await show('a.pptx');
  assert.match(v.data.stats, /^4 slides/);
  v.el.__deck.goTo(2);
  assert.deepEqual(went, [2]);
  open = async () => { throw new Error('not a zip'); };
  await show('a.pptx');
  assert.match(text(body()), /did not open as a deck/);
  R._deckPainter = Promise.resolve({});
  await show('a.pptx');
  assert.match(text(body()), /slide painter loaded but exported nothing/);
});

test('a picture shows its size once drawn, and one that does not decode is said', async () => {
  await show('a.png');
  const img = one('[data-img="el"]');
  Object.defineProperties(img, { naturalWidth: { value: 640 }, naturalHeight: { value: 480 } });
  send(img, 'load');
  assert.match(v.data.stats, /^640 × 480 · 3 B$/);
  assert.equal(img.classList.contains('hidden'), false);
  await show('a.png');
  send(one('[data-img="el"]'), 'error');
  assert.match(text(body()), /did not decode as an image/);
});

// ── a text file ──────────────────────────────────────────────────────────────

test('Copy takes the file\'s text and says whether it did, and a binary has none to offer', async () => {
  let clip = '', ok = true;
  window.copy.text = async (t) => { clip = t; return ok; };
  await show('a.txt', 'plain words');
  const button = one('button[data-title-tip="Copy the text of this file"]');
  await new Promise((r) => window.requestAnimationFrame(r));   // the picture before it hid Copy on this frame
  // The label goes back by itself, so every one it wears is kept.
  const said = [], seen = new window.MutationObserver(() => said.push(button.dataset.titleTip));
  seen.observe(button, { attributes: true, attributeFilter: ['data-title-tip'] });
  button.click();
  await until(() => said.includes('Copied'), 'the copy');
  assert.equal(clip, 'plain words');
  ok = false;
  button.click();
  await until(() => said.includes('The copy failed'), 'the refusal');
  seen.disconnect();
  await show('a.png');
  await until(() => button.style.display === 'none', 'no Copy on a picture');
});

test('Comments draws a source file by its comments', async () => {
  await show('a.js', '// The first remark.\nlet a = 1;\n\n// The second.\nlet b = 2;\n');
  await v.data.switchMode('comments');
  assert.match(text(body()), /The first remark\./);
  assert.doesNotMatch(text(body()), /let b/, 'the code under it is folded');
});

test('a save from the Markdown preview is drawn, unless another file is open by then', async () => {
  let edit;
  window.mdDoc = { enhance: (el, md, opts) => { edit = opts.edit; }, contain() {} };
  try {
    await show('a.md', '# Before'); await v.data.switchMode('preview');
    const first = edit;
    assert.equal(await first.onSaved('# After'), true);
    assert.equal(text(body()), 'After');
    assert.equal(v.data.content, '# After');
    await show('b.md', '# Other'); await v.data.switchMode('preview');
    assert.equal(await first.onSaved('# Late'), false);
    assert.equal(text(body()), 'Other');
  } finally { delete window.mdDoc; }
});

// ── a Markdown file's changes ────────────────────────────────────────────────

const FROM = 'o/r@base1:', OLD = 'Alpha stands.\n\nBeta was here.\n\nGamma stands.\n\nDelta was here.\n', NEW = 'Alpha stands.\n\nBeta is here.\n\nGamma stands.\n\nDelta is here.\n\nEpsilon is new.\n';
const head = () => text(one('[data-md-changes-head]'));
const changes = async (name, compare, content = NEW) => {
  answers['compare/**'] = compare;
  await show(name, content, { ref: 'feature' }); await v.data.switchMode('changes');
};

test('Changes counts what the branch edited and added, and steps through it by button or arrow', async () => {
  gh.files[FROM + 'a.md'] = OLD;
  await changes('a.md', { merge_base_commit: { sha: 'base1' }, files: [{ filename: 'a.md', status: 'modified' }] });
  assert.match(head(), /against ?main.*2 edited.*1 added/);
  const at = () => one('[data-md-changes-at]').textContent;
  assert.equal(at(), '1 of 3');
  one('[aria-label="Next change"]').click();
  assert.equal(at(), '2 of 3');
  send(document.body, 'keydown', { key: 'ArrowDown' });
  assert.equal(at(), '3 of 3');
  one('[aria-label="Previous change"]').click();
  assert.equal(at(), '2 of 3');
});

test('Changes reads a renamed file under its old name, and tells a new file from an unchanged one', async () => {
  gh.files[FROM + 'old.md'] = OLD;
  await changes('new.md', { merge_base_commit: { sha: 'base1' }, files: [{ filename: 'new.md', previous_filename: 'old.md', status: 'renamed' }] });
  assert.match(head(), /2 edited.*1 added/);
  await changes('fresh.md', { merge_base_commit: { sha: 'base1' }, files: [{ filename: 'fresh.md', status: 'added' }] });
  assert.match(head(), /new file/);
  await changes('same.md', { merge_base_commit: { sha: 'base1' }, files: [] });
  assert.match(head(), /no changes/);
});

test('Changes that could not be read are not "no changes", and the file still reads', async () => {
  await changes('a.md', 500);
  assert.equal(head(), 'Changes unavailable');
  assert.match(text(one('[data-md-changes]')), /Epsilon is new/);
  gh.files[FROM + 'a.md'] = 403;
  await changes('a.md', { merge_base_commit: { sha: 'base1' }, files: [{ filename: 'a.md', status: 'modified' }] });
  assert.equal(head(), 'Changes unavailable');
});

test('nothing above printed an error', () => assert.deepEqual(problems, []));
