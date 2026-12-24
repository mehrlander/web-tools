// bundle-text.mjs: a library file's text as the bundles carry it, without its
// comments (build-app.mjs, build-lib.mjs). A page parses every byte of a bundle
// before anything runs, and about a third of lib/ is comments.
//
// LINES HOLD. Every newline stays, so a line in a stack trace is the line in
// the file, and code that a comment follows stays in its column.
//
// acorn finds the comments, since a regular expression cannot tell one from
// the same characters in a string, a template literal or a regex literal. It
// parses rather than only tokenizing, which makes the reading of each `/`
// certain and refuses a file it cannot read: the build stops instead of
// shipping a cut file. node/test/bundle-comments.test.mjs holds the result to
// the source, token for token.
//
// The bundle's reader of a file's TEXT gets the repository's copy instead
// (lib/build.js, `bare`), so nothing here is lost to the Code view, the
// Comments tab or an editor.
import { parse } from 'acorn';
import { readFileSync } from 'node:fs';
import { stripModels } from './view-models.mjs';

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

const newlines = (s) => '\n'.repeat(s.split('\n').length - 1);

export function stripJsComments(src, name = 'the file') {
  const comments = [];
  try { parseLib(src, { onComment: comments }); }
  catch (e) { throw new Error(`bundle-text: cannot parse ${name}: ${e.message}`); }
  let out = '', at = 0;
  for (const c of comments) {
    // A comment separates tokens (a/**/b), and one that spans lines counts as
    // the line break that ends a statement. The blanks before one that ends
    // its line go with it.
    const lines = newlines(src.slice(c.start, c.end));
    const last = c.end === src.length || src[c.end] === '\n';
    let end = c.start;
    if (lines || last) while (end > at && (src[end - 1] === ' ' || src[end - 1] === '\t')) end--;
    out += src.slice(at, end) + (lines || (last ? '' : ' '));
    at = c.end;
  }
  return out + src.slice(at);
}

// LF whatever the checkout uses, so a bundle is the same bytes on every platform.
const read = (file) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

// A lib file as the bundles carry it: without the view-model literals
// (dist/view-models.json has those, view-models.mjs) and without comments.
const texts = new Map();
export const bundleText = (file) => texts.get(file)
  || texts.set(file, stripJsComments(stripModels(read(file)), file)).get(file);

// gh-api.js as emit() wants it. A comment marks where its bootstrap is cut, so
// the cut comes before the comments go.
export const loaderText = (buildKit, file) => stripJsComments(buildKit.stripLoader(read(file)), file);
