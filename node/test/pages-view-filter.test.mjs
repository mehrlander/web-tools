// The Pages view (lib/alpineComponents/gallery.js) and the find pill in the header
// (find-pill.js), which a reader of the catalog uses together. app/index.html's own
// places for them are taken from the page: folder chips, the filter typed in the header,
// the address they keep, the recent terms and a card's faces.

import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeLayout, makeWindow, readerSees, startAlpine, until } from './bootstrap.mjs';
import { page } from './shell.mjs';

const { window } = makeWindow({ url: 'https://localhost/web-tools/app/?view=pages&q=blue', html: `<!doctype html><html><body>
  <div x-data="{ view: 'pages', mapTab: '', projectTab: '', listsTab: '', programTab: '', waitingTab: '', docsTab: '', hereTab: '', stageTab: '', _bootRouted: true, pagesSeen: true }">
  <header></header><div id="find-bar"></div><main></main></div></body></html>` });
fakeLayout(window);
const { document, localStorage } = window;
const $ = (s, at = document) => at.querySelector(s);
const CSV = `label,title,href,group,top,note,code
one,Blue page,one.html,Main,main,,https://github.com/mehrlander/web-tools/blob/main/pages/one.html
two,Red page,two.html,Main,main,said of a blue thing,
three,Green page,three.html,Main,main,,
probe,Blue probe,probes/probe.html,Probes,probes,,
demo,Demo,../lib/kits/demos/demo.html,Kit demos,kit-demos,,`;
let source = 503;
const had = globalThis.fetch;
globalThis.fetch = window.fetch = async (url) => (/pages\.csv$/.test(url) ? new Response(CSV)
  : /one\.html$/.test(url) ? (source === 503 ? new Response('', { status: 503 }) : new Response(source)) : new Response('', { status: 404 }));
test.after(() => { globalThis.fetch = had; });

const parsed = new window.DOMParser().parseFromString(page, 'text/html');
$('header').append(document.importNode($('[x-data="findPill()"]', parsed), true));
$('main').append(document.importNode($(`main [x-show="view==='pages'"]`, parsed), true));
const opened = [];
document.addEventListener('alpine:init', () => {
  window.Alpine.store('browser', { repo: 'mehrlander/web-tools', ref: 'main', defaultRef: 'main' });
  window.__app = { view: 'pages', configErr: '', hasToken: () => false, ensureBrowser: async (r) => { await Promise.resolve(); opened.push(r); }, openFile: async (p) => opened.push(p) };
});
await startAlpine(window, ['lib/kits/url-params.js', 'lib/kits/csv.js', 'lib/kits/repo-address.js', 'lib/kits/page-thumbs.js', 'lib/alpineComponents/gallery.js', 'lib/alpineComponents/find-pill.js']);
await until(() => $('#find-pill-box'), 'the bar');
const view = $('main [data-find-hoist]'), pill = $('header > div'), bar = $('#find-pill-box');
const cards = () => [...view.querySelectorAll('[data-part="item"]')].map((c) => $('[data-part="title"]', c).textContent);
const listed = (...names) => until(() => cards().join() === names.join(), names.join() || 'no card');
const chip = (name) => [...view.querySelectorAll('[data-slot="frame:count-chips"] button')].find((b) => b.textContent.replace(/\s+/g, '').startsWith(name));
const type = (words) => { bar.value = words; bar.dispatchEvent(new window.Event('input', { bubbles: true })); };
const key = (k) => bar.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
const address = () => window.location.search;

test('an address with a filter opens on what it names, in its folder, and the pill carries the words and the count', async () => {
  await listed('Blue page', 'Red page');
  await until(() => $('[aria-label="Filter: blue"]', pill), 'the words on the pill');
  bar.focus();
  await until(() => /2 pages/.test(readerSees(document.getElementById('find-bar'))), 'the count');
  key('Escape');
  await listed('Blue page', 'Red page', 'Green page');
  await until(() => !/q=/.test(address()), 'the filter to leave the address');
});

test('words typed in the header narrow the cards and go in the address; Enter keeps them, and a filter that finds nothing says so', async () => {
  bar.focus();
  type('green');
  await listed('Green page');
  await until(() => /[?&]q=green/.test(address()), 'the words in the address');
  assert.match(address(), /view=pages/, 'beside the view it had');
  key('Enter');
  await until(() => document.activeElement !== bar && cards().join() === 'Green page', 'the bar shut and the filter kept');
  bar.focus();
  type('zebra');
  await until(() => /No pages match\s*“\s*zebra/.test(readerSees(view)), 'that nothing matches');
  key('Escape');
  await listed('Blue page', 'Red page', 'Green page');
});

test('what was looked for is offered again in the open, empty field, newest first', async () => {
  bar.focus();
  const again = () => [...document.querySelectorAll('#find-bar button')].filter((b) => !b.getAttribute('aria-label') && !b.hasAttribute('data-find-submit-button')).map((b) => b.textContent);
  await until(() => again().join() === 'green', 'the term kept with Enter');
  for (const twice of ['red', 'red']) { type(twice); key('Enter'); bar.focus(); }
  key('Escape');
  bar.focus();
  await until(() => again().join() === 'red,green', 'both terms');
  [...document.querySelectorAll('#find-bar button')].find((b) => b.textContent === 'green').click();
  await listed('Green page');
  key('Escape');
  await listed('Blue page', 'Red page', 'Green page');
  assert.deepEqual(JSON.parse(localStorage.getItem('findPill:pages')), ['red', 'green'], 'kept for this view');
});

test('the open field offers the view\'s other panes that hold what was typed, and none that hold nothing', async () => {
  const box = $('[data-find-input]', view), says = () => readerSees(document.getElementById('find-bar'));
  bar.focus();
  type('green');
  box.dataset.findAlso = JSON.stringify([{ go: 'tab', arg: 'a', n: 2, noun: 'route' }, { go: 'tab', arg: 'b', n: 0, noun: 'script' }]);
  await until(() => /2 routes/.test(says()), 'the pane with matches');
  assert.doesNotMatch(says(), /script/);
  delete box.dataset.findAlso;
  key('Escape');
  await listed('Blue page', 'Red page', 'Green page');
});

test('a folder chip shows its folder with its count, All shows every one, and the address says which', async () => {
  assert.deepEqual([...view.querySelectorAll('[data-slot="frame:count-chips"] button')].map((b) => b.textContent.replace(/\s+/g, '')),
    ['All5', 'pages/*.html3', 'pages/probes/1', 'lib/kits/demos/1']);
  chip('pages/probes').click();
  await listed('Blue probe');
  await until(() => /filter=probes/.test(address()), 'the folder in the address');
  chip('All').click();
  await listed('Blue page', 'Red page', 'Green page', 'Blue probe', 'Demo');
  await until(() => /filter=all/.test(address()), 'every folder in the address');
  chip('pages/*').click();
  await listed('Blue page', 'Red page', 'Green page');
  await until(() => !/filter=/.test(address()), 'the default folder to leave the address');
});

test('a card says why it has no picture, runs its page, shows its source, and opens its file', async () => {
  const card = view.querySelector('[data-part="item"]'), face = (name) => $('[aria-label="' + name + '"]', card);
  // A browser reports an empty address as a picture that failed.
  if ($('img', card).getAttribute('src') === '') $('img', card).dispatchEvent(new window.Event('error'));
  await window.Alpine.nextTick();
  assert.match(readerSees(card), /Screenshots need a token/);
  assert.match(readerSees(card), /Blue page\n(\[one\]\n)?one/, 'its file name stands beside a title that says otherwise');
  face('Live preview').click();
  assert.equal((await until(() => $('iframe', card), 'the page')).getAttribute('src'), '../pages/one.html?use=main');
  face('HTML source').click();
  await until(() => /The source did not read: the page answered 503/.test(readerSees(card)), 'why there is no source');
  source = '<b>its source</b>';
  face('HTML source').click();
  await until(() => /<b>its source<\/b>/.test(readerSees(card)), 'the source, asked for again');
  assert.equal($('iframe', card), null);
  face('Open in Files').click();
  await until(() => opened.length === 2, 'the file');
  assert.deepEqual(opened, ['mehrlander/web-tools', 'pages/one.html']);
});

test('screenshots that arrive late go on the cards nobody has turned, and leave the face a reader picked', async () => {
  const [one, two] = view.querySelectorAll('[data-part="item"]'), had = window.PageThumbs.src;
  let arrive;
  const late = new Promise((r) => { arrive = r; });
  window.PageThumbs.src = () => late;
  window.__app.hasToken = () => true;
  window.TOKEN = 't';
  const gallery = window.Alpine.$data($('[x-data^="gallery("]'));
  gallery.loadThumbs(gallery.groups.flatMap((g) => g.items));
  $('[aria-label="Live preview"]', one).click();
  await until(() => $('iframe', one), 'the page the reader asked for');
  arrive('data:image/png;base64,AA==');
  await until(() => $('img', two)?.getAttribute('src') === 'data:image/png;base64,AA==', 'the picture on the card beside it');
  assert.ok($('iframe', one), 'the card still runs its page');
  window.PageThumbs.src = had;
});
