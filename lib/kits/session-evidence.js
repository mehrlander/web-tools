// Lossless local-session evidence, inflated only when a full record is opened.
// Conversation prose and summary metadata remain readable without this step.
(() => {
  const FORMAT = 'local-evidence-gzip/1';
  const FIELDS = new Set(['source_items', 'source_revisions', 'calls', 'usage_ledger',
    'thinking', 'responses', 'events', 'tool_results', 'turns', 'source_metadata', 'source_catalog']);
  const KEYS = new Set(['format', 'fields', 'original_bytes', 'compressed_bytes', 'sha256']);
  const CHUNK_FORMAT = 'local-evidence-chunk/1';
  const CHUNK_BYTES = 16 * 1024 * 1024;
  const HEX = /^[a-f0-9]{64}$/;
  const CHUNK_PATH = /^sessions\/evidence\/([a-f0-9]{64})\.json$/;
  const PENDING = new WeakMap();

  function packedFields(record) {
    const fields = record?.evidence_encoding?.fields;
    return Array.isArray(fields) ? fields.filter(field => FIELDS.has(field)) : [];
  }

  function exactKeys(value, keys) {
    return value && typeof value === 'object' && !Array.isArray(value)
      && Object.keys(value).length === keys.size && Object.keys(value).every(key => keys.has(key));
  }

  function base64(value, label) {
    if (typeof value !== 'string' || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value))
      throw new Error(label + ' metadata is invalid.');
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    if (value.endsWith('==') && (alphabet.indexOf(value.at(-3)) & 15)
        || value.endsWith('=') && !value.endsWith('==') && (alphabet.indexOf(value.at(-2)) & 3))
      throw new Error(label + ' base64 is not canonical.');
    return window.GzPayload.fromB64url(value);
  }

  async function hash(bytes, algorithm = 'SHA-256') {
    const subtle = globalThis.crypto?.subtle || window.crypto?.subtle;
    if (!subtle) throw new Error('Session evidence verification is unavailable.');
    const digest = new Uint8Array(await subtle.digest(algorithm, bytes));
    return Array.from(digest, value => value.toString(16).padStart(2, '0')).join('');
  }

  function rawBytes(value) {
    if (typeof value === 'string') return new TextEncoder().encode(value);
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    throw new Error('Session evidence chunk did not return raw bytes or text.');
  }

  // Check object keys before JSON.parse can discard duplicates, including keys
  // that use different JSON escape spellings. Values remain native JSON data.
  function parseUnique(text) {
    let at = 0;
    const white = () => { while (/\s/.test(text[at] || '') && at < text.length) at++; };
    function string(key = false) {
      const start = at++;
      let end = text.indexOf('"', at);
      while (end >= 0) {
        let slash = end - 1;
        while (slash >= start && text[slash] === '\\') slash--;
        if ((end - 1 - slash) % 2 === 0) {
          at = end + 1;
          return key ? JSON.parse(text.slice(start, at)) : undefined;
        }
        end = text.indexOf('"', end + 1);
      }
      throw new Error('Session evidence JSON contains an unfinished string.');
    }
    function value() {
      white();
      if (text[at] === '{') {
        at++; white();
        const keys = new Set();
        if (text[at] === '}') { at++; return; }
        while (at < text.length) {
          white();
          if (text[at] !== '"') throw new Error('Session evidence JSON object key is invalid.');
          const key = string(true);
          if (keys.has(key)) throw new Error('Session evidence JSON contains a duplicate key.');
          keys.add(key); white();
          if (text[at++] !== ':') throw new Error('Session evidence JSON object is invalid.');
          value(); white();
          if (text[at] === '}') { at++; return; }
          if (text[at++] !== ',') throw new Error('Session evidence JSON object is invalid.');
        }
      } else if (text[at] === '[') {
        at++; white();
        if (text[at] === ']') { at++; return; }
        while (at < text.length) {
          value(); white();
          if (text[at] === ']') { at++; return; }
          if (text[at++] !== ',') throw new Error('Session evidence JSON array is invalid.');
        }
      } else if (text[at] === '"') string();
      else {
        const start = at;
        while (at < text.length && !/[\s,\]}]/.test(text[at])) at++;
        if (at === start) throw new Error('Session evidence JSON value is invalid.');
      }
    }
    value(); white();
    if (at !== text.length) throw new Error('Session evidence JSON has trailing content.');
    return JSON.parse(text);
  }

  function chunkLoader(client) {
    return async descriptor => {
      if (typeof descriptor?.blob !== 'string' || !/^[a-f0-9]{40}$/.test(descriptor.blob))
        throw new Error('Session evidence chunk blob identity is invalid.');
      const blob = await client.req('git/blobs/' + descriptor.blob);
      if (!blob || typeof blob.content !== 'string' || blob.sha && blob.sha !== descriptor.blob)
        throw new Error('Session evidence chunk blob identity does not match.');
      return window.GH.decodeBytes(blob.content);
    };
  }

  async function chunkBytes(descriptor, load_chunk) {
    const path = CHUNK_PATH.exec(descriptor.path);
    const raw = rawBytes(await load_chunk(descriptor));
    if (await hash(raw) !== path[1]) throw new Error('Session evidence chunk path checksum does not match.');
    const header = new TextEncoder().encode('blob ' + raw.byteLength + '\0');
    const gitBytes = new Uint8Array(header.byteLength + raw.byteLength);
    gitBytes.set(header); gitBytes.set(raw, header.byteLength);
    if (await hash(gitBytes, 'SHA-1') !== descriptor.blob)
      throw new Error('Session evidence chunk Git blob identity does not match.');
    const sidecar = parseUnique(new TextDecoder('utf-8', { fatal: true }).decode(raw));
    if (!exactKeys(sidecar, new Set(['format', 'sha256', 'bytes', 'payload']))
        || sidecar.format !== CHUNK_FORMAT || sidecar.sha256 !== descriptor.sha256 || sidecar.bytes !== descriptor.bytes)
      throw new Error('Session evidence chunk metadata does not match.');
    const bytes = base64(sidecar.payload, 'Session evidence chunk');
    if (bytes.byteLength !== descriptor.bytes || await hash(bytes) !== descriptor.sha256)
      throw new Error('Session evidence chunk content checksum or size does not match.');
    return bytes;
  }

  async function decode(record, options = {}) {
    if (!record || !Object.hasOwn(record, 'evidence_encoding')) return record;
    if (PENDING.has(record)) return PENDING.get(record);
    const promise = unpack(record, options);
    PENDING.set(record, promise);
    promise.catch(() => { if (PENDING.get(record) === promise) PENDING.delete(record); });
    return promise;
  }

  async function unpack(record, { load_chunk } = {}) {
    const encoding = record.evidence_encoding;
    if (!encoding || encoding.format !== FORMAT) throw new Error('Unsupported session evidence encoding.');
    const inline = Object.hasOwn(encoding, 'payload'), chunked = Object.hasOwn(encoding, 'chunks');
    if (inline === chunked || !exactKeys(encoding, new Set([...KEYS, inline ? 'payload' : 'chunks'])))
      throw new Error('Session evidence metadata is invalid.');
    const fields = encoding.fields;
    if (!Array.isArray(fields) || !fields.length || new Set(fields).size !== fields.length
        || fields.some(field => !FIELDS.has(field) || Object.hasOwn(record, field)))
      throw new Error('Session evidence fields do not match the record.');
    if (!Number.isSafeInteger(encoding.original_bytes) || encoding.original_bytes < 1
        || !Number.isSafeInteger(encoding.compressed_bytes) || encoding.compressed_bytes < 1
        || !HEX.test(encoding.sha256 || ''))
      throw new Error('Session evidence metadata is invalid.');
    if (!window.GzPayload) {
      if (!window.gh?.load) throw new Error('Session evidence decompression is unavailable.');
      await window.gh.load('kits/gz-payload.js');
    }
    let compressed;
    if (inline) compressed = base64(encoding.payload, 'Session evidence');
    else {
      if (!Array.isArray(encoding.chunks) || !encoding.chunks.length)
        throw new Error('Session evidence chunk list is invalid.');
      let size = 0;
      for (const descriptor of encoding.chunks) {
        if (!exactKeys(descriptor, new Set(['path', 'sha256', 'bytes', 'blob']))
            || typeof descriptor.path !== 'string' || !CHUNK_PATH.test(descriptor.path)
            || typeof descriptor.sha256 !== 'string' || !HEX.test(descriptor.sha256)
            || typeof descriptor.blob !== 'string' || !/^[a-f0-9]{40}$/.test(descriptor.blob)
            || !Number.isSafeInteger(descriptor.bytes) || descriptor.bytes < 0 || descriptor.bytes > CHUNK_BYTES)
          throw new Error('Session evidence chunk descriptor is invalid.');
        size += descriptor.bytes;
      }
      if (!Number.isSafeInteger(size) || size !== encoding.compressed_bytes)
        throw new Error('Session evidence compressed size does not match.');
      if (typeof load_chunk !== 'function') throw new Error('Session evidence chunk loader is unavailable.');
      const parts = [];
      for (const descriptor of encoding.chunks) parts.push(await chunkBytes(descriptor, load_chunk));
      // A Blob preserves order and repeated parts without another full-sized
      // JavaScript concatenation buffer before the gzip stream is inflated.
      compressed = new Blob(parts);
    }
    if ((compressed.byteLength ?? compressed.size) !== encoding.compressed_bytes)
      throw new Error('Session evidence compressed size does not match.');
    const bytes = await window.GzPayload.gunzipBytes(compressed, { maxBytes: encoding.original_bytes });
    if (bytes.byteLength !== encoding.original_bytes)
      throw new Error('Session evidence original size does not match.');
    const actual = await hash(bytes);
    if (actual !== encoding.sha256) throw new Error('Session evidence checksum does not match.');
    const data = parseUnique(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!data || Array.isArray(data) || typeof data !== 'object'
        || Object.keys(data).length !== fields.length
        || fields.some(field => !Object.hasOwn(data, field)))
      throw new Error('Session evidence payload fields do not match.');
    const descriptors = Object.getOwnPropertyDescriptors(record);
    delete descriptors.evidence_encoding;
    const full = Object.defineProperties({}, descriptors);
    for (const field of fields) full[field] = data[field];
    return full;
  }

  window.SessionEvidence = { FORMAT, packedFields, decode, chunkLoader };
})();
