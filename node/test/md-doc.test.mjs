// lib/kits/md-doc.js — the two things a rendered markdown document owes its
// reader: a wide table that scrolls on its own, and a section that can be
// taken out as SOURCE with the address it came from.
//
// Regression origin for the first half: a doc opened in the Map view's swipe
// deck carried a wide table, and the slide scrolled sideways as one piece, so
// dragging to column six dragged the prose with it. chat-render.js had already
// fixed the same thing for a transcript (node/test/chat-render-wide-table.test.mjs
// pins that one); this half of the estate had not followed.
//
// What these cannot assert is layout: jsdom computes no widths, so "it scrolls"
// is a browser measurement. What is pinned here is the structure that makes the
// scrolling possible, and all of the cutting, which is pure.
//
// The section half runs against the REAL marked, not a stub: what a heading is,
// and whether a `#` inside a fence is one, is the parser's answer and the whole
// reason split() goes through the lexer rather than a line regex.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, makeWindow, runLib, until, fakeLayout } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { marked } from 'marked';
import createDOMPurify from 'dompurify';

const { window } = makeWindow();
window.marked = marked;
// kits/md-doc.js sanitizes through DOMPurify, and shows text without it.
window.DOMPurify = createDOMPurify(window);
runLib(window, 'lib/kits/repo-address.js');
// src-doc first: md-doc declares THROUGH kits/src-doc.js, which owns the
// attribute, the property and the announcement for every kind that declares.
new Function('window', 'document', readFileSync(path.join(repoRoot, 'lib/kits/src-doc.js'), 'utf8'))(window, window.document);
// The page's timers, so closing the window ends a pending flash.
new Function('window', 'document', 'setTimeout', readFileSync(path.join(repoRoot, 'lib/kits/md-doc.js'), 'utf8'))(window, window.document, window.setTimeout.bind(window));
const mdDoc = window.mdDoc;

const DOC = [
  '# Title',
  '',
  'Opening prose.',
  '',
  '## First',
  '',
  'A paragraph.',
  '',
  '### Under first',
  '',
  'More.',
  '',
  '## Second',
  '',
  '| a | b |',
  '| --- | --- |',
  '| 1 | 2 |',
  '',
  '```sh',
  '# not a heading',
  '```',
  '',
].join('\n');

const ADDR = { repo: 'mehrlander/web-tools', ref: 'main', path: 'docs/APP.md',
               url: 'https://github.com/mehrlander/web-tools/blob/main/docs/APP.md' };

// ── Contain ─────────────────────────────────────────────────────────────────

test('a table is wrapped in its own horizontal scroll box', () => {
  const host = window.document.createElement('div');
  mdDoc.render(host, DOC, { addr: ADDR });
  const t = host.querySelector('table');
  assert.ok(t, 'the fixture produced a table');
  assert.equal(t.parentElement.tagName, 'DIV');
  assert.match(t.parentElement.className, /overflow-x-auto/);
  assert.match(t.parentElement.className, /max-w-full/);
});

test('the table is NOT forced to max-content', () => {
  // Typography's `width: 100%` still wraps cells, so a table that CAN fit
  // still fits. Forcing max-content would make every prose-heavy table scroll
  // rather than wrap, which is the wrong trade for the common case.
  const host = window.document.createElement('div');
  mdDoc.render(host, DOC, { addr: ADDR });
  const t = host.querySelector('table');
  assert.equal(t.style.minWidth, '');
  assert.doesNotMatch(t.parentElement.className, /min-w-max|w-max/);
});

test('wrapping twice mints one box, not two', () => {
  // contain() is called by render and can be called again by a host that
  // re-runs it; a second wrapper would nest a scroller inside a scroller and
  // give the reader two places to drag.
  const host = window.document.createElement('div');
  mdDoc.render(host, DOC, { addr: ADDR });
  mdDoc.contain(host);
  assert.equal(host.querySelectorAll('[data-md-scroll]').length, 1);
});

test('prose with no table is left alone', () => {
  const host = window.document.createElement('div');
  mdDoc.render(host, '# Only\n\nWords.\n', { addr: ADDR });
  assert.equal(host.querySelectorAll('[data-md-scroll]').length, 0);
});

test('containment is an inline style, not a class that may never be generated', () => {
  // A utility class arriving from a JS string depends on the Tailwind browser
  // build having generated a rule for it, and when it has not there is no error
  // anywhere. The class stays as the readable statement of intent; the inline
  // style is what makes it true.
  const host = window.document.createElement('div');
  mdDoc.render(host, DOC, { addr: ADDR });
  const box = host.querySelector('[data-md-scroll]');
  assert.equal(box.style.overflowX, 'auto');
  assert.equal(box.style.maxWidth, '100%');
});

test('a code block scrolls as itself, without waiting for the typography plugin', () => {
  // `pre` is white-space: pre, so a long command line does not wrap at all. The
  // rule that normally saves it belongs to @tailwindcss/typography, and a page
  // rendering prose without that plugin has overflow-x: visible on every block.
  const host = window.document.createElement('div');
  mdDoc.render(host, DOC, { addr: ADDR });
  const pre = host.querySelector('pre');
  assert.ok(pre, 'the fixture produced a code block');
  assert.equal(pre.style.overflowX, 'auto');
  assert.equal(pre.style.maxWidth, '100%');
  assert.equal(pre.parentElement.hasAttribute('data-md-scroll'), false,
    'a pre is already a block with its own edges: no wrapper is minted for it');
});

test('a fenced block says which language it is', () => {
  // marked has always emitted `language-sh` on the code element and nothing in
  // the prose path ever read it, so every fence rendered as an unlabelled grey
  // slab. A markdown file quoting markdown was the confusing case: a block of
  // plain text with no sign it was a sample rather than the document.
  const host = window.document.createElement('div');
  mdDoc.render(host, DOC, { addr: ADDR });
  const pre = host.querySelector('pre');
  const tag = pre.querySelector('.md-fence-lang');
  assert.ok(tag, 'the fence carries a language tag');
  // The LABEL spells out what the fence declared; the dataset keeps the
  // document's own token. A reader asked what `sh` meant, which is fair of a
  // two-letter label, and the answer must not be to rewrite what the document
  // said it was.
  assert.equal(tag.textContent, 'shell');
  assert.equal(pre.dataset.mdFence, 'sh');
  assert.equal(pre.style.position, 'relative',
    'the tag is positioned on the pre, so the block keeps its own edges');
  assert.ok(pre.classList.contains('md-fence'),
    'and the pre is marked, which is what reserves the strip the label sits in');
});

test('a language the map does not name passes through verbatim', () => {
  // The map covers only the tokens that are not words. Anything else is the
  // document's own name for its language and inventing a prettier one would be
  // claiming something the document did not say.
  const host = window.document.createElement('div');
  mdDoc.render(host, '```rust\nfn main() {}\n```\n', { addr: ADDR });
  assert.equal(host.querySelector('.md-fence-lang').textContent, 'rust');
});

test('an unlabelled fence gains no tag, and labelling twice mints one', () => {
  const host = window.document.createElement('div');
  mdDoc.render(host, '```\nplain\n```\n', { addr: ADDR });
  const pre = host.querySelector('pre');
  assert.equal(pre.querySelector('.md-fence-lang'), null,
    'nothing to say, so nothing is said');
  // contain() is re-entrant, as the table box test asserts for its own case.
  mdDoc.render(host, '```sh\nls\n```\n', { addr: ADDR });
  mdDoc.contain(host);
  assert.equal(host.querySelectorAll('.md-fence-lang').length, 1);
});

test('a fence carrying diff marks gives up its language class, so the highlighter leaves it alone', () => {
  // Prism's highlightElement assigns element.innerHTML, so it replaces
  // everything inside a <code> with its own token spans and any <ins>/<del>
  // kits/md-diff.js laid over that fence goes with it. Measured 2026-09-17 in
  // the browser: three marks on the page and zero inside the fence, in the one
  // block whose edit was the point. jsdom loads no Prism, so what is pinned
  // here is the CLASS, which is the whole mechanism: Prism's selector is
  // `code[class*="language-"], code[class*="lang-"]` and both alternatives have
  // to miss. A first attempt renamed `language-sh` to `md-marked-lang-sh`,
  // which still matched the second one.
  const host = window.document.createElement('div');
  mdDoc.render(host, '```sh\nls -l\n```\n', { addr: ADDR });
  const code = host.querySelector('pre > code');
  assert.match(code.className, /\blanguage-sh\b/, 'an unmarked fence keeps its class');

  const marked2 = window.document.createElement('div');
  marked2.innerHTML = '<pre><code class="language-sh">ls <ins>-l</ins></code></pre>';
  mdDoc.contain(marked2);
  const c2 = marked2.querySelector('pre > code');
  assert.equal(/\blang(uage)?-/.test(c2.className), false,
    'neither of Prism\'s two class selectors may match a marked block');
  assert.equal(c2.dataset.mdMarkedLang, 'sh', 'the language it declared is kept, off the class');
  assert.equal(c2.querySelectorAll('ins').length, 1, 'and the mark is still there');
});

// ── Cut ─────────────────────────────────────────────────────────────────────

test('every heading is a section, and a fenced # is not', () => {
  const secs = mdDoc.split(DOC);
  assert.deepEqual(secs.map(s => s.title), ['Title', 'First', 'Under first', 'Second']);
});

test('a section runs to the next heading of equal or higher rank', () => {
  // Wikipedia's rule: `## First` carries its `###` with it, and the `###` still
  // has a section of its own. A section cut at the next heading of ANY rank
  // would hand over the first paragraph of an argument and call it the section.
  const secs = mdDoc.split(DOC);
  const first = secs.find(s => s.title === 'First');
  assert.match(first.raw, /### Under first/);
  assert.doesNotMatch(first.raw, /## Second/);
  const under = secs.find(s => s.title === 'Under first');
  assert.doesNotMatch(under.raw, /## Second/);
});

test('a section carries the exact source, not the rendered text', () => {
  const second = mdDoc.split(DOC).find(s => s.title === 'Second');
  assert.match(second.raw, /\| a \| b \|/, 'the table keeps its pipes');
  assert.match(second.raw, /```sh/, 'the fence keeps its fence');
  assert.equal(second.raw.startsWith('## Second'), true, 'it leads with its own heading');
  assert.equal(second.raw, second.raw.trimEnd(), 'no trailing blank lines');
});

test('line numbers point at the source', () => {
  const lines = DOC.split('\n');
  for (const s of mdDoc.split(DOC)) {
    assert.equal(lines[s.startLine - 1], '#'.repeat(s.depth) + ' ' + s.title,
      'startLine lands on the heading for ' + s.title);
    assert.ok(s.endLine >= s.startLine);
    assert.equal(lines.slice(s.startLine - 1, s.endLine).join('\n'), s.raw,
      'the span reproduces the section for ' + s.title);
  }
});

test('a document with no headings has no sections, and still renders', () => {
  const host = window.document.createElement('div');
  const out = mdDoc.render(host, 'Just a paragraph.\n', { addr: ADDR });
  assert.deepEqual(out.sections, []);
  assert.match(host.textContent, /Just a paragraph/);
});

// ── The payload ─────────────────────────────────────────────────────────────

test('the copied payload leads with the address and the line span', () => {
  const sec = mdDoc.split(DOC).find(s => s.title === 'First');
  const text = mdDoc.payload(sec, ADDR);
  const [first, second] = text.split('\n');
  assert.equal(first, `From mehrlander/web-tools@main:docs/APP.md lines ${sec.startLine}-${sec.endLine}`);
  assert.equal(second, `${ADDR.url}#L${sec.startLine}-L${sec.endLine}`);
  assert.match(text, /\n\n## First\n/, 'a blank line, then the section verbatim');
});

test('the payload degrades rather than lying when there is no address', () => {
  // A section with no address is still worth copying; what it must not do is
  // print an address-shaped line with the parts missing.
  const sec = mdDoc.split(DOC)[0];
  const text = mdDoc.payload(sec, {});
  assert.doesNotMatch(text.split('\n')[0], /^From .*:/);
  assert.match(text, /^From lines /);
});

// ── The control ─────────────────────────────────────────────────────────────

test('each top-level heading gets a copy control, and it is not part of the text', () => {
  const host = window.document.createElement('div');
  mdDoc.render(host, DOC, { addr: ADDR });
  const heads = [...host.querySelectorAll('[data-md-section]')];
  assert.equal(heads.length, 4);
  for (const h of heads) {
    const btn = h.querySelector('button');
    assert.ok(btn, 'the heading carries a button');
    // kits/annotate.js rejects any subtree carrying this attribute when it
    // walks the document's text to anchor a quote. Without it, a selection
    // dragged across a heading carries an invisible glyph into the quote and
    // the anchor cannot re-find itself. The controls' wrapper carries it, so
    // every control inside is covered.
    assert.ok(btn.closest('[data-annotate-ui]'), 'the control sits under data-annotate-ui');
  }
});

// The controls are glyphs by the heading, not a menu (2026-10-25): copy always,
// edit where the host opted in, note where the annotator is loaded.
const acts = (host, i) => [...host.querySelectorAll('[data-md-section]')[i]
  .querySelectorAll('[data-md-act]')].map(b => b.dataset.mdAct);
const act = (host, i, name) => host.querySelectorAll('[data-md-section]')[i]
  .querySelector(`[data-md-act="${name}"]`);

test('the copy control copies its own section, with the address', async () => {
  const host = window.document.createElement('div');
  const copied = [];
  window.copy = { text: async (t) => { copied.push(t); return true; } };
  mdDoc.render(host, DOC, { addr: ADDR });
  act(host, 1, 'copy').click();
  await until(() => act(host, 1, 'copy').querySelector('.ph-check'));
  assert.equal(copied.length, 1);
  assert.match(copied[0], /^From mehrlander\/web-tools@main:docs\/APP\.md lines /);
  assert.match(copied[0], /\n## First\n/);
  window.copy.text = async () => false;
  act(host, 2, 'copy').click();
  const icon = () => act(host, 2, 'copy').querySelector('i').className;
  await until(() => !/ph-copy/.test(icon()));
  assert.match(icon(), /ph-warning/, 'a refused copy is not marked as done');
  delete window.copy;
});

test('each control is a labelled button a finger can hit, with no title attribute', () => {
  // A title draws only on mouse hover, outside the page, so a phone never sees
  // it (html-style rule 10); the label rides aria-label and a title-tip.
  const host = window.document.createElement('div');
  mdDoc.render(host, DOC, { addr: ADDR });
  const b = act(host, 1, 'copy');
  assert.equal(b.getAttribute('aria-label'), 'Copy this section');
  assert.equal(b.getAttribute('data-title-tip'), 'Copy this section');
  assert.equal(b.hasAttribute('title'), false);
  assert.match(b.className, /\bsize-7\b/);
  assert.match(b.className, /pointer-coarse:size-8/);
  assert.doesNotMatch(b.className, /opacity-25/, 'muted, not faint');
});

test('the note control appears wherever the annotator is loaded, running or not', () => {
  // A control that opens nothing is worse than an absent one, so an absent kit
  // is still no control. PRESENCE is where that line falls, not `enabled`.
  const host = window.document.createElement('div');
  mdDoc.render(host, DOC, { addr: ADDR });
  assert.deepEqual(acts(host, 1), ['copy']);

  window.Annotate = { enabled: true, noteSection: () => true };
  const host2 = window.document.createElement('div');
  mdDoc.render(host2, DOC, { addr: ADDR });
  assert.deepEqual(acts(host2, 1), ['copy', 'note']);

  // Loaded and idle is the case this control is BEST placed to serve: the
  // reader is looking at the heading they want a note on.
  window.Annotate = { enabled: false, noteSection: () => true };
  const host3 = window.document.createElement('div');
  mdDoc.render(host3, DOC, { addr: ADDR });
  assert.deepEqual(acts(host3, 1), ['copy', 'note'], 'loaded but idle still offers it: the click turns it on');
  delete window.Annotate;
});

test('the note control turns the annotator on before it asks for a note', () => {
  // noteSection returns false with no card mounted, so an idle annotator would
  // have flashed a warning and done nothing. enable() comes first, aimed at the
  // heading's OWN document, since a render inside a frame is annotated where it
  // lives rather than on window.document.
  const calls = [];
  let live = false;
  window.Annotate = {
    get enabled() { return live; },
    enable: (o) => { live = true; calls.push(['enable', o && o.doc === window.document]); },
    noteSection: (h) => { calls.push(['noteSection', !!h]); return live; },
  };
  const host = window.document.createElement('div');
  window.document.body.append(host);
  mdDoc.render(host, DOC, { addr: ADDR });
  act(host, 1, 'note').click();
  assert.deepEqual(calls, [['enable', true], ['noteSection', true]]);

  // Already running: no second enable, since the card is up and aimed.
  calls.length = 0;
  act(host, 1, 'note').click();
  assert.deepEqual(calls, [['noteSection', true]], 'a running annotator is not re-enabled');
  host.remove();
  delete window.Annotate;
});

// ── Declare ─────────────────────────────────────────────────────────────────

test('any node in a render can be answered for in the source\'s terms', () => {
  const host = window.document.createElement('div');
  window.document.body.append(host);
  mdDoc.render(host, DOC, { addr: ADDR });
  const p = [...host.querySelectorAll('p')].find(n => n.textContent.startsWith('A paragraph'));
  const loc = mdDoc.locate(p);
  assert.equal(loc.section.title, 'First', 'a paragraph belongs to the heading it is under');
  assert.equal(loc.addr.path, 'docs/APP.md');
  assert.equal(mdDoc.sourceRef(p),
    `docs/APP.md § First (lines ${loc.section.startLine}-${loc.section.endLine})`);
  host.remove();
});

test('a node before the first heading locates the document but no section', () => {
  const host = window.document.createElement('div');
  window.document.body.append(host);
  mdDoc.render(host, 'Preamble prose.\n\n# Later\n\nmore\n', { addr: ADDR });
  const p = host.querySelector('p');
  const loc = mdDoc.locate(p);
  assert.equal(loc.section, null);
  assert.equal(mdDoc.sourceRef(p), 'docs/APP.md', 'the file, with nothing invented after it');
  host.remove();
});

test('a node outside any declared render locates nothing', () => {
  const loose = window.document.createElement('p');
  window.document.body.append(loose);
  assert.equal(mdDoc.locate(loose), null);
  assert.equal(mdDoc.sourceRef(loose), '');
  loose.remove();
});

// ── Enhance ─────────────────────────────────────────────────────────────────

test('repository hrefs resolve from the current file without escaping the root', () => {
  assert.deepEqual(mdDoc.repoPath('docs/guides/START.md', '../CONVERSATION.md#branch-anchor'),
    { path: 'docs/CONVERSATION.md', hash: '#branch-anchor' },
    'a sibling-tree link keeps its authored fragment');
  assert.deepEqual(mdDoc.repoPath('docs/guides/START.md', '/lib/kits/md-doc.js'),
    { path: 'lib/kits/md-doc.js', hash: '' },
    'a root-relative href starts at the repository root');
  assert.equal(mdDoc.repoPath('docs/guides/START.md', '../../../outside.md'), null,
    'a relative href cannot climb above the repository');
  assert.deepEqual(mdDoc.repoPath('docs/guides/START.md', '#local-heading'),
    { path: 'docs/guides/START.md', hash: '#local-heading' },
    'a same-document fragment stays in the current repository reader');
});

test('a same-document fragment is bound as an authored repository link', () => {
  const box = window.document.createElement('div');
  box.innerHTML = '<h2 id="local-heading">Local</h2><p><a href="#local-heading">Earlier section</a></p>';
  const opened = [];
  const counts = mdDoc.linkRepoFiles(box, {
    path: 'docs/guides/START.md',
    paths: new Set(['docs/guides/START.md']),
    href: (p, hash) => '/repo/' + p + hash,
    open: t => opened.push(t),
  });

  assert.deepEqual(counts, { authored: 1, inferred: 0 });
  const link = box.querySelector('a');
  assert.equal(link.dataset.repoLink, 'authored');
  assert.equal(link.dataset.repoPath, 'docs/guides/START.md');
  assert.equal(link.dataset.repoHash, '#local-heading');
  assert.equal(link.getAttribute('href'), '/repo/docs/guides/START.md#local-heading');
  link.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.deepEqual(opened.map(t => [t.path, t.hash, t.source]),
    [['docs/guides/START.md', '#local-heading', 'authored']]);
});

test('binary repository links keep a usable href without becoming text-deck doors', () => {
  const box = window.document.createElement('div');
  box.innerHTML = marked.parse([
    '[Script](../../lib/kits/md-doc.js)',
    '',
    '[Workbook](../../artifacts/report.xlsx)',
    '[Image](../../artifacts/chart.png)',
    '[PDF](../../artifacts/brief.pdf)',
    '[Word](../../artifacts/spec.docx)',
    '',
    '`report.xlsx`',
  ].join('\n'));
  const paths = new Set([
    'lib/kits/md-doc.js',
    'artifacts/report.xlsx',
    'artifacts/chart.png',
    'artifacts/brief.pdf',
    'artifacts/spec.docx',
  ]);
  const opened = [];
  const counts = mdDoc.linkRepoFiles(box, {
    path: 'docs/guides/START.md',
    paths,
    href: (p, hash) => '/repo/' + p + hash,
    open: t => opened.push(t),
  });

  assert.deepEqual(counts, { authored: 1, inferred: 0 });
  const links = Object.fromEntries([...box.querySelectorAll('a')].map(a => [a.textContent, a]));
  assert.equal(links.Script.dataset.repoLink, 'authored', 'a supported source file stays in the deck');
  assert.equal(links.Script.getAttribute('href'), '/repo/lib/kits/md-doc.js');
  for (const [label, path] of [
    ['Workbook', 'artifacts/report.xlsx'],
    ['Image', 'artifacts/chart.png'],
    ['PDF', 'artifacts/brief.pdf'],
    ['Word', 'artifacts/spec.docx'],
  ]) {
    assert.equal(links[label].hasAttribute('data-repo-link'), false,
      label + ' does not acquire an in-deck handler');
    assert.equal(links[label].hasAttribute('data-repo-path'), false,
      label + ' is not marked as a deck destination');
    assert.equal(links[label].getAttribute('href'), '/repo/' + path,
      label + ' still points at its ordinary repository destination');
  }
  assert.equal(box.querySelector('code').closest('a'), null,
    'an inline-code xlsx reference is not inferred as a text-deck door');

  links.Script.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.deepEqual(opened.map(t => t.path), ['lib/kits/md-doc.js']);
});

test('authored file links and only unique whole-code filenames become repository doors', () => {
  const box = window.document.createElement('div');
  box.innerHTML = marked.parse([
    '[Surfacing](../CONVERSATION.md#branch-anchor)',
    '',
    '`ONLY.md` `README.md` `missing.md` and `see ONLY.md`.',
    '',
    '```text',
    'ONLY.md',
    '```',
    '',
    '[Elsewhere](https://example.test/docs/CONVERSATION.md)',
  ].join('\n'));
  const paths = new Set([
    'docs/guides/START.md',
    'docs/CONVERSATION.md',
    'docs/unique/ONLY.md',
    'README.md',
    'docs/a/README.md',
    'docs/b/README.md',
  ]);
  const opened = [];
  const counts = mdDoc.linkRepoFiles(box, {
    path: 'docs/guides/START.md',
    paths,
    href: (p, hash) => '/repo/' + p + hash,
    open: t => opened.push(t),
  });

  assert.deepEqual(counts, { authored: 1, inferred: 1 });
  const authored = box.querySelector('a[data-repo-link="authored"]');
  assert.equal(authored.textContent, 'Surfacing', 'authored link text is preserved');
  assert.equal(authored.dataset.repoPath, 'docs/CONVERSATION.md');
  assert.equal(authored.dataset.repoHash, '#branch-anchor');
  assert.equal(authored.getAttribute('href'), '/repo/docs/CONVERSATION.md#branch-anchor');

  const inferred = box.querySelector('a[data-repo-link="inferred"]');
  assert.equal(inferred.dataset.repoPath, 'docs/unique/ONLY.md');
  assert.equal(inferred.querySelector('code')?.textContent, 'ONLY.md',
    'the code span remains the visible label inside its inferred link');

  const codes = [...box.querySelectorAll('code')];
  const code = text => codes.find(c => c.textContent === text);
  assert.equal(code('README.md').closest('a'), null,
    'a bare basename stays inert when both root and nested candidates exist');
  assert.equal(code('missing.md').closest('a'), null, 'an unknown filename stays inert');
  assert.equal(code('see ONLY.md').closest('a'), null, 'only a whole code span is inferred');
  assert.equal(box.querySelector('pre code').closest('a'), null, 'a code block is never inferred as a file link');
  assert.equal(box.querySelector('a[href^="https://example.test"]').hasAttribute('data-repo-link'), false,
    'an external authored link keeps the browser route');

  authored.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  inferred.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.deepEqual(opened.map(t => [t.path, t.hash, t.source]), [
    ['docs/CONVERSATION.md', '#branch-anchor', 'authored'],
    ['docs/unique/ONLY.md', '', 'inferred'],
  ]);
});

test('enhance does the same over markup another renderer produced', () => {
  // kits/guide-render.js renders a doc with the link re-aiming a guide body
  // needs. That reader wants the containment and the controls without giving
  // up the re-aiming, so render() is enhance() with a parse in front of it.
  const box = window.document.createElement('div');
  window.document.body.append(box);
  box.innerHTML = marked.parse(DOC);
  const out = mdDoc.enhance(box, DOC, { addr: ADDR });
  assert.equal(out.sections.length, 4);
  assert.equal(box.querySelectorAll('[data-md-section]').length, 4);
  assert.equal(box.querySelectorAll('[data-md-scroll]').length, 1);
  assert.equal(mdDoc.locate(box.querySelector('p')).addr.path, 'docs/APP.md');
  box.remove();
});

test('enhancing twice does not stack a second control on a heading', () => {
  const box = window.document.createElement('div');
  box.innerHTML = marked.parse(DOC);
  mdDoc.enhance(box, DOC, { addr: ADDR });
  mdDoc.enhance(box, DOC, { addr: ADDR });
  const h = box.querySelector('[data-md-section]');
  assert.equal(h.querySelectorAll('button').length, 1);
});

test('a heading inside a blockquote is not a section', () => {
  // split() takes top-level heading TOKENS and render() pairs them against the
  // box's DIRECT-child headings. Both readings say "at the document's own
  // level", which is what keeps the two lists in step.
  const host = window.document.createElement('div');
  const src = '# Real\n\ntext\n\n> ## Quoted\n>\n> more\n';
  const out = mdDoc.render(host, src, { addr: ADDR });
  assert.deepEqual(out.sections.map(s => s.title), ['Real']);
  assert.equal(host.querySelectorAll('[data-md-section]').length, 1);
  assert.equal(host.querySelector('blockquote h2').hasAttribute('data-md-section'), false);
});

test('render can be asked for prose alone', () => {
  const host = window.document.createElement('div');
  mdDoc.render(host, DOC, { addr: ADDR, sections: false });
  assert.equal(host.querySelectorAll('[data-md-section]').length, 0);
  assert.equal(host.querySelectorAll('[data-md-scroll]').length, 1, 'containment is not optional');
});

test('html() returns the body alone when the caller owns the container', () => {
  const out = mdDoc.html(DOC, { proseClass: '' });
  assert.equal(out.startsWith('<div'), false, 'no second prose box');
  assert.match(out, /data-md-scroll/, 'the table is still contained');
});

// YAML frontmatter, reported from the Dictate page on 2026-09-30: marked drew
// the opening --- as a rule and made the fields above the closing one a
// heading, so a skill opened on a line and its description in large bold.
test('html() shows leading YAML frontmatter as a code block, not a rule and a heading', () => {
  const src = '---\nname: skill-prefs\ndescription: "Standing preferences."\n---\n\n# Skill Prefs\n\nBody.\n';
  const box = window.document.createElement('div');
  box.innerHTML = mdDoc.html(src, { proseClass: '' });
  const pre = box.querySelector('pre[data-frontmatter]');
  assert.ok(pre, 'the frontmatter is a marked code block');
  assert.equal(pre.textContent.trim(), 'name: skill-prefs\ndescription: "Standing preferences."', 'carried verbatim');
  assert.ok(pre.classList.contains('whitespace-pre-wrap'), 'and it wraps, since a description is one long line');
  assert.equal(box.querySelector('hr'), null, 'no rule');
  assert.equal(box.querySelectorAll('h1, h2').length, 1, 'the only heading is the document\'s own');
  assert.equal(box.querySelector('h1').textContent, 'Skill Prefs');
});

test('html() leaves a document that opens with a real rule alone', () => {
  const box = window.document.createElement('div');
  box.innerHTML = mdDoc.html('---\n\nA paragraph after a rule.\n', { proseClass: '' });
  assert.ok(box.querySelector('hr'), 'the rule stays a rule');
  assert.equal(box.querySelector('pre'), null);
});

// ── The markdown hierarchy, which is not the DOM's ──────────────────────────
// A rendered document carries two structures and they disagree: `### Under
// first` is INSIDE `## First` in markdown and its flat sibling in the DOM.
// Nothing in the render says so; the ranks split already knows do.

const NEST = [
  '# Top', '', 'Opening.', '',
  '## One', '', 'A paragraph.', '', '- a', '- b', '',
  '### One deep', '', 'More.', '', '```js', 'code();', '```', '',
  '## Two', '', 'Last, with a [link](x).', '',
  '| a | b |', '| - | - |', '| 1 | 2 |', '',
].join('\n');

test('chain: ancestors by rank, innermost first, stopping at the top', () => {
  const secs = mdDoc.split(NEST);
  const i = secs.findIndex(s => s.title === 'One deep');
  assert.deepEqual(mdDoc.chain(secs, i).map(s => s.title), ['One deep', 'One', 'Top']);
  // A top-level section is its own chain.
  const t = secs.findIndex(s => s.title === 'Top');
  assert.deepEqual(mdDoc.chain(secs, t).map(s => s.title), ['Top']);
  // And a later peer does not pick up the earlier one's children.
  const two = secs.findIndex(s => s.title === 'Two');
  assert.deepEqual(mdDoc.chain(secs, two).map(s => s.title), ['Two', 'Top']);
});

test('headOf: reaches the heading node of a section other than the located one', () => {
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const { box } = mdDoc.render(host, NEST, {});
  const secs = box.__mdDoc ? box.__mdDoc.sections : mdDoc.split(NEST);
  const i = secs.findIndex(s => s.title === 'One');
  const h = mdDoc.headOf(box, i);
  assert.ok(h, 'the heading node is found by index');
  assert.match(h.textContent, /^One/);
  assert.equal(mdDoc.headOf(box, 999), null);
  host.remove();
});

// A COMMIT ON SCREEN keeps its pencil when its branch is known (owner,
// 2026-11-02: "you would still see the edit button, but it would show as
// disabled"), dimmed, and edits the branch through kits/md-edit.js; a commit
// with no branch named has nowhere to save, so no pencil.
test('a pinned commit with its branch keeps a dimmed pencil; without one, none', () => {
  const pinned = window.document.createElement('div');
  mdDoc.render(pinned, DOC, { addr: { ...ADDR, ref: '4ca7634b385c', branch: 'main' }, edit: { full: DOC } });
  const pen = act(pinned, 1, 'edit');
  assert.ok(pen, 'the pencil stays');
  assert.ok(pen.hasAttribute('data-md-pinned'));
  assert.match(pen.className, /\bopacity-40\b/, 'dimmed');
  assert.match(pen.getAttribute('aria-label'), /Editing is available from live branch renders only/);
  assert.equal(pen.getAttribute('aria-disabled'), 'true', 'disabled, and says so');
  const opened = [];
  const prior = window.mdEdit;
  window.mdEdit = { open: (x) => { opened.push(x); return null; } };
  try { pen.click(); } finally { window.mdEdit = prior; }
  assert.deepEqual(opened, [], 'a click opens nothing');

  const bare = window.document.createElement('div');
  mdDoc.render(bare, DOC, { addr: { ...ADDR, ref: '4ca7634b385c' }, edit: { full: DOC } });
  assert.equal(act(bare, 1, 'edit'), null, 'no branch, no pencil');

  const live = window.document.createElement('div');
  mdDoc.render(live, DOC, { addr: ADDR, edit: { full: DOC } });
  assert.equal(act(live, 1, 'edit').hasAttribute('data-md-pinned'), false, 'a branch is edited as it stands');
});

// ── Anchors ─────────────────────────────────────────────────────────────────

test('a heading takes the anchor GitHub gives it', () => {
  const slugs = (src) => mdDoc.split(src).map((s) => s.slug);
  assert.deepEqual(slugs('# The pre-build & the build-on-commit hook\n\n## Café: données\n\n## `h:show` and [a link](https://x.y/z)\n'),
    ['the-pre-build--the-build-on-commit-hook', 'café-données', 'hshow-and-a-link']);
  assert.deepEqual(slugs('# Scope\n\n## Scope\n\n## Scope 1\n\n## Scope\n'), ['scope', 'scope-1', 'scope-1-1', 'scope-2'], 'a repeated title counts up');
});

test('every heading link in the tracked Markdown lands on a heading', () => {
  const files = execFileSync('git', ['ls-files', '*.md'], { cwd: repoRoot, encoding: 'utf8' }).split('\n').filter(Boolean);
  const slugs = new Map(), lost = [];
  let seen = 0;
  const of = (f) => slugs.get(f) || slugs.set(f, new Set(mdDoc.split(readFileSync(path.join(repoRoot, f), 'utf8')).map((s) => s.slug))).get(f);
  for (const f of files) {
    const prose = readFileSync(path.join(repoRoot, f), 'utf8').replace(/^(```|~~~)[\s\S]*?^\1/gm, '').replace(/`[^`\n]*`/g, '');
    for (const [, href] of prose.matchAll(/\]\(([^)\s]*#[^)\s]+)\)/g)) {
      const to = mdDoc.repoPath(f, href);
      if (!to || !to.path.endsWith('.md') || !existsSync(path.join(repoRoot, to.path))) continue;
      seen++;
      if (!of(to.path).has(decodeURIComponent(to.hash.slice(1)))) lost.push(f + ': ' + href);
    }
  }
  assert.ok(seen > 80, 'the links were found: ' + seen);
  // The section is now "Call forms"; the document's line waits on its owner.
  const waits = ['docs/idea-board.md: forms/README.md#respond-forms'];
  assert.deepEqual(lost.filter((l) => !waits.includes(l)), []);
});

test('a document shown without its frontmatter counts its lines in the file', () => {
  const file = '---\nname: x\nkind: y\n---\n\n## Scope\n\nWords.\n', body = mdDoc.withoutFront(file);
  const box = window.document.createElement('div');
  box.innerHTML = window.marked.parse(body);
  const { sections } = mdDoc.enhance(box, body, { addr: ADDR, full: file });
  assert.deepEqual([sections[0].startLine, sections[0].endLine], [6, 8]);
  assert.match(mdDoc.payload(sections[0], ADDR), /lines 6-8\n.*#L6-L8\n/);
  assert.equal(mdDoc.sourceRef(box.querySelector('p')), 'docs/APP.md § Scope (lines 6-8)');
  const rule = '---\n\nintro\n\n---\n\nmore\n';
  assert.equal(mdDoc.withoutFront(rule), rule, 'a document may open with a rule');
});

test('a link to an inquiry\'s Markdown reaches the data that replaced it, and opens the record\'s page', async () => {
  const held = [window.GH, window.__job], box = window.document.body.appendChild(window.document.createElement('div'));
  box.innerHTML = '<a href="b-222222.md">b</a><a href="c-333333.md">c</a><a href="d-444444.md">d</a>';
  window.__job = (name, o, run) => run();
  window.GH = fakeGH({ answers: { 'git/trees/*': { tree: ['a-111111.md', 'b-222222.json', 'c-333333.md'].map((n) => ({ path: 'inquiries/' + n, type: 'blob' })) } } }).GH;
  const went = []; window.__tossNavigate = (a) => went.push(a);
  try {
    assert.equal(await mdDoc.linkInRepo(box, { repo: 'o/r', ref: 'main', path: 'inquiries/a-111111.md' }), 2);
    const [b, c, d] = box.querySelectorAll('a');
    assert.match(b.href, /\/pages\/inquiry\.html#gh=o\/r@main:inquiries\/b-222222\.json$/);
    assert.match(c.href, /#data=o\/r@main:inquiries\/c-333333\.md$/);
    assert.equal(d.getAttribute('href'), 'd-444444.md', 'one the repository does not hold stays as written');
    b.click();
    assert.deepEqual(went, ['mehrlander/web-tools:pages/inquiry.html#gh=o/r@main:inquiries/b-222222.json']);
  } finally { [window.GH, window.__job] = held; delete window.__tossNavigate; box.remove(); }
});

test('a file list that did not read, or was cut short, is noted and leaves links as written', async () => {
  const notes = [], held = [window.GH, window.__note, window.__job];
  const box = window.document.body.appendChild(window.document.createElement('div'));
  box.innerHTML = '<a href="other.md">other</a>';
  window.__note = (e) => notes.push(e.message);
  window.__job = (name, o, run) => run();
  const answers = { 'git/trees/*': new Error('GitHub answered 502') };
  window.GH = fakeGH({ answers }).GH;
  const at = { repo: 'o/r', ref: 'main', path: 'docs/a.md' };
  try {
    assert.equal(await mdDoc.linkInRepo(box, at), 0);
    answers['git/trees/*'] = { truncated: true, tree: [{ path: 'README.md', type: 'blob' }] };
    assert.equal(await mdDoc.linkInRepo(box, at), 0);
    assert.deepEqual(notes, ['GitHub answered 502', 'GitHub cut the list of files short']);
    assert.equal(box.firstChild.getAttribute('href'), 'other.md');
  } finally { [window.GH, window.__note, window.__job] = held; box.remove(); }
});

// ── Footnotes ───────────────────────────────────────────────────────────────
test('footnotes: numbered where they are cited, listed at the end, and code left alone', () => {
  const host = window.document.createElement('div');
  const src = 'One.[^b] Two.[^a] Again.[^b] `[^a]` and [^none].\n\n## Sources\n\nRead directly.\n\n'
    + '[^a]: The *first*, [linked](https://x.test/a).\n[^b]: The second.\n[^c]: Cited nowhere.\n[^d]: https://x.test/d\n';
  const { box, sections } = mdDoc.render(host, src);
  assert.equal(box.querySelector('p').textContent, 'One.[1] Two.[2] Again.[1] [^a] and [^none].');
  const rows = [...box.querySelectorAll('[data-md-notes] > li')];
  assert.deepEqual(rows.map((r) => r.textContent.replace('↩', '')),
    ['The second.', 'The first, linked.', 'Cited nowhere.', 'https://x.test/d'], 'in the order cited, the uncited last');
  assert.equal(rows[1].querySelector('a').getAttribute('href'), 'https://x.test/a');
  assert.equal(box.textContent.split('The second.').length, 2, 'the raw notes are gone');
  assert.equal(sections[0].raw, src.slice(src.indexOf('## Sources')).trim(), 'a copied section is still its source');
  mdDoc.enhance(box, src);
  assert.equal(box.querySelectorAll('[data-md-notes]').length, 1, 'enhanced twice, listed once');

  fakeLayout(window);
  window.document.body.append(host);
  const again = box.querySelectorAll('[data-md-note-ref="1"]')[1];
  again.click();
  assert.equal(window.document.activeElement, rows[0], 'to the note');
  rows[0].querySelector('button').click();
  assert.equal(window.document.activeElement, again, 'and back to the citation it was opened from');
  host.remove();
});

test('footnotes: a note shown inside a fence is code, and stays there', () => {
  const host = window.document.createElement('div');
  const { box } = mdDoc.render(host, 'A.[^1]\n\n```\n[^1]: sample\n```\n');
  assert.equal(box.querySelector('[data-md-notes]'), null);
  assert.match(box.querySelector('pre').textContent, /\[\^1\]: sample/);
});
