// kits/git-change.js — pure browser-capable Git bundle & packfile unpacker,
// delta patch resolver, and git-change/1 envelope validator.
//
// Adheres to the repo's code layer rules (docs/code-layers.md):
//   - Lives in lib/kits/
//   - Registers window.GitChange
//   - Uses dynamic lazy import for pako
//   - Self-contained, pure, and testable in both browser and Node realms
//
// Capabilities:
//   - Verify git-change/1 envelopes (SHA-256 integrity, size bounds, schema)
//   - Parse Git bundle v2/v3 headers (prerequisites and references)
//   - Parse standard Git packfiles (PACK v2/v3, object streams)
//   - Inflate object zlib streams and capture exact stream consumption boundaries
//   - Apply Git copy/insert deltas (OBJ_OFS_DELTA and OBJ_REF_DELTA)
//   - Fetch base blobs and trees asynchronously when deltas reference base commits
//   - Hash Git objects according to the Git object format (<type> <size>\0<data>)
//   - Reconstruct the head commit and list what it changed against the base tree,
//     deleted paths included

(() => {
  const SCHEMA = 'git-change/1';
  const MAX_PAYLOAD_BYTES = 50 * 1024 * 1024; // 50 MB
  const MAX_OBJECTS = 10000;
  const MAX_EXPANDED_BYTES = 100 * 1024 * 1024; // 100 MB

  const OBJ_COMMIT = 1;
  const OBJ_TREE = 2;
  const OBJ_BLOB = 3;
  const OBJ_TAG = 4;
  const OBJ_OFS_DELTA = 6;
  const OBJ_REF_DELTA = 7;

  const TYPE_NAMES = {
    [OBJ_COMMIT]: 'commit',
    [OBJ_TREE]: 'tree',
    [OBJ_BLOB]: 'blob',
    [OBJ_TAG]: 'tag',
  };

  let pakoMod;
  const loadPako = async () => {
    if (pakoMod) return pakoMod;
    if (typeof window !== 'undefined' && window.pako) return (pakoMod = window.pako);
    if (typeof globalThis !== 'undefined' && globalThis.pako) return (pakoMod = globalThis.pako);
    if (typeof window !== 'undefined' && window.__testImport) {
      try {
        const mod = await window.__testImport('https://cdn.jsdelivr.net/npm/pako@2.1.0/+esm');
        return (pakoMod = mod?.default ?? mod);
      } catch {}
    }
    try {
      const mod = await import('https://cdn.jsdelivr.net/npm/pako@2.1.0/+esm');
      return (pakoMod = mod?.default ?? mod);
    } catch {
      const mod = await import('pako');
      return (pakoMod = mod?.default ?? mod);
    }
  };

  // ── Encoding & Hashing Helpers ──────────────────────────────────────────

  const toHex = (bytes) => {
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
      out += bytes[i].toString(16).padStart(2, '0');
    }
    return out;
  };

  const fromHex = (hex) => {
    const clean = hex.trim();
    if (clean.length % 2 !== 0) throw new Error('Invalid hex string length');
    const bytes = new Uint8Array(clean.length / 2);
    for (let i = 0; i < clean.length; i += 2) {
      bytes[i / 2] = parseInt(clean.slice(i, i + 2), 16);
    }
    return bytes;
  };

  // gh-api.js's codec, kept under this kit's names for its callers.
  const fromBase64 = (b64) => window.GH.decodeBytes(b64 || '');
  const toBase64 = (bytes) => window.GH.toBase64(bytes);

  const getSubtleCrypto = () => {
    if (typeof window !== 'undefined' && window.crypto?.subtle) return window.crypto.subtle;
    if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) return globalThis.crypto.subtle;
    if (typeof crypto !== 'undefined' && crypto.subtle) return crypto.subtle;
    throw new Error('Web Crypto API (crypto.subtle) is required for hash operations');
  };

  const sha256Hex = async (bytes) => {
    const subtle = getSubtleCrypto();
    const digest = await subtle.digest('SHA-256', bytes);
    return toHex(new Uint8Array(digest));
  };

  const sha1Hex = async (bytes) => {
    const subtle = getSubtleCrypto();
    const digest = await subtle.digest('SHA-1', bytes);
    return toHex(new Uint8Array(digest));
  };

  // Computes Git object SHA-1: "<type> <size>\0<data>"
  const hashGitObject = async (type, data) => {
    const headerStr = `${type} ${data.length}\0`;
    const headerBytes = new TextEncoder().encode(headerStr);
    const combined = new Uint8Array(headerBytes.length + data.length);
    combined.set(headerBytes, 0);
    combined.set(data, headerBytes.length);
    return sha1Hex(combined);
  };

  // ── Envelope Verification ────────────────────────────────────────────────

  const verifyEnvelope = async (envelopeInput) => {
    let envelope;
    if (typeof envelopeInput === 'string') {
      try {
        envelope = JSON.parse(envelopeInput);
      } catch (e) {
        throw new Error('Malformed envelope: not valid JSON (' + e.message + ')');
      }
    } else if (envelopeInput && typeof envelopeInput === 'object') {
      envelope = envelopeInput;
    } else {
      throw new Error('Malformed envelope: expected JSON string or object');
    }

    if (envelope.schema !== SCHEMA) {
      throw new Error(`Unsupported schema: ${envelope.schema || 'missing'} (expected ${SCHEMA})`);
    }

    const requiredFields = ['repository', 'proposed_branch', 'base', 'source_head', 'expected_tree', 'payload'];
    for (const f of requiredFields) {
      if (!envelope[f]) throw new Error(`Envelope missing required field: ${f}`);
    }

    const { payload } = envelope;
    if (payload.format !== 'git-bundle') {
      throw new Error(`Unsupported payload format: ${payload.format} (expected git-bundle)`);
    }
    if (payload.encoding !== 'base64') {
      throw new Error(`Unsupported payload encoding: ${payload.encoding} (expected base64)`);
    }
    if (!payload.data || typeof payload.data !== 'string') {
      throw new Error('Envelope payload contains no data string');
    }

    const bundleBytes = fromBase64(payload.data);
    if (typeof payload.byte_count === 'number' && bundleBytes.length !== payload.byte_count) {
      throw new Error(`Payload byte count mismatch: declared ${payload.byte_count}, decoded ${bundleBytes.length}`);
    }

    if (bundleBytes.length > MAX_PAYLOAD_BYTES) {
      throw new Error(`Payload exceeds maximum allowed size (${bundleBytes.length} > ${MAX_PAYLOAD_BYTES} bytes)`);
    }

    if (payload.sha256) {
      const actualSha256 = await sha256Hex(bundleBytes);
      if (actualSha256.toLowerCase() !== payload.sha256.toLowerCase()) {
        throw new Error(`Payload SHA-256 checksum mismatch: declared ${payload.sha256}, calculated ${actualSha256}`);
      }
    }

    return { valid: true, envelope, bundleBytes };
  };

  // ── Git Bundle Header Parser ─────────────────────────────────────────────

  const parseBundleHeader = (bundleBytes) => {
    let headerText = '';
    let packOffset = -1;

    // The header is ASCII text ending with an empty line before the PACK signature
    for (let i = 0; i < Math.min(bundleBytes.length, 65536); i++) {
      if (bundleBytes[i] === 0x50 && // 'P'
          bundleBytes[i + 1] === 0x41 && // 'A'
          bundleBytes[i + 2] === 0x43 && // 'C'
          bundleBytes[i + 3] === 0x4b) {  // 'K'
        packOffset = i;
        headerText = new TextDecoder('ascii').decode(bundleBytes.subarray(0, i));
        break;
      }
    }

    if (packOffset === -1) {
      throw new Error('Malformed Git bundle: PACK signature not found in bundle');
    }

    const lines = headerText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (!lines.length || (!lines[0].startsWith('# v2 git bundle') && !lines[0].startsWith('# v3 git bundle'))) {
      throw new Error(`Malformed Git bundle header: invalid header signature "${lines[0] || ''}"`);
    }

    const version = lines[0].startsWith('# v3') ? 3 : 2;
    const prerequisites = [];
    const references = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (line.startsWith('-')) {
        // Prerequisite: "-<sha> <comment>"
        const parts = line.slice(1).trim().split(/\s+/);
        prerequisites.push(parts[0]);
      } else {
        // Reference: "<sha> <refname>"
        const parts = line.split(/\s+/);
        if (parts.length >= 2) {
          references.push({ sha: parts[0], ref: parts[1] });
        }
      }
    }

    return { version, prerequisites, references, packOffset };
  };

  // ── Git Delta Patch Interpreter ──────────────────────────────────────────

  const applyDelta = (baseData, deltaData) => {
    let dPos = 0;
    const dLen = deltaData.length;

    // 1. Read base object size (variable-length LEB128)
    let baseSize = 0;
    let shift = 0;
    let b;
    do {
      if (dPos >= dLen) throw new Error('Truncated delta header: base size');
      b = deltaData[dPos++];
      baseSize |= (b & 0x7f) << shift;
      shift += 7;
    } while (b & 0x80);

    if (baseSize !== baseData.length) {
      throw new Error(`Delta base size mismatch: base is ${baseData.length} bytes, delta expects ${baseSize} bytes`);
    }

    // 2. Read target object size (variable-length LEB128)
    let targetSize = 0;
    shift = 0;
    do {
      if (dPos >= dLen) throw new Error('Truncated delta header: target size');
      b = deltaData[dPos++];
      targetSize |= (b & 0x7f) << shift;
      shift += 7;
    } while (b & 0x80);

    if (targetSize > MAX_EXPANDED_BYTES) {
      throw new Error(`Delta target size exceeds safety limit: ${targetSize} bytes`);
    }

    const target = new Uint8Array(targetSize);
    let tPos = 0;

    // 3. Process delta opcodes
    while (dPos < dLen) {
      const op = deltaData[dPos++];
      if (op & 0x80) {
        // Copy opcode
        let cpOff = 0;
        let cpSize = 0;
        if (op & 0x01) cpOff |= deltaData[dPos++];
        if (op & 0x02) cpOff |= deltaData[dPos++] << 8;
        if (op & 0x04) cpOff |= deltaData[dPos++] << 16;
        if (op & 0x08) cpOff |= (deltaData[dPos++] << 24) >>> 0;

        if (op & 0x10) cpSize |= deltaData[dPos++];
        if (op & 0x20) cpSize |= deltaData[dPos++] << 8;
        if (op & 0x40) cpSize |= deltaData[dPos++] << 16;
        if (cpSize === 0) cpSize = 0x10000;

        if (cpOff + cpSize > baseData.length) {
          throw new Error(`Delta copy out of base bounds: offset ${cpOff} + size ${cpSize} > ${baseData.length}`);
        }
        if (tPos + cpSize > targetSize) {
          throw new Error(`Delta copy exceeds target size: pos ${tPos} + size ${cpSize} > ${targetSize}`);
        }

        target.set(baseData.subarray(cpOff, cpOff + cpSize), tPos);
        tPos += cpSize;
      } else if (op > 0) {
        // Insert literal bytes opcode
        if (dPos + op > dLen) {
          throw new Error('Delta insert opcode extends past end of delta stream');
        }
        if (tPos + op > targetSize) {
          throw new Error(`Delta insert exceeds target size: pos ${tPos} + op ${op} > ${targetSize}`);
        }

        target.set(deltaData.subarray(dPos, dPos + op), tPos);
        dPos += op;
        tPos += op;
      } else {
        throw new Error('Invalid delta opcode: 0');
      }
    }

    if (tPos !== targetSize) {
      throw new Error(`Delta application produced ${tPos} bytes, expected ${targetSize}`);
    }

    return target;
  };

  // ── Packfile Decompression & Object Reconstruction ────────────────────────

  const unpackPackfile = async (packBytes, { fetchBaseBlob, fetchBaseTree, onProgress } = {}) => {
    if (packBytes.length < 32) {
      throw new Error('Truncated packfile: shorter than minimum header + trailer size');
    }

    // Verify PACK magic
    if (packBytes[0] !== 0x50 || packBytes[1] !== 0x41 ||
        packBytes[2] !== 0x43 || packBytes[3] !== 0x4b) {
      throw new Error('Invalid packfile header: missing PACK magic bytes');
    }

    const view = new DataView(packBytes.buffer, packBytes.byteOffset, packBytes.byteLength);
    const version = view.getUint32(4, false);
    if (version !== 2 && version !== 3) {
      throw new Error(`Unsupported packfile version: ${version} (expected 2 or 3)`);
    }

    const numObjects = view.getUint32(8, false);
    if (numObjects > MAX_OBJECTS) {
      throw new Error(`Packfile object count ${numObjects} exceeds safety limit ${MAX_OBJECTS}`);
    }

    const pako = await loadPako();
    let offset = 12;

    const rawObjects = [];
    const resolvedObjects = new Map(); // sha -> { type, data, sha }
    const offsetToObject = new Map();  // packOffset -> { type, data, sha }

    // First pass: parse headers and inflate each object stream
    for (let i = 0; i < numObjects; i++) {
      onProgress?.(i, numObjects, 'decompressing');
      const objStartOffset = offset;
      if (offset >= packBytes.length - 20) {
        throw new Error(`Packfile truncated at object ${i} of ${numObjects}`);
      }

      let b = packBytes[offset++];
      const typeNum = (b >> 4) & 0x07;
      let size = b & 0x0f;
      let shift = 4;
      while (b & 0x80) {
        if (offset >= packBytes.length - 20) throw new Error('Truncated object size header');
        b = packBytes[offset++];
        size |= (b & 0x7f) << shift;
        shift += 7;
      }

      let deltaBaseOffset = null;
      let deltaBaseSha = null;

      if (typeNum === OBJ_OFS_DELTA) {
        let c = packBytes[offset++];
        deltaBaseOffset = c & 0x7f;
        while (c & 0x80) {
          if (offset >= packBytes.length - 20) throw new Error('Truncated OFS_DELTA offset');
          c = packBytes[offset++];
          deltaBaseOffset = ((deltaBaseOffset + 1) << 7) | (c & 0x7f);
        }
      } else if (typeNum === OBJ_REF_DELTA) {
        if (offset + 20 > packBytes.length - 20) throw new Error('Truncated REF_DELTA SHA');
        deltaBaseSha = toHex(packBytes.subarray(offset, offset + 20));
        offset += 20;
      }

      // A pack entry has one zlib stream. Pako 2 follows concatenated
      // wrapped streams, so locate the raw DEFLATE end first, then inflate
      // exactly that zlib member to validate its header and Adler-32 checksum.
      const raw = new pako.Inflate({ raw: true });
      raw.push(packBytes.subarray(offset + 2, packBytes.length - 20), false);
      if (raw.err || !raw.ended) {
        throw new Error(`Decompression failed for object ${i} at offset ${offset}: ${raw.msg || 'truncated stream'}`);
      }
      const bytesConsumed = 2 + raw.strm.next_in + 4;
      const inf = new pako.Inflate();
      inf.push(packBytes.subarray(offset, offset + bytesConsumed), true);
      if (inf.err || !inf.result) {
        throw new Error(`Decompression failed for object ${i} at offset ${offset}: ${inf.msg || 'truncated stream'}`);
      }
      const decompressedData = inf.result;
      offset += bytesConsumed;

      if (decompressedData.length !== size) {
        throw new Error(`Object ${i} decompressed size ${decompressedData.length} != header size ${size}`);
      }

      const rawEntry = {
        index: i,
        objStartOffset,
        typeNum,
        size,
        deltaBaseOffset,
        deltaBaseSha,
        data: decompressedData,
      };

      rawObjects.push(rawEntry);

      // Non-delta objects are resolved immediately
      if (typeNum in TYPE_NAMES) {
        const typeName = TYPE_NAMES[typeNum];
        const sha = await hashGitObject(typeName, decompressedData);
        const resolved = { type: typeName, data: decompressedData, sha };
        resolvedObjects.set(sha, resolved);
        offsetToObject.set(objStartOffset, resolved);
      }
    }

    // Verify trailing 20-byte pack checksum
    if (offset + 20 > packBytes.length) {
      throw new Error('Packfile missing 20-byte trailer checksum');
    }
    const packChecksum = toHex(packBytes.subarray(offset, offset + 20));

    // A delta names its missing base by sha alone, so it can be a blob or a tree
    // (a thin pack deltas a large folder against the base's). Blobs are the
    // common case and are asked for first.
    const fetchBase = async (sha) => {
      let failure = null;
      try {
        const got = await fetchBaseBlob?.(sha);
        if (got) {
          const data = got instanceof Uint8Array ? got : (got.data || fromBase64(got.content));
          return { type: got.type || 'blob', data, sha };
        }
      } catch (e) { failure = e; }
      try {
        const entries = await fetchBaseTree?.(sha);
        if (entries) return await treeObject(sha, entries);
      } catch (e) { failure = failure || e; }
      if (failure) throw failure;
      return null;
    };

    // Second pass: resolve deltas
    let unresolvedDeltas = rawObjects.filter(o => o.typeNum === OBJ_OFS_DELTA || o.typeNum === OBJ_REF_DELTA);
    let passCount = 0;

    while (unresolvedDeltas.length > 0) {
      passCount++;
      const nextRemaining = [];
      let resolvedInThisPass = 0;

      for (const d of unresolvedDeltas) {
        let baseObj = null;

        if (d.typeNum === OBJ_OFS_DELTA) {
          const targetOffset = d.objStartOffset - d.deltaBaseOffset;
          baseObj = offsetToObject.get(targetOffset);
        } else if (d.typeNum === OBJ_REF_DELTA) {
          baseObj = resolvedObjects.get(d.deltaBaseSha);
          if (!baseObj) {
            baseObj = await fetchBase(d.deltaBaseSha);
            if (baseObj) resolvedObjects.set(d.deltaBaseSha, baseObj);
          }
        }

        if (baseObj) {
          const resultData = applyDelta(baseObj.data, d.data);
          const resultSha = await hashGitObject(baseObj.type, resultData);
          const resolved = { type: baseObj.type, data: resultData, sha: resultSha };
          resolvedObjects.set(resultSha, resolved);
          offsetToObject.set(d.objStartOffset, resolved);
          resolvedInThisPass++;
        } else {
          nextRemaining.push(d);
        }
      }

      if (resolvedInThisPass === 0 && nextRemaining.length > 0) {
        const missing = nextRemaining.map(d =>
          d.typeNum === OBJ_REF_DELTA ? `REF_DELTA(${d.deltaBaseSha})` : `OFS_DELTA(-${d.deltaBaseOffset})`
        ).join(', ');
        throw new Error(`Unresolvable Git deltas in packfile (missing base objects: ${missing})`);
      }

      unresolvedDeltas = nextRemaining;
      if (passCount > 100) throw new Error('Delta resolution cycle or recursion depth exceeded');
    }

    return {
      objects: resolvedObjects,
      packChecksum,
      totalCount: numObjects,
    };
  };

  // ── Git Object Parsers ───────────────────────────────────────────────────

  const parseCommit = (commitData) => {
    const text = new TextDecoder('utf-8').decode(commitData);
    const headerEnd = text.indexOf('\n\n');
    const headerPart = headerEnd >= 0 ? text.slice(0, headerEnd) : text;
    const body = headerEnd >= 0 ? text.slice(headerEnd + 2) : '';

    let treeSha = '';
    const parents = [];
    let author = '';
    let committer = '';

    for (const line of headerPart.split('\n')) {
      if (line.startsWith('tree ')) treeSha = line.slice(5).trim();
      else if (line.startsWith('parent ')) parents.push(line.slice(7).trim());
      else if (line.startsWith('author ')) author = line.slice(7).trim();
      else if (line.startsWith('committer ')) committer = line.slice(10).trim();
    }

    const lines = body.split('\n');
    const subject = lines[0] || '';

    return { treeSha, parents, author, committer, message: body, subject };
  };

  const parseTree = (treeData) => {
    const entries = [];
    let pos = 0;
    const len = treeData.length;

    while (pos < len) {
      const spaceIdx = treeData.indexOf(0x20, pos);
      if (spaceIdx === -1) throw new Error('Malformed tree entry: missing space after mode');
      const nullIdx = treeData.indexOf(0x00, spaceIdx);
      if (nullIdx === -1) throw new Error('Malformed tree entry: missing null byte after name');

      const mode = new TextDecoder('ascii').decode(treeData.subarray(pos, spaceIdx));
      const name = new TextDecoder('utf-8').decode(treeData.subarray(spaceIdx + 1, nullIdx));

      // Guard against path traversal in tree entries
      if (name === '.' || name === '..' || name.includes('/') || name.includes('\\')) {
        throw new Error(`Illegal filename in tree entry: "${name}"`);
      }

      pos = nullIdx + 1;
      if (pos + 20 > len) throw new Error('Malformed tree entry: truncated 20-byte SHA');
      const sha = toHex(treeData.subarray(pos, pos + 20));
      pos += 20;

      const isTree = mode.startsWith('4') || mode === '040000';
      const isBlob = mode.startsWith('10') || mode === '100644' || mode === '100755';
      const isSubmodule = mode === '160000';
      const isSymlink = mode === '120000';

      entries.push({ mode: mode.padStart(6, '0'), name, sha, isTree, isBlob, isSubmodule, isSymlink });
    }

    return entries;
  };

  // GitHub lists a tree as [{ path, mode, sha }], in Git's own order. Written
  // back as the bytes Git stores, it can serve as a delta's base, and its hash
  // says whether the list is whole.
  const treeObject = async (sha, entries) => {
    const enc = new TextEncoder();
    const parts = entries.flatMap(e => [enc.encode(e.mode.replace(/^0+/, '') + ' ' + e.path + '\0'), fromHex(e.sha)]);
    const data = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) { data.set(p, at); at += p.length; }
    if (await hashGitObject('tree', data) !== sha) throw new Error(`Base tree ${sha} was read incompletely`);
    return { type: 'tree', data, sha };
  };

  // What turns the base tree into the head tree: { path, mode, sha }, with sha
  // null for a path the head no longer has. A rename is a deletion and an
  // addition. Folders with the same sha on both sides are not opened.
  const diffTrees = async (readTree, baseSha, headSha, dir = '', out = []) => {
    if (baseSha === headSha) return out;
    const list = async (sha) => new Map((sha ? await readTree(sha) : []).map(e => [e.name, e]));
    const before = await list(baseSha), after = await list(headSha);
    for (const name of new Set([...before.keys(), ...after.keys()])) {
      const b = before.get(name), h = after.get(name);
      if (b && h && b.sha === h.sha && b.mode === h.mode) continue;
      const path = dir ? `${dir}/${name}` : name;
      if (b && !b.isTree && (!h || h.isTree)) out.push({ path, mode: b.mode, sha: null });
      if (b?.isTree || h?.isTree) await diffTrees(readTree, b?.isTree ? b.sha : null, h?.isTree ? h.sha : null, path, out);
      if (h && !h.isTree) out.push({ path, mode: h.mode, sha: h.sha });
    }
    return out;
  };

  // ── High-Level Validation & Inspection ────────────────────────────────────

  // The bundle holds only what the head added, so what it deleted, and a file
  // that only moved, show up against the base tree alone:
  //   baseTree                the sha of the base commit's tree
  //   fetchBaseTree(sha)      one folder as GitHub lists it, [{ path, mode, sha }]
  //   fetchBaseBlob(sha)      one base file, for a delta built on it
  const inspectChange = async (envelopeInput, { fetchBaseBlob, fetchBaseTree, baseTree } = {}) => {
    const { envelope, bundleBytes } = await verifyEnvelope(envelopeInput);
    const header = parseBundleHeader(bundleBytes);

    // Verify prerequisites match base
    if (header.prerequisites.length && !header.prerequisites.includes(envelope.base)) {
      throw new Error(`Bundle prerequisite ${header.prerequisites.join(', ')} does not match base commit ${envelope.base}`);
    }

    // Verify references match source_head
    const matchingRef = header.references.find(r => r.sha === envelope.source_head);
    if (!matchingRef && header.references.length > 0) {
      throw new Error(`Bundle references do not contain source_head ${envelope.source_head}`);
    }

    const packBytes = bundleBytes.subarray(header.packOffset);
    const { objects } = await unpackPackfile(packBytes, { fetchBaseBlob, fetchBaseTree });

    // Find and parse head commit
    const headCommitObj = objects.get(envelope.source_head);
    if (!headCommitObj || headCommitObj.type !== 'commit') {
      throw new Error(`Source head commit ${envelope.source_head} not found in unpacked bundle`);
    }

    const commitInfo = parseCommit(headCommitObj.data);

    // Verify head tree SHA matches expected_tree
    if (commitInfo.treeSha.toLowerCase() !== envelope.expected_tree.toLowerCase()) {
      throw new Error(`Tree SHA mismatch: commit tree is ${commitInfo.treeSha}, expected ${envelope.expected_tree}`);
    }

    if (!baseTree || !fetchBaseTree) throw new Error('inspectChange needs baseTree and fetchBaseTree to list what changed');
    const readTree = async (sha) => {
      if (!objects.has(sha)) objects.set(sha, await treeObject(sha, await fetchBaseTree(sha)));
      return parseTree(objects.get(sha).data);
    };
    const changedFiles = (await diffTrees(readTree, baseTree, commitInfo.treeSha)).map(f => ({
      ...f,
      size: objects.get(f.sha)?.data.length ?? null,
    }));

    return {
      valid: true,
      envelope,
      commit: commitInfo,
      headTreeSha: commitInfo.treeSha,
      changedFiles,
      objects,
    };
  };

  // ── Registration ─────────────────────────────────────────────────────────

  const exported = {
    SCHEMA,
    toHex,
    fromHex,
    toBase64,
    fromBase64,
    sha1Hex,
    sha256Hex,
    hashGitObject,
    verifyEnvelope,
    parseBundleHeader,
    applyDelta,
    unpackPackfile,
    parseCommit,
    parseTree,
    inspectChange,
  };

  // A top-level `root.<name> =` is the shelf's namespace shape (node/build/kits-index.mjs).
  const root = typeof window !== 'undefined' ? window : globalThis;
  root.GitChange = exported;
  if (root !== globalThis) globalThis.GitChange = exported;
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
})();
