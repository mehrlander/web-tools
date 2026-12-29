// No page makes room for the launcher. The floating launcher
// (lib/alpineComponents/fab.js) may cover what is under it, and the reader
// drags it away; a page keeps no padding, margin or gutter for it. The rule is
// the owner's, 2026-12-07: "if the FAB blocks something, that is perfectly
// fine. The FAB can be dragged if needed. We don't want to adjust the page
// layout for the sake of the FAB."
//
// The test reads every .js and .html file under lib/, app/ and pages/ and
// fails on six signs of such room:
//   1. a padding, margin or scroll-margin class or style computed from --fab-bottom;
//   2. a constant or function named for the launcher's room (FAB_ROOM, fabRoom);
//   3. a comment line that names the launcher (FAB, launcher, floater, floating
//      button, panel button, corner button) and, on the same line, padding,
//      margin or a gutter, or a spacing class (pb-20, pr-16, mr-16 and the like);
//   4. a comment that names the launcher, with 40px or more of padding or margin
//      on the right or bottom, as a class or a style, in one of the two lines
//      of code after it. The launcher is 56px wide and stands at the lower
//      right, so a smaller space, or one on another side, is not room for it;
//   5. a comment that names the launcher, with an `edge:` over 8px in one of the
//      two lines of code after it. That is the margin PanelTip.place
//      (lib/kits/panel-tip.js) keeps, 8px by default, and it already ends above the bar.
//   6. an empty element hidden from readers (aria-hidden) and 40px or more wide
//      or high, with no colour, border or picture: a spacer. Comments are not
//      asked, since the inspection page kept the button's room this way unsaid.
// Room that says nothing of what it is for, such as a bare pb-24 or a height
// short of the window's, is not seen.
// Setting --fab-bottom itself moves the launcher, not the page, and passes.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { repoRoot as ROOT } from '../repo-root.mjs';

const DIRS = ['lib', 'app', 'pages'];
const SKIP = new Set(['node_modules', 'vendor', 'dist']);

function* files(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* files(p);
    else if (/\.(m?js|html)$/.test(e.name)) yield p;
  }
}

const SPACING_FROM_FAB = /\b(?:[\w-]+:)*-?(?:scroll-)?[pm][trblxyse]?-\[[^\]\s]*--fab-bottom/;
const RULE_FROM_FAB = /\b(?:scroll-?)?(?:padding|margin)[\w-]*['"]?\s*[:=][^;}]*--fab-bottom/i;
const ROOM_NAME = /\b(?:FAB_ROOM|fabRoom|LAUNCHER_ROOM|launcherRoom)\b/;
const NAMES_LAUNCHER = /\b(?:FAB|fab|launcher|floater|(?:floating|panel|corner) button)\b/i;
const NAMES_ROOM = /\b(?:padding|margin|gutter)\b|\b(?:p|m)[trblxyse]-(?:\d+|\[[^\]]+\])/;
const REACH = 2, ROOM = 40, EDGE = 8;
const px = (n, unit) => Math.abs(n) * (unit === 'px' ? 1 : unit ? 16 : 4);
// The widest right or bottom padding or margin a line of code sets, in px.
const room = line => Math.max(0,
  ...[...line.matchAll(/(?<![\w-])(?:scroll-)?[pm][rbe]-(?:(\d+(?:\.\d+)?)(?![\w.])|\[(\d*\.?\d+)(px|rem)\])/g)].map(m => px(m[1] ?? m[2], m[3])),
  ...[...line.matchAll(/(?:padding|margin)-?(?:right|bottom|inline-?end|block-?end)['"]?\s*[:=](?!=)([^;}]*)/gi)]
    .flatMap(m => [...m[1].matchAll(/(?<![\w.-])(\d*\.?\d+)(px|rem)/g)].map(n => px(n[1], n[2]))));
// The margin a line of code gives PanelTip.place, in px.
const edge = line => Number(line.match(/\bedge:\s*(\d+)/)?.[1] ?? 0);

// An empty, hidden element with nothing to draw: the px it holds open, else 0.
const EMPTY = /<(span|div|i|td)\b([^>]*\baria-hidden="true"[^>]*)>\s*<\/\1>/g;
const DRAWS = /\b(?:bg|border|ring|shadow|skeleton|loading|divider|ph|animate|absolute|fixed|mask|invisible)\b|\bx-(?:text|html|ref)|\bdata-|\bid=|\bstyle=|\$\{/;
const spacer = line => Math.max(0, ...[...line.matchAll(EMPTY)].filter(m => !DRAWS.test(m[2]))
  .flatMap(m => [...m[2].matchAll(/(?<![\w-])(?:min-)?(?:w|h|size|basis)-(?:(\d+(?:\.\d+)?)(?![\w./])|\[(\d*\.?\d+)(px|rem)\])/g)]
    .map(n => px(n[1] ?? n[2], n[3]))));

// The hits of one file's text, each `<line> <what>`.
function scan(text) {
  const hits = [];
  let inHtmlComment = false, inComment = false, named = '', left = 0;
  text.split('\n').forEach((line, i) => {
    const said = why => hits.push(`${i + 1} ${why}: ${line.trim().slice(0, 120)}`);
    if (SPACING_FROM_FAB.test(line) || RULE_FROM_FAB.test(line)) said('spacing from --fab-bottom');
    if (ROOM_NAME.test(line)) said("a name for the launcher's room");
    if (spacer(line) >= ROOM) said('an empty spacer');
    const opens = line.includes('<!--'), closes = line.includes('-->');
    const whole = inHtmlComment || opens || /^\s*(?:\/\/|\/?\*)/.test(line);
    if (opens && !closes) inHtmlComment = true;
    if (closes) inHtmlComment = false;
    if ((whole || /\/\/ /.test(line)) && NAMES_LAUNCHER.test(line) && NAMES_ROOM.test(line)) said('a comment pairs the launcher with room');
    if (whole) {
      if (!inComment) named = '';
      if (NAMES_LAUNCHER.test(line)) named = line.trim();
      left = named ? REACH : 0;
    } else if (line.trim() && left) {
      left--;
      if (room(line) >= ROOM) said(`room under a comment that names the launcher ("${named.slice(0, 80)}")`);
      if (edge(line) > EDGE) said(`a panel's edge under a comment that names the launcher ("${named.slice(0, 80)}")`);
    }
    inComment = whole;
  });
  return hits;
}

test('room under a comment that names the launcher is seen, and other spacing is not', () => {
  const seen = text => scan(text).length;
  assert.equal(seen("// On a phone the panel ends above the launcher.\nconst size = () => {\n  el.style.marginBottom = wide ? '' : '3.5rem';"), 1, 'a style, one line on');
  assert.equal(seen("// Parts can be scrolled clear of the app's launcher.\nel.innerHTML = `<div class=\"flex ${high ? 'pb-14 ' : ''}\">`;"), 1, 'a class');
  assert.equal(seen('<!-- On a phone, clear of the FAB,\n     where the owner answers. -->\n<div class="py-2 pr-20 pl-4">'), 1, 'a comment of two lines');
  assert.equal(seen("// The foot clears the corner button, so the last card's note is reachable.\nconst html = `<div class=\"px-3 pt-2.5 pb-20\">`;"), 1, 'the corner button');
  assert.equal(seen('<!-- Ends above the panel button. -->\n<div class="p-2 pb-20">'), 1, 'the panel button');
  assert.equal(seen('<!-- Over the FAB, under the peek. -->\n<div class="fixed z-[82] p-4 py-10 pl-14 pr-2">'), 0, 'small, or on another side');
  assert.equal(seen('// The launcher mounts here.\na();\nb();\nel.innerHTML = `<p class="pb-14">`;'), 0, 'past the reach');
  assert.equal(seen("// Under the roster;\n// the edge clears the FAB's bar.\nconst fit = () => PanelTip.place(a, tip, { gutter: 8, edge: 36 });"), 1, "a panel's edge");
  assert.equal(seen("// Opens beside the FAB.\nPanelTip.place(a, tip, { edge: 8 });"), 0, "the kit's own edge");
  assert.equal(seen(`\${under ? '<span class="w-16 flex-none" aria-hidden="true"></span>' : ''}`), 1, 'an empty spacer, unexplained');
  assert.equal(seen('<div class="h-16" aria-hidden="true"></div>'), 1, 'an empty spacer below');
  assert.equal(seen('<span class="w-4 flex-none" aria-hidden="true"></span>'), 0, 'a small spacer');
  assert.equal(seen('<div class="h-16 w-px bg-base-300" aria-hidden="true"></div>'), 0, 'a drawn rule');
});

test('no page names or computes padding, margin or a gutter it keeps for the launcher (owner, 2026-12-07)', () => {
  const hits = [];
  for (const d of DIRS) {
    for (const f of files(path.join(ROOT, d))) {
      const rel = path.relative(ROOT, f);
      for (const hit of scan(fs.readFileSync(f, 'utf8'))) hits.push(rel + ':' + hit);
    }
  }
  assert.deepEqual(hits, [], 'Room kept for the launcher. The owner\'s rule (2026-12-07): the launcher may cover a page; the reader drags it. Remove the room:\n' + hits.join('\n'));
});
