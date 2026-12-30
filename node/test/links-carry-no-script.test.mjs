// A page may take its whole content from the address that opened it (#gz=), so that
// content is a stranger's until it is cleaned, on the site whose storage holds the
// GitHub token. Held here: no page follows a link that is a script (lib/gh-boot.js),
// and an HTML picture on the inspection page loses what would run. The same addresses
// are opened in a browser by node/render/scenarios/links-carry-no-script.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { repoRoot } from '../repo-root.mjs';
import { lift } from './lift.mjs';

const read = (p) => readFileSync(path.join(repoRoot, p), 'utf8');
const createDOMPurify = createRequire(import.meta.url)('dompurify');

test('a click on a script link goes nowhere and is noted; other links and a bookmarklet to drag are left alone', () => {
  const { window } = new JSDOM(`<a id="js" href="javascript:void(0)"><b>source</b></a><a id="tab" href="java\tscript:void(0)">x</a>
    <svg><a id="svg" href="javascript:void(0)"><text>x</text></a></svg><a id="web" href="https://example.com/a">x</a><a id="in" href="#here">x</a>
    <a id="mark" draggable="true" href="javascript:void(0)">x</a><button>x</button>`, { url: 'https://example.com/' });
  const block = /  if \(typeof document !== 'undefined' && !window\.__scriptLinks\) \{[\s\S]*?\n  \}\n/.exec(read('lib/gh-boot.js'))[0];
  const notes = [];
  window.__note = (e, about) => notes.push(about.why);
  // own way: gh-boot.js boots a page when it runs, and this part of it stands alone.
  new Function('window', 'document', 'URL', block)(window, window.document, URL);
  const stopped = (sel) => !window.document.querySelector(sel).dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, composed: true }));
  // jsdom would try to follow what is left to go; this listener is after the page's.
  const left = [];
  window.document.addEventListener('click', (e) => { left.push(e.defaultPrevented); e.preventDefault(); });
  for (const sel of ['#js b', '#tab', '#svg text', '#web', '#in', '#mark', 'button']) stopped(sel);
  assert.deepEqual(left, [true, true, true, false, false, false, false]);
  assert.equal(notes.length, 3);
});

test('an HTML picture keeps its look and loses what runs, whatever hides the word', () => {
  const { window } = new JSDOM('');
  window.DOMPurify = createDOMPurify(window);
  const clean = new Function('window', lift(read('pages/inspection.html'), 'clean') + 'return clean;')(window);
  const kept = '<div style="color:red" class="p-2"><a href="https://example.com" target="_blank">a</a></div>';
  assert.equal(clean(kept).replace(/ rel="[^"]*"/, ''), kept);
  for (const bad of ['<a href="java\tscript:run()">a</a>', '<a href="\u0001javascript:run()">a</a>', '<img src=x onerror=run()>', '<svg><a xlink:href="javascript:run()"><text>a</text></a></svg>', '<iframe srcdoc="<script>run()</script>"></iframe>', '<form action="javascript:run()"><button>a</button></form>'])
    assert.doesNotMatch(clean(bad), /script|run\(\)|<form|<iframe/i, bad);
  delete window.DOMPurify;
  assert.match(clean('<img src=x onerror=run()>'), /^<p>This picture is left out/);
});
