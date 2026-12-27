// bundle-text.mjs: a library file's text as the bundles carry it, without its
// comments (build-app.mjs, build-lib.mjs). A page parses every byte of a bundle
// before anything runs, and about a third of lib/ is comments.
//
// LINES HOLD. Every newline stays, so a line in a stack trace is the line in
// the file, and code that a comment follows stays in its column. A line that
// held only a comment is empty or one space (blankFor in view-models.mjs).
//
// acorn finds the comments, since a regular expression cannot tell one from
// the same characters in a string, a template literal or a regex literal. It
// parses rather than only tokenizing, which makes the reading of each `/`
// certain and refuses a file it cannot read: the build stops instead of
// shipping a cut file. node/test/bundle-comments.test.mjs holds the result to
// the source, token for token.
//
// MARKUP COMMENTS GO TOO, the <!-- … --> of a component's template string:
// they are nearly half of the largest template, and every x-for and x-if clones
// the ones inside it into the page. They are text to JavaScript, so each is
// judged: it lies in one stretch of a template literal, the literal holds an
// element besides it, and it is no marker, which is a comment the file also
// names in a string so as to replace it ('<!--CONTROLS-->' in docs-held.js).
// No file in lib/ or app/ looks for a comment node.
//
// The bundle's reader of a file's TEXT gets the repository's copy instead
// (lib/build.js, `bare`), so nothing here is lost to the Code view, the
// Comments tab or an editor.
import { parse } from 'acorn';
import { readFileSync } from 'node:fs';
import { stripModels, blankFor } from './view-models.mjs';

// A lib file is a function body (docs/loader.md, "The load mechanism"), except
// gh-api.js and entry.js, which are modules. onComment and onToken, where
// given, are arrays.
export function parseLib(src, opts = {}) {
  try { return parse(src, { ecmaVersion: 'latest', sourceType: 'script', allowReturnOutsideFunction: true, ...opts }); }
  catch (e) {
    for (const list of [opts.onComment, opts.onToken]) if (list) list.length = 0;
    try { return parse(src, { ecmaVersion: 'latest', sourceType: 'module', ...opts }); } catch { throw e; }
  }
}

const MARKUP = /<!--[\s\S]*?-->/g;

// The markup comments of a parsed file that can go, as { start, end }.
export function markupComments(src, ast) {
  const found = [], strings = [];
  (function walk(n) {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (n.type === 'Literal' && typeof n.value === 'string' && n.value.includes('<!--')) strings.push(n.value);
    if (n.type === 'TemplateLiteral') {
      const text = n.quasis.map(q => src.slice(q.start, q.end));
      if (/<[a-z][\w-]*[\s>]/.test(text.join('').replace(MARKUP, '')))
        n.quasis.forEach((q, i) => { for (const m of text[i].matchAll(MARKUP)) found.push({ start: q.start + m.index, end: q.start + m.index + m[0].length }); });
    }
    for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end') walk(n[k]);
  })(ast);
  return found.filter(c => !strings.some(s => s.includes(src.slice(c.start, c.end))));
}

export function stripComments(src, name = 'the file') {
  const comments = [];
  let ast;
  try { ast = parseLib(src, { onComment: comments }); }
  catch (e) { throw new Error(`bundle-text: cannot parse ${name}: ${e.message}`); }
  if (src.includes('<!--')) {
    for (const c of markupComments(src, ast)) comments.push({ ...c, markup: true });
    comments.sort((a, b) => a.start - b.start);
  }
  let out = '', at = 0;
  for (const c of comments) {
    // A comment separates tokens (a/**/b), and one that spans lines counts as
    // the line break that ends a statement. The blanks before one that ends
    // its line go with it. In markup a blank can be the space between two
    // words, so only the indent of a comment on lines of its own goes.
    const held = src.slice(c.start, c.end).split('\n');
    const last = c.end === src.length || src[c.end] === '\n';
    let end = c.start;
    if (held.length > 1 || last) while (end > at && (src[end - 1] === ' ' || src[end - 1] === '\t')) end--;
    if (c.markup && !(last && src[end - 1] === '\n')) end = c.start;
    const alone = !c.markup && (end === 0 || src[end - 1] === '\n');
    const kept = held.map((line, i) => (c.markup || (i === 0 && !alone) || (i === held.length - 1 && !last) ? '' : blankFor(line)));
    out += src.slice(at, end) + (held.length > 1 ? kept.join('\n') : last ? kept[0] : c.markup ? '' : ' ');
    at = c.end;
  }
  return out + src.slice(at);
}

// LF whatever the checkout uses, so a bundle is the same bytes on every platform.
// A file's text with LF line ends, so a Windows checkout builds the same bytes.
export const readLf = (file) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

// A lib file as the bundles carry it: without the view-model literals
// (dist/view-models.json has those, view-models.mjs) and without comments.
const texts = new Map();
export const bundleText = (file) => texts.get(file)
  || texts.set(file, stripComments(stripModels(readLf(file)), file)).get(file);

// The cache entries of a built bundle, as [{ path, entry }], `entry` being the
// text the file adds to the build: a string literal that runs over the file's
// lines (quote in lib/build.js).
export const bundleEntries = (built) => [...built.matchAll(/^  "(lib\/[^"\\]+)": "(?:[^"\\]+|\\[^])*",\n/gm)]
  .map(m => ({ path: m[1], entry: m[0] }));

// gh-api.js as emit() wants it. A comment marks where its bootstrap is cut, so
// the cut comes before the comments go.
export const loaderText = (buildKit, file) => stripComments(buildKit.stripLoader(readLf(file)), file);
