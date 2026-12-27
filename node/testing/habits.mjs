#!/usr/bin/env node
// What a test file writes for itself although the tests share it, counted per
// file. node/test/test-habits.test.mjs holds each file to its recorded count.
//
//   npm run test:habits                    lower the record to today's counts
//   npm run test:habits -- <test file> …   where each one is in these files
//
// THE RECORD, node/test/test-habits.txt, may only fall. A file that is not in it
// starts at zero. A count under the record passes, so a branch that removes one
// in passing need not touch the record; whoever converts files runs the command
// and commits what it lowered. It never raises a count. A file keeps its line at
// zero, which also keeps two branches that lower neighbouring files from
// conflicting.
//
// A PLACE THAT NEEDS ITS OWN WAY says so on its line or the line before:
//
//   // own way: the case is about a client that must never be called
//
// EXCUSED is for a file whose subject is the thing itself.
//
// The rules read the code's shape, so they miss some and call a few others
// wrongly. The count is for direction; the comment is for the wrong ones.
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as acorn from 'acorn';
import { repoRoot } from '../repo-root.mjs';

const DIR = path.join(repoRoot, 'node/test'), RECORD = path.join(DIR, 'test-habits.txt');
const isFunction = (n) => /Function/.test(n?.type || '');
const isCall = (n, callee) => n.type === 'CallExpression' && callee.test(n.callee.text);
// The name a function or class is given, by declaration or by assignment.
const named = (n) => n.type === 'VariableDeclarator' ? n.id.text : n.type === 'AssignmentExpression' ? n.left.text : n.id?.text || '';
const valueOf = (n) => n.type === 'VariableDeclarator' ? n.init : n.type === 'AssignmentExpression' ? n.right : /Declaration$/.test(n.type) ? n : null;

// Utility classes that only place or colour. `hidden` is left out: it is state.
const STYLE = /(^|[\s"'`/\\(|^:])!?-?((max-)?(sm|md|lg)|hover|after|before):|(^|[\s"'`/\\(|^:])!?-?(p[xytblr]?|m[xytblr]?|w|h|size|gap|grid-cols|basis|top|left|right|bottom|inset|(min|max)-[wh]|opacity|rounded|ring|shrink|grow|flex|border|text|bg|font|line-clamp|z|scale|sticky|truncate|absolute|relative)(-[\w./[\]()%-]+)?(?=$|[\s"'`/\\)|:$])/;

export const HABITS = {
  github: { says: 'its own fake GitHub', instead: 'fakeGH({ files, answers }) in fake-gh.mjs',
    is: (n) => /GH$|^(fake|stub|make|mock)_?GH/i.test(named(n)) && !/fakeGH\(/.test(n.text)
      && (/^Class/.test(valueOf(n)?.type || '') || (/Object|Function/.test(valueOf(n)?.type || '') && /\b(get|req)\b/.test(n.text)))
      || (n.type === 'ClassExpression' && isCall(n.up, /withBase64$/)) },
  alpine: { says: 'Alpine started or a component mounted by hand', instead: 'startAlpine(window, files) and await mount(window, what) in bootstrap.mjs',
    is: (n) => isCall(n, /^Alpine\.start$|\.initTree$/) },
  load: { says: 'a file of lib/ run by hand', instead: 'runLib(window, ...files) or loadKit(name) in bootstrap.mjs',
    is: (n, c) => n.type === 'NewExpression' && /^(\w+\.)*Function$/.test(n.callee.text) && n.arguments.length > 0 && !/\blift\(/.test(n.text)
      && (c.readsProduct(n.arguments.at(-1)) || /readFileSync|\b(read|kit|src)\(/.test(n.arguments.at(-1).text)) },
  wait: { says: 'a wait of a fixed length, or its own way of waiting', instead: 'until(read, what) in bootstrap.mjs for something to appear, fakeClock(t, window) for a timer or to show that nothing happens',
    is: (n) => (isCall(n, /(^|\.)setTimeout$/) && n.arguments[1] && n.arguments[1].text !== '0' && !/reject|race/.test(n.text) && within(n, (p) => p.type === 'NewExpression' && p.callee.text === 'Promise'))
      || (isCall(n, /^(tick|flush)$/) && Number(n.arguments[0]?.text) >= 3)
      || (isFunction(valueOf(n)) && /^(until|settled?|settles|poll|tick|waitFor|flush|sleep|pause)$/.test(named(n))
        && /Promise|await|tick|setImmediate/.test(n.text)) },
  layout: { says: 'its own layout or speech stub', instead: 'fakeLayout(window, { width }) or fakeSpeech(window) in bootstrap.mjs',
    is: (n) => (n.type === 'AssignmentExpression' && /prototype\.(scrollTo|getClientRects|animate|scrollIntoView|getBoundingClientRect)$/.test(n.left.text))
      || (n.type === 'ClassDeclaration' && /SR$|Recogn/.test(named(n))) },
  lift: { says: 'its own cutter of functions out of a source', instead: "lift(source, 'name') in lift.mjs",
    is: (n) => isFunction(valueOf(n)) && n.text.length < 1800 && /depth/.test(n.text) && /'\{'/.test(n.text) },
  repo: { says: 'its own throwaway git repository', instead: 'scratchRepo({ files, origin }) in scratch-git.mjs',
    is: (n) => n.type === 'Literal' && n.value === 'init' && (n.up.type === 'ArrayExpression' || /git|sh/i.test(n.up.callee?.text || '')) },
  temp: { says: 'its own temporary folder', instead: "scratch('name-') in scratch-git.mjs, which removes it",
    is: (n) => isCall(n, /(^|\.)mkdtemp(Sync)?$/) },
  python: { says: 'its own way to load a Python script', instead: "py(script, 'm.fn(args)') or py(script, [['fn', …]]) in python.mjs",
    is: (n) => /^(Literal|TemplateElement)$/.test(n.type) && /spec_from_file_location/.test(n.text) },
  source: { says: 'a check on the wording of product code', instead: 'running the code: makeShell, mount or runLib, and an assertion on what it does',
    is: (n, c) => c.isAssert(n) && n.arguments[0] && (/\.(match|doesNotMatch)$/.test(n.callee.text)
      || /\.(includes|test|match|indexOf|search)\(/.test(n.arguments[0].text)) && c.readsProduct(n.arguments[0]) },
  style: { says: 'a check on a styling class', instead: 'an assertion on the state the class stands for: what is shown, chosen or disabled',
    is: (n, c) => c.isAssert(n) && /className|classList|getAttribute\(\s*['"]class['"]/.test(n.text)
      && STYLE.test(n.arguments.map((a) => a.text).join(' ').replace(/className|classList|querySelector\w*\([^)]*\)/g, '')) },
};

const EXCUSED = {
  'shared-setup.test.mjs': 'tests the shared setup',
  'jsdom-window-close.test.mjs': 'tests what bootstrap.mjs does to a page timer',
  'test-habits.test.mjs': 'holds examples of every habit',
};

const within = (n, is) => { for (let p = n.up; p; p = p.up) if (is(p)) return true; return false; };

// Where a file does each: [{ habit, line }].
export function habitsIn(src) {
  const nodes = [], own = [];
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true, locations: true,
    onComment: (_, text, start, end, from, to) => { if (/^\s*own way: \S/.test(text)) own.push(from.line, to.line + 1); } });
  (function walk(n, up) {
    n.text = src.slice(n.start, n.end); n.up = up; nodes.push(n);
    for (const k in n) {
      const v = n[k];
      if (k === 'up' || k === 'loc' || !v || typeof v !== 'object') continue;
      if (Array.isArray(v)) { for (const x of v) if (x) walk(x, n); } else if (v.type) walk(v, n);
    }
  })(ast, null);

  // Names that hold the text of a product file, and functions that read one.
  const PRODUCT = /\b(lib|app|pages|userscripts|skills|python|node\/build)\/[^\n'"`]*\.(js|html|mjs|py|sh)\b|\w\.(js|html)['"`]/;
  const readers = new Set(['readFileSync', 'mapSource', 'fabSource', 'kitSource', 'shellScript']);
  const held = new Set(/import \{[^}]*\bpage\b[^}]*\} from '\.\/shell\.mjs'/.test(src) ? ['page'] : []), said = {};
  const words = (s) => s.match(/[A-Za-z_$][\w$]*/g) || [];
  for (const n of nodes) {
    if (isFunction(valueOf(n)) && n.text.length < 260 && /readFileSync\(/.test(n.text) && !/JSON\.parse|Function\(/.test(n.text)) readers.add(named(n));
    if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && n.init && n.init.text.length < 1500 && !/readFileSync|=>|function/.test(n.init.text)) said[n.id.name] = n.init.text;
  }
  const reads = (e) => {
    const calls = words(e.text).filter((w) => readers.has(w));
    if (!calls.length || /JSON\.parse|Function\(|parseCsv/.test(e.text)) return false;
    return calls.some((w) => /Source$|shellScript/.test(w)) || PRODUCT.test(e.text + ' ' + words(e.text).map((w) => Object.hasOwn(said, w) ? said[w] : '').join(' '));
  };
  const context = {
    isAssert: (n) => isCall(n, /^(t\.)?assert(\.\w+)?$/),
    readsProduct: (e) => reads(e) || words(e.text.replace(/\.[\w$]+/g, '')).some((w) => held.has(w)),
  };
  for (let i = 0; i < 2; i++) for (const n of nodes) {
    if (n.type !== 'VariableDeclarator' || n.id.type !== 'Identifier' || !n.init || isFunction(n.init) || /^(New|Object|Array)/.test(n.init.type) || /fakeGH\(/.test(n.init.text)) continue;
    if (reads(n.init) || (/^[\w$]+(\.(slice|match|split|replace|replaceAll)\(|\[)/.test(n.init.text) && held.has(words(n.init.text)[0]))) held.add(n.id.name);
  }

  const out = [];
  for (const n of nodes) {
    if (own.includes(n.loc.start.line)) continue;
    for (const [habit, { is }] of Object.entries(HABITS)) if (is(n, context)) out.push({ habit, line: n.loc.start.line });
  }
  return out;
}

export const testFiles = () => readdirSync(DIR).filter((f) => f.endsWith('.test.mjs')).sort();
export function countFile(name) {
  const counts = {};
  if (!EXCUSED[name]) for (const { habit } of habitsIn(readFileSync(path.join(DIR, name), 'utf8'))) counts[habit] = (counts[habit] || 0) + 1;
  return counts;
}

// The record as { file: { habit: count } }: a line for the file, and under it a
// line of counts if it has any.
export function parseRecord(text) {
  const out = {};
  let at;
  for (const line of text.split('\n')) {
    if (/^\S/.test(line)) { if (!line.startsWith('#')) at = out[line.trim()] = {}; }
    else for (const m of line.matchAll(/(\w+) (\d+)/g)) at[m[1]] = +m[2];
  }
  return out;
}
export const readRecord = () => existsSync(RECORD) ? parseRecord(readFileSync(RECORD, 'utf8')) : null;
export const formatRecord = (record) => '# What each test file still does its own way; may only fall. See node/testing/habits.mjs.\n'
  + Object.keys(record).sort().map((f) => f + '\n' + (Object.keys(record[f]).length ? '  ' + Object.entries(record[f]).sort().map(([h, n]) => `${h} ${n}`).join(', ') + '\n' : '')).join('');
// The lower of the record and today's counts, for the files that still exist.
export function lowered(record, now) {
  const out = {};
  for (const [f, was] of Object.entries(record)) if (now[f])
    out[f] = Object.fromEntries(Object.entries(was).map(([h, n]) => [h, Math.min(n, now[f][h] || 0)]).filter(([, n]) => n));
  return out;
}

// What each file does more of than the record allows, as the message to print.
export function overRecord(record, now) {
  const over = [];
  for (const [f, counts] of Object.entries(now)) for (const [h, n] of Object.entries(counts)) {
    const was = record[f]?.[h] || 0;
    if (n > was) over.push(`${f}: ${HABITS[h].says}, ${n} where ${was} ${was === 1 ? 'is' : 'are'} recorded.\n    Use ${HABITS[h].instead}.`);
  }
  return over;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = process.argv.slice(2).map((f) => path.basename(f));
  for (const f of files) for (const { habit, line } of habitsIn(readFileSync(path.join(DIR, f), 'utf8')))
    console.log(`node/test/${f}:${line}  ${habit}: ${HABITS[habit].says}`);
  if (!files.length) {
    const now = Object.fromEntries(testFiles().map((f) => [f, countFile(f)])), was = readRecord();
    const next = was ? lowered(was, now) : Object.fromEntries(Object.entries(now).filter(([, c]) => Object.keys(c).length));
    writeFileSync(RECORD, formatRecord(next));
    const sum = (r) => Object.values(r || {}).flatMap((c) => Object.values(c)).reduce((a, b) => a + b, 0);
    console.log(`${was ? sum(was) : 'no record'} -> ${sum(next)}`);
  }
}
