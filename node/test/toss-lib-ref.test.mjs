// toss-lib-ref.test.mjs — which web-tools ref a TOSSED page's library boots at.
//
// The question this answers is the one the showing consolidation plan
// (docs/showing-consolidation.md, experiment E2) turns on: when toss-render
// frames a page, does the page's own lib chain load the version the address
// meant? toss-render hands the framed page its ref by patching
// URLSearchParams.prototype.get so a lookup of `use` answers the subject's @ref,
// and lib/entry.js reads `?ref=` off its own import URL, then `use`, then main.
//
// Nothing here fetches. The real addressHtml prelude is lifted out of
// toss-render.html, mounted in a jsdom realm the way the frame mounts it, and
// entry.js's own ref expression is evaluated inside that realm. So the answers
// are the shipped code's answers, not a model of them.
//
// Three cases were held as `todo` from 2026-09-27 until the renderer's ?lib=
// and the scoped params shim landed on 2026-09-28: a cross-repo page booting a
// web-tools ref named after its own repo's branch, a page query `ref`
// re-pinning the library, and an unrelated URLSearchParams answering `use`.
// They are ordinary tests now. Each case prints what it observed, so the
// answer is on the record in the test output.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { lift } from './lift.mjs';

const SRC = fs.readFileSync(new URL('../../pages/toss-render.html', import.meta.url), 'utf8');
const ENTRY = fs.readFileSync(new URL('../../lib/entry.js', import.meta.url), 'utf8');

// addressHtml and what it stamps, as the page ships them: the renderer's
// selection (SELECTED) and the resolver's source (refForSource).
const { addressHtml, libRef } = new Function('let SELECTED = {};\n' +
  lift(SRC, 'refForIn', 'refForSource', 'hashNavigationShim', 'fetchShim', 'libRef', 'addressHtml') + 'return { addressHtml, libRef };')();

// entry.js's ref expression, read off the file so a change to its precedence
// changes what this test evaluates. `import.meta.url` becomes a parameter.
const refExpr = (ENTRY.match(/const ref = ([\s\S]*?);\n/) || [])[1];
assert.ok(refExpr, 'entry.js no longer declares `const ref = …;`');
// lib/start.js answers the same question for a page on the whole library, so
// every case below is put to it too.
const START = fs.readFileSync(new URL('../../lib/start.js', import.meta.url), 'utf8').replace(/^export /gm, '');

// Frame one tossed page: the prelude toss-render stamps into it, mounted in a
// realm of its own, then entry.js's ref resolved inside that realm.
// `asked` is the renderer's own ?lib=; showAddress resolves it through libRef
// exactly this way before it builds the prelude.
function libRefFor({ owner = 'mehrlander', name, ref, path = 'pages/x.html', pageQuery = '', asked = null,
                     importUrl = 'https://mehrlander.github.io/web-tools/lib/entry.js', extra = '' }) {
  const libAsked = asked || new URLSearchParams(pageQuery).get('lib') || '';
  const handed = libRef(owner + '/' + name, ref, libAsked);
  const html = addressHtml('<!doctype html><html><head></head><body></body></html>',
    { owner, name, ref, path, pageQuery, lib: handed, libAsked });
  const { window } = new JSDOM(html, { runScripts: 'dangerously', url: 'https://mehrlander.github.io/' });
  // entry.js's surroundings: its repo, the page's own query, the selection.
  const lib = window.eval(`(function(u){ var repo = 'mehrlander/web-tools', q = new URLSearchParams(location.search),
    sel = window.__refs || {}; return ${refExpr.replace(/import\.meta\.url/g, 'u')}; })`)(importUrl);
  if (!importUrl.includes('?')) assert.equal(window.eval(`(() => { ${START}\n return asked(); })()`), lib, 'lib/start.js reads another version');
  const other = extra ? window.eval(extra) : undefined;
  window.close();
  return { lib, other };
}

test('a web-tools page tossed at a branch boots its lib at that branch', (t) => {
  const { lib } = libRefFor({ name: 'web-tools', ref: 'claude/x' });
  t.diagnostic(`observed lib ref: ${lib}`);
  assert.equal(lib, 'claude/x');
});

test('a web-tools page tossed with no @ref boots main', (t) => {
  const { lib } = libRefFor({ name: 'web-tools', ref: '' });
  t.diagnostic(`observed lib ref: ${lib}`);
  assert.equal(lib, 'main');
});

test('a page query `use` cannot override the addressed ref', (t) => {
  const { lib } = libRefFor({ name: 'web-tools', ref: 'claude/x', pageQuery: 'use=claude/other' });
  t.diagnostic(`observed lib ref: ${lib}`);
  assert.equal(lib, 'claude/x');
});

test('a cross-repo page that pins its import with ?ref= keeps its pin', (t) => {
  const { lib } = libRefFor({ name: 'home', ref: 'claude/x',
    importUrl: 'https://mehrlander.github.io/web-tools/lib/entry.js?ref=main' });
  t.diagnostic(`observed lib ref: ${lib}`);
  assert.equal(lib, 'main');
});

// shortcut-tools/pages/library.html imports entry.js with no ?ref=. The @ref in
// the address names a shortcut-tools branch, and it is handed to the page as
// `use`, which entry.js reads as a WEB-TOOLS ref: a 404 on raw, or, where the
// same branch name exists in both repos, that web-tools branch in silence.
test('a cross-repo page with a plain entry.js import boots web-tools main', (t) => {
  const { lib } = libRefFor({ name: 'shortcut-tools', ref: 'claude/x', path: 'pages/library.html' });
  t.diagnostic(`observed lib ref: ${lib}`);
  assert.equal(lib, 'main');
});

// The page's relative addresses resolve against the prelude's <base>, so at any
// version the page asks the deployed site for lib/start.js. Main's library is
// fetched ahead of it only where the toss asks for no other.
test("a tossed page's start is the deployed site's, and it fetches no library it will not run", () => {
  const page = fs.readFileSync(new URL('../../pages/turn.html', import.meta.url), 'utf8'), site = 'https://mehrlander.github.io/web-tools/';
  const ahead = (lib) => {
    const html = addressHtml(page.slice(0, page.indexOf('<link href="../dist/pages.css"')), { owner: 'mehrlander', name: 'web-tools', ref: lib, path: 'pages/turn.html', pageQuery: 'id=1', lib });
    const { document } = new JSDOM(html, { runScripts: 'dangerously', url: 'https://mehrlander.github.io/' }).window;
    return [new URL(/ from '([^']+)'/.exec(document.querySelector('script[type=module]').textContent)[1], document.baseURI).href,
      ...[...document.querySelectorAll('link[rel=modulepreload]')].map((l) => l.href)];
  };
  assert.deepEqual(ahead(''), [site + 'lib/start.js', site + 'lib/start.js', site + 'dist/web-tools.js']);
  assert.deepEqual(ahead('claude/x'), [site + 'lib/start.js', site + 'lib/start.js']);
});

// repo-atlas, shortcuts and shortcut-edit read a `ref` query of their own. The
// patched get() answers the page query for EVERY URLSearchParams in the frame,
// including the one entry.js builds from its own import URL.
test('a page query `ref` does not re-pin the library', (t) => {
  const { lib } = libRefFor({ name: 'web-tools', ref: 'claude/x', path: 'pages/repo-atlas.html',
    pageQuery: 'repo=mehrlander/home&ref=feature' });
  t.diagnostic(`observed lib ref: ${lib}`);
  assert.equal(lib, 'claude/x');
});

test('an unrelated URLSearchParams in the frame answers only its own keys', (t) => {
  const { other } = libRefFor({ name: 'web-tools', ref: 'claude/x',
    extra: "new URLSearchParams('a=1').get('use')" });
  t.diagnostic(`observed get('use') on 'a=1': ${other}`);
  assert.equal(other, null);
});

// ── the renderer's ?lib= ─────────────────────────────────────────────────────
// Added 2026-09-28: the Web Tools ref picked apart from the page's own ref.

test('the renderer ?lib= picks a web-tools page library apart from the page ref', (t) => {
  const { lib } = libRefFor({ name: 'web-tools', ref: 'claude/page', asked: 'claude/lib' });
  t.diagnostic(`observed lib ref: ${lib}`);
  assert.equal(lib, 'claude/lib');
});

test('the renderer ?lib= reaches a cross-repo page too, under both names it reads', (t) => {
  const { lib, other } = libRefFor({ name: 'home', ref: 'claude/x', asked: 'claude/lib',
    extra: "[new URLSearchParams(location.search).get('use'), new URLSearchParams(location.search).get('lib') || window.__lib, window.__ref]" });
  assert.equal(lib, 'claude/lib');
  assert.deepEqual([...other], ['claude/lib', 'claude/lib', 'claude/x'],
    'use and __lib name the library, and a page reading lib-then-__lib (home) finds it; __ref stays the page ref');
});

test('a page reads its own address through URL too', (t) => {
  const { other } = libRefFor({ name: 'web-tools', ref: 'claude/x', pageQuery: 'view=stage',
    extra: "new URL(location.href).searchParams.get('view')" });
  assert.equal(other, 'stage');
});

test('with no explicit version the rule applies', () => {
  assert.equal(libRef('mehrlander/home', 'claude/x', null), 'main');
  assert.equal(libRef('mehrlander/web-tools', '', null), '');
});

test('a page query `lib` still picks the library when the renderer says nothing', (t) => {
  // Links minted before the renderer had a ?lib= carried it in the page query
  // (home's budget-drs pages read it). They must keep meaning what they meant.
  const { lib, other } = libRefFor({ name: 'home', ref: 'claude/x', pageQuery: 'lib=claude/old',
    extra: "new URLSearchParams(location.search).get('use')" });
  assert.equal(lib, 'claude/old');
  assert.equal(other, 'claude/old', 'a plain entry.js import reads the same version as use');
});

test('the renderer ?lib= wins over a page query `lib`', () => {
  const { lib } = libRefFor({ name: 'home', ref: 'claude/x', pageQuery: 'lib=claude/old', asked: 'claude/new' });
  assert.equal(lib, 'claude/new');
});

test('window.__lib is stamped only for a version that was asked for', (t) => {
  // An app framing views of its own reads __lib to tell a selection it must
  // pass on from a default each view re-derives. So the default must not wear
  // the stamp, while use and lib still answer it.
  const plain = libRefFor({ name: 'web-tools', ref: 'claude/x',
    extra: "[window.__lib === undefined, new URLSearchParams(location.search).get('lib'), new URLSearchParams(location.search).get('use')]" });
  assert.deepEqual([...plain.other], [true, null, 'claude/x'], 'a default travels as use only; lib is never invented');
  const asked = libRefFor({ name: 'web-tools', ref: 'claude/x', asked: 'main',
    extra: "[window.__lib, new URLSearchParams(location.search).get('use')]" });
  assert.deepEqual([...asked.other], ['main', 'main']);
  assert.equal(asked.lib, 'main', 'entry.js reads __lib ahead of use');
});

// A renderer run by another renderer (a nested toss, or the top-mode launcher)
// reads its ask as `queryParams.get('lib') || window.__lib`. The outer one's
// DEFAULT must not look like an ask there, or the inner renderer imposes it on
// the page it frames: found 2026-09-29, when a branch renderer launched with
// lib=main framed a page at page-br and booted it at main.
const INNER_ASK = "new URLSearchParams(location.search).get('lib') || window.__lib || ''";

test('a renderer framed by a renderer sees no ask when the outer one made none', () => {
  const { other } = libRefFor({ name: 'web-tools', ref: 'branch-renderer', path: 'pages/toss-render.html', extra: INNER_ASK });
  assert.equal(other, '');
});

test('an explicit ask reaches a renderer framed by a renderer, and so the page inside', () => {
  const { other } = libRefFor({ name: 'web-tools', ref: 'branch-renderer', path: 'pages/toss-render.html', asked: 'main', extra: INNER_ASK });
  assert.equal(other, 'main');
});
