// Markdown from repo files, PR bodies and chat turns reaches the page through
// three kits that run marked: source-peek.js (a peeked file), guide-render.js
// (a PR's guide) and chat-render.js (a session's turns). marked passes inline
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
