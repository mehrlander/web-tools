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
import { FAB_KITS } from './fab-source.mjs';

const SRC = readFileSync(path.join(repoRoot, 'lib/alpineComponents/fab.js'), 'utf8');

function drawerTemplate(SRC) {
  const start = SRC.indexOf('template: `');
  assert.notEqual(start, -1, 'the drawer template moved');
  let i = start + 'template: `'.length;
  const body = i;
  while (!(SRC[i] === '`' && SRC[i - 1] !== '\\')) i++;
  // The literal as the browser evaluates it: escapes spent, no interpolation.
  return new Function('return `' + SRC.slice(body, i).replace(/\$\{/g, '\\${') + '`;')();
}

function badBindings(tpl) {
  const re = /\s(x-text|x-show|x-if|x-html|:class|:title|:href|:disabled|:data-title-tip|:aria-label)="([^"]*)"/g;
  let m, n = 0;
  const bad = [];
  while ((m = re.exec(tpl))) {
    n++;
    const expr = m[2].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    try { new Function('return (' + expr + ')'); } catch { bad.push(`${m[1]}="${expr.slice(0, 100)}"`); }
  }
  return { n, bad };
}

test('every value binding in the launcher parses as JavaScript', () => {
  const { n, bad } = badBindings(drawerTemplate(SRC));
  assert.ok(n > 60, `found only ${n} bindings; the template read is broken`);
  assert.deepEqual(bad, [], 'bindings Alpine cannot parse');
});

// The launcher's kits (fab.js, FAB_KITS) hand their markup over already
// evaluated, by seat.
test('every value binding in each kit\'s markup parses as JavaScript', () => {
  let all = 0;
  for (const kit of Object.values(FAB_KITS)) {
    const w = { FabParts: { footBtn: () => '', seat: () => '' } };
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
test('every value binding in each FLOOR_PARTS tab parses as JavaScript', () => {
  for (const f of floorPartFiles(SRC)) {
    const { n, bad } = badBindings(drawerTemplate(readFileSync(path.join(repoRoot, f), 'utf8')));
    assert.ok(n > 3, `${f}: found only ${n} bindings; the template read is broken`);
    assert.deepEqual(bad, [], `${f}: bindings Alpine cannot parse`);
  }
});
