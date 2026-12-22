"""Lossless archive transport for large local-session technical evidence.

The canonical in-memory record and generic JSON/digest helpers stay unchanged.
Only explicitly listed evidence fields move into a versioned gzip/base64 object;
owner prose, attachment metadata and summary facts remain readable at the root.
"""
import base64
import binascii
import gzip
import hashlib
import io
import json
import re
import zlib

FORMAT = 'local-evidence-gzip/1'
CHUNK_FORMAT = 'local-evidence-chunk/1'
THRESHOLD = 32 * 1024 * 1024
CHUNK_BYTES = 16 * 1024 * 1024
TECHNICAL_FIELDS = (
    'source_items', 'source_revisions', 'calls', 'usage_ledger', 'thinking',
    'responses', 'events', 'tool_results', 'turns', 'source_metadata', 'source_catalog',
)
ENVELOPE_FIELDS = {'format', 'fields', 'original_bytes', 'compressed_bytes', 'sha256', 'payload'}
CHUNK_FIELDS = {'format', 'sha256', 'bytes', 'payload'}
DESCRIPTOR_FIELDS = {'path', 'sha256', 'bytes', 'blob'}
CHUNK_PATH = re.compile(r'^sessions/evidence/([0-9a-f]{64})\.json$')


class EvidenceUnavailableError(ValueError):
    """The record declares sidecars that this reader cannot retrieve."""


def _json(value):
    # Match canonical JSON encoding without importing or altering the store.
    return (json.dumps(value, ensure_ascii=True, sort_keys=True) + '\n').encode('utf-8')


def _unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('Duplicate record transport key')
        result[key] = value
    return result


def _parse(value):
    if isinstance(value, (bytes, str, bytearray)):
        value = json.loads(value, object_pairs_hook=_unique_object)
    if not isinstance(value, dict):
        raise ValueError('Session transport must be an object')
    return value


def _base64(payload, size):
    if not isinstance(payload, str) or len(payload) != 4 * ((size + 2) // 3):
        raise ValueError('Packed evidence base64 size mismatch')
    try:
        raw = base64.b64decode(payload.encode('ascii'), validate=True)
    except (binascii.Error, UnicodeError, ValueError):
        raise ValueError('Invalid packed evidence base64') from None
    if len(raw) != size or base64.b64encode(raw).decode('ascii') != payload:
        raise ValueError('Packed evidence base64 or compressed size mismatch')
    return raw


def _raw_bytes(value):
    if isinstance(value, str):
        return value.encode('utf-8')
    if isinstance(value, (bytes, bytearray)):
        return bytes(value)
    raise ValueError('Evidence sidecar loader must return bytes or text')


def _git_blob(raw):
    return hashlib.sha1(b'blob ' + str(len(raw)).encode('ascii') + b'\0' + raw).hexdigest()


def is_chunk_path(path):
    return isinstance(path, str) and CHUNK_PATH.fullmatch(path) is not None


def _descriptor(value):
    if not isinstance(value, dict) or set(value) != DESCRIPTOR_FIELDS or not is_chunk_path(value.get('path')):
        raise ValueError('Invalid evidence chunk descriptor')
    if (not isinstance(value.get('bytes'), int) or isinstance(value['bytes'], bool)
            or not 0 <= value['bytes'] <= CHUNK_BYTES
            or not isinstance(value.get('sha256'), str) or not re.fullmatch(r'[0-9a-f]{64}', value['sha256'])
            or not isinstance(value.get('blob'), str) or not re.fullmatch(r'[0-9a-f]{40}', value['blob'])):
        raise ValueError('Invalid evidence chunk identity or size')
    return value


def _decode_chunk(descriptor, body):
    descriptor = _descriptor(descriptor)
    raw = _raw_bytes(body)
    if CHUNK_PATH.fullmatch(descriptor['path'])[1] != hashlib.sha256(raw).hexdigest():
        raise ValueError('Evidence sidecar path does not match its bytes')
    if _git_blob(raw) != descriptor['blob']:
        raise ValueError('Evidence sidecar Git blob does not match')
    sidecar = _parse(raw.decode('utf-8'))
    if set(sidecar) != CHUNK_FIELDS or sidecar.get('format') != CHUNK_FORMAT:
        raise ValueError('Invalid evidence sidecar format')
    if (sidecar.get('sha256') != descriptor['sha256']
            or not isinstance(sidecar.get('bytes'), int) or isinstance(sidecar['bytes'], bool)
            or sidecar['bytes'] != descriptor['bytes']):
        raise ValueError('Evidence sidecar declaration does not match its descriptor')
    part = _base64(sidecar.get('payload'), descriptor['bytes'])
    if hashlib.sha256(part).hexdigest() != descriptor['sha256']:
        raise ValueError('Evidence compressed part checksum does not match')
    return part


def validate_chunk_file(path, body):
    """Validate one named immutable sidecar before writing it to an archive."""
    raw = _raw_bytes(body)
    sidecar = _parse(raw.decode('utf-8'))
    descriptor = {'path': path, 'sha256': sidecar.get('sha256'),
                  'bytes': sidecar.get('bytes'), 'blob': _git_blob(raw)}
    _decode_chunk(descriptor, raw)
    return descriptor


def decode(value, load_chunk=None):
    """Validate packed evidence and return the ordinary canonical record.

    A plain record needs no conversion. Decompression is bounded by the declared
    original size plus one byte: an invalid transport fails rather than silently
    dropping bytes or allocating past its own declared evidence size.
    """
    record = _parse(value)
    if 'evidence_encoding' not in record:
        return record
    envelope = record['evidence_encoding']
    if not isinstance(envelope, dict) or envelope.get('format') != FORMAT:
        raise ValueError('Unsupported session evidence encoding')
    storage = {'payload', 'chunks'} & set(envelope)
    if len(storage) != 1 or set(envelope) != (ENVELOPE_FIELDS - {'payload'}) | storage:
        raise ValueError('Unsupported session evidence encoding')
    fields = envelope.get('fields')
    if (not isinstance(fields, list) or not fields or not all(isinstance(key, str) for key in fields)
            or len(fields) != len(set(fields)) or not set(fields) <= set(TECHNICAL_FIELDS)):
        raise ValueError('Invalid packed evidence fields')
    if any(key in record for key in fields):
        raise ValueError('Packed evidence would overwrite a root field')
    for key in ('original_bytes', 'compressed_bytes'):
        if not isinstance(envelope.get(key), int) or isinstance(envelope[key], bool) or envelope[key] < 0:
            raise ValueError('Invalid packed evidence byte count')
    if not isinstance(envelope.get('sha256'), str) or not re.fullmatch(r'[0-9a-f]{64}', envelope['sha256']):
        raise ValueError('Invalid packed evidence digest')
    if 'payload' in storage:
        compressed = _base64(envelope['payload'], envelope['compressed_bytes'])
    else:
        chunks = envelope['chunks']
        if not isinstance(chunks, list) or not chunks:
            raise ValueError('Invalid session evidence chunk list')
        for descriptor in chunks:
            _descriptor(descriptor)
        if sum(descriptor['bytes'] for descriptor in chunks) != envelope['compressed_bytes']:
            raise ValueError('Evidence chunk sizes do not match the compressed stream')
        if load_chunk is None:
            raise EvidenceUnavailableError('Session evidence chunk loader is unavailable')
        parts = []
        for descriptor in chunks:
            try:
                body = load_chunk(descriptor)
            except Exception:
                raise EvidenceUnavailableError('Session evidence chunk is unavailable') from None
            if body is None:
                raise EvidenceUnavailableError('Session evidence chunk is unavailable')
            parts.append(_decode_chunk(descriptor, body))
        compressed = b''.join(parts)
    try:
        stream = zlib.decompressobj(wbits=31)
        raw = stream.decompress(compressed, envelope['original_bytes'] + 1)
        if (not stream.eof or stream.unused_data or stream.unconsumed_tail
                or len(raw) != envelope['original_bytes']):
            raise ValueError('Packed evidence size or gzip boundary mismatch')
    except (zlib.error, OverflowError):
        raise ValueError('Invalid packed evidence gzip') from None
    if hashlib.sha256(raw).hexdigest() != envelope['sha256']:
        raise ValueError('Packed evidence digest mismatch')
    evidence = _parse(raw.decode('utf-8'))
    if set(evidence) != set(fields):
        raise ValueError('Packed evidence keys do not match the declaration')
    return {**{key: item for key, item in record.items() if key != 'evidence_encoding'}, **evidence}


def _encode(record, threshold=None, chunk_bytes=None, load_chunk=None):
    """Return stored JSON bytes and explicit decoded-size/packing facts."""
    threshold = THRESHOLD if threshold is None else threshold
    if not isinstance(threshold, int) or isinstance(threshold, bool) or threshold < 0:
        raise ValueError('Invalid session evidence threshold')
    if chunk_bytes is not None and (not isinstance(chunk_bytes, int) or isinstance(chunk_bytes, bool)
                                    or not 0 < chunk_bytes <= CHUNK_BYTES):
        raise ValueError('Invalid evidence chunk size')
    record = decode(record, load_chunk=load_chunk)
    plain = _json(record)
    decoded_bytes = len(plain)
    fields = [key for key in TECHNICAL_FIELDS if key in record]
    if decoded_bytes <= threshold or not fields:
        return plain, {}, {'decoded_bytes': decoded_bytes, 'packed': False, 'chunk_references': 0}
    del plain
    raw = _json({key: record[key] for key in fields})
    buffer = io.BytesIO()
    # An empty filename and fixed mtime make the gzip bytes deterministic across
    # runs and avoid embedding a machine-specific filename or timestamp.
    with gzip.GzipFile(filename='', mode='wb', compresslevel=9, fileobj=buffer, mtime=0) as stream:
        stream.write(raw)
    compressed = buffer.getvalue()
    envelope = {'format': FORMAT, 'fields': fields, 'original_bytes': len(raw),
                'compressed_bytes': len(compressed), 'sha256': hashlib.sha256(raw).hexdigest()}
    assets = {}
    if chunk_bytes is not None and len(compressed) > chunk_bytes:
        chunks = []
        for start in range(0, len(compressed), chunk_bytes):
            part = compressed[start:start + chunk_bytes]
            part_sha = hashlib.sha256(part).hexdigest()
            body = _json({'format': CHUNK_FORMAT, 'sha256': part_sha, 'bytes': len(part),
                          'payload': base64.b64encode(part).decode('ascii')})
            path = 'sessions/evidence/' + hashlib.sha256(body).hexdigest() + '.json'
            assets[path] = body
            chunks.append({'path': path, 'sha256': part_sha, 'bytes': len(part), 'blob': _git_blob(body)})
        envelope['chunks'] = chunks
    else:
        envelope['payload'] = base64.b64encode(compressed).decode('ascii')
    transport = {key: item for key, item in record.items() if key not in fields}
    transport['evidence_encoding'] = envelope
    return _json(transport), assets, {'decoded_bytes': decoded_bytes, 'packed': True,
                                    'chunk_references': len(envelope.get('chunks') or [])}


def encode_with_info(record, threshold=None, load_chunk=None):
    """Serialize an inline transport; archive writers use archive_files()."""
    body, _, info = _encode(record, threshold, load_chunk=load_chunk)
    return body, info


def encode(record, threshold=None, load_chunk=None):
    """Serialize one inline transport; archive writers use archive_files()."""
    return encode_with_info(record, threshold, load_chunk=load_chunk)[0]


def archive_with_info(path, record, threshold=None, chunk_bytes=None, load_chunk=None):
    """Return one complete root/sidecar bundle and its explicit size facts."""
    from local_sessions import record_path
    record = decode(record, load_chunk=load_chunk)
    if path != record_path(record):
        raise ValueError('Archive path does not match its session identity')
    chunk_bytes = CHUNK_BYTES if chunk_bytes is None else chunk_bytes
    body, assets, info = _encode(record, threshold, chunk_bytes=chunk_bytes)
    info.update(record_bytes=len(body), evidence_bytes=sum(map(len, assets.values())), chunk_files=len(assets))
    return {path: body, **assets}, info


def archive_files(path, record, threshold=None, chunk_bytes=None, load_chunk=None):
    """Serialize a root and all bounded immutable evidence sidecars atomically."""
    return archive_with_info(path, record, threshold, chunk_bytes, load_chunk)[0]
