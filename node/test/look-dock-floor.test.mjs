// The walkthrough's card (the look kit's dock, lib/kits/look.js) stands above
// the FAB's floor panel while the panel is open (the owner, 2026-12-08: "We
// need to adjust so the walkthrough panel sits above the floor panel.
// Currently it's getting blocked by it."). The panel lives in the top
// document; a walkthrough in a toss frame or a page the app hosts runs inside
// an iframe, where no z-index can lift it over the panel, so the dock's foot
// rises above the panel's top edge instead. The contract has two halves:
//   1. the dock's bottom, as drawn and as restored after the console raised
//      it, honours --look-dock-floor (DOCK_BOTTOM);
//   2. the FAB writes --look-dock-floor on every same-origin document holding
//      a dock, from the panel's drawn box, whenever the panel opens or closes.
// The render is checked by hand in the PR (before and after screenshots).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { repoRoot as ROOT } from '../repo-root.mjs';

const look = fs.readFileSync(path.join(ROOT, 'lib/kits/look.js'), 'utf8');
const fab = fs.readFileSync(path.join(ROOT, 'lib/alpineComponents/fab.js'), 'utf8');

test('the dock\'s foot honours --look-dock-floor wherever it is set', () => {
  const m = look.match(/const DOCK_BOTTOM = '([^']+)'/);
  assert.ok(m, 'look.js defines DOCK_BOTTOM');
  assert.match(m[1], /^bottom:max\(12px, env\(safe-area-inset-bottom\), var\(--look-dock-floor, 0px\)\);$/);
  // No other place puts the dock's foot back at a fixed inset.
  assert.doesNotMatch(look, /bottom:max\(12px, env\(safe-area-inset-bottom\)\);/,
    'every dock bottom goes through DOCK_BOTTOM');
  assert.match(look, /'dock', 'position:fixed;[^]*?\+ DOCK_BOTTOM \+/, 'the dock is drawn with DOCK_BOTTOM');
  assert.match(look, /css\(r\.dock, 'top:auto;' \+ DOCK_BOTTOM\)/, 'a raised dock comes back down to DOCK_BOTTOM');
});

test('the FAB lifts the dock in every same-origin document while the floor panel is open', () => {
  const at = fab.indexOf('_liftDocks(open) {');
  assert.ok(at > 0, 'fab.js defines _liftDocks');
  const body = fab.slice(at, fab.indexOf('\n      },\n', at));
  assert.match(body, /querySelectorAll\('iframe'\)/, 'frames are walked, not only the toss frame');
  assert.match(body, /\[data-fab-bottom\]|panel\.getBoundingClientRect\(\)\.top/, 'the lift is read off the panel as drawn');
  assert.match(body, /setProperty\('--look-dock-floor'/);
  assert.match(body, /removeProperty\('--look-dock-floor'\)/, 'the lift is cleared when the panel closes');
  assert.match(fab, /\$watch\('bottom', \(now, was\) => \{[^}]*this\._liftDocks\(!!now \|\| this\.footerOn\)/, 'opening or closing the panel runs it, and the standing footer keeps it running');
  assert.match(fab, /cancelAnimationFrame\(this\._floorLiftRaf\)/);
  // An open panel with no dock anywhere schedules no frames: an endless loop
  // kept the jsdom suite's fab-menu test from exiting (2026-12-08). A
  // walkthrough opening announces itself, and the loop starts again.
  assert.match(body, /if \(open \? seen\.size > 0 : --tail > 0\) this\._floorLiftRaf = requestAnimationFrame\(tick\)/,
    'the loop stops when no document holds a dock');
  assert.match(fab, /addEventListener\('look:start', this\._lookStartListener\)/, 'a walkthrough opening restarts it');
  assert.match(look, /w\.dispatchEvent\(new w\.CustomEvent\('look:start'\)\)/, 'the kit announces a walkthrough up the frame chain');
});
