// kits/compression.js — Brotli/Gzip/Acorn wrappers + bookmarklet packer.
//
// Third-party libraries load on first use, by dynamic import.
//
// After loading:
//   window.compression.brotli  → { compress, decompress, compressRaw, decompressRaw, detect, findChunks }
//   window.compression.gzip    → the same, and sizeOf
//   window.compression.acorn   → { parse, isJS }
//   window.compression.text    → { detectCompressionType, findCompressedChunks,
//                                  fromDataUrl, templates, assess, pack, process }
//
// brotli/gzip use a "BR64:" / "GZ64:" prefix protocol (with optional label)
// to mark base64-encoded compressed payloads. text.process drives the full
// compression-helper UI (pages/compression-helper.html): assess input, optionally
// compress, optionally pack as a `javascript:` bookmarklet or a
// `data:text/html` URL (eager or self-extracting) that decompresses on load.
// text.fromDataUrl is the inverse for the data: form.
//
// Links and chunks made earlier are read by this file, so a reader here may
// grow but not narrow (node/test/compression.test.mjs holds one of each form).

(() => {
  // One prefix protocol over a pair of byte functions. The Raw pair is the
  // same without the prefix, for a caller that owns its format.
  const codec = (tag, alg, pack, unpack) => {
    const head = new RegExp(`^${tag}(?:\\("([^"]*|.*?)"\\))?:`);
    // A quote or a < in a label would end the prefix, or the script holding it, early.
    const wrap = (body, label) => tag + (label ? `("${label.replace(/["<]/g, '')}")` : '') + ':' + body;
    const compressRaw = async text => window.GH.toBase64(await pack(new TextEncoder().encode(text)));
    const decompressRaw = async b64 => new TextDecoder().decode(await unpack(window.GH.decodeBytes(b64)));
    const compress = async (text, label) => wrap(await compressRaw(text), label);
    return Object.assign(compress, {
      wrap, compress, compressRaw, decompressRaw,
      decompress: str => decompressRaw(str.replace(head, '')),
      detect: str => {
        const m = str.match(head);
        return m ? { alg, label: m[1] ?? null, prefixLen: m[0].length } : null;
      },
      findChunks: str => [...str.matchAll(new RegExp(`${tag}(?::|\\("([^"]*)"\\):)([A-Za-z0-9+/=]+)`, 'g'))]
        .map(m => ({ alg, label: m[1] ?? null, start: m.index, end: m.index + m[0].length, text: m[0] })),
    });
  };

  let brotliMod;
  const loadBrotli = async () =>
    brotliMod ??= await import('https://unpkg.com/brotli-wasm@3.0.0/index.web.js?module').then(m => m.default);
  const brotli = codec('BR64', 'brotli',
    async bytes => (await loadBrotli()).compress(bytes), async bytes => (await loadBrotli()).decompress(bytes));

  const gz = async () => window.GzPayload ?? (await window.gh.load('kits/gz-payload.js'), window.GzPayload);
  const gzip = codec('GZ64', 'gzip',
    async bytes => (await gz()).gzip(bytes), async bytes => (await gz()).gunzipBytes(bytes));
  gzip.sizeOf = async text => (await (await gz()).gzip(text)).length;

  // ============== ACORN ==============
  let acornMod;
  const acorn = async () =>
    acornMod ??= await import('https://unpkg.com/acorn@8.11.3/dist/acorn.mjs');
  acorn.parse = async (text, opts) => (await acorn()).parse(text, { ecmaVersion: 2022, ...opts });
  // Whether the text parses, or null when the parser itself did not load.
  acorn.isJS = async text => {
    const mod = await acorn().catch(e => { window.__note?.(e, { where: 'kits/compression.js', why: 'JavaScript is not told from text' }); });
    if (!mod) return null;
    try { mod.parse(text, { ecmaVersion: 2022 }); return true; } catch { return false; }
  };

  // ============== TEXT (composes the above) ==============
  const text = {};

  text.detectCompressionType = str => brotli.detect(str) || gzip.detect(str);
  text.findCompressedChunks = str =>
    [...brotli.findChunks(str), ...gzip.findChunks(str)].sort((a, b) => a.start - b.start);

  // Parse a data: URL. Returns { mediaType, params, body, seed } where body is
  // the decoded text and seed is the BR64:/GZ64: chunk extracted from the
  // body's <script id="seed"> element if present (the self-extracting shape
  // produced by text.pack with packed='data-url'). Returns null if the URL
  // doesn't parse as data:.
  text.fromDataUrl = url => {
    if (typeof url !== 'string' || !url.startsWith('data:')) return null;
    const commaIdx = url.indexOf(',');
    if (commaIdx === -1) return null;

    const header = url.slice(5, commaIdx);
    const encodedBody = url.slice(commaIdx + 1);
    const parts = header.split(';');
    const mediaType = parts[0] || 'text/plain';
    const isBase64 = parts.includes('base64');

    const params = {};
    for (const p of parts.slice(1)) {
      if (p === 'base64') continue;
      const eq = p.indexOf('=');
      if (eq === -1) params[p] = true;
      else params[p.slice(0, eq)] = p.slice(eq + 1);
    }

    let body;
    try {
      body = isBase64
        ? window.GH.decode(encodedBody)
        : decodeURIComponent(encodedBody);
    } catch {
      return null;
    }

    let seed = null;
    let seedRaw = null;
    if (mediaType.startsWith('text/html')) {
      try {
        const doc = new DOMParser().parseFromString(body, 'text/html');
        const seedEl = doc.getElementById('seed');
        if (seedEl) {
          const seedText = seedEl.textContent.trim();
          seedRaw = seedText;
          if (text.detectCompressionType(seedText)) seed = seedText;
        }
      } catch {}
    }

    return { mediaType, params, body, seed, seedRaw };
  };

  // Snippets parameterized by prefix length, target option, and alg. Used by
  // text.pack() to build self-contained `javascript:` URLs (bookmarklet) and
  // `data:text/html` URLs (self-extracting) that decompress and run their
  // payload.
  text.templates = {
    brotliDecomp: n => `const m=await(await import('https://unpkg.com/brotli-wasm@3.0.0/index.web.js?module')).default;const b=atob(s.slice(${n}));const a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);const d=new TextDecoder().decode(m.decompress(a));`,
    gzipDecomp:   n => `const d=new TextDecoder().decode(new Uint8Array(await new Response(new Blob([Uint8Array.from(atob(s.slice(${n})),c=>c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()));`,
    jsExec:       () => 'eval(d)',
    htmlExec:     popup => `const w=window.open('','_blank'${popup ? ",'width=800,height=600'" : ""});w.document.write(d);w.document.close()`,
    // Self-extracting data:text/html shell. Holds the BR64:/GZ64: seed in
    // <script id="seed" type="text/plain"> so it can never execute, then
    // reuses brotliDecomp/gzipDecomp to decompress and document.write the
    // result. __SEED__ is replaced with the actual prefixed payload at pack
    // time. type="text/plain" is defensive — guarantees the seed bytes are
    // inert even if the shell is malformed.
    dataShell: ({ alg, prefixLen }) => {
      const decomp = alg === 'brotli' ? text.templates.brotliDecomp(prefixLen)
                                      : text.templates.gzipDecomp(prefixLen);
      return `<!doctype html><meta charset="utf-8"><title>Compressed</title><script id="seed" type="text/plain">__SEED__</script><script>(async()=>{try{const s=document.getElementById('seed').textContent.trim();${decomp}document.open();document.write(d);document.close()}catch(e){document.body.innerText='Decompression error: '+e.message}})()</script>`;
    },
  };

  // Unwraps every recognized layer and returns the fully decoded payload along
  // with a wrapper description. Layers handled: outer `data:` URL, inner
  // BR64:/GZ64: chunk (top-level or inside a data URL's seed). Round-trip
  // property: assess(pack(payload, {packed:'data-url'})).raw === payload, for
  // both compressed and plain variants. `compChunk` holds the BR64:/GZ64:
  // chunk text when an inner compression layer is present — pass it to
  // text.pack to re-emit the wrapper without re-wrapping the input.
  // isJavaScript and sizes.brotli are null when their library did not load.
  text.assess = async input => (await measure(input)).info;
  const measure = async input => {
    let raw = input;
    let inner = null;
    let outer = null;
    let dataUrl = null;
    let error = null;
    let compChunk = null;

    const trimmed = typeof input === 'string' ? input.trim() : '';

    if (trimmed.startsWith('data:')) {
      outer = 'dataUrl';
      const parsed = text.fromDataUrl(trimmed);
      if (!parsed) {
        error = 'Malformed data URL';
        raw = input;
      } else {
        const header = trimmed.slice(5, trimmed.indexOf(','));
        const encoding = header.split(';').includes('base64') ? 'base64' : 'urlencoded';
        dataUrl = {
          mediaType: parsed.mediaType,
          params: parsed.params,
          encoding,
          bodySize: parsed.body.length
        };
        if (parsed.seed) {
          const det = text.detectCompressionType(parsed.seed);
          inner = { alg: det.alg, label: det.label };
          compChunk = parsed.seed;
          raw = det.alg === 'brotli' ? await brotli.decompress(parsed.seed)
                                     : await gzip.decompress(parsed.seed);
        } else {
          raw = parsed.body;
        }
      }
    } else {
      const det = text.detectCompressionType(trimmed);
      if (det) {
        inner = { alg: det.alg, label: det.label };
        compChunk = trimmed;
        raw = det.alg === 'brotli' ? await brotli.decompress(trimmed)
                                   : await gzip.decompress(trimmed);
      }
    }

    const isJavaScript = await acorn.isJS(raw);
    const bodies = {
      brotli: await brotli.compressRaw(raw).catch(e => { window.__note?.(e, { where: 'kits/compression.js', why: 'the Brotli size is unknown' }); return null; }),
      gzip: await gzip.compressRaw(raw),
    };
    const info = {
      raw,
      isCompressed: !!inner,
      compAlg: inner?.alg ?? null,
      compChunk,
      wrapper: { outer, inner, dataUrl, error },
      isJavaScript,
      sizes: { raw: raw.length, brotli: bodies.brotli && brotli.wrap(bodies.brotli).length, gzip: gzip.wrap(bodies.gzip).length }
    };
    return { info, bodies };
  };

  // A browser drops line breaks and tabs from a javascript: address and decodes
  // its % signs, so what is put into one has those four written as escapes.
  const inAddress = s => s.replace(/[%\r\n\t]/g, encodeURIComponent);

  // packed: 'none' | 'bookmarklet' | 'data-url'. target: 'popup' | 'tab',
  // for a bookmarklet alone.
  // alg: 'brotli' | 'gzip' — only consulted when packed === 'data-url' and the
  // content has no BR64:/GZ64: prefix; explicit alg triggers the prefixless
  // shell wrap (content is treated as bare base64 of compressed bytes).
  text.pack = (content, opts = {}) => {
    const { isJavaScript = false, target = 'popup', packed = 'bookmarklet', alg } = opts;

    const mkResult = packingSegments => ({
      packingSegments,
      output: packingSegments.map(s => s.v).join('')
    });

    if (packed === 'none') {
      return mkResult([{ t: 'payload', v: content }]);
    }

    const det = text.detectCompressionType(content);

    if (packed === 'data-url') {
      const prefix = 'data:text/html;charset=utf-8;base64,';
      let html;
      if (det) {
        html = text.templates.dataShell({ alg: det.alg, prefixLen: det.prefixLen }).replace('__SEED__', () => content);
      } else if (alg === 'brotli' || alg === 'gzip') {
        html = text.templates.dataShell({ alg, prefixLen: 0 }).replace('__SEED__', () => content);
      } else {
        html = content;
      }
      return mkResult([
        { t: 'packing', v: prefix },
        { t: 'payload', v: window.GH.toBase64(html) }
      ]);
    }

    // packed === 'bookmarklet'
    const popupFlag = target === 'popup';

    if (det) {
      const decomp = det.alg === 'brotli' ? text.templates.brotliDecomp(det.prefixLen)
                                          : text.templates.gzipDecomp(det.prefixLen);
      const exec = isJavaScript ? text.templates.jsExec() : text.templates.htmlExec(popupFlag);
      return mkResult([
        { t: 'packing', v: `javascript:(async function(){const s='` },
        { t: 'payload', v: inAddress(content.replace(/[\\']/g, '\\$&')) },  // a label may hold either
        { t: 'packing', v: `';try{${decomp}console.log('Decompressed content:\\n',d);${exec}}catch(e){console.error(e)}})();` }
      ]);
    }

    if (isJavaScript) {
      return mkResult([
        { t: 'packing', v: 'javascript:(()=>{' },
        { t: 'payload', v: inAddress(content) },
        { t: 'packing', v: '%0A})()' }  // on its own line, clear of a last line that is a comment
      ]);
    }

    const winOpts = popupFlag ? ",'width=600,height=400'" : '';
    return mkResult([
      { t: 'packing', v: `javascript:(()=>{const w=window.open('','_blank'${winOpts});w.document.write(` },
      { t: 'payload', v: inAddress(JSON.stringify(content)) },
      { t: 'packing', v: ');w.document.close()})()' }
    ]);
  };

  // packed/target match text.pack.
  text.process = async (input, opts = {}) => {
    const { compressed = true, packed = 'bookmarklet', alg = 'brotli', target, label = '' } = opts;
    const { info, bodies } = await measure(input);

    if (info.wrapper.error) throw new Error(info.wrapper.error);
    if (packed === 'bookmarklet' && info.isJavaScript === null) throw new Error('The JavaScript parser did not load, so a bookmarklet cannot be made.');

    const kit = alg === 'gzip' ? gzip : brotli;
    const work = !compressed ? info.raw : info.compChunk
      ?? kit.wrap(bodies[alg] ?? await kit.compressRaw(info.raw), label);

    const parcel = text.pack(work, { isJavaScript: info.isJavaScript, target, packed });
    return { ...info, outAlg: alg, ...parcel, outSize: parcel.output.length };
  };

  // ============== REGISTER ==============
  window.compression = { brotli, gzip, acorn, text };
})();
