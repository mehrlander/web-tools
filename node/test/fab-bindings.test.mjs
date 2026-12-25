// fab-bindings.test.mjs: every expression binding in the launcher parses.
//
// The drawer's markup is a JavaScript template literal, so an escape inside it
// is spent before Alpine sees the markup: `'page\'s'` in the source reaches
// Alpine as `'page's'`, which fails to parse. Alpine only warns, the binding
// shows nothing, and the drawer otherwise works, so nothing else notices. The
// in-toss banner shipped that way (found on an iPhone console, 2026-09-29).
// This evaluates the template as the page does and parses each value binding.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { floorPartFiles } from '../build/floor-anatomy.mjs';
import { FAB_KITS, FabParts } from './fab-source.mjs';

const SRC = readFileSync(path.join(repoRoot, 'lib/alpineComponents/fab.js'), 'utf8');

// A component's template as the browser has it: the file runs, and what it
// registers is called for its markup.
function drawerTemplate(SRC) {
  let make;
  const window = Object.assign(new EventTarget(), { Alpine: { data: (_name, f) => { make = f; } }, viewParts: (own) => own });
  new Function('window', 'Alpine', 'document', SRC)(window, window.Alpine, { querySelectorAll: () => [] });
  return make().template;
}

// What Alpine runs as statements rather than reads as a value.
const STATEMENTS = /^(@|x-on:|x-init$|x-effect$)/;
const AsyncFunction = (async () => {}).constructor;
const TEXT = { quot: '"', '#39': "'", lt: '<', gt: '>', amp: '&' };

function badBindings(tpl) {
  // Every attribute that holds an expression: not x-ref, a name, nor x-transition's classes.
  const re = /\s((?::|@|x-(?!ref|transition))[\w:.@-]+)="([^"]*)"/g;
  let m, n = 0;
  const bad = [];
  while ((m = re.exec(tpl))) {
    n++;
    let expr = m[2].replace(/&(quot|#39|lt|gt|amp);/g, (_, k) => TEXT[k]);
    if (m[1] === 'x-for') expr = expr.replace(/^[^]*? in /, '');
    try { new AsyncFunction(STATEMENTS.test(m[1]) ? expr : 'return (' + expr + ')'); } catch { bad.push(`${m[1]}="${expr.slice(0, 100)}"`); }
  }
  return { n, bad };
}

test('every binding in the launcher parses as JavaScript', () => {
  const { n, bad } = badBindings(drawerTemplate(SRC));
  assert.ok(n > 60, `found only ${n} bindings; the template read is broken`);
  assert.deepEqual(bad, [], 'bindings Alpine cannot parse');
});

// The launcher's kits (fab.js, FAB_KITS) hand their markup over already
// evaluated, by seat.
test('every binding in each kit\'s markup parses as JavaScript', () => {
  let all = 0;
  for (const kit of Object.values(FAB_KITS)) {
    const w = { FabParts };
    new Function('window', readFileSync(path.join(repoRoot, 'lib', kit.path), 'utf8'))(w);
    for (const [seat, html] of Object.entries(w[kit.ns].seats?.() || {})) {
      const { n, bad } = badBindings(html);
      all += n;
      assert.deepEqual(bad, [], `${kit.path}, ${seat}: bindings Alpine cannot parse`);
    }
  }
  assert.ok(all > 400, `found only ${all} bindings in the kits; the read is broken`);
});

// The floor tabs moved into files of their own (fab.js, FLOOR_PARTS) carry
// their markup the same way, in each component's `template` literal.
test('every binding in each FLOOR_PARTS tab parses as JavaScript', () => {
  for (const f of floorPartFiles(SRC)) {
    const { n, bad } = badBindings(drawerTemplate(readFileSync(path.join(repoRoot, f), 'utf8')));
    assert.ok(n > 3, `${f}: found only ${n} bindings; the template read is broken`);
    assert.deepEqual(bad, [], `${f}: bindings Alpine cannot parse`);
  }
});
