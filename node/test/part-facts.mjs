// What the files of a component split in parts define and read, for the checks that
// hold them together (fab-kits.test.mjs, stage-parts.test.mjs).
//
// facts(file, find) reads one file: `defs` its members, by kind, `sets` and `reads`
// the names it writes and reads through `this` or in its markup (a read is `soft`
// where the code is ready for nothing), and `twice` a member it defines twice. `find`
// is given the file's syntax tree and answers the object literal that holds the
// members: ownObject for a component's `const own = {…}`, partObject(ns) for a part's
// window[ns] = { members() { return {…} } }.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { repoRoot } from '../repo-root.mjs';

const acorn = createRequire(import.meta.url)('acorn');
const read = f => readFileSync(path.join(repoRoot, f), 'utf8');

export const walk = (n, f, p) => {
  if (!n || typeof n !== 'object') return;
  if (Array.isArray(n)) { for (const x of n) walk(x, f, p); return; }
  if (n.type) { if (f(n, p) === false) return; p = n; }
  for (const k in n) if (k !== 'loc' && k !== 'start' && k !== 'end' && k !== 'type') walk(n[k], f, p);
};
const nameOf = (p) => p.key?.name ?? p.key?.value;
// The identifiers a piece of markup's Alpine attributes read, its own loop
// variables apart.
const JS = new Set('true false null undefined new typeof instanceof in of if else return let const var function async await try catch finally throw this void delete Math JSON Date Object Array String Number Boolean Map Set Promise Error Event CustomEvent URL URLSearchParams window document location navigator history localStorage sessionStorage console parseInt parseFloat encodeURIComponent decodeURIComponent isNaN Alpine clearTimeout setTimeout requestAnimationFrame matchMedia innerWidth innerHeight e err'.split(' '));
export const markupReads = (html) => {
  const out = new Set(), bare = html.replace(/<!--[\s\S]*?-->/g, ' ');
  const loops = new Set([...bare.matchAll(/x-for="\(?\s*([^"]*?)\s*\)?\s+in\s/g)].flatMap(m => m[1].match(/[\w$]+/g) || []));
  for (const m of bare.matchAll(/(?:x-(?!for|ref|data|cloak|teleport|transition)[a-z:.-]+|x-for|@[a-z][\w.:-]*|:[a-z][\w-]*)="([^"]*)"/g)) {
    let expr = m[1].replace(/&amp;/g, '&').replace(/&quot;/g, "'").replace(/\$\{[^}]*\}/g, ' ');
    if (m[0].startsWith('x-for')) expr = expr.replace(/^.*?\sin\s/, '');
    expr = expr.replace(/\\?'(?:[^'\\]|\\.)*'/g, "''");
    const local = new Set([...expr.matchAll(/(?:const|let)\s+(\w+)|\(?([\w$]+(?:\s*,\s*[\w$]+)*)\)?\s*=>/g)].flatMap(x => (x[1] || x[2]).match(/[\w$]+/g)));
    for (const x of expr.matchAll(/(\?\.|\.|\$)?([A-Za-z_][\w$]*)(\s*:(?!:))?/g)) {
      if (x[1] || JS.has(x[2]) || loops.has(x[2]) || local.has(x[2])) continue;
      if (x[3] && /[{,]\s*$/.test(expr.slice(0, x.index))) continue;     // an object literal's key
      out.add(x[2]);
    }
  }
  return out;
};
export function facts(file, find) {
  const src = read(file), ast = acorn.parse(src, { ecmaVersion: 'latest' });
  const obj = find(ast), defs = new Map(), sets = new Set(), reads = new Map(), twice = [];
  for (const p of obj.properties) {
    const k = nameOf(p); if (!k) continue;
    const kind = p.kind === 'init' ? (/Function/.test(p.value.type) ? 'method' : 'data') : p.kind;
    if (defs.has(k) && !(kind === 'set' && defs.get(k) === 'get')) twice.push(k);
    if (kind !== 'set') defs.set(k, kind);
  }
  const say = (name, at, soft) => { if (!reads.has(name)) reads.set(name, { at, soft }); else if (!soft) reads.get(name).soft = false; };
  walk(ast, (n, p) => {
    if (n.type === 'MemberExpression' && n.object.type === 'ThisExpression' && !n.computed) {
      const name = n.property.name;
      if (p?.type === 'AssignmentExpression' && p.left === n || p?.type === 'UpdateExpression') { sets.add(name); return; }
      say(name, n.start, !!p?.optional || name.startsWith('_') && p?.type !== 'CallExpression');
    }
    if (n.type === 'TemplateElement' && /<[a-z]/.test(n.value.raw)) { /* read whole, below */ }
    if (n.type === 'TemplateLiteral') {
      const text = src.slice(n.start + 1, n.end - 1);
      if (/(?:x-|@|:)[a-z][\w.:-]*="/.test(text)) for (const name of markupReads(text)) say(name, n.start, false);
    }
  });
  return { file, src, defs, sets, reads, twice };
}
export const property = (o, k) => o.properties.find(p => p.key && nameOf(p) === k);

export const ownObject = (ast) => { let out = null; walk(ast, n => { if (n.type === 'VariableDeclarator' && n.id.name === 'own' && n.init?.type === 'ObjectExpression') out = n.init; }); return out; };
export const partObject = (ns) => (ast) => {
  let out = null;
  walk(ast, n => {
    if (n.type !== 'AssignmentExpression' || n.left.type !== 'MemberExpression' || n.left.property.name !== ns) return;
    const members = property(n.right, 'members'); assert.ok(members, `window.${ns} has no members()`);
    out = members.value.body.body.find(s => s.type === 'ReturnStatement').argument;
  });
  assert.ok(out, `no file sets window.${ns}`);
  return out;
};
