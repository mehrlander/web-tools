// Markdown from repo files, PR bodies, chat turns and #gz= payloads reaches the
// page through one function, window.markdownHtml (lib/vanilla-bundle.js).
// marked passes inline HTML through by design, and the result lands via
// innerHTML on the origin whose localStorage holds the owner's GitHub token, so
// that function runs it through DOMPurify and, without DOMPurify, returns the
// text escaped. The first half here renders hostile Markdown through the
// function and the kits that call it. The last test reads every file under
// lib/, app/ and pages/ and refuses a marked call anywhere else.
//
// Real marked and real DOMPurify, not stubs: the question is what survives the
// pair, and a stub would only answer what the stub was written to answer.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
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
run('lib/vanilla-bundle.js');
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

test('markdownHtml sanitizes blocks, a sentence and tokens', () => {
  assertInert(window.markdownHtml(HOSTILE), 'markdownHtml');
  assertInert(window.markdownHtml(marked.lexer(HOSTILE)), 'markdownHtml tokens');
  const line = window.markdownHtml('Hello <img src=x onerror="window.pwned=1"> **there** [a](javascript:x)', { inline: true });
  assertInert(line, 'markdownHtml inline');
  assert.match(line, /<strong>there<\/strong>/);
  assert.doesNotMatch(line, /<p>/);
  assert.equal(window.markdownHtml.ready(), true);
});

test('markdownHtml drops a style element, which would style the page around the document, and keeps the text beside it', () => {
  const html = window.markdownHtml('<style>body { max-width: 900px }</style>\n\n# Hello\n\n<b style="color: red">kept</b>', { config: { FORBID_TAGS: ['i'] } });
  assert.doesNotMatch(html, /<style|max-width/);
  assert.match(html, /<h1>Hello<\/h1>[\s\S]*<b style="color: red">kept<\/b>/);
});

for (const lib of ['DOMPurify', 'marked']) {
  test('markdownHtml without ' + lib + ' returns the text escaped', () => {
    const keep = window[lib];
    delete window[lib];
    try {
      const src = 'a <img src=x onerror="window.pwned=1">';
      for (const html of [window.markdownHtml(src), window.markdownHtml(src, { inline: true }), window.markdownHtml(marked.lexer(src))]) {
        const t = window.document.createElement('template');
        t.innerHTML = html;
        assert.equal(t.content.querySelector('img'), null);
        assert.match(t.content.textContent, /<img src=x/);
      }
      assert.equal(window.markdownHtml.ready(), false);
    } finally { window[lib] = keep; }
  });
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

// The Map's sheet draws through md-doc, and shows the source where that did not load.
test('map-ui shows a document as its source without md-doc', async () => {
  run('lib/kits/map-ui.js');
  const { mdDoc } = window, host = window.document.createElement('div');
  delete window.mdDoc;
  try {
    assert.equal(await window.MapUi.renderDoc(host, 'docs/a.md', HOSTILE), 'source');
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

test('md-doc takes no way around the sanitizer', () => {
  for (const sanitize of [false, (h) => h]) assertInert(window.mdDoc.html(HOSTILE, { sanitize }), 'md-doc with a sanitize option');
});

// ONE ROUTE. A call that turns Markdown into HTML, or a second Markdown
// library, is refused in every file but the owner. Reading marked's tokens
// (marked.lexer) is not a render and is allowed.
const OWNER = 'lib/vanilla-bundle.js';
// How many such calls each exception may hold, and why it is one.
const EXCEPT = {
  // `md` answers with HTML that the page shows as text, and `mdplain` reads
  // text out of a parsed document in which nothing loads or runs. The page
  // boots no library.
  'pages/bench.html': 2,
};
const RENDERS = /\bmarked\s*(?:\?\.|\.)\s*(?:parse|parseInline|parser|marked|Parser|Marked)\b|\.parseInline\b|(?:\bparse\b|\bparseInline\b)[^{}]*\}\s*=\s*(?:window\.|globalThis\.|self\.)?marked\b|\b(?:markdown-it|markdownit|micromark|showdown|snarkdown|commonmark)\b/g;
const code = (src) => src.replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, '').replace(/\s\/\/ .*$/gm, '');
const renders = (src) => code(src).match(RENDERS) || [];

test('the scan finds each shape a second route would take', () => {
  for (const bad of ['el.innerHTML = marked.parse(s)', 'x = window.marked?.parseInline(s)', 'window.marked.parser(toks)', 'const { parse } = window.marked;',
    "import('https://cdn.jsdelivr.net/npm/markdown-it/+esm')", 'm.parseInline(s)']) assert.equal(renders(bad).length, 1, bad);
  for (const good of ['marked.lexer(s)', '// marked.parse(s)', 'window.markdownHtml(s, { inline: true })', 'JSON.parse(marked)']) assert.equal(renders(good).length, 0, good);
});

test('Markdown reaches a page only through window.markdownHtml', () => {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'lib', 'app', 'pages'], { cwd: repoRoot, encoding: 'utf8' })
    .split('\n').filter((f) => /\.(m?js|html)$/.test(f) && f !== OWNER);
  assert.ok(files.length > 300, 'the listing found the tree');
  const over = [];
  for (const f of files) {
    const hits = renders(readFileSync(path.join(repoRoot, f), 'utf8'));
    if (hits.length > (EXCEPT[f] || 0)) over.push(f + ': ' + hits.join(', '));
  }
  assert.deepEqual(over, [], 'render through window.markdownHtml (lib/vanilla-bundle.js), or kits/md-doc.js over it');
});

// pages/links.html draws a dossier with a few rules of its own rather than
// marked, so the scan above cannot see it.
test('links.html escapes a dossier and keeps only web and mail links', () => {
  const src = readFileSync(path.join(repoRoot, 'pages/links.html'), 'utf8');
  const at = src.indexOf('      render(md) {');
  const body = src.slice(at, src.indexOf('\n      },', at));
  window.esc ??= (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const render = new Function('window', 'return function ' + body.trim() + '}')(window);
  const plain = window.document.createElement('template');
  plain.innerHTML = render.call({ drawn: false }, HOSTILE);
  assert.equal(plain.content.querySelectorAll('*').length, 1, 'plain text until the parser is here');
  const had = globalThis.DOMParser;
  globalThis.DOMParser = window.DOMParser;   // the kit reads the page's own
  let html;
  try { html = render.call({ drawn: true }, HOSTILE + '\n\n[tab](java\tscript:window.pwned=1)\n[site](https://example.com/a?b=1&c=2) **bold** `x`\n[rel](notes.md)'); }
  finally { globalThis.DOMParser = had; }
  assertInert(html, 'links.html');
  const t = window.document.createElement('template');
  t.innerHTML = html;
  assert.deepEqual([...t.content.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')), ['https://example.com/a?b=1&c=2', 'notes.md']);
});
