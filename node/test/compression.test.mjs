// kits/compression.js — gzip via Node's own CompressionStream, brotli and
// acorn via the npm-vendored copies (KIT_IMPORTS in the bootstrap). DOMParser
// (used by text.fromDataUrl on text/html bodies) comes from jsdom.

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import jsdomPkg from 'jsdom';
import { KIT_IMPORTS, loadKit } from './bootstrap.mjs';

const { JSDOM } = jsdomPkg;
globalThis.DOMParser = new JSDOM('').window.DOMParser;

const { compression, GzPayload } = loadKit('compression', { window: loadKit('gz-payload') });
const { brotli, gzip, acorn, text } = compression;

// ---- gzip ------------------------------------------------------------

test('gzip round-trips, with the GZ64: prefix protocol', async () => {
  const payload = 'hello world '.repeat(20) + '— ünïcode ✓ 🎉';
  const packed = await gzip(payload);
  assert.ok(packed.startsWith('GZ64:'));
  assert.equal(await gzip.decompress(packed), payload);
});

test('gzip labels ride in the prefix and surface via detect', async () => {
  const packed = await gzip.compress('content', 'my label');
  assert.ok(packed.startsWith('GZ64("my label"):'));
  assert.deepEqual(gzip.detect(packed),
    { alg: 'gzip', label: 'my label', prefixLen: 'GZ64("my label"):'.length });
  assert.equal(await gzip.decompress(packed), 'content');
});

test('gzip raw variants emit/consume bare base64; sizeOf reports byte length', async () => {
  const b64 = await gzip.compressRaw('abc abc abc');
  assert.doesNotMatch(b64, /^GZ64/);
  assert.equal(await gzip.decompressRaw(b64), 'abc abc abc');
  assert.equal(await gzip.sizeOf('abc abc abc'), atob(b64).length);
});

// ---- brotli (vendored wasm) -------------------------------------------

test('brotli round-trips, with the BR64: prefix protocol', async () => {
  const payload = 'brotli payload '.repeat(10) + 'émoji ✓';
  const packed = await brotli('brotli payload '.repeat(10) + 'émoji ✓', 'tag');
  assert.ok(packed.startsWith('BR64("tag"):'));
  assert.deepEqual(brotli.detect(packed), { alg: 'brotli', label: 'tag', prefixLen: 12 });
  assert.equal(await brotli.decompress(packed), payload);
  assert.equal(await brotli.decompressRaw(await brotli.compressRaw('x y z')), 'x y z');
});

// ---- detection over mixed text ------------------------------------------

test('findCompressedChunks finds labeled + bare chunks of both algs, in order', async () => {
  const gz = await gzip('one', 'g');
  const br = await brotli('two');
  const prose = `Here is one: ${gz} and another: ${br} done.`;
  const chunks = text.findCompressedChunks(prose);
  assert.deepEqual(chunks.map(c => [c.alg, c.label]), [['gzip', 'g'], ['brotli', null]]);
  assert.equal(prose.slice(chunks[0].start, chunks[0].end), chunks[0].text);
  assert.equal(chunks[0].text, gz);
  assert.equal(chunks[1].text, br);
});

test('detectCompressionType: prefix-only, anchored at the string start', async () => {
  assert.equal(text.detectCompressionType('plain text'), null);
  assert.equal(text.detectCompressionType('prose then GZ64:abcd'), null);
  assert.equal((text.detectCompressionType(await gzip('x'))).alg, 'gzip');
  assert.equal((text.detectCompressionType(await brotli('x'))).alg, 'brotli');
});

// ---- acorn (vendored) ----------------------------------------------------

test('acorn.isJS distinguishes JS from not-JS', async () => {
  assert.equal(await acorn.isJS('const x = 1; x + 1'), true);
  assert.equal(await acorn.isJS('<h1>nope</h1>'), false);
});

// ---- data: URLs ----------------------------------------------------------

test('fromDataUrl parses urlencoded and base64 bodies, params, and rejects junk', () => {
  assert.deepEqual(text.fromDataUrl('data:,hello%20world').body, 'hello world');

  const b64 = text.fromDataUrl('data:text/html;charset=utf-8;base64,' +
    btoa(unescape(encodeURIComponent('<p>héllo</p>'))));
  assert.equal(b64.mediaType, 'text/html');
  assert.deepEqual(b64.params, { charset: 'utf-8' });
  assert.equal(b64.body, '<p>héllo</p>');
  assert.equal(b64.seed, null);

  assert.equal(text.fromDataUrl('not a url'), null);
  assert.equal(text.fromDataUrl('data:no-comma'), null);
});

// ---- pack ------------------------------------------------------------

test('pack "none" passes content through', () => {
  const r = text.pack('anything', { packed: 'none' });
  assert.equal(r.output, 'anything');
  assert.deepEqual(r.packingSegments, [{ t: 'payload', v: 'anything' }]);
});

test('pack wraps plain JS as an eager bookmarklet', () => {
  const r = text.pack('alert(1)', { isJavaScript: true });
  assert.equal(r.output, 'javascript:(()=>{alert(1)%0A})()');
});

test('pack wraps plain HTML as a window.open bookmarklet; target picks popup vs tab', () => {
  const popup = text.pack('<h1>x</h1>', { isJavaScript: false }).output;
  assert.ok(popup.startsWith('javascript:'));
  assert.ok(popup.includes("'width=600,height=400'"));
  const tab = text.pack('<h1>x</h1>', { isJavaScript: false, target: 'tab' }).output;
  assert.ok(!tab.includes('width=600'));
});

test('pack embeds a compressed chunk with the matching decompressor', async () => {
  const gz = await gzip('ran(1)');
  const r = text.pack(gz, { isJavaScript: true }).output;
  assert.ok(r.startsWith('javascript:'));
  assert.ok(r.includes(gz));
  assert.ok(r.includes('DecompressionStream'), 'gzip decompressor inlined');
  assert.ok(r.includes('eval(d)'), 'JS payload executes');
  const got = await new Promise((ran, fail) => vm.runInNewContext(r.slice('javascript:'.length),
    { ran, atob, Blob, Response, DecompressionStream, TextDecoder, console: { log() {}, error: fail } }));
  assert.equal(got, 1, 'the bookmarklet unpacks and runs its payload');
});

test('output is always the concatenation of packingSegments', async () => {
  for (const r of [
    text.pack('plain', { packed: 'none' }),
    text.pack('alert(1)', { isJavaScript: true }),
    text.pack(await gzip('<p>hi</p>'), {}),
    text.pack('<p>hi</p>', { packed: 'data-url' }),
  ]) {
    assert.equal(r.output, r.packingSegments.map(s => s.v).join(''));
  }
});

// ---- assess ⇄ pack round-trips -------------------------------------------

test('assess(pack(gzip(html), data-url)).raw recovers the original html', async () => {
  const html = '<h1>Hello ✓</h1><p>data-url round trip</p>';
  const packed = text.pack(await gzip(html), { packed: 'data-url' });
  const a = await text.assess(packed.output);
  assert.equal(a.raw, html);
  assert.equal(a.isCompressed, true);
  assert.equal(a.compAlg, 'gzip');
  assert.equal(a.wrapper.outer, 'dataUrl');
  assert.equal(a.wrapper.dataUrl.mediaType, 'text/html');
  assert.equal(a.isJavaScript, false);
});

test('assess(pack(plain html, data-url)).raw recovers it too (no inner layer)', async () => {
  const html = '<p>uncompressed</p>';
  const packed = text.pack(html, { packed: 'data-url' });
  const a = await text.assess(packed.output);
  assert.equal(a.raw, html);
  assert.equal(a.isCompressed, false);
  assert.equal(a.wrapper.inner, null);
});

test('assess unwraps a bare brotli chunk and reports sizes', async () => {
  const js = 'const answer = 42; console.log(answer);';
  const a = await text.assess(await brotli(js, 'src'));
  assert.equal(a.raw, js);
  assert.deepEqual(a.wrapper.inner, { alg: 'brotli', label: 'src' });
  assert.equal(a.isJavaScript, true);
  assert.equal(a.sizes.raw, js.length);
  assert.ok(a.sizes.brotli > 0 && a.sizes.gzip > 0);
});

// ---- process (the full pipeline) -----------------------------------------

test('process compresses JS and packs a self-decompressing bookmarklet', async () => {
  const r = await text.process('console.log("hi from process")', { alg: 'gzip' });
  assert.ok(r.output.startsWith('javascript:'));
  assert.ok(r.output.includes('GZ64:'));
  assert.equal(r.isJavaScript, true);
  assert.equal(r.outSize, r.output.length);
});

test('process with compression and packing off is identity', async () => {
  const r = await text.process('plain text in', { compressed: false, packed: 'none' });
  assert.equal(r.output, 'plain text in');
});

test('process re-uses an existing compressed chunk instead of re-wrapping', async () => {
  const gz = await gzip('alert(7)', 'keep');
  const r = await text.process(gz, {});
  assert.ok(r.output.includes(gz), 'original chunk embedded verbatim');
});

// ---- what was made earlier, and what a browser makes of it ---------------

// Made by this kit as it stood on 2026-12-24. A link lives in a message or a
// bookmark for good, so every one of these forms has to open.
const EARLIER = {
  'a gzip chunk': 'GZ64:H4sIAAAAAAAAA8s4vDInJ1/h0ZzJAOxKFoMKAAAA',
  'a labelled gzip chunk': `GZ64("it's 5%"):H4sIAAAAAAAAA8s4vDInJ1/h0ZzJAOxKFoMKAAAA`,
  'a chunk whose label holds quotes': 'GZ64("a "b" c"):H4sIAAAAAAAAA8s4vDInJ1/h0ZzJAOxKFoMKAAAA',
  'a brotli chunk': 'BR64:iwSAaMOpbGxvIOKckwM=',
  'a labelled brotli chunk': 'BR64("tag"):iwSAaMOpbGxvIOKckwM=',
  'a self-extracting data: link, gzip': 'data:text/html;charset=utf-8;base64,PCFkb2N0eXBlIGh0bWw+PG1ldGEgY2hhcnNldD0idXRmLTgiPjx0aXRsZT5Db21wcmVzc2VkPC90aXRsZT48c2NyaXB0IGlkPSJzZWVkIiB0eXBlPS'
    + 'J0ZXh0L3BsYWluIj5HWjY0Okg0c0lBQUFBQUFBQUE4czR2REluSjEvaDBaekpBT3hLRm9NS0FBQUE8L3NjcmlwdD48c2NyaXB0Pihhc3luYygpPT57dHJ5e2NvbnN0IHM9ZG9jdW1lbnQuZ2V0RWxl'
    + 'bWVudEJ5SWQoJ3NlZWQnKS50ZXh0Q29udGVudC50cmltKCk7Y29uc3QgZD1uZXcgVGV4dERlY29kZXIoKS5kZWNvZGUobmV3IFVpbnQ4QXJyYXkoYXdhaXQgbmV3IFJlc3BvbnNlKG5ldyBCbG9iKF'
    + 'tVaW50OEFycmF5LmZyb20oYXRvYihzLnNsaWNlKDUpKSxjPT5jLmNoYXJDb2RlQXQoMCkpXSkuc3RyZWFtKCkucGlwZVRocm91Z2gobmV3IERlY29tcHJlc3Npb25TdHJlYW0oJ2d6aXAnKSkpLmFy'
    + 'cmF5QnVmZmVyKCkpKTtkb2N1bWVudC5vcGVuKCk7ZG9jdW1lbnQud3JpdGUoZCk7ZG9jdW1lbnQuY2xvc2UoKX1jYXRjaChlKXtkb2N1bWVudC5ib2R5LmlubmVyVGV4dD0nRGVjb21wcmVzc2lvbi'
    + 'BlcnJvcjogJytlLm1lc3NhZ2V9fSkoKTwvc2NyaXB0Pg==',
  'a self-extracting data: link, brotli': 'data:text/html;charset=utf-8;base64,PCFkb2N0eXBlIGh0bWw+PG1ldGEgY2hhcnNldD0idXRmLTgiPjx0aXRsZT5Db21wcmVzc2VkPC90aXRsZT48c2NyaXB0IGlkPSJzZWVkIiB0eXBlPS'
    + 'J0ZXh0L3BsYWluIj5CUjY0Oml3U0FhTU9wYkd4dklPS2Nrd009PC9zY3JpcHQ+PHNjcmlwdD4oYXN5bmMoKT0+e3RyeXtjb25zdCBzPWRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdzZWVkJykudGV4'
    + 'dENvbnRlbnQudHJpbSgpO2NvbnN0IG09YXdhaXQoYXdhaXQgaW1wb3J0KCdodHRwczovL3VucGtnLmNvbS9icm90bGktd2FzbUAzLjAuMC9pbmRleC53ZWIuanM/bW9kdWxlJykpLmRlZmF1bHQ7Y2'
    + '9uc3QgYj1hdG9iKHMuc2xpY2UoNSkpO2NvbnN0IGE9bmV3IFVpbnQ4QXJyYXkoYi5sZW5ndGgpO2ZvcihsZXQgaT0wO2k8Yi5sZW5ndGg7aSsrKWFbaV09Yi5jaGFyQ29kZUF0KGkpO2NvbnN0IGQ9'
    + 'bmV3IFRleHREZWNvZGVyKCkuZGVjb2RlKG0uZGVjb21wcmVzcyhhKSk7ZG9jdW1lbnQub3BlbigpO2RvY3VtZW50LndyaXRlKGQpO2RvY3VtZW50LmNsb3NlKCl9Y2F0Y2goZSl7ZG9jdW1lbnQuYm'
    + '9keS5pbm5lclRleHQ9J0RlY29tcHJlc3Npb24gZXJyb3I6ICcrZS5tZXNzYWdlfX0pKCk8L3NjcmlwdD4=',
};
for (const [what, made] of Object.entries(EARLIER)) {
  test('made earlier, still opens: ' + what, async () => {
    const a = await text.assess(made);
    assert.equal(a.raw, 'héllo ✓');
    assert.equal(a.isCompressed, true);
  });
}
test('made earlier, still opens: bare gzip base64', async () => {
  assert.equal(await gzip.decompressRaw('H4sIAAAAAAAAA8s4vDInJ1/h0ZzJAOxKFoMKAAAA'), 'héllo ✓');
});

// What the browser runs: it drops line breaks and tabs from the address, then
// decodes the % signs.
const ran = (output, scope = {}) => vm.runInNewContext(decodeURIComponent(new URL(output).href.slice('javascript:'.length)),
  { atob, Blob, Response, DecompressionStream, TextDecoder, ...scope });

test('an uncompressed bookmarklet keeps its comments and its % signs', () => {
  const got = [];
  const js = "const a = '100%25';  // a comment\n\tgot.push(a);\ngot.push('%20') // and a last one";
  ran(text.pack(js, { isJavaScript: true }).output, { got });
  assert.deepEqual(got, ['100%25', '%20']);
  let html = '';
  ran(text.pack('<a href="x%20y">1\n2</a>', {}).output,
    { window: { open: () => ({ document: { write: (t) => { html = t; }, close() {} } }) } });
  assert.equal(html, '<a href="x%20y">1\n2</a>');
});

test('a label with an apostrophe, a quote or a % makes a bookmarklet that runs and a chunk that opens', async () => {
  const label = `it's "5%20" \\ off`;
  const chunk = await gzip('ran(1)', label);
  assert.equal(await gzip.decompress(chunk), 'ran(1)');
  assert.equal(gzip.detect(chunk).label, label.replaceAll('"', ''));
  const got = await new Promise((ok, fail) =>
    ran(text.pack(chunk, { isJavaScript: true }).output, { ran: ok, console: { log() {}, error: fail } }));
  assert.equal(got, 1);
});

test('a chunk pasted with a line break before it is unpacked, not packed again', async () => {
  const a = await text.assess('\n' + await gzip('plain words here') + '\n');
  assert.equal(a.raw, 'plain words here');
  assert.equal(a.compAlg, 'gzip');
});

test('a library that does not load costs only what needs it', async () => {
  const without = (gone) => {
    const imports = Object.fromEntries(Object.entries(KIT_IMPORTS)
      .map(([url, load]) => [url, url.includes(gone) ? () => Promise.reject(new Error('unpkg is down')) : load]));
    const window = loadKit('gz-payload', { imports });
    window.notes = [];
    window.__note = (e, about) => window.notes.push(about.why);
    return loadKit('compression', { window });
  };
  const noBrotli = without('brotli');
  const r = await noBrotli.compression.text.process('<p>hi</p>', { alg: 'gzip' });
  assert.match(r.output, /GZ64:/);
  assert.equal(r.sizes.brotli, null);
  assert.deepEqual(noBrotli.notes, ['the Brotli size is unknown']);
  await assert.rejects(noBrotli.compression.text.process('<p>hi</p>', { alg: 'brotli' }), /unpkg is down/);

  const noParser = without('acorn');
  assert.equal(await noParser.compression.acorn.isJS('alert(1)'), null, 'neither yes nor no');
  assert.deepEqual(noParser.notes, ['JavaScript is not told from text']);
  await assert.rejects(noParser.compression.text.process('alert(1)', { alg: 'gzip' }), /parser did not load/);
  assert.match((await noParser.compression.text.process('alert(1)', { alg: 'gzip', packed: 'data-url' })).output, /^data:/);
});

test('process packs the text once in each form', async () => {
  const real = GzPayload.gzip;
  let runs = 0;
  GzPayload.gzip = (b) => { runs++; return real(b); };
  try { await text.process('<p>once</p>', { alg: 'gzip', label: 'x' }); } finally { GzPayload.gzip = real; }
  assert.equal(runs, 1);
});
