// What the files of a component split in parts define and read, for the checks that
// hold them together (fab-kits.test.mjs and the *-parts.test.mjs of the views).
//
// holdParts(test, …) is those checks for a component that opens its parts with
// window.viewParts: no line limit applies, and
//   - the table and the files name the same parts, and each door, tap and rest is a
//     method of its part. The launcher's `opens` are doors too, and one of them may
//     have a stand-in of its own in fab.js;
//   - a library the component loads for one of them is that part's: `loads` are the
//     files the component may load itself, and `theirs` is what only a part may call,
//     such as the deck.
//   - no name is defined twice, and a name one file reads or sets is there when it
//     does: its own, the component's, that of a part it needs, or a door, a tap or a rest.
//     `uncalled` are members nothing but a test calls, so no part is opened for them.
// It answers what it read, for a check of the component's own: `core` and `parts` (facts),
// `owner` (a part's member -> the part), `stubs` (the doors, taps and rests) and `reach`
// (a part and those it needs).
//
// facts(file, find) reads one file: `defs` its members, by kind, `sets` and `reads`
// the names it writes and reads through `this` or in its markup (a read is `soft`
// where the code is ready for nothing), and `twice` a member it defines twice. `find`
// is given the file's syntax tree and answers the object literal that holds the
// members: ownObject for a component's `const own = {…}`, partObject(ns) for a part's
// window[ns] = { members() { return {…} } }. A page's own component is read from its
// script and its markup: facts('app/index.html', ownObject).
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
export function facts(file, find, uncalled = []) {
  const text = read(file), page = file.endsWith('.html');
  const src = page ? /<script>\r?\n(window\.TOKEN[^]*?)<\/script>/.exec(text)[1] : text, ast = acorn.parse(src, { ecmaVersion: 'latest' });
  const obj = find(ast), defs = new Map(), sets = new Set(), reads = new Map(), twice = [];
  for (const p of obj.properties) {
    const k = nameOf(p); if (!k) continue;
    const kind = p.kind === 'init' ? (/Function/.test(p.value.type) ? 'method' : 'data') : p.kind;
    if (defs.has(k) && !(kind === 'set' && defs.get(k) === 'get')) twice.push(k);
    if (kind !== 'set') defs.set(k, kind);
  }
  const say = (name, at, soft) => { if (!reads.has(name)) reads.set(name, { at, soft }); else if (!soft) reads.get(name).soft = false; };
  if (page) for (const name of markupReads(text.replace(/<script[^]*?<\/script>/g, ' '))) say(name, 0, false);
  walk(ast, (n, p) => {
    if (p === obj && uncalled.includes(nameOf(n))) return false;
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

export function holdParts(test, { component, table, kits, loads = [], theirs = /swipeDeck(?!\?\.top)|loadAsset|loadLib/, uncalled = [] }) {
  const file = path.basename(component), partFile = (key) => 'lib/' + table[key].path;
  const core = facts(component, ownObject, uncalled);
  const parts = Object.fromEntries(Object.entries(table).map(([key, p]) => [key, facts(partFile(key), partObject(p.ns), uncalled)]));
  const owner = new Map(Object.entries(parts).flatMap(([key, f]) => [...f.defs.keys()].map(n => [n, key])));
  const opens = Object.values(table).flatMap(p => Object.keys(p.opens || {}));
  const offered = (p) => [...p.doors || [], ...p.taps || [], ...Object.keys(p.opens || {}), ...p.rests || []], stubs = new Set(Object.values(table).flatMap(offered));
  const reach = (key, out = []) => { if (!out.includes(key)) { out.push(key); for (const k of table[key].needs || []) reach(k, out); } return out; };

  test('the table and the files name the same parts, and each door, tap and rest is a method of its part', () => {
    assert.deepEqual(Object.keys(parts).map(partFile).sort(), kits.sort());
    for (const [key, p] of Object.entries(table)) {
      for (const n of offered(p)) assert.equal(parts[key].defs.get(n), 'method', `${key} offers ${n}`);
      for (const n of p.needs || []) assert.ok(table[n], `${key} needs ${n}, which is no part`);
    }
  });

  test(`an overlay, and a library loaded for one, is a part's and not ${file}'s`, () => {
    const src = core.src.replace(/^const \w+_PARTS = \{[^]*?\n\};/m, '').replace(/^\s*\/\/.*$/gm, '');
    assert.deepEqual([...src.matchAll(/load\('([^']+)'/g)].map(m => m[1]), loads,
      `a new part gets a file of its own: add it to the table in ${file}, with the library under \`ahead\``);
    assert.doesNotMatch(src, theirs);
  });

  test('no name is defined twice', () => {
    const seen = new Map(), bad = [];
    for (const [at, f] of [[file, core], ...Object.entries(parts)]) {
      bad.push(...f.twice.map(n => `${n} twice in ${at}`));
      for (const n of f.defs.keys()) { if (seen.has(n) && !(seen.get(n) === file && opens.includes(n))) bad.push(`${n} in ${seen.get(n)} and ${at}`); seen.set(n, at); }
    }
    assert.deepEqual(bad, []);
  });

  for (const [key, f] of [[file, core], ...Object.entries(parts)]) test(`${key}: each member it reads or sets is there when it does`, () => {
    const here = parts[key] ? reach(key) : [], bad = [];
    const strays = (n) => owner.has(n) && !core.defs.has(n) && !here.includes(owner.get(n));
    for (const [n, { soft }] of f.reads) if (strays(n) && !stubs.has(n) && !soft) bad.push(`${n}, of ${owner.get(n)}`);
    // A part brings its members' starting values, so one set before it opens is lost.
    for (const n of f.sets) if (strays(n)) bad.push(`${n}, set, of ${owner.get(n)}`);
    assert.deepEqual(bad, [], `give the reader the part in \`needs\`, make the name a door, a tap or a rest, or keep it in ${file}`);
  });
  return { core, parts, owner, stubs, reach };
}
