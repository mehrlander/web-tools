// Alpine keeps a field a component writes but does not declare on the nearest
// component around it that has one of that name, else on the outermost: in the
// app, on the app. Two views that each write `this._swiper` then share one, and
// the second never mounts its own. So a component declares each field it writes
// on `this`, or holds it in its factory function, where it is no field at all.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const DIR = 'lib/alpineComponents';
// How many fields a file may still write undeclared. A count only goes down.
// The map-*.js and floor-*.js files also write fields of the Map and the
// launcher that mount them.
const ALLOWED = {
  'branch-brief.js': 3, 'code-map.js': 1, 'compactions.js': 12, 'config.js': 2, 'console.js': 5, 'drag-splitter.js': 5, 'estate.js': 8, 'fab.js': 40,
  'floor-anatomy.js': 1, 'floor-finds.js': 1, 'floor-matters.js': 3, 'floor-prompts.js': 1, 'floor-threads.js': 1, 'here-view.js': 2, 'local-work.js': 4,
  'looks.js': 4, 'map-components.js': 1, 'map-harness.js': 2, 'map-reach.js': 6, 'map-showing.js': 1, 'map-skills.js': 4, 'map-units.js': 2, 'quick-find.js': 3,
  'repos-view.js': 1, 'stage.js': 6, 'token-usage.js': 7, 'traffic-view.js': 16, 'viewer.js': 3, 'xlsx-picker.js': 1,
};

export function undeclared(source) {
  const s = source.replace(/^\s*\/\/.*$/gm, '');
  const names = (re) => [...s.matchAll(re)].map((m) => m[1]);
  const written = new Set(names(/\bthis\.([A-Za-z_$][\w$]*)\s*(?:=(?!=)|\+\+|--|\+=|-=|\|\|=|\?\?=|&&=)/g));
  const declared = new Set([
    ...names(/(?:^|[,{;]|\*\/)\s*(?:async\s+|get\s+|set\s+)?([A-Za-z_$][\w$]*)\s*(?::|\()/gm),
    ...names(/(?:^|[,{])\s*([A-Za-z_$][\w$]*)\s*(?=[,}])/gm),
  ]);
  return [...written].filter((n) => !declared.has(n)).sort();
}

test('a component declares the fields it writes', () => {
  const over = readdirSync(path.join(repoRoot, DIR)).filter((f) => f.endsWith('.js')).flatMap((f) => {
    const found = undeclared(readFileSync(path.join(repoRoot, DIR, f), 'utf8')), may = ALLOWED[f] || 0;
    return found.length > may ? [`${DIR}/${f} writes ${found.length} undeclared fields, and ${may} are allowed: ${found.join(', ')}`] : [];
  });
  assert.deepEqual(over, [], 'Declare the field in the object Alpine.data returns, or hold it in the factory: let swiper = null; return { ... };');
});

test('the scan finds a field written and not declared, and passes the ways to declare one', () => {
  assert.deepEqual(undeclared("Alpine.data('x', () => ({ a: 0, go() { this.a = 1; this._b = 2; this._c ||= 3; } }))"), ['_b', '_c']);
  assert.deepEqual(undeclared("const d = 1; return { d, get e() { return 1; }, set e(v) {}, f() { this.d = 2; this.e = 3; if (this.g === 1) return; } }"), []);
});
