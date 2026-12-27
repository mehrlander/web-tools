// dropped-reads.mjs: every catch in lib/, app/ and pages/ that drops a failed
// read, and the count each file may still hold (docs/dropped-reads.csv).
//
//   node node/build/dropped-reads.mjs [file...]   each one, with its line
//   npm run dropped-reads                         lowers the counts to what is
//                                                 there now and raises none. The
//                                                 commit hook runs it
//
// A READ is a call that asks GitHub: a method of the client (gh.get, gh.req),
// a fetch, a function named read, fetch or scan, or a waited-for call that is
// handed a client or a token, or a wait on a function of the same file that does
// one of these. A library file (gh.load) is not one.
//
// A CATCH is a try's catch, .catch(fn) or .then(ok, fn). It keeps the failure
// when it throws, notes it (window.__note), tests it for a 404, or puts the
// error where it can be seen: in an assignment, a returned value or a call's
// arguments. `void e`, a bare `e` and console.log(e) put it nowhere. An answer
// whose `ok` picks between it and nothing (r.ok ? await r.json() : []) drops a
// refusal the same way.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { repoRoot } from '../repo-root.mjs';
import { parseLib } from './bundle-text.mjs';

export const TABLE = 'docs/dropped-reads.csv';

const CLIENT = /^(gh|g|G|bg|reg|registry|hub|client|token)$|gh$|GH$/;
const READS = /^(req|ls|repos|pulls|branches\w*|branchPulls|branchSessions|graphql|orderedRefs|mergedFiles|joinedText|textAt|prWatermark|recentFiles|flatTree|_blobBytes|rawText|fetch|found)$/;
const WAITED = /^(get|bytes|compare|commits?|history|tags|list|load|one|some)$|^_*(read|fetch|scan)/;
const NOT_GITHUB = /params|storage|headers|idb|icons?$|^(clipboard|chatRender)$/i;
const LOADER = /gh$|ghRef$|^(loader|bundle)$/i;

function walk(node, visit, up = []) {
  if (visit(node, up) === false) return;
  for (const [k, v] of Object.entries(node)) {
    if (k === 'type' || !v || typeof v !== 'object') continue;
    for (const n of Array.isArray(v) ? v : [v]) if (n?.type) walk(n, visit, [...up, node]);
  }
}
const bare = (n) => { while (n && /^(Chain|Await)Expression$/.test(n.type)) n = n.expression || n.argument; return n; };
const nameOf = (n) => { n = bare(n); return !n ? '' : n.name || nameOf(n.type === 'MemberExpression' ? n.property : n.callee); };
const throws = (body) => { let t = false; walk(body, (n) => { t ||= n.type === 'ThrowStatement' || nameOf(n.callee) === 'reject'; }); return t; };
const isClient = (n) => CLIENT.test(nameOf(n)) || n.type === 'ObjectExpression' && n.properties.some((p) => p.key?.name === 'token');

// Whether the call's promise is waited for: awaited, chained on, or itself what
// a .catch or .then hangs from.
const waited = (n, up) => {
  const at = [...up].reverse().find((u) => u.type !== 'ChainExpression');
  return !at || at.type === 'AwaitExpression' || at.type === 'MemberExpression' && /^(then|catch|finally)$/.test(at.property.name);
};
function isRead(n, up) {
  if (n.type !== 'CallExpression') return false;
  const to = bare(n.callee), name = nameOf(to), from = nameOf(to.object);
  if (own.has(name) && (to.type === 'Identifier' || to.object?.type === 'ThisExpression') && waited(n, up)) return true;
  if (NOT_GITHUB.test(from) || name === 'load' && (LOADER.test(from) || n.arguments[0]?.type === 'Literal')) return false;
  return READS.test(name) || name === 'get' && CLIENT.test(from)
    || waited(n, up) && (n.arguments.some(isClient) || WAITED.test(name) && (to.type === 'MemberExpression' || !/^(get|list|load|one|some)$/.test(name)));
}
// Whether a read's failure can leave `node`: one an inner catch keeps cannot.
function reads(node) {
  let hit = false;
  walk(node, (n, up) => {
    const inner = catchOf(n);
    if (hit || nameOf(n.callee) === 'readEach') return false;
    if (inner && !throws(inner.body)) { hit = reads(inner.body); return false; }
    hit = isRead(n, up);
  });
  return hit;
}
const FN = /^(Function|ArrowFunction)Expression$/;
function catchOf(n) {
  if (n.type === 'TryStatement' && n.handler) return { tries: n.block, param: n.handler.param, body: n.handler.body, at: n.handler.start };
  const name = n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && n.callee.property.name;
  const fn = name === 'catch' ? n.arguments[0] : name === 'then' ? n.arguments[1] : null;
  return fn && FN.test(fn.type) ? { tries: n.callee.object, param: fn.params[0], body: fn.body, value: fn.expression, at: n.callee.property.start } : null;
}
// Whether the caught error gets anywhere (A CATCH, above).
function keeps({ param, body, value }) {
  const names = new Set();
  let kept = false;
  const name = (pattern) => walk(pattern, (n) => { if (n.type === 'Identifier') names.add(n.name); });
  if (param) name(param);
  walk(body, (n, up) => {
    if (n.type === 'ThrowStatement' || nameOf(n.callee) === '__note') kept = true;
    if (n.type !== 'Identifier' || !names.has(n.name)) return;
    const path = [...up, n];
    for (let i = up.length - 1; i >= 0 && !kept; i--) {
      const u = up[i], on = path[i + 1];
      if (u.type === 'UnaryExpression' && u.operator === 'void' || u.type === 'SequenceExpression' && u.expressions.at(-1) !== on
        || u.type === 'MemberExpression' && u.property === on && !u.computed || u.type === 'Property' && u.key === on && !u.shorthand) return;
      if (u.type === 'VariableDeclarator') { name(u.id); return; }
      if (u.test === on) { walk(on, (t) => { kept ||= t.value === 404; }); return; }
      if (u.arguments?.includes(on) && nameOf(bare(u.callee).object) === 'console') return;
      kept = u.type === 'ReturnStatement' || u.type === 'AssignmentExpression' && u.right === on
        || u.arguments?.includes(on) && !/^(String|Number|Boolean)$/.test(u.callee.name);
    }
    kept ||= !!value;
  });
  return kept;
}

// The file's own functions that read and let the failure out: a wait on one of them,
// by its name or on `this`, is a read too, as this.json(path) is in a page.
let own = new Set();
function ownReads(tree) {
  own = new Set();
  const names = new Set();
  walk(tree, (n) => {
    const fn = n.type === 'FunctionDeclaration' ? n : FN.test((n.value || n.init)?.type) ? n.value || n.init : null;
    if (fn && reads(fn.body)) names.add(nameOf(n.key || n.id));
  });
  names.delete('');
  return names;
}
// An answer's `ok` that picks between it and nothing: a refusal then reads as empty.
const nothing = (n) => n && (n.type === 'ArrayExpression' && !n.elements.length || n.type === 'ObjectExpression' && !n.properties.length || n.type === 'Literal' && !n.value || nameOf(n) === 'undefined');
const isOk = (n) => bare(n)?.type === 'MemberExpression' && nameOf(n) === 'ok';
const okOrNothing = (n) => n.type === 'ConditionalExpression' && (isOk(n.test) && nothing(n.alternate) || isOk(n.test.argument) && nothing(n.consequent));

const scripts = (src, file) => !file.endsWith('.html') ? [[0, src]]
  : [...src.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)].filter((m) => !/type\s*=\s*["'](?!module|text\/javascript)/.test(m[1]))
    .map((m) => [m.index + m[0].indexOf('>') + 1, m[2]]);

// [{ line, text }] of each dropped read in a file's source.
export function dropped(src, file = 'x.js') {
  const found = [], lines = src.split('\n');
  for (const [base, text] of scripts(src, file)) {
    const tree = parseLib(text);
    own = ownReads(tree);
    walk(tree, (n) => {
      const c = catchOf(n);
      if (!okOrNothing(n) && (!c || !reads(c.tries) || keeps(c))) return;
      const line = src.slice(0, base + (c ? c.at : n.start)).split('\n').length;
      found.push({ line, text: lines[line - 1].trim().slice(0, 160) });
    });
  }
  return found;
}

const files = () => execFileSync('git', ['-C', repoRoot, 'ls-files', '-z', 'lib', 'app', 'pages'], { encoding: 'utf8' }).split('\0')
  .filter((f) => /\.(js|mjs|html)$/.test(f) && !/\/demos\//.test(f) && existsSync(path.join(repoRoot, f)));
// path -> its dropped reads, for each file that has any.
export const all = (of = files()) => new Map(of.map((f) => [f, dropped(readFileSync(path.join(repoRoot, f), 'utf8'), f)]).filter(([, d]) => d.length));
export const allowed = () => new Map(readFileSync(path.join(repoRoot, TABLE), 'utf8').trim().split('\n').slice(1).map((l) => l.split(',')).map(([f, n]) => [f, +n]));

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  if (args[0] === '--lower') {
    // With no table, every count is written as it is: for a change to what the
    // scan finds.
    const at = path.join(repoRoot, TABLE), was = existsSync(at) && readFileSync(at, 'utf8') ? allowed() : null;
    const rows = [...all()].map(([f, d]) => [f, was ? Math.min(d.length, was.get(f) ?? 0) : d.length]).filter(([, n]) => n);
    writeFileSync(path.join(repoRoot, TABLE), 'path,dropped\n' + rows.map((r) => r.join(',') + '\n').join(''));
  } else {
    const found = all(args.length ? args : undefined);
    for (const [f, d] of found) for (const { line, text } of d) console.log(`${f}:${line}  ${text}`);
    console.log([...found.values()].reduce((n, d) => n + d.length, 0) + ' dropped reads in ' + found.size + ' files');
  }
}
