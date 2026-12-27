// bundle-comments.test.mjs: the bundles leave the comments out and nothing
// else (node/build/bundle-text.mjs), and a reader of a file's text gets the
// repository's copy, comments and all (lib/build.js, `bare`).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { bundleText, stripComments, parseLib, markupComments } from '../build/bundle-text.mjs';
import { stripModels, blankFor } from '../build/view-models.mjs';
import { loadKit } from '../build/kit-shim.mjs';
import { repoRoot } from '../repo-root.mjs';

const lib = path.join(repoRoot, 'lib');
const files = readdirSync(lib, { recursive: true }).map(f => String(f).split(path.sep).join('/')).filter(f => f.endsWith('.js')).sort();
const WT = 'mehrlander/web-tools';
const { buildKit } = loadKit(repoRoot, 'lib/build.js');

const source = (f) => stripModels(readFileSync(path.join(lib, f), 'utf8').replace(/\r\n/g, '\n'));
const MARKUP = /<!--[\s\S]*?-->/g;
// Markup with its comments blanked to their line breaks, as the build leaves it.
const blanked = (s) => s.replace(MARKUP, m => '\n'.repeat(m.split('\n').length - 1)).replace(/[ \t]+(?=\n)/g, '');

// Every token as its kind, its text and its line.
function tokens(src) {
  const toks = [];
  parseLib(src, { onToken: toks });
  let at = 0, line = 1;
  return toks.map(t => {
    for (; at < t.start; at++) if (src.charCodeAt(at) === 10) line++;
    const text = src.slice(t.start, t.end);
    return line + ' ' + t.type.label + ' ' + (t.type.label === 'template' ? blanked(text) : text);
  });
}

test('every lib file keeps each token on its line, and no comment', () => {
  assert.ok(files.length > 200, 'lib/ was read');
  for (const f of files) {
    const src = source(f), out = bundleText(path.join(lib, f));
    assert.equal(out.split('\n').length, readFileSync(path.join(lib, f), 'utf8').split('\n').length, f + ' has as many lines as the file in the repository');
    const a = tokens(src), b = tokens(out);
    const at = a.findIndex((t, i) => t !== b[i]);
    assert.ok(at < 0 && a.length === b.length, `${f}: the token on line ${a[at < 0 ? b.length : at]} changed to ${b[at]}`);
    const left = [];
    parseLib(out, { onComment: left });
    assert.equal(left.length, 0, f + ' still carries a comment');
  }
});

// What a page would show of some markup: elements with their attributes, and
// text with its blanks collapsed as a browser does, a comment left out.
function shown(doc, html) {
  const box = doc.createElement('template');
  box.innerHTML = html;
  let text = '';
  const out = [], flush = () => { const t = text.replace(/\s+/g, ' '); if (t.trim()) out.push(JSON.stringify(t)); else if (t) out.push('_'); text = ''; };
  (function walk(parent) {
    for (const n of parent.childNodes) {
      if (n.nodeType === 3) text += n.data;
      if (n.nodeType !== 1) continue;
      flush();
      out.push('<' + n.localName + [...n.attributes].map(a => ` ${a.name}=${JSON.stringify(a.value)}`).join('') + '>');
      walk(n.localName === 'template' ? n.content : n);
      flush();
      out.push('</>');
    }
  })(box.content);
  flush();
  return out;
}

test('a template that lost its markup comments shows the same page', () => {
  const doc = new JSDOM('').window.document;
  const literals = (src) => {
    const ast = parseLib(src), out = [];
    (function walk(n) {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) return n.forEach(walk);
      if (n.type === 'TemplateLiteral') out.push(n.quasis.map(q => src.slice(q.start, q.end)).join('x-hole'));
      for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end') walk(n[k]);
    })(ast);
    return out;
  };
  let gone = 0;
  for (const f of files) {
    const src = source(f);
    if (!src.includes('<!--')) continue;
    const a = literals(src), b = literals(bundleText(path.join(lib, f)));
    const left = (list) => list.join('\n').split('<!--').length;
    const cut = left(a) - left(b);
    assert.equal(cut, markupComments(src, parseLib(src)).length, f + ': every markup comment that can go is cut');
    gone += cut;
    assert.equal(a.length, b.length, f);
    for (const [i, html] of a.entries()) if (html !== b[i]) {
      const was = shown(doc, html), is = shown(doc, b[i]), at = was.findIndex((x, k) => x !== is[k]);
      assert.ok(at < 0 && was.length === is.length, `${f}: ${was.slice(Math.max(0, at - 2), at + 2).join(' ')} became ${is.slice(Math.max(0, at - 2), at + 2).join(' ')}`);
    }
  }
  assert.ok(gone > 1000, gone + ' markup comments were cut');
});

test('a marker the file replaces, and a template that is no markup, keep their comments', () => {
  const marker = "const t = `<div><!--BAR--><p>x</p><!-- why --></div>`.replace('<!--BAR-->', bar);";
  assert.equal(stripComments(marker), "const t = `<div><!--BAR--><p>x</p></div>`.replace('<!--BAR-->', bar);");
  const kept = 'const md = `# Title\n<!-- generated -->\n${body}`;';
  assert.equal(stripComments(kept), kept);
  assert.equal(stripComments('const t = `<b>a</b> <!-- c --> <b>b</b>`;'), 'const t = `<b>a</b>  <b>b</b>`;');
});

test('what looks like a comment and is not one stays', () => {
  const kept = [
    'const a = `<!-- in a template --> // and this`;',
    'const u = "https://x.y/z"; const r = /\\/\\*[^/]*\\*\\//g;',
    'const s = `${1 + 1} /* text */ ${`// ${2}`}`;',
    '"use strict";',
  ].join('\n');
  assert.equal(stripComments(kept), kept);
});

test('a comment leaves its line breaks, and a space where it stood between tokens', () => {
  assert.equal(stripComments('let a = 1; // one\n  // two\nlet b;'), `let a = 1;\n${blankFor('// two')}\nlet b;`);
  assert.equal(stripComments('return/* x */a'), 'return a');
  assert.equal(stripComments('let a /* x\n y */ = 1'), 'let a\n = 1');
  assert.equal(stripComments('f(`${ /* x */ 1}`)'), 'f(`${   1}`)');
});

test('a file that does not parse stops the build', () => {
  assert.throws(() => stripComments('let = = 1', 'lib/x.js'), /cannot parse lib\/x\.js/);
});

// A bare build holding `src` as lib/x.js, imported as a page imports it.
async function importBuild(src) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'bare-'));
  try {
    writeFileSync(path.join(dir, 'x.js'), src);
    const built = buildKit.emit({ ghApiSrc: readFileSync(path.join(lib, 'gh-api.js'), 'utf8'), repo: WT, defaultRef: 'main', bare: true,
      cache: { 'lib/x.js': bundleText(path.join(dir, 'x.js')), 'lib/gh-boot.js': '' } });
    const { default: GH } = await import('data:text/javascript;base64,' + Buffer.from(built + '\n//' + Math.random()).toString('base64'));
    const gh = new GH({ repo: WT, loadBase: 'lib/' }), net = [];
    gh.req = async (p) => { net.push(p); return { content: Buffer.from(/gh-api/.test(p) ? 'export default class GH {}\n// Auto-bootstrap when loaded' : src).toString('base64'), sha: 's' }; };
    return { gh, net };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('a bare build runs its own copy and leaves a reader of the text to the repository', async () => {
  const src = '// why x is 1\nglobalThis.__bareX = 1;\n';
  const { gh, net } = await importBuild(src);
  await gh.load('x.js');
  assert.equal(globalThis.__bareX, 1);
  delete globalThis.__bareX;
  assert.deepEqual(net, [], 'running it asked the network for nothing');
  assert.equal((await gh.get('lib/x.js')).text, src, 'a reader gets the comments');
  assert.deepEqual(net, ['contents/lib/x.js?ref=main']);
});

test('a copy baked out of a bare build says so in turn', async () => {
  const { gh } = await importBuild('// a comment\nlet x = 1;\n');
  const got = await buildKit.collectCache(gh, { scripts: [{ path: 'x.js', status: 'ok' }] });
  assert.equal(got.bare, true);
  assert.equal(got.cache['lib/x.js'], blankFor('// a comment') + '\nlet x = 1;\n');
  assert.match(buildKit.emit({ ...got, repo: WT, defaultRef: 'main' }), /const __BARE = true;/);
});

test('a file that could not be read is named, and the rest are kept in load order', async () => {
  const { gh } = await importBuild('let x = 1;\n');
  gh.get = async (p) => { if (p === 'lib/b.js') throw Object.assign(new Error('refused'), { status: 403 }); return { text: '// ' + p }; };
  const got = await buildKit.collectCache(gh, { scripts: ['b.js', 'c.js', 'a.js', 'c.js'].map(path => ({ path, status: 'ok' })) });
  assert.deepEqual([Object.keys(got.cache), got.missed], [['lib/c.js', 'lib/a.js'], ['lib/b.js']]);
});

test('a loader whose start-up line has been reworded stops the build', () => {
  assert.throws(() => buildKit.stripLoader('export default class GH {}\nconst boot = 1;\n'), /has no line/);
});

test('an error in a bundled file names the file, on the line the repository has', async () => {
  // new Function puts two lines of its own above the body.
  const src = '// one\n/* two\n   three */\nconst deep = () => {\n  // five\n  throw new Error("here"); // six\n};\ndeep();\n';
  const { gh } = await importBuild(src);
  const err = await gh.load('x.js').then(() => null, e => e);
  assert.match(String(err?.stack), /lib\/x\.js:8:9/, 'line 6 of the file');
});

test('the committed bundles are bare', () => {
  for (const f of ['dist/app.js', 'dist/web-tools.js', 'dist/budget-lens.js'])
    assert.match(readFileSync(path.join(repoRoot, f), 'utf8'), /^const __BARE = true;$/m, f);
});
