// lift(source, ...names): the text of the functions and constants with those
// names, for running a part of a page that exports nothing. `source` is a script
// or a whole HTML page, whose inline scripts are searched in order.
//
//   const splitAddr = new Function(lift(PAGE, 'splitAddr') + 'return splitAddr;')();
//
// A name is a function declaration, a variable, or a property such as
// window.__refFor (`lift(src, 'window.__refFor')`), at any depth; the first one
// in the source is taken. A variable comes with its keyword, a property as an
// assignment. A name that is not there throws, so a renamed function fails the
// test instead of emptying it. The app shell is run whole by makeShell() in
// shell.mjs.
import * as acorn from 'acorn';
import { createRequire } from 'node:module';

// The page's own scripts, as a browser finds them: not one with a src, one held
// as data under another type, or one named in a comment.
const { parse } = createRequire(createRequire(import.meta.url).resolve('jsdom'))('parse5');
function inline(html) {
  const out = [], walk = (n) => {
    const attr = Object.fromEntries((n.attrs || []).map((a) => [a.name, a.value]));
    if (n.tagName === 'script' && !attr.src && /^(module|text\/javascript)?$/.test(attr.type || '')) out.push(n.childNodes.map((c) => c.value).join(''));
    for (const c of n.childNodes || []) walk(c);
  };
  walk(parse(html));
  return out;
}

const parsed = new Map();
function definitions(source) {
  if (parsed.has(source)) return parsed.get(source);
  const scripts = /^\s*</.test(source) ? inline(source) : [source];
  const found = new Map();
  for (const code of scripts) {
    const add = (name, n, before = '') => { if (!found.has(name)) found.set(name, before + code.slice(n.start, n.end) + (before && ';')); };
    const walk = (n, up) => {
      if (n.type === 'FunctionDeclaration' && n.id) add(n.id.name, n);
      if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier') add(n.id.name, n, up.kind + ' ');
      if (n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression') add(code.slice(n.left.start, n.left.end), n);
      for (const v of Object.values(n)) for (const c of Array.isArray(v) ? v : [v]) if (c && typeof c.type === 'string') walk(c, n);
    };
    const opts = { ecmaVersion: 'latest', allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true };
    let tree;
    try { tree = acorn.parse(code, { ...opts, sourceType: 'script' }); } catch { tree = acorn.parse(code, { ...opts, sourceType: 'module' }); }
    walk(tree);
  }
  parsed.set(source, found);
  return found;
}

export function lift(source, ...names) {
  const found = definitions(source);
  return names.map((name) => {
    if (!found.has(name)) throw new Error(`lift: the source defines no ${name}`);
    return found.get(name) + '\n';
  }).join('');
}
