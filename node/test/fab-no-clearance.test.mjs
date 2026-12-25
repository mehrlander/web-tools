// No page makes room for the launcher. The floating launcher
// (lib/alpineComponents/fab.js) may cover what is under it, and the reader
// drags it away; a page keeps no padding, margin or gutter for it. The rule is
// the owner's, 2026-12-07: "if the FAB blocks something, that is perfectly
// fine. The FAB can be dragged if needed. We don't want to adjust the page
// layout for the sake of the FAB."
//
// The test reads every .js and .html file under lib/, app/ and pages/ and
// fails on three signs of such room:
//   1. a padding, margin or scroll-margin class or style computed from --fab-bottom;
//   2. a constant or function named for the launcher's room (FAB_ROOM, fabRoom);
//   3. a comment line that names the launcher (FAB, launcher, floater,
//      floating panel button) and, on the same line, padding, margin or a
//      gutter, or a spacing class (pb-20, pr-16, mr-16 and the like).
// Room that says nothing of what it is for, such as a bare pb-24, is not seen.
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
const NAMES_LAUNCHER = /\b(?:FAB|fab|launcher|floater|floating (?:panel )?button)\b/i;
const NAMES_ROOM = /\b(?:padding|margin|gutter)\b|\b(?:p|m)[trblxyse]-(?:\d+|\[[^\]]+\])/;

test('no page names or computes padding, margin or a gutter it keeps for the launcher (owner, 2026-12-07)', () => {
  const hits = [];
  for (const d of DIRS) {
    for (const f of files(path.join(ROOT, d))) {
      const rel = path.relative(ROOT, f);
      let inHtmlComment = false;
      fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        const at = rel + ':' + (i + 1);
        if (SPACING_FROM_FAB.test(line) || RULE_FROM_FAB.test(line)) hits.push(at + ' spacing from --fab-bottom: ' + line.trim().slice(0, 120));
        if (ROOM_NAME.test(line)) hits.push(at + ' a name for the launcher\'s room: ' + line.trim().slice(0, 120));
        const opens = line.includes('<!--'), closes = line.includes('-->');
        const comment = inHtmlComment || opens || /^\s*(?:\/\/|\/?\*)/.test(line) || /\/\/ /.test(line);
        if (opens && !closes) inHtmlComment = true;
        if (closes) inHtmlComment = false;
        if (comment && NAMES_LAUNCHER.test(line) && NAMES_ROOM.test(line))
          hits.push(at + ' a comment pairs the launcher with room: ' + line.trim().slice(0, 120));
      });
    }
  }
  assert.deepEqual(hits, [], 'Room kept for the launcher. The owner\'s rule (2026-12-07): the launcher may cover a page; the reader drags it. Remove the room:\n' + hits.join('\n'));
});
