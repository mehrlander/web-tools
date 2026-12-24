// bundle-comments.test.mjs: the bundles leave the comments out and nothing
// else (node/build/bundle-text.mjs), and a reader of a file's text gets the
// repository's copy, comments and all (lib/build.js, `bare`).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bundleText, stripJsComments, parseLib } from '../build/bundle-text.mjs';
import { stripModels } from '../build/view-models.mjs';
import { loadKit } from '../build/kit-shim.mjs';
import { repoRoot } from '../repo-root.mjs';

const lib = path.join(repoRoot, 'lib');
const files = readdirSync(lib, { recursive: true }).map(f => String(f).split(path.sep).join('/')).filter(f => f.endsWith('.js')).sort();
const WT = 'mehrlander/web-tools';
const { buildKit } = loadKit(repoRoot, 'lib/build.js');

// Every token as its kind, its text and its line.
function tokens(src) {
  const toks = [];
  parseLib(src, { onToken: toks });
  let at = 0, line = 1;
  return toks.map(t => {
    for (; at < t.start; at++) if (src.charCodeAt(at) === 10) line++;
    return line + ' ' + t.type.label + ' ' + src.slice(t.start, t.end);
  });
}

test('every lib file keeps each token on its line, and no comment', () => {
  assert.ok(files.length > 200, 'lib/ was read');
  for (const f of files) {
    const src = stripModels(readFileSync(path.join(lib, f), 'utf8').replace(/\r\n/g, '\n')), out = bundleText(path.join(lib, f));
    const a = tokens(src), b = tokens(out);
    const at = a.findIndex((t, i) => t !== b[i]);
    assert.ok(at < 0 && a.length === b.length, `${f}: the token on line ${a[at < 0 ? b.length : at]} changed to ${b[at]}`);
    const left = [];
    parseLib(out, { onComment: left });
    assert.equal(left.length, 0, f + ' still carries a comment');
  }
});

test('what looks like a comment and is not one stays', () => {
  const kept = [
    'const a = `<!-- in a template --> // and this`;',
    'const u = "https://x.y/z"; const r = /\\/\\*[^/]*\\*\\//g;',
    'const s = `${1 + 1} /* text */ ${`// ${2}`}`;',
    '"use strict";',
  ].join('\n');
  assert.equal(stripJsComments(kept), kept);
});

test('a comment leaves its line breaks, and a space where it stood between tokens', () => {
  assert.equal(stripJsComments('let a = 1; // one\n  // two\nlet b;'), 'let a = 1;\n\nlet b;');
  assert.equal(stripJsComments('return/* x */a'), 'return a');
  assert.equal(stripJsComments('let a /* x\n y */ = 1'), 'let a\n = 1');
  assert.equal(stripJsComments('f(`${ /* x */ 1}`)'), 'f(`${   1}`)');
});

test('a file that does not parse stops the build', () => {
  assert.throws(() => stripJsComments('let = = 1', 'lib/x.js'), /cannot parse lib\/x\.js/);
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
    gh.req = async (p) => { net.push(p); return { content: Buffer.from(src).toString('base64'), sha: 's' }; };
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
  assert.equal(got.cache['lib/x.js'], '\nlet x = 1;\n');
  assert.match(buildKit.emit({ ...got, repo: WT, defaultRef: 'main' }), /const __BARE = true;/);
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
