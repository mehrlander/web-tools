#!/usr/bin/env node
// The copies pages/toss-render.html keeps of library code, written from their
// single sources.
//
// The renderer's critical render path loads no lib on purpose (its head
// comment), so it carries its own copy of four things the library owns. Until
// 2026-12 those copies were kept by hand, and three tests held them to their
// sources after the fact. This generator writes them instead, between marker
// comments in the page:
//
//   // <toss-inline:NAME from SOURCE>
//   …generated lines…
//   // </toss-inline:NAME>
//
// The regions and their sources:
//
//   refs     lib/gh-api.js             parseRefs (the refs= grammar) and
//                                      refForIn (the selection resolver)
//   address  lib/kits/repo-address.js  ADDR_RE, parse, PIN_RE, splitPin
//   prefix   lib/kits/assistant-mark.js  PREFIX_RE (assistant branch prefixes)
//   routes   docs/routes-routes.csv    TOSS_ROUTES
//
// Each region is lifted verbatim where the source's shape allows. Two are
// rewritten by a fixed rule, and the rule refuses a source whose shape it does
// not recognise rather than guessing: gh-api.js's __refFor reads window.__refs
// and window.__refsImplied, which refForIn takes as arguments, and gh-api.js's
// refs= loop writes into a local `E`, which parseRefs takes as `into`.
//
// --check compares bytes and writes nothing, which is what
// derived-artifacts.test.mjs runs. A commit rule (docs/commit-rules.csv,
// toss-inline) runs it when a source or the page changes.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from './registries-load.mjs';

const TARGET = 'pages/toss-render.html';
const read = (p) => readFileSync(path.join(repoRoot, p), 'utf8');
const fail = (msg) => { throw new Error('toss-inline: ' + msg); };

// The text from `sig` through its matching close brace. Strings and regex
// literals are not skipped; every block lifted here has balanced braces in
// them, and a source that stops doing so fails the region's own test.
function liftBlock(src, sig, from) {
  const start = src.indexOf(sig);
  if (start < 0) fail(`${from}: "${sig}" not found`);
  let depth = 0;
  for (let j = src.indexOf('{', start + sig.length - 1); j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}' && --depth === 0) return src.slice(start, j + 1);
  }
  fail(`${from}: unbalanced braces after "${sig}"`);
}
// The one line that starts with `head`, trimmed of its indent.
function liftLine(src, head, from) {
  const lines = src.split('\n').map(l => l.trim()).filter(l => l.startsWith(head));
  if (lines.length !== 1) fail(`${from}: expected one line starting "${head}", found ${lines.length}`);
  return lines[0];
}
function refsRegion() {
  const from = 'lib/gh-api.js', src = read(from);
  const match = liftLine(src, "const m = String(v).match(", from);
  const store = liftLine(src, 'if (m) E[', from).replace(/^if \(m\) E\[/, 'if (m) into[');
  const fn = liftBlock(src, 'window.__refFor = function (repo, path, pathOnly) {', from);
  const lines = fn.split('\n');
  const FIRST = 'var E = window.__refs || {}, I = window.__refsImplied || {}, own = Object.prototype.hasOwnProperty;';
  if (lines[1].trim() !== FIRST) fail(`${from}: __refFor's first statement is not "${FIRST}"`);
  const body = lines.slice(2, -1);   // already at the page's indent
  return [
    '  const parseRefs = (values, into) => {',
    '    for (const v of values) {',
    '      ' + match,
    '      ' + store,
    '    }',
    '    return into;',
    '  };',
    '  function refForIn(E, I, repo, path, pathOnly) {',
    '    var own = Object.prototype.hasOwnProperty;',
    ...body,
    '  }',
  ];
}

// A block lifted from an IIFE indented two spaces, which is the page's indent
// too, so it goes in as written.
function addressRegion() {
  const from = 'lib/kits/repo-address.js', src = read(from);
  return [
    '  ' + liftLine(src, 'const ADDR_RE = ', from),
    '  ' + liftBlock(src, 'function parse(spec) {', from),
    '  ' + liftLine(src, 'const PIN_RE = ', from),
    '  ' + liftBlock(src, 'function splitPin(ref) {', from),
  ].join('\n').split('\n');
}

function prefixRegion() {
  const from = 'lib/kits/assistant-mark.js';
  return ['  ' + liftLine(read(from), 'const PREFIX_RE = ', from)];
}

// One line per route, the shape routes-manifest.test.mjs reads back.
function routesRegion() {
  const rows = parseCsv(read('docs/routes-routes.csv'));
  if (!rows.length) fail('docs/routes-routes.csv has no routes');
  const q = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
  return [
    '  const TOSS_ROUTES = {',
    ...rows.map(r => {
      for (const c of ['key', 'repo', 'ref', 'path']) if (!r[c]) fail(`docs/routes-routes.csv: a route has no ${c}`);
      return '    ' + (q(r.key) + ':').padEnd(15) + ` { repo: ${q(r.repo)}, ref: ${q(r.ref)}, path: ${q(r.path)} },`;
    }),
    '  };',
  ];
}

export const REGIONS = {
  refs: { source: 'lib/gh-api.js', lines: refsRegion },
  address: { source: 'lib/kits/repo-address.js', lines: addressRegion },
  prefix: { source: 'lib/kits/assistant-mark.js', lines: prefixRegion },
  routes: { source: 'docs/routes-routes.csv', lines: routesRegion },
};

// The page with every region rewritten. A region whose markers are missing,
// repeated or out of order fails, so a hand edit cannot drop one silently.
export function render(page) {
  let out = page;
  for (const [name, { source, lines }] of Object.entries(REGIONS)) {
    const open = `  // <toss-inline:${name} from ${source}>`, close = `  // </toss-inline:${name}>`;
    const a = out.indexOf(open + '\n'), b = out.indexOf('\n' + close);
    if (a < 0 || b < 0 || b < a || out.indexOf(open + '\n', a + 1) >= 0) fail(`${TARGET}: the ${name} region's markers are missing or repeated`);
    out = out.slice(0, a + open.length + 1) + lines().join('\n') + out.slice(b);
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = path.join(repoRoot, TARGET);
  const current = readFileSync(file, 'utf8');
  const next = render(current);
  if (process.argv.includes('--check')) {
    if (current !== next) {
      console.error(`${TARGET}'s generated regions are behind their sources\nrun 'npm run toss-inline' and commit the result`);
      process.exit(1);
    }
    process.exit(0);
  }
  if (current !== next) writeFileSync(file, next);
  console.log(`toss-inline: ${Object.keys(REGIONS).length} regions in ${TARGET}`);
}
