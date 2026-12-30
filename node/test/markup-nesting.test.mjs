// The markup in lib/'s template strings, app/index.html and pages/ closes what it
// opens, and a <template x-if> or <template x-for> holds one element. A browser
// reports neither fault: Alpine draws the first element of such a template and
// drops the rest, and a stray closing tag ends an element early. One extra
// </div> in the launcher's drawer hid its Take section, its outputs and its
// error lines on every page from 2026-12-12 to 2026-12-24 (lib/kits/fab-guide.js).
//
// Alpine also calls a component's init() by itself, so x-init="init()" beside its
// x-data starts it twice, with every listener and every read doubled.
//
// A string may be one part of a larger piece of markup, so a closing tag with
// nothing open before it is not a fault here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'acorn';
import { repoRoot } from '../repo-root.mjs';

const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/;
const blank = (s) => s.replace(/[^\n]/g, ' ');
const TAG = /<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;

// [offset, what is wrong] for each fault in a piece of markup.
// `whole` adds each element left open at the end.
function faults(markup, whole) {
  const found = [], open = [];
  for (const { 1: close, 2: name, 3: attrs, 4: self, index } of markup.replace(/<!--[\s\S]*?-->/g, blank).matchAll(TAG)) {
    if (/\sx-data\b/.test(attrs) && /\sx-init="\s*init\(\)/.test(attrs)) found.push([index, `<${name}> calls init(), which Alpine calls by itself`]);
    if (VOID.test(name)) continue;
    const top = open.at(-1);
    if (close) {
      if (top && top.name !== name) found.push([index, `</${name}> closes a <${top.name}>`]);
      open.pop();
      continue;
    }
    if (top?.one && top.kids++) found.push([index, `a second element in <template ${top.one}>: <${name}>`]);
    if (!self) open.push({ name, index, one: name === 'template' && /\bx-(if|for)\b/.exec(attrs)?.[0], kids: 0 });
  }
  return whole ? [...found, ...open.map((t) => [t.index, `<${t.name}> is never closed`])] : found;
}

// Each template string of a script and each run of strings joined with +, an
// expression left as blanks so that every offset is the file's.
function strings(src) {
  const out = [], opts = { ecmaVersion: 'latest', allowReturnOutsideFunction: true };
  let ast;
  try { ast = parse(src, { ...opts, sourceType: 'script' }); } catch { ast = parse(src, { ...opts, sourceType: 'module' }); }
  (function walk(n) {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    const terms = (t) => (t.type === 'BinaryExpression' && t.operator === '+' ? [...terms(t.left), ...terms(t.right)] : [t]);
    const quoted = (t) => t.type === 'Literal' && typeof t.value === 'string';
    const parts = terms(n).flatMap((t) => (t.type === 'TemplateLiteral' ? t.quasis.map((q) => [q.start, q.end]) : quoted(t) ? [[t.start + 1, t.end - 1]] : []));
    if (parts.length && !quoted(n)) {
      let text = '';
      for (const [from, to] of parts) text = text.padEnd(from - n.start) + src.slice(from, to);
      // A <script> tag is written split in two here, or its end tag as <\/script>.
      out.push([n.start, text.replaceAll('<\\/', ' </').replace(/(<\/?)scr(\s+)ipt/g, '$1script$2')]);
      return terms(n).forEach((t) => walk(t.type === 'TemplateLiteral' ? t.expressions : t));
    }
    for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end') walk(n[k]);
  })(ast);
  return out;
}

const said = (src, base, markup, file, whole) => faults(markup, whole)
  .map(([i, what]) => `${file}:${src.slice(0, base + i).split('\n').length} ${what}`);

test('the scan sees both faults, and passes markup that is whole', () => {
  assert.deepEqual(faults('<div><template x-if="a > b"><p title="</p>">x</p></template><br><!-- </div> --></div>'), []);
  assert.deepEqual(faults('</div><div>').length, 0, 'a part of a larger piece');
  assert.match(faults('<template x-if="p"><div></div><div></div></template>')[0][1], /second element/);
  assert.match(faults('<section><div></section>')[0][1], /<\/section> closes a <div>/);
  assert.deepEqual(faults('<div><p></p>', true), [[0, '<div> is never closed']]);
  assert.match(faults('<div x-data="page()" x-init="init()"></div>')[0][1], /which Alpine calls by itself/);
  assert.deepEqual(faults('<div x-data="page()" x-init="load()"><p x-init="init()"></p></div>'), []);
});

test('no string in a component or kit closes a tag over one still open', () => {
  const files = execFileSync('git', ['-C', repoRoot, 'ls-files', 'lib'], { encoding: 'utf8' }).split('\n')
    .filter((f) => /\.js$/.test(f) && !/\/demos?\//.test(f));
  const found = files.flatMap((f) => {
    const src = readFileSync(path.join(repoRoot, f), 'utf8');
    return !/<\w/.test(src) ? [] : strings(src).flatMap(([at, text]) => said(src, at, text, f));
  });
  assert.deepEqual(found, []);
});

const SCRIPT = /<(script|style)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
// Comments go first, since one can mention a <script> tag.
const outside = (src) => src.replace(/<!--[\s\S]*?-->/g, blank).replace(SCRIPT, blank);

// The faults in an HTML file, in its body and in its scripts' strings.
function page(f) {
  const src = readFileSync(path.join(repoRoot, f), 'utf8');
  const scripts = [...src.matchAll(SCRIPT)].filter(([, tag, attrs, code]) =>
    tag.toLowerCase() === 'script' && /<\w/.test(code) && (!/\btype=/.test(attrs) || /type="?(module|text\/javascript)/.test(attrs)));
  return [...said(src, 0, outside(src), f, true), ...scripts.flatMap((m) => {
    const base = m.index + m[0].indexOf('>') + 1;
    return strings(m[3]).flatMap(([at, text]) => said(src, base + at, outside(text), f));
  })];
}

test('the app shell closes what it opens, in its body and in its scripts\' strings', () => {
  assert.deepEqual(page('app/index.html'), []);
});

test('every page closes what it opens, in its body and in its scripts\' strings', () => {
  const files = execFileSync('git', ['-C', repoRoot, 'ls-files', 'pages'], { encoding: 'utf8' }).split('\n')
    .filter((f) => f.endsWith('.html'));
  assert.deepEqual(files.flatMap(page), []);
});
