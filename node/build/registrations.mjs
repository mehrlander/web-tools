// registrations.mjs: which lib files do nothing at load but register, so a
// bundle can leave each one unrun until something it registers is asked for
// (lib/build.js, `defer`).
//
// `registers(src)` reads a file as the loader runs it and answers
//   { globals: ['TokenUsage'], data: ['tokenUsage'], part: false }   it sets
//        these names on window, registers these Alpine components, and does
//        nothing else; or
//   { why: 'reads location at load', line }   the first thing that is more.
//
// The code that counts is the code that runs at load: the top level, the body
// of a function called there, the alpine:init handler, and the callbacks given
// to an array method. A function that is only defined runs later and is not
// read. What may run at load is small on purpose, and anything unrecognised is
// a `why`, so a file this cannot follow stays as it was, run at boot:
//   - constants built from literals, functions, local names, the bundle's other
//     globals, and the pure calls in PURE_* below;
//   - `window.Name = …`, once, at the top level or in the alpine:init handler;
//   - `Alpine.data('name', …)`, in the handler, or at once where Alpine is up;
//   - the marker a Map or floor panel part leaves for its host
//     ((window.__mapParts = window.__mapParts || {}).tests = true). The host
//     reads it and loads the part itself on first show, so a bundle need not
//     load a `part` at boot at all;
//   - `if (window.Name) return;` for a name the file goes on to set.
// A read of the page (location, storage, the document, the clock) is a `why`:
// it would answer differently later.
//
// node/test/bundle-defer.test.mjs runs each file it passes with the page taken
// away, and compares what appeared with what this said.
import { parseLib } from './bundle-text.mjs';

const PAGE = new Set(['document', 'location', 'localStorage', 'sessionStorage', 'navigator', 'history', 'screen', 'performance',
  'matchMedia', 'setTimeout', 'setInterval', 'requestAnimationFrame', 'requestIdleCallback', 'queueMicrotask', 'fetch', 'indexedDB',
  'innerWidth', 'innerHeight', 'self', 'top', 'parent', 'globalThis', 'gh', 'addEventListener', 'dispatchEvent', 'console', 'Date', 'crypto', 'eval']);
const PURE_NEW = new Set(['Set', 'Map', 'WeakMap', 'WeakSet', 'RegExp']);
const PURE_CALL = new Set(['Symbol', 'String', 'Number', 'Boolean', 'RegExp', 'encodeURIComponent', 'parseInt', 'parseFloat']);
const PURE_ON = new Set(['Object', 'Array', 'Math', 'JSON', 'String', 'Number', 'Symbol']);
const PURE_METHOD = new Set(['map', 'filter', 'flatMap', 'flat', 'join', 'split', 'concat', 'slice', 'find', 'findIndex', 'some', 'every',
  'reduce', 'forEach', 'includes', 'indexOf', 'keys', 'values', 'entries', 'replace', 'replaceAll', 'trim', 'trimStart',
  'trimEnd', 'toLowerCase', 'toUpperCase', 'repeat', 'padStart', 'padEnd', 'match', 'matchAll', 'test', 'startsWith', 'endsWith', 'charAt',
  'charCodeAt', 'codePointAt', 'at', 'get', 'has', 'toString', 'toFixed', 'bind', 'exec', 'localeCompare']);
// These change what they are called on, so it has to be the file's own.
const PURE_BUILD = new Set(['add', 'set', 'push', 'sort', 'reverse', 'unshift']);

const isFn = (n) => !!n && /^(Arrow)?Function(Expression|Declaration)$/.test(n.type);
const isWindow = (n) => n?.type === 'Identifier' && n.name === 'window';
const named = (n) => n && (n.computed ? n.property.value : n.property?.name);
const bare = (n) => (n?.type === 'ChainExpression' ? n.expression : n);

export function registers(src) {
  let ast;
  try { ast = parseLib(src); } catch (e) { return { why: 'does not parse', line: 0 }; }
  const globals = new Set(), data = new Set(), fns = new Map(), done = new Set(), guards = [];
  let part = false;
  const no = (node, why) => { throw { why, line: src.slice(0, node.start).split('\n').length }; };
  const text = (n) => src.slice(n.start, n.end).replace(/\s+/g, ' ');

  // Every local function by name, wherever it is declared: a call by name reads
  // the body it would run. Two of one name are both read.
  (function collect(n) {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(collect);
    const put = (name, f) => fns.set(name, [...(fns.get(name) || []), f]);
    if (n.type === 'FunctionDeclaration') put(n.id.name, n);
    if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && isFn(n.init)) put(n.id.name, n.init);
    for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end') collect(n[k]);
  })(ast);

  // An expression that runs now. Function bodies are skipped unless called.
  function now(n) {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(now);
    if (isFn(n)) return;
    switch (n.type) {
      case 'Identifier': if (PAGE.has(n.name)) no(n, `reads ${n.name} at load`); if (n.name === 'window') no(n, 'hands window on at load'); return;
      case 'MemberExpression':
        if (isWindow(n.object)) { const p = named(n); if (typeof p !== 'string' || PAGE.has(p) || !/^[A-Z]/.test(p)) no(n, `reads window.${p ?? '…'} at load`); return; }
        now(n.object); if (n.computed) now(n.property); return;
      case 'Property': if (n.computed) now(n.key); return now(n.value);
      case 'ClassExpression': case 'ClassDeclaration': return klass(n);
      case 'CallExpression': return call(n);
      case 'NewExpression': if (n.callee.type !== 'Identifier' || !PURE_NEW.has(n.callee.name)) no(n, `makes a ${text(n.callee)} at load`); return now(n.arguments);
      case 'TaggedTemplateExpression': if (text(n.tag) !== 'String.raw') no(n, `calls ${text(n.tag)} at load`); return now(n.quasi.expressions);
      case 'AssignmentExpression': case 'UpdateExpression': return assign(n);
      case 'AwaitExpression': case 'YieldExpression': case 'ImportExpression': return no(n, 'waits at load');
    }
    for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end') now(n[k]);
  }
  function klass(n) {
    now(n.superClass);
    for (const m of n.body.body) {
      if (m.type === 'StaticBlock') no(m, 'runs a static block');
      if (m.computed) now(m.key);
      if (m.type === 'PropertyDefinition' && m.static) now(m.value);
    }
  }
  // The body of a function that runs now.
  function body(f) {
    if (done.has(f)) return;
    done.add(f);
    if (f.async || f.generator) no(f, 'runs an async function at load');
    now(f.params);
    if (f.body.type === 'BlockStatement') f.body.body.forEach(inner); else now(f.body);
  }
  // A statement inside a called function: it may compute, and may not register.
  function inner(s) {
    if (s.type === 'FunctionDeclaration') return;
    if (s.type === 'ExpressionStatement') return now(s.expression);
    if (s.type === 'VariableDeclaration') return s.declarations.forEach(d => { now(d.id.type === 'Identifier' ? null : d.id); now(d.init); });
    for (const k in s) {
      const v = s[k];
      for (const x of Array.isArray(v) ? v : [v]) {
        if (!x || typeof x !== 'object' || !x.type) continue;
        if (/Statement$|Declaration$|^SwitchCase$|^CatchClause$/.test(x.type)) inner(x); else now(x);
      }
    }
  }
  function call(n) {
    const c = bare(n.callee);
    if (isFn(c)) { now(n.arguments); return body(c); }
    // A callback given to a call here is taken to run here.
    const args = () => n.arguments.forEach(a => {
      if (isFn(a)) return body(a);
      if (a.type === 'Identifier' && fns.has(a.name)) return fns.get(a.name).forEach(body);
      now(a);
    });
    if (c.type === 'Identifier') {
      if (fns.has(c.name)) { args(); return fns.get(c.name).forEach(body); }
      if (PURE_CALL.has(c.name)) return args();
      no(n, `calls ${c.name} at load`);
    }
    if (c.type === 'MemberExpression') {
      const root = c.object.type === 'Identifier' ? c.object.name : '', m = named(c);
      if (PURE_ON.has(root)) return args();
      if (PURE_METHOD.has(m) || PURE_BUILD.has(m) && ours(c.object)) { now(c.object); return args(); }
    }
    no(n, `calls ${text(n.callee).slice(0, 40)} at load`);
  }
  // Changing something of its own is building; changing anything else is not.
  const own = new Set();
  (function locals(n) {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(locals);
    if (n.type === 'VariableDeclarator') (function ids(p) {
      if (!p) return; if (p.type === 'Identifier') own.add(p.name);
      (p.properties || p.elements || []).forEach(q => ids(q?.value || q?.argument || q)); if (p.left) ids(p.left);
    })(n.id);
    if (/^(Function|Class)Declaration$/.test(n.type)) own.add(n.id.name);
    if (isFn(n)) n.params.forEach(p => { if (p.type === 'Identifier') own.add(p.name); });
    for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end') locals(n[k]);
  })(ast);
  // A name declared here, a member of one, or something just made.
  function ours(n) {
    n = bare(n);
    while (n.type === 'MemberExpression' || n.type === 'CallExpression' && n.callee.type === 'MemberExpression') n = bare(n.type === 'CallExpression' ? n.callee.object : n.object);
    return n.type === 'Identifier' ? own.has(n.name) : /^(Array|New|Object)Expression$/.test(n.type);
  }
  function assign(n) {
    for (let t = n.left || n.argument; t.type === 'MemberExpression'; t = t.object) if (t.computed) now(t.property);
    if (!/^(Identifier|MemberExpression)$/.test((n.left || n.argument).type) || !ours(n.left || n.argument)) no(n, `changes ${text(n.left || n.argument).slice(0, 40)} at load`);
    now(n.right);
  }

  const MARK = /^\((window\.__\w+) = \1 \|\| \{\}\)\.\w+$/;
  const onInit = (e) => e.type === 'CallExpression' && text(e.callee) === 'document.addEventListener' && e.arguments[0]?.value === 'alpine:init' && e.arguments.length === 2;
  const handler = (h) => isFn(h) ? h : h.type === 'Identifier' && fns.get(h.name)?.length === 1 ? fns.get(h.name)[0] : no(h, 'an alpine:init handler that is no local function');
  function init(h) {
    const f = handler(h);
    if (f.params.length) no(f, 'its alpine:init handler takes the event');
    if (f.body.type === 'BlockStatement') f.body.body.forEach(s => top(s, true)); else top({ type: 'ExpressionStatement', expression: f.body, start: f.start }, true);
  }
  // if (window.Alpine…) register(); else document.addEventListener('alpine:init', register);
  function guard(s) {
    const one = (b) => { while (b?.type === 'BlockStatement' && b.body.length === 1) b = b.body[0]; return b?.type === 'ExpressionStatement' ? b.expression : null; };
    const a = one(s.consequent), b = one(s.alternate);
    if (!/^window\.Alpine( && window\.Alpine\.\w+|\??\.\w+)?$/.test(text(s.test))) return false;
    if (a?.type !== 'CallExpression' || a.arguments.length || a.callee.type !== 'Identifier' || !b || !onInit(b)) return false;
    if (b.arguments[1].type !== 'Identifier' || b.arguments[1].name !== a.callee.name) return false;
    init(b.arguments[1]);
    return true;
  }
  function top(s, inInit) {
    if (s.type === 'FunctionDeclaration' || s.type === 'EmptyStatement') return;
    if (s.type === 'ClassDeclaration') return klass(s);
    if (s.type === 'VariableDeclaration') return inner(s);
    if (s.type === 'BlockStatement') return s.body.forEach(x => top(x, inInit));
    if (s.type === 'IfStatement' && !s.alternate) {
      const seen = /^window\.(\w+)( && window\.\1\.\w+)?$/.exec(text(s.test));
      const back = s.consequent.type === 'BlockStatement' && s.consequent.body.length === 1 ? s.consequent.body[0] : s.consequent;
      if (seen && back.type === 'ReturnStatement' && !back.argument) { guards.push([seen[1], s]); return; }
      if (text(s.test) === "typeof window !== 'undefined'") return top(s.consequent, inInit);
    }
    if (s.type === 'IfStatement' && guard(s)) return;
    if (s.type !== 'ExpressionStatement') no(s, `a ${s.type.replace('Statement', '').toLowerCase()} statement at load`);
    let e = bare(s.expression);
    if (e.type === 'Literal') return;
    if (e.type === 'CallExpression') {
      const c = bare(e.callee);
      if (isFn(c) && !inInit) { if (c.async || c.params.length !== e.arguments.length) no(e, 'an async or argument-taking wrapper'); now(e.arguments); return c.body.type === 'BlockStatement' ? c.body.body.forEach(x => top(x, false)) : no(e, 'an expression wrapper'); }
      if (!inInit && onInit(e)) return init(e.arguments[1]);
      if (/^(window\.)?Alpine\.data$/.test(text(c)) && typeof e.arguments[0]?.value === 'string' && e.arguments.length === 2) {
        data.add(e.arguments[0].value);
        return now(e.arguments[1]);
      }
    }
    if (e.type === 'AssignmentExpression' && e.operator === '=') {
      if (e.left.type === 'MemberExpression' && isWindow(e.left.object) && !e.left.computed) {
        const g = named(e.left);
        if (globals.has(g)) no(e, `sets window.${g} twice`);
        globals.add(g);
        return now(e.right);
      }
      if (MARK.test(text(e.left)) && e.right.value === true) { part = true; return; }
    }
    now(e);
  }
  try {
    ast.body.forEach(s => top(s, false));
    for (const [g, s] of guards) if (!globals.has(g)) no(s, `returns where window.${g} is set`);
  } catch (e) { if (e?.why) return e; throw e; }
  if (!globals.size && !data.size) return { why: 'registers nothing', line: 0 };
  return { globals: [...globals].sort(), data: [...data].sort(), part };
}

// gh-boot.js's BOOT manifest: the files every page loads first, in order.
const declared = (ghBoot, re, name) => {
  const m = ghBoot.match(re);
  if (!m) throw new Error(`registrations: no ${name} manifest in gh-boot.js`);
  return m[1];
};
export const manifest = (ghBoot) =>
  [...declared(ghBoot, /const BOOT = \[([\s\S]*?)\n\];/, 'BOOT').matchAll(/\{\s*path: '([^']+)'/g)].map(m => m[1]);
// FAB_BOOT's files, which gh-boot.js loads beside those. No bundle starts them
// from here, so they stay out of what manifest() returns.
export const fabManifest = (ghBoot) =>
  [...declared(ghBoot, /const FAB_BOOT = \{([\s\S]*?)\n\};/, 'FAB_BOOT').matchAll(/:\s*'([^']+\.js)'/g)].map(m => m[1]);

// The kits a component reads as it starts, so a bundle loads them ahead of the
// components, in this order: kits/stage-link.js delegates the fragment-first
// param read to url-params.js and the owner/repo[@ref]:path grammar to
// repo-address.js, and a page's own gh.load chain runs after the bundle.
export const AHEAD = ['kits/url-params.js', 'kits/repo-address.js', 'kits/csv.js', 'kits/programs.js', 'kits/stage-link.js',
  'kits/stage-intake.js', 'kits/map-ui.js', 'kits/map-deck.js', 'kits/map-patterns.js'];

// emit()'s `defer` for the files a page loads at start, given each one's
// registers() answer.
export const heldBack = (started, reads) => Object.fromEntries(started.filter(p => reads.get(p)?.globals).map(p => ['lib/' + p, [reads.get(p).globals, reads.get(p).data]]));
