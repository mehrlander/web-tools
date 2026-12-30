// lib/kits/page-forward.js: a form page opened at its own address goes to the
// Web Tools app. Held here:
//   - the address it goes to is the one the app opens for a drop of the same
//     link (kits/link-route.js), so the two cannot drift;
//   - what keeps a page where it is;
//   - the pages that run the file are the pages it lists, as the first script
//     they load, after the two lines that fetch lib/start.js ahead.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { loadKit, repoRoot } from './bootstrap.mjs';

const w = {};
for (const kit of ['repo-address', 'assistant-mark', 'link-route']) loadKit(kit, { window: w });
const SITE = 'https://mehrlander.github.io/web-tools/';
const at = (href) => { const u = new URL(href); return { href: u.href, search: u.search, hash: u.hash }; };

// Runs the file as the page does and gives where it sent the window, or ''.
function open(href, { framed = false } = {}) {
  let sent = '';
  const window = { location: { ...at(href), replace: (to) => { sent = to; } } };
  window.self = window; window.top = framed ? {} : window;
  loadKit('page-forward', { window });
  return { sent, kit: window.PageForward };
}
const { PAGES } = open(SITE).kit;
const appLoc = { href: SITE + 'app/', pathname: '/web-tools/app/', search: '' };

const SUBJECTS = {
  branch: '#gh=mehrlander/web-tools@claude/x-1&pr=9&pane=files',
  'idea-board': '#gh=mehrlander/web-tools:b.json', 'image-board': '#user-call=c.json', inquiry: '#id=page-homes-l6a5hu&q=2',
  inspection: '?src=mehrlander/web-tools:i.json&how=1', matter: '#id=26', 'naming-study': '#src=mehrlander/web-tools:n.md&view=plot',
  probe: '#src=mehrlander/web-tools:research/x/README.md', review: '#gh=mehrlander/web-tools@feat:docs/APP.md&base=main',
  session: '#branch=claude/x-1', 'session-survey': '#src=mehrlander/web-tools:s.json&by=area&item=I12',
  turn: '#id=01ab23cd&turn=3&card=1', 'user-call': '#src=mehrlander/web-tools-private@main:user-calls/a.json',
  walkthrough: '#src=mehrlander/web-tools:w.json&lens=findings',
};

test('a page goes where a drop of its link opens, its address whole', () => {
  assert.deepEqual(Object.keys(SUBJECTS).sort(), [...PAGES].sort(), 'one example for each page');
  const links = Object.entries(SUBJECTS).map(([p, s]) => SITE + 'pages/' + p + '.html' + s);
  links.push(SITE + 'pages/session.html#id=56F0064F', SITE + 'pages/session.html#id=56f0064f&pane=files',
    SITE + 'pages/session.html#id=56f0064f&card=4', SITE + 'pages/turn.html#id=56f0064f&at=2026-12-02T17:55:01.118Z',
    SITE + 'pages/session.html?id=56f0064f');
  for (const link of links) {
    const r = w.LinkRoute.resolve(link, { loc: appLoc, gesture: 'drop' });
    // A short id opens the record's deck; as an address, that is the Sessions view at the record.
    const want = r.kind === 'session-short' ? '/web-tools/app/?view=sessions&item=' + r.id : r.href;
    // The drop writes a page's query encoded; the page passes on what it was given.
    assert.equal(decodeURIComponent(open(link).sent), 'https://mehrlander.github.io' + decodeURIComponent(want), link);
  }
});

test('a page stays when framed, marked, pinned, carrying a walkthrough or a payload, bare, or served elsewhere', () => {
  const s = SITE + 'pages/session.html', id = '#id=56f0064f';
  assert.ok(open(s + id).sent, 'the plain link goes');
  assert.equal(open(s + id, { framed: true }).sent, '', 'framed');
  for (const href of [s + '?standalone=1' + id, s + id + '&standalone=1', s + '?use=feat' + id, s + '?refs=a/b@c' + id,
    s + '#look=261227-abc123', s + id + '&show=files&say=Here', s + id + '&walkthrough=tour&stop=2',
    s + '#gz=H4sIAAAA', s, s + '#', s + '#files', s + id + '&user-call=x',
    'http://127.0.0.1:8080/pages/session.html' + id, 'https://example.org/web-tools/pages/session.html' + id,
    SITE + 'pages/toss-render.html#gh=mehrlander/web-tools:pages/session.html', SITE + 'app/?view=sessions', SITE + 'pages/standing.html#id=1', SITE + 'pages/approve.html#src=mehrlander/web-tools:a.json'])
    assert.equal(open(href).sent, '', href);
});

test('the pages that run the file are the ones it lists, before any other script', () => {
  const runs = readdirSync(path.join(repoRoot, 'pages')).filter(f => f.endsWith('.html')).filter(f => {
    const src = readFileSync(path.join(repoRoot, 'pages', f), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    const first = src.search(/<script[^>]*\ssrc=|<script type="module"/);
    const has = src.indexOf('<script src="../lib/kits/page-forward.js"></script>');
    if (has >= 0) assert.equal(has, first, f + ': the first script it loads');
    return has >= 0;
  });
  assert.deepEqual(runs.map(f => f.replace('.html', '')).sort(), [...PAGES].sort());
});
