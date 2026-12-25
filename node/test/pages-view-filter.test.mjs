// app/index.html: the Pages view and the find pill in the header, the two parts of the
// page a reader of the catalog uses together. Their own markup and code are taken from
// the page and mounted as it mounts them: folder chips, the filter typed in the header,
// the address they keep, the recent terms and a card's faces.

import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeLayout, makeWindow, readerSees, startAlpine, until } from './bootstrap.mjs';
import { page, shellScript } from './shell.mjs';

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
document.body.append(document.importNode($('#gallery-cards', parsed), true));
const opened = [];
document.addEventListener('alpine:init', () => {
  const A = window.Alpine;
  A.store('browser', { repo: 'mehrlander/web-tools', ref: 'main', defaultRef: 'main' });
  const made = {};
  // own way: makeShell runs the script on a stand-in Alpine; these two are mounted in a real one
  new Function('window', 'document', 'Alpine', 'location', 'history', 'localStorage', '__made', shellScript() + '\n;Object.assign(__made, { gallery, findPill });')(
    window, document, A, window.location, window.history, localStorage, made);
  A.data('gallery', made.gallery); A.data('findPill', made.findPill);
  window.__app = { view: 'pages', configErr: '', hasToken: () => false, ensureBrowser: async (r) => opened.push(r), openFile: async (p) => opened.push(p) };
});
await startAlpine(window, ['lib/kits/csv.js', 'lib/kits/repo-address.js']);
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
  type('red');
  key('Enter');
  bar.focus();
  key('Escape');
  bar.focus();
  await until(() => again().join() === 'red,green', 'both terms');
  [...document.querySelectorAll('#find-bar button')].find((b) => b.textContent === 'green').click();
  await listed('Green page');
  key('Escape');
  await listed('Blue page', 'Red page', 'Green page');
  assert.deepEqual(JSON.parse(localStorage.getItem('findPill:pages')), ['red', 'green'], 'kept for this view');
});

test('a folder chip shows its folder with its count, All shows every one, and the address says which', async () => {
  assert.deepEqual([...view.querySelectorAll('[data-slot="frame:count-chips"] button')].map((b) => b.textContent.replace(/\s+/g, '')),
    ['All5', 'pages/*.html3', 'pages/probes/1', 'lib/kits/demos/1']);
  chip('pages/probes').click();
  await listed('Blue probe');
  await until(() => /filter=probes/.test(address()), 'the folder in the address');
  chip('All').click();
  await listed('Blue page', 'Red page', 'Green page', 'Blue probe', 'Demo');
  chip('pages/*').click();
  await listed('Blue page', 'Red page', 'Green page');
  await until(() => !/filter=/.test(address()), 'the default folder to leave the address');
});

test('a card says why it has no picture, runs its page, shows its source, and opens its file', async () => {
  const card = view.querySelector('[data-part="item"]'), face = (name) => $('[aria-label="' + name + '"]', card);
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
