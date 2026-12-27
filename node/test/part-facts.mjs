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
//   - a kit a file cannot do without is loaded by that file, before it is used
//     (unasked, below). `more` are the component's files that are no part in the
//     table, and `ready` the files that have run before it opens: PAGE for one that
//     any page may mount, APP for one that the app alone does.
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
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseLib } from '../build/bundle-text.mjs';
import { manifest } from '../build/registrations.mjs';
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
const scriptOf = (file) => file.endsWith('.html') ? /<script>\r?\n(window\.TOKEN[^]*?)<\/script>/.exec(read(file))[1] : read(file);
export function facts(file, find, uncalled = []) {
  const text = read(file), page = file.endsWith('.html');
  const src = scriptOf(file), ast = acorn.parse(src, { ecmaVersion: 'latest' });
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

// ── The kits a component's files use ────────────────────────────────────────
// PAGE is what every page has run before a component starts (gh-boot.js, BOOT), and
// APP what the app has run too: its build's list and the page's own.
export const PAGE = ['lib/gh-api.js', 'lib/gh-boot.js', 'lib/alpine-bundle.js', ...manifest(read('lib/gh-boot.js')).map(p => 'lib/' + p)];
export const APP = [...PAGE, ...[...(read('dist/app.js') + read('app/index.html')).matchAll(/^ *await (?:window\.)?gh\.load\(['"]([^'"]+)['"]\);/gm)].map(m => 'lib/' + m[1])];
// A name on `window`, and the lib files that put it there.
const setBy = new Map();
for (const dir of ['lib', 'lib/kits', 'lib/alpineComponents']) for (const f of readdirSync(path.join(repoRoot, dir)).filter(f => f.endsWith('.js')))
  for (const [, name] of read(dir + '/' + f).matchAll(/^\s*(?:if \(.*\) )?window\.(\w+) = (?!window)/gm)) setBy.set(name, (setBy.get(name) || new Set()).add(dir + '/' + f));
const isFn = (n) => /Function/.test(n?.type), LIB_PATH = /^(?:(?:kits|alpineComponents)\/[\w-]+|gh-\w+)\.js$/;

// The reads of a kit's name that would find nothing on a page where no other file has
// loaded that kit: `files` are one component's, and `ready` what has run before it. A
// file asks for a kit by its path, or by calling a function of the component that names
// that path (`this._watchKits()`). A read with no such call in its file is `never asked
// for`. One whose own function asks, but only after it, is `used before it is asked for`:
// `window.Notes.load(await this._noteStore())` looks Notes up first. A read that is ready
// for nothing (`window.X?.`, `window.X && …`, `if (!window.X) return`) is left alone.
export function unasked(files, ready = PAGE) {
  const all = files.map(file => { const src = scriptOf(file); return { file, src, ast: parseLib(src) }; });
  const paths = (n) => { const out = []; walk(n, x => { if (x.type === 'Literal' && LIB_PATH.test(x.value)) out.push([x.start, 'lib/' + x.value]); }); return out; };
  const asks = new Map();   // a function's name -> the files it names
  for (const { ast } of all) walk(ast, n => {
    const [name, fn] = n.type === 'Property' ? [nameOf(n), n.value] : n.type === 'VariableDeclarator' ? [n.id.name, n.init] : n.type === 'FunctionDeclaration' ? [n.id.name, n] : [];
    if (name && isFn(fn)) asks.set(name, [...asks.get(name) || [], ...paths(fn.body).map(([, p]) => p)]);
  });
  const bad = [];
  for (const { file, src, ast } of all) {
    const text = (n) => src.slice(n.start, n.end), loads = paths(ast), reads = [];
    // Each read, with the nodes around it, outermost first.
    (function down(n, up) {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) return n.forEach(x => down(x, up));
      if (n.type === 'CallExpression') {
        const c = n.callee, name = c.type === 'Identifier' ? c.name : c.type === 'MemberExpression' && c.object.type === 'ThisExpression' ? c.property.name : '';
        for (const p of asks.get(name) || []) loads.push([n.start, p]);
      }
      if (n.type === 'MemberExpression' && !n.computed && n.object.name === 'window' && setBy.has(n.property.name)) reads.push({ n, up });
      const around = n.type ? [...up, n] : up;
      for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end') down(n[k], around);
    })(ast, []);
    for (const { n, up } of reads) {
      const name = n.property.name, from = [...setBy.get(name)], by = up.at(-1), says = (x) => new RegExp(`window\\.${name}\\b`).test(text(x));
      if (from.some(f => ready.includes(f) || files.includes(f))) continue;
      const own = up.findLast(isFn), its = by.type === 'VariableDeclarator' && by.id.name;
      if (by.type === 'MemberExpression' && by.object === n ? by.optional
        : by.type === 'VariableDeclarator' ? its && new RegExp(`!${its}\\b|\\b${its}(?: &&|\\?\\.| \\?)`).test(src.slice(by.end, own?.end))
        : !(by.type === 'CallExpression' && by.callee === n)) continue;
      if (up.some((u, i) => {
        const kid = up[i + 1] || n;
        return u.type === 'LogicalExpression' && kid === u.right && says(u.left) || /^(If|Conditional)/.test(u.type) && kid !== u.test && says(u.test)
          || u.type === 'BlockStatement' && u.body.some(s => s.start < kid.start && s.type === 'IfStatement' && says(s.test) && /\b(return|throw)\b/.test(text(s.consequent)));
      })) continue;
      const asked = loads.filter(([, f]) => from.includes(f)).map(([at]) => at), here = asked.filter(at => own && at > own.start && at < own.end);
      const why = !asked.length ? 'never asked for' : here.length && !here.some(at => at < n.start) ? 'used before it is asked for' : '';
      if (why) bad.push(`window.${name} in ${file}, line ${src.slice(0, n.start).split('\n').length}: ${why}`);
    }
  }
  return bad;
}

export function holdParts(test, { component, table, kits, more = [], ready = APP, loads = [], theirs = /swipeDeck(?!\?\.top)|loadAsset|loadLib/, uncalled = [] }) {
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

  test('a kit a file cannot do without is loaded by that file, before it is used', () => {
    assert.deepEqual(unasked([component, ...Object.keys(table).map(partFile), ...more], ready), [],
      'another tab or view may have loaded the kit, and may not: load it where it is used');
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
