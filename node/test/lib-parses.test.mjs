// Every loadable lib file parses, the way the loader parses it.
//
// The suite is browser-free by construction, which is a feature and has one
// hole: nothing here ever asked whether a lib file is even syntactically
// valid. A file that fails to parse is not a subtle defect, but it is a quiet
// one, because `gh.load` catches the SyntaxError, warns to the console, and
// leaves the pre-build's inlined copy of the component running. The page keeps
// working, at the previous version, and only a console read says otherwise.
//
// Measured 2026-08-14, in this repo, on lib/alpineComponents/fab.js: a comment
// inside the component's HTML template happened to quote an identifier in
// backticks, which closed the enclosing template literal. The page rendered
// perfectly, at the last build's markup, through four screenshots taken to
// check the very change that had failed to load.
//
// `new Function(src)` is the check because it is exactly what the loader does
// with these files (docs/loader.md): they are function bodies, not modules, so
// this compiles them under the same rules and runs nothing. The real ES modules
// under lib/ are excluded, since `export` or a top-level `await` is a parse
// error in a function body and would fail here for the wrong reason. Two say so
// by their own syntax; lib/entry.js has neither import nor export, only
// top-level await, so it is named.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'acorn';
import { makeWindow } from './bootstrap.mjs';
import { repoRoot } from '../repo-root.mjs';

const DIRS = ['lib', 'lib/kits', 'lib/alpineComponents'];

// A file the loader would hand to `new Function`. ES modules are loaded as
// modules and are not this test's subject.
const MODULES = new Set(['lib/entry.js']);
function loadable(src, rel) {
  return !MODULES.has(rel) && !/^(export|import)\s/m.test(src);
}

const files = DIRS.flatMap(dir =>
  readdirSync(path.join(repoRoot, dir))
    .filter(f => f.endsWith('.js'))
    .map(f => path.join(dir, f)));

test('every loadable lib file compiles as a function body', () => {
  assert.ok(files.length > 50, `only ${files.length} lib files found; the glob is wrong`);
  let checked = 0;
  for (const rel of files) {
    const src = readFileSync(path.join(repoRoot, rel), 'utf8');
    if (!loadable(src, rel.split(path.sep).join('/'))) continue;
    checked++;
    try {
      new Function(src);
    } catch (e) {
      // Name the trap by name: it is the one that has actually happened, and
      // the message alone ("Unexpected identifier") points nowhere near it.
      assert.fail(`${rel} does not parse: ${e.message}\n` +
        'A backtick inside an HTML template (a comment quoting `an identifier`, say) ' +
        'closes the template literal. gh.load would swallow this and keep the ' +
        "pre-build's older copy of the component running.");
    }
  }
  assert.ok(checked > 50, `only ${checked} files were checked; the loadable filter is too broad`);
});

test('only the real ES modules are skipped; a function-body file quoting export or import indented is still compiled', () => {
  const skipped = files
    .map(rel => rel.split(path.sep).join('/'))
    .filter(rel => !loadable(readFileSync(path.join(repoRoot, rel), 'utf8'), rel))
    .sort();
  assert.deepEqual(skipped, ['lib/build.js', 'lib/entry.js', 'lib/gh-api.js', 'lib/own-version.js', 'lib/start.js']);
});

// The later of two members with one name silently replaces the earlier, so every
// call of the first runs the second.
test('no object in lib names a member twice', () => {
  const twice = [];
  for (const rel of files) {
    const src = readFileSync(path.join(repoRoot, rel), 'utf8');
    const visit = (n) => {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) return n.forEach(visit);
      if (n.type === 'ObjectExpression') {
        const seen = new Set();
        for (const p of n.properties) {
          if (p.type !== 'Property' || p.computed) continue;
          const name = p.key.name ?? p.key.value, keys = p.kind === 'init' ? ['get ' + name, 'set ' + name] : [p.kind + ' ' + name];
          if (keys.some((k) => seen.has(k))) twice.push(rel + ':' + p.loc.start.line + ' ' + name);
          for (const k of keys) seen.add(k);
        }
      }
      for (const k in n) if (k !== 'loc') visit(n[k]);
    };
    visit(parse(src, { ecmaVersion: 'latest', sourceType: loadable(src, rel) ? 'script' : 'module', locations: true, allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true }));
  }
  assert.deepEqual(twice, []);
});

// Names a file reads that no scope around the read declares.
function free(ast) {
  const out = [];
  const FN = /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/;
  const names = (p, add) => {
    if (!p) return;
    if (p.type === 'Identifier') add(p.name);
    else if (p.type === 'ObjectPattern') p.properties.forEach((q) => names(q.value || q.argument, add));
    else if (p.type === 'ArrayPattern') p.elements.forEach((q) => names(q, add));
    else names(p.left || p.argument, add);
  };
  const vars = (n, add) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach((x) => vars(x, add));
    if (n.type === 'VariableDeclaration' && n.kind === 'var') n.declarations.forEach((d) => names(d.id, add));
    if (FN.test(n.type)) return;
    for (const k in n) if (k !== 'loc') vars(n[k], add);
  };
  const block = (list, add) => list.forEach((s) => {
    const d = s.declaration || s;
    if (d.type === 'VariableDeclaration' && d.kind !== 'var') d.declarations.forEach((x) => names(x.id, add));
    else if (/^(Function|Class)Declaration$/.test(d.type) && d.id) add(d.id.name);
    else if (d.type === 'ImportDeclaration') d.specifiers.forEach((x) => add(x.local.name));
  });
  const visit = (n, scope) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach((x) => visit(x, scope));
    const inner = () => { const s = new Set(); return [[s, ...scope], (x) => s.add(x)]; };
    if (n.type === 'Identifier') { if (!scope.some((s) => s.has(n.name))) out.push([n.name, n.loc.start.line]); return; }
    if (n.type === 'UnaryExpression' && n.operator === 'typeof' && n.argument.type === 'Identifier') return;
    if (n.type === 'MemberExpression') { visit(n.object, scope); if (n.computed) visit(n.property, scope); return; }
    if (n.type === 'Property' || n.type === 'PropertyDefinition' || n.type === 'MethodDefinition') { if (n.computed) visit(n.key, scope); visit(n.value, scope); return; }
    if (/^(LabeledStatement)$/.test(n.type)) return visit(n.body, scope);
    if (/^(BreakStatement|ContinueStatement|ImportDeclaration|MetaProperty|ExportSpecifier)$/.test(n.type)) return;
    if (FN.test(n.type)) {
      const [sc, add] = inner(), body = n.body.type === 'BlockStatement' ? n.body.body : null;
      add('arguments');
      if (n.id) add(n.id.name);
      n.params.forEach((p) => names(p, add));
      vars(n.body, add);
      if (body) block(body, add);
      visit(n.params, sc);
      return visit(body || n.body, sc);
    }
    if (/^Class/.test(n.type) && n.type !== 'ClassBody') { const [sc, add] = inner(); if (n.id) add(n.id.name); visit(n.superClass, sc); visit(n.body, sc); return; }
    if (n.type === 'Program' || n.type === 'BlockStatement' || n.type === 'StaticBlock') { const [sc, add] = inner(); if (n.type === 'Program') vars(n.body, add); block(n.body, add); return visit(n.body, sc); }
    if (n.type === 'SwitchStatement') { const [sc, add] = inner(); n.cases.forEach((c) => block(c.consequent, add)); visit(n.discriminant, scope); return visit(n.cases, sc); }
    if (/^For/.test(n.type)) { const [sc, add] = inner(); block([n.init || n.left].filter(Boolean), add); for (const k in n) if (k !== 'loc') visit(n[k], sc); return; }
    if (n.type === 'CatchClause') { const [sc, add] = inner(); names(n.param, add); visit(n.param, sc); return visit(n.body, sc); }
    for (const k in n) if (k !== 'loc') visit(n[k], scope);
  };
  visit(ast, []);
  return out;
}

// What a page has that Node and the files of lib/ do not name: the browser's
// own, and the libraries a page loads.
const PAGE = new Set(`
  addEventListener cancelAnimationFrame caches ClipboardItem createImageBitmap CSS dispatchEvent IDBKeyRange indexedDB
  Highlight IntersectionObserver matchMedia removeEventListener requestAnimationFrame requestIdleCallback ResizeObserver
  speechSynthesis SpeechSynthesisUtterance Worker
  __CPEmbed Alpine ClipboardJS DOMPurify JSZip marked Papa Prism Tabulator
`.trim().split(/\s+/));

// A name left behind when its declaration moves throws only when its line runs,
// which may be one button deep in one mode.
test('every name a lib file reads is declared around it, or is the page\'s', () => {
  const src = new Map(files.map((rel) => [rel, readFileSync(path.join(repoRoot, rel), 'utf8')]));
  const known = new Set([...PAGE, ...Object.getOwnPropertyNames(globalThis), ...Object.getOwnPropertyNames(makeWindow().window)]);
  for (const s of src.values()) for (const m of s.matchAll(/\b(?:window|globalThis|self)\.([A-Za-z_$][\w$]*)\s*(?:\?\?=|\|\|=|=(?!=))/g)) known.add(m[1]);
  const lost = [];
  for (const [rel, s] of src) {
    const ast = parse(s, { ecmaVersion: 'latest', sourceType: loadable(s, rel) ? 'script' : 'module', locations: true, allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true });
    for (const [name, line] of free(ast)) if (!known.has(name)) lost.push(rel + ':' + line + ' ' + name);
  }
  assert.deepEqual(lost, []);
});
