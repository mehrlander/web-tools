// Markdown from repo files, PR bodies, chat turns and #gz= payloads reaches the
// page through four kits that run marked: source-peek.js (a peeked file),
// guide-render.js (a PR's guide), chat-render.js (a session's turns) and
// md-doc.js (the Map view's sheet, Dictate, audit-render). marked passes inline
// HTML through by design, and the result lands via innerHTML on the origin
// whose localStorage holds the owner's GitHub token. Each kit must therefore
// run its output through DOMPurify, as lib/alpineComponents/viewer.js does.
//
// Real marked and real DOMPurify, not stubs: the question is what survives the
// pair, and a stub would only answer what the stub was written to answer.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { repoRoot, makeWindow } from './bootstrap.mjs';

const require = createRequire(import.meta.url);
const { marked } = require('marked');
const createDOMPurify = require('dompurify');

const { window } = makeWindow();
// chat-render reads marked as a bare global, as the browser's UMD build leaves it.
globalThis.marked = window.marked = marked;
window.DOMPurify = createDOMPurify(window);
const run = rel => new Function('window', 'document', readFileSync(path.join(repoRoot, rel), 'utf8'))(window, window.document);
run('lib/kits/repo-address.js');
run('lib/kits/csv.js');
run('lib/kits/source-peek.js');
run('lib/kits/guide-render.js');
run('lib/kits/swipe-deck.js');
globalThis.swipeDeck = window.swipeDeck;
run('lib/kits/chat-render.js');
run('lib/kits/src-doc.js');
run('lib/kits/md-doc.js');

// Each line is a way inline HTML in markdown can run script once assigned
// through innerHTML. A raw <script> does not run that way, but it is stripped
// anyway so a later outerHTML round trip cannot revive it.
const HOSTILE = [
  'Hello <img src=x onerror="window.pwned=1"> there.',
  '[click](javascript:window.pwned=1)',
  '<svg><g onload="window.pwned=1"></g></svg>',
  '<script>window.pwned=1</script>',
  '<a href="javascript:window.pwned=1">raw</a>',
  '<iframe src="javascript:window.pwned=1"></iframe>',
].join('\n\n');

function assertInert(html, who) {
  const t = window.document.createElement('template');
  t.innerHTML = html;
  const all = [...t.content.querySelectorAll('*')];
  for (const el of all) {
    for (const a of el.attributes) {
      assert.doesNotMatch(a.name, /^on/i, `${who}: <${el.localName} ${a.name}> survived`);
      assert.doesNotMatch(a.value, /^\s*javascript:/i, `${who}: <${el.localName} ${a.name}="${a.value}"> survived`);
    }
  }
  assert.equal(t.content.querySelectorAll('script, iframe').length, 0, `${who}: a script or iframe survived`);
  assert.match(t.content.textContent, /Hello/, `${who}: the harmless prose is still there`);
}

test('source-peek sanitizes a peeked markdown file', () => {
  assertInert(window.SourcePeek.markdownHtml(HOSTILE), 'source-peek');
});

test('source-peek refuses to render markdown without DOMPurify', () => {
  const keep = window.DOMPurify;
  delete window.DOMPurify;
  try { assert.throws(() => window.SourcePeek.markdownHtml('# x'), /DOMPurify/); }
  finally { window.DOMPurify = keep; }
});

test('guide-render sanitizes a PR body', () => {
  const out = window.GuideRender.render(HOSTILE, { DOMParser: window.DOMParser });
  assertInert(out.html, 'guide-render');
});

test('guide-render renders nothing without DOMPurify', () => {
  const keep = window.DOMPurify;
  delete window.DOMPurify;
  try { assert.equal(window.GuideRender.render('# x', { DOMParser: window.DOMParser }).html, ''); }
  finally { window.DOMPurify = keep; }
});

// The Map's sheet draws through md-doc, and by itself where that did not load.
test('map-ui sanitizes a document it draws without md-doc', async () => {
  run('lib/kits/map-ui.js');
  const { mdDoc } = window, host = window.document.createElement('div');
  delete window.mdDoc;
  try {
    assert.equal(await window.MapUi.renderDoc(host, 'docs/a.md', HOSTILE), 'rendered');
    assertInert(host.innerHTML, 'map-ui');
  } finally { window.mdDoc = mdDoc; }
});

test('chat-render sanitizes an assistant turn', () => {
  assertInert(window.chatRender.markdown(HOSTILE).innerHTML, 'chat-render');
});

test('chat-render keeps only text without DOMPurify', () => {
  const keep = window.DOMPurify;
  delete window.DOMPurify;
  try {
    const el = window.chatRender.markdown('Hello <img src=x onerror="window.pwned=1">');
    assert.equal(el.querySelector('img'), null);
    assert.match(el.textContent, /Hello/);
  } finally { window.DOMPurify = keep; }
});

// md-doc sanitizes when the caller passes no sanitize option, which is how
// md-surface.js, map.js's sheet, audit-render.html and dictate.html call it.
test('md-doc html() sanitizes with no sanitize option', () => {
  assertInert(window.mdDoc.html(HOSTILE), 'md-doc html');
  assertInert(window.mdDoc.html(HOSTILE, { proseClass: '' }), 'md-doc html bare');
});

test('md-doc render() sanitizes with no sanitize option', () => {
  const host = window.document.createElement('div');
  window.mdDoc.render(host, HOSTILE, { copy: false });
  assertInert(host.innerHTML, 'md-doc render');
});

test('md-doc fails closed without DOMPurify: the source as text, no markup', () => {
  const keep = window.DOMPurify;
  delete window.DOMPurify;
  try {
    const t = window.document.createElement('template');
    t.innerHTML = window.mdDoc.html('# Hi <img src=x onerror="window.pwned=1">');
    assert.equal(t.content.querySelector('img, h1'), null);
    assert.match(t.content.textContent, /# Hi <img/);
    const host = window.document.createElement('div');
    window.mdDoc.render(host, '# Hi <img src=x onerror="window.pwned=1">');
    assert.equal(host.querySelector('img, h1'), null);
    assert.match(host.textContent, /# Hi <img/);
  } finally { window.DOMPurify = keep; }
});

test('md-doc keeps a caller\'s own sanitizer, and an explicit opt-out', () => {
  assert.match(window.mdDoc.html('x', { sanitize: () => '<p>mine</p>' }), /mine/);
  assert.match(window.mdDoc.html('<b data-k="1">x</b>', { proseClass: '', sanitize: false }), /data-k/);
});
