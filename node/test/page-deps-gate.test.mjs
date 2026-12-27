// The ready gate every pre-build page needs, checked statically.
//
// The hazard: importing dist/web-tools.js BOOTS ALPINE as part of the import,
// because alpine-bundle.js is the last entry in its auto-boot chain. So a page
// written as
//
//     await import('../dist/web-tools.js');   // ← Alpine starts in here
//     await gh.load('kits/whatever.js');      // ← runs after init() already did
//
// has already run its components' init() by the time it loads the kits those
// components read. Whichever kit init() touches first is the one that appears
// undefined, so the same bug reports differently depending on the page and on
// how far init gets: measured 2026-08-07 as `reviewTarget.parse` on one path
// and `BranchBrief.fetchBrief` one await later on another, from a real browser.
//
// The build already fixed this for its own two cases, forcing url-params.js and
// repo-address.js into the auto-boot chain "because a page's own gh.load chain
// runs AFTER this import" (node/build/build-lib.mjs). That does not extend to a
// kit only one page wants, so each such page states its own readiness.
//
// This is a STATIC check and that is its honest limit: it proves the gate is
// declared, resolved, and awaited, not that a given component awaits it before
// every kit it touches. It exists because the failure is a race, so a passing
// run proves nothing on its own and only the shape can be pinned.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const pagesDir = path.join(repoRoot, 'pages');

// The pages at risk: they import the pre-build AND then load more of their own.
// A page that imports it and loads nothing else has nothing to race.
const atRisk = readdirSync(pagesDir)
  .filter(f => f.endsWith('.html'))
  .map(f => ({ file: f, src: readFileSync(path.join(pagesDir, f), 'utf8') }))
  // READ FROM CODE, NOT FROM COMMENTS, the same guard node/build/graph.mjs
  // puts on its own scanner. A page explaining why it does NOT import the
  // whole-library build says the name in prose, and this selector then put it
  // in the at-risk set and failed it for lacking a gate it does not need:
  // pages/dictate.html, 2026-09-08, whose own build boots no Alpine.
  // A BLOCK COMMENT IS NOT ITS FIRST LINE. The line filter below drops the
  // line a comment OPENS on and leaves every line after it, so a page whose
  // header comment runs to thirty lines had twenty-nine of them read as code.
  // Caught 2026-09-18 by pages/scratch/probe-snap.html, whose comment says the words
  // "no Alpine" and was therefore counted as using it. Whole `<!-- -->` and
  // `/* */` spans go first, then the line filter takes what is left.
  .map(({ file, src }) => ({ file, src,
    code: src.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '')
             .split('\n').filter(l => !/^\s*(\/\/|\*|<!--)/.test(l)).join('\n') }))
  .filter(({ code }) => /dist\/web-tools\.js/.test(code) && /gh\.load\(/.test(code))
  // AND IT NEEDS A COMPONENT TO RACE. The hazard above is a component's
  // `init()` running during the import, before the page's own `gh.load` chain
  // has finished. A page with no Alpine component has no `init()`, so its
  // loader script IS the ordering: everything after its awaits is already
  // after them, and a gate would be a promise the same script resolves and
  // then waits on. pages/scratch/probe-snap.html, 2026-09-18, is that page — a
  // framework-free side test for a kit.
  //
  // Deliberately broad on what counts as a component, since a false negative
  // here is a real race let through and a false positive is only ceremony:
  // any `x-data`, any `x-init`, or any reference to `Alpine` in code.
  .filter(({ code }) => /x-data|x-init|\bAlpine\b/.test(code));

test('the set of at-risk pages is non-empty, or this check is silently vacuous', () => {
  assert.ok(atRisk.length >= 3, `expected the pre-build pages, found ${atRisk.length}`);
});

for (const { file, src, code } of atRisk) {
  test(`${file} declares the ready gate before its module script`, () => {
    const decl = src.indexOf('window.__depsReady');
    const mod = src.indexOf('<script type="module">');
    assert.ok(decl !== -1, `${file} imports the pre-build and loads its own files, but declares no gate`);
    assert.ok(decl < mod,
      `${file} declares the gate inside or after its module script. A component that starts `
      + 'during the import would find the promise itself undefined and sail past it.');
  });

  test(`${file} resolves the gate, and does so even when a load fails`, () => {
    assert.match(code, /window\.__depsDone\(\)/, `${file} never resolves its gate`);
    // The call inside the finally's own braces: a nearby finally, such as the
    // one that revokes the import's blob URL, does not open the gate.
    assert.match(code, /finally\s*\{[^{}]*window\.__depsDone\(\)/,
      `${file} resolves its gate outside a finally: one failed load would hang the page `
      + 'behind a gate that never opens, which is worse than the bug being fixed.');
  });

  test(`${file} awaits the gate in init`, () => {
    assert.match(code, /await window\.__depsReady/,
      `${file} declares a gate nothing waits on`);
  });
}
