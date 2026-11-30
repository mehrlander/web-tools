"""Lossless transport, malformed envelopes and canonical archive boundaries."""
import base64
from contextlib import closing
from copy import deepcopy
import gzip
import hashlib
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1] / 'worker'))
import local_activity as activity
import local_session_backfill as backfill
import local_session_codec as codec
import local_session_store as store
import local_sessions as sessions


def fixture(item_id='prior'):
    text = 'Native résumé evidence\n' * 5000
    path, value = sessions.record(
        'codex', 'thread-codec-0001', 'Fixture', '2026-11-01T00:00:00Z', '2026-11-02T00:00:00Z',
        [{'id': 'owner', 'text': 'Owner prompt'}], [{'id': 'reply', 'text': 'Owner answer'}],
        {'commandExecution': 1}, '', [], [], 'fixture', kind='user',
        source_items=[{'id': item_id, 'data': {'text': text}}],
        source_revisions=[], calls=[{'id': 'call', 'name': 'commandExecution', 'body': text, 'ok': False}],
        usage_ledger=[{'response_id': 'response', 'usage': {'input_tokens': 12, 'cached_input_tokens': 8}}],
        thinking=[{'id': 'summary', 'text': text}], responses=[{'id': 'native-response', 'data': text}],
        events=[{'id': 'event', 'data': text}], tool_results=[{'id': 'result', 'body': text}],
        turns=[{'turn_id': 'turn', 'status': 'completed'}], source_metadata={'native': text},
        source_catalog={'id': 'thread-codec-0001'},
        injected=[{'id': 'context', 'text': 'Injected context', 'origin': {'kind': 'harness'}}],
        attachments=[{'id': 'image', 'path': 'fixture.png', 'omitted': 'media_bytes'}],
        legacy_entries=[{'text': 'Retained older prose'}], files={'fixture.txt': {'fileChange': 1}},
        usage={'state': 'available', 'scope': 'request-traffic', 'ledger_records': 1})
    store.recalculate(value)
    return path, value


class CodecChecks(unittest.TestCase):
    def packed(self, value):
        return json.loads(codec.encode(value, threshold=1024))

    def test_lossless_deterministic_transport_retains_owner_prose_and_summary(self):
        _, record = fixture()
        original = deepcopy(record)
        canonical = store.encode(record)
        body, info = codec.encode_with_info(record, threshold=1024)
        transport = json.loads(body)
        self.assertEqual(body, codec.encode(record, threshold=1024))
        self.assertEqual(codec.decode(body), record)
        self.assertEqual(codec.decode(transport), record)
        self.assertEqual(record, original)
        self.assertEqual(store.encode(record), canonical)
        self.assertEqual(store.digest(codec.decode(body)), store.digest(record))
        self.assertEqual(info['decoded_bytes'], len(canonical))
        self.assertTrue(info['packed'])
        self.assertLess(len(body), len(canonical) // 10)
        self.assertEqual(transport['evidence_encoding']['format'], 'local-evidence-gzip/1')
        self.assertEqual(set(transport['evidence_encoding']['fields']), set(codec.TECHNICAL_FIELDS))
        for key in ('prompts', 'replies', 'injected', 'attachments', 'legacy_entries', 'files',
                    'tools', 'calls_total', 'failures', 'usage', 'session_id', 'short', 'format', 'schema'):
            self.assertEqual(transport[key], record[key])
        for key in codec.TECHNICAL_FIELDS:
            self.assertNotIn(key, transport)

    def test_plain_records_and_default_threshold_have_unchanged_json_semantics(self):
        _, record = fixture()
        self.assertEqual(codec.THRESHOLD, 32 * 1024 * 1024)
        self.assertEqual(codec.encode(record), store.encode(record))
        self.assertEqual(codec.decode(record), record)
        self.assertEqual(codec.decode(store.encode(record)), record)
        with patch.object(codec, 'THRESHOLD', 1024):
            self.assertIn('evidence_encoding', json.loads(codec.encode(record)))
        owner_only = {'prompts': [{'text': 'Large owner prose' * 1000}]}
        self.assertEqual(codec.encode(owner_only, threshold=1), store.encode(owner_only))

    def test_malformed_encoding_integrity_and_root_overwrites_are_rejected(self):
        _, record = fixture()
        original = self.packed(record)
        mutations = [
            lambda x: x['evidence_encoding'].update(format='local-evidence-gzip/2'),
            lambda x: x['evidence_encoding'].update(payload='not base64!'),
            lambda x: x['evidence_encoding'].update(payload=x['evidence_encoding']['payload'] + '\n'),
            lambda x: x['evidence_encoding'].update(sha256='0' * 64),
            lambda x: x['evidence_encoding'].update(original_bytes=x['evidence_encoding']['original_bytes'] + 1),
            lambda x: x['evidence_encoding'].update(original_bytes=1),
            lambda x: x['evidence_encoding'].update(compressed_bytes=x['evidence_encoding']['compressed_bytes'] + 1),
            lambda x: x['evidence_encoding'].update(original_bytes=True),
            lambda x: x['evidence_encoding'].update(fields=['prompts']),
            lambda x: x['evidence_encoding'].update(fields=['calls', 'calls']),
            lambda x: x['evidence_encoding'].update(fields=['calls']),
            lambda x: x.update(calls=[]),
            lambda x: x['evidence_encoding'].update(unknown='unsupported envelope key'),
        ]
        for index, mutate in enumerate(mutations):
            with self.subTest(mutation=index):
                value = deepcopy(original)
                mutate(value)
                with self.assertRaises(ValueError):
                    codec.decode(value)

    def test_gzip_corruption_truncation_trailing_data_and_duplicate_json_keys_fail(self):
        _, record = fixture()
        original = self.packed(record)
        compressed = base64.b64decode(original['evidence_encoding']['payload'])
        damaged = bytearray(compressed)
        damaged[len(damaged) // 2] ^= 128
        for value in (bytes(damaged), compressed[:-8], compressed + b'extra', compressed + gzip.compress(b'', mtime=0)):
            transport = deepcopy(original)
            transport['evidence_encoding'].update(payload=base64.b64encode(value).decode('ascii'), compressed_bytes=len(value))
            with self.assertRaises(ValueError):
                codec.decode(transport)
        raw = b'{"calls": [], "calls": []}\n'
        compressed = gzip.compress(raw, mtime=0)
        transport = {'evidence_encoding': {'format': codec.FORMAT, 'fields': ['calls'],
                     'original_bytes': len(raw), 'compressed_bytes': len(compressed),
                     'sha256': hashlib.sha256(raw).hexdigest(), 'payload': base64.b64encode(compressed).decode('ascii')}}
        with self.assertRaises(ValueError):
            codec.decode(transport)
        with self.assertRaises(ValueError):
            codec.decode('{"kind":"user","kind":"subagent"}')

    def test_merge_decodes_packed_prior_and_retains_earlier_evidence(self):
        _, prior = fixture()
        _, current = fixture('fresh')
        prior['capture']['captured_at'] = '2026-11-02T00:00:00Z'
        current['capture']['captured_at'] = '2026-11-03T00:00:00Z'
        value = store.merge(self.packed(prior), self.packed(current))
        self.assertEqual({item['id'] for item in value['source_items']}, {'prior', 'fresh'})
        self.assertNotIn('evidence_encoding', value)
        self.assertEqual(value['prompts'], prior['prompts'])
        self.assertEqual(value['calls_total'], 1)
        self.assertEqual(value['failures'], 1)

    def test_stage_and_pending_accept_packed_inputs_but_return_canonical_records(self):
        path, record = fixture()
        packed = self.packed(record)
        with tempfile.TemporaryDirectory() as directory:
            saved = store.stage([(path, packed)], directory)
            self.assertEqual(saved[0][1], record)
            self.assertNotIn('evidence_encoding', saved[0][1])
            # Exercise a stored transport supplied by an earlier or external
            # cache writer, in addition to stage()'s normal canonical cache.
            body = store.encode(packed)
            sha = hashlib.sha256(body).hexdigest()
            with closing(store.connect(directory)) as db, db:
                db.execute('update captured set body=?,body_digest=?,published_digest=null', (body, sha))
            batch = next(store.pending(directory))
            self.assertEqual(batch[0][1], record)
            self.assertEqual(batch[0][2], sha)
            store.acknowledge(directory, batch)
            self.assertEqual(list(store.pending(directory)), [])

    def git_fixture(self, path, body):
        oid = 'a' * 40
        def git(repository, command, *args, **kwargs):
            if command == 'ls-tree':
                return ('100644 blob ' + oid + '\t' + path).encode() + b'\0'
            if command == 'cat-file' and args[0] == 'blob':
                self.assertEqual(args[1], oid)
                return body
            if command == 'cat-file' and args[0] == '--batch':
                self.assertEqual(kwargs['data'], (oid + '\n').encode())
                return (oid + ' blob ' + str(len(body)) + '\n').encode() + body + b'\n'
            if command in ('fetch', 'push'):
                return b''
            raise AssertionError('Unexpected Git operation')
        return git

    def test_both_prior_archive_readers_decode_and_keep_identity_paths(self):
        path, prior = fixture()
        body = codec.encode(prior, threshold=1024)
        git = self.git_fixture(path, body)
        _, fresh = fixture('fresh')
        fresh['day'] = '2026-11-02'
        candidate = (sessions.record_path(fresh), fresh)
        read = store.prior_records(Path('.'), 'frozen', [candidate], git)
        self.assertEqual(read[store.identity(fresh)], (path, prior))
        lazy = backfill.PriorRecords(Path('.'), 'frozen', [candidate], git=git)
        self.assertEqual(lazy.read(fresh), (path, prior))
        reconciled = store.reconcile(Path('.'), 'frozen', [candidate], git)
        self.assertEqual(reconciled[0][0], path)
        self.assertEqual({row['id'] for row in reconciled[0][1]['source_items']}, {'prior', 'fresh'})
        foreign = deepcopy(json.loads(body))
        foreign['session_id'] = 'another-thread'
        with self.assertRaises(ValueError):
            store.prior_records(Path('.'), 'frozen', [candidate], self.git_fixture(path, store.encode(foreign)))

    def test_preview_reports_stored_and_decoded_sizes_and_preserves_canonical_input(self):
        path, record = fixture()
        original = deepcopy(record)
        with tempfile.TemporaryDirectory() as directory, patch.object(codec, 'THRESHOLD', 1024):
            rows, report = backfill.prepare([(path, self.packed(record))], None, None, directory, retain=False)
            body = (Path(directory) / path).read_bytes()
            self.assertEqual(codec.decode(body), original)
            self.assertEqual(report['bytes'], len(body))
            self.assertEqual(report['decoded_bytes'], len(store.encode(original)))
            self.assertEqual(report['packed_records'], 1)
            self.assertEqual(rows, [])
            self.assertNotIn('Native r', store.encode(report).decode())
        self.assertEqual(record, original)

    def test_publisher_decodes_inputs_merges_prior_and_packs_only_archive_records(self):
        path, prior = fixture()
        prior['capture']['captured_at'] = '2026-11-02T00:00:00Z'
        _, fresh = fixture('fresh')
        fresh['capture']['captured_at'] = '2026-11-03T00:00:00Z'
        fresh['day'] = '2026-11-02'
        new_path = sessions.record_path(fresh)
        git = self.git_fixture(path, codec.encode(prior, threshold=1024))
        captured = {}
        def replace(repository, base, files):
            captured.update(files)
            return 'new-tree'
        def text(repository, command, *args, **kwargs):
            if command == 'commit-tree':
                return 'commit'
            return 'old-tree' if args[0].endswith('^{tree}') else 'base'
        with patch.object(activity.inventory, 'approved_origin', return_value=True), \
             patch.object(activity.inventory, 'git', side_effect=git), \
             patch.object(activity.inventory, 'text', side_effect=text), \
             patch.object(activity, 'replace_files', side_effect=replace), \
             patch.object(codec, 'THRESHOLD', 1024):
            result = activity._publish(Path('.'), {new_path: codec.encode(fresh)}, 'main', 'Fixture')
        self.assertEqual(result, 'published')
        self.assertEqual(set(captured), {path})
        self.assertIn('evidence_encoding', json.loads(captured[path]))
        decoded = codec.decode(captured[path])
        self.assertEqual({row['id'] for row in decoded['source_items']}, {'prior', 'fresh'})
        self.assertEqual(decoded['short'], prior['short'])
        self.assertEqual(decoded['day'], prior['day'])


class ChunkChecks(unittest.TestCase):
    def bundle(self, record=None, chunk_bytes=97):
        path, canonical = fixture() if record is None else record
        files = codec.archive_files(path, canonical, threshold=1024, chunk_bytes=chunk_bytes)
        return path, canonical, files, json.loads(files[path])

    def load(self, files):
        return lambda descriptor: files[descriptor['path']]

    def descriptor_for(self, raw):
        value = json.loads(raw)
        return {'path': 'sessions/evidence/' + hashlib.sha256(raw).hexdigest() + '.json',
                'sha256': value['sha256'], 'bytes': value['bytes'],
                'blob': hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()}

    def test_chunk_bundle_is_lossless_bounded_and_content_addressed(self):
        path, record, files, transport = self.bundle()
        envelope = transport['evidence_encoding']
        self.assertIn('chunks', envelope)
        self.assertNotIn('payload', envelope)
        self.assertEqual(codec.decode(transport, self.load(files)), record)
        self.assertEqual(store.digest(codec.decode(transport, self.load(files))), store.digest(record))
        self.assertEqual(files, codec.archive_files(path, record, threshold=1024, chunk_bytes=97))
        self.assertEqual(sum(d['bytes'] for d in envelope['chunks']), envelope['compressed_bytes'])
        for descriptor in envelope['chunks']:
            body = files[descriptor['path']]
            self.assertEqual(descriptor, self.descriptor_for(body))
            self.assertLessEqual(descriptor['bytes'], 97)
            self.assertEqual(codec.validate_chunk_file(descriptor['path'], body), descriptor)
            sidecar = json.loads(body)
            self.assertEqual(set(sidecar), {'format', 'sha256', 'bytes', 'payload'})
            self.assertEqual(sidecar['format'], 'local-evidence-chunk/1')
            part = base64.b64decode(sidecar['payload'])
            self.assertEqual(hashlib.sha256(part).hexdigest(), descriptor['sha256'])
            self.assertEqual(len(part), descriptor['bytes'])
        for key in ('prompts', 'replies', 'injected', 'attachments', 'legacy_entries', 'calls_total', 'failures'):
            self.assertEqual(transport[key], record[key])

    def test_ordered_repeated_chunk_descriptors_are_not_deduplicated_on_decode(self):
        path, record = sessions.record('codex', 'thread-repeated-0001', 'Fixture', 1700000000, 1700000001,
                                      [], [], {}, '', [], [], 'fixture', kind='user', source_items=[{'data': 'aaaa'}])
        files = codec.archive_files(path, record, threshold=0, chunk_bytes=1)
        header = json.loads(files[path])
        chunks = header['evidence_encoding']['chunks']
        self.assertLess(len(set(item['path'] for item in chunks)), len(chunks))
        self.assertEqual(codec.decode(header, self.load(files)), record)

    def test_a_valid_empty_part_contributes_no_bytes_and_is_not_produced(self):
        _, record, files, header = self.bundle()
        empty = store.encode({'format': codec.CHUNK_FORMAT, 'bytes': 0,
                              'sha256': hashlib.sha256(b'').hexdigest(), 'payload': ''})
        descriptor = self.descriptor_for(empty)
        self.assertTrue(all(d['bytes'] > 0 for d in header['evidence_encoding']['chunks']))
        header['evidence_encoding']['chunks'].insert(1, descriptor)
        supplied = {**files, descriptor['path']: empty}
        self.assertEqual(codec.decode(header, self.load(supplied)), record)

    def test_missing_chunks_bad_descriptors_and_bad_sidecars_fail_explicitly(self):
        path, _, files, original = self.bundle()
        with self.assertRaises(codec.EvidenceUnavailableError):
            codec.decode(original)
        with self.assertRaises(codec.EvidenceUnavailableError):
            codec.decode(original, lambda descriptor: None)
        def missing(descriptor):
            raise FileNotFoundError()
        with self.assertRaises(codec.EvidenceUnavailableError):
            codec.decode(original, missing)
        mutations = [
            lambda e: e.update(payload='also-inline'),
            lambda e: e.update(compressed_bytes=e['compressed_bytes'] + 1),
            lambda e: e['chunks'][0].update(blob='0' * 40),
            lambda e: e['chunks'][0].update(sha256='0' * 64),
            lambda e: e['chunks'][0].update(path='sessions/evidence/' + '0' * 64 + '.json'),
            lambda e: e['chunks'][0].update(bytes=True),
            lambda e: e['chunks'][0].update(bytes=codec.CHUNK_BYTES + 1),
            lambda e: e['chunks'].reverse(),
        ]
        for index, mutate in enumerate(mutations):
            with self.subTest(mutation=index):
                header = deepcopy(original)
                mutate(header['evidence_encoding'])
                with self.assertRaises(ValueError):
                    codec.decode(header, self.load(files))
        first = original['evidence_encoding']['chunks'][0]
        for mutation in ('part', 'format', 'unknown'):
            sidecar = json.loads(files[first['path']])
            if mutation == 'part':
                raw = bytearray(base64.b64decode(sidecar['payload']))
                raw[0] ^= 1
                sidecar['payload'] = base64.b64encode(raw).decode('ascii')
            elif mutation == 'format':
                sidecar['format'] = 'local-evidence-chunk/2'
            else:
                sidecar['unknown'] = 'extra'
            body = store.encode(sidecar)
            descriptor = self.descriptor_for(body)
            header = deepcopy(original)
            header['evidence_encoding']['chunks'][0] = descriptor
            supplied = {**files, descriptor['path']: body}
            with self.subTest(sidecar=mutation), self.assertRaises(ValueError):
                codec.decode(header, self.load(supplied))

    def git_fixture(self, files):
        objects = {hashlib.sha1(b'blob ' + str(len(body)).encode() + b'\0' + body).hexdigest(): body
                   for body in files.values()}
        paths = {path: hashlib.sha1(b'blob ' + str(len(body)).encode() + b'\0' + body).hexdigest()
                 for path, body in files.items()}
        def git(repository, command, *args, **kwargs):
            if command == 'ls-tree':
                return b''.join(('100644 blob ' + oid + '\t' + path).encode() + b'\0' for path, oid in paths.items())
            if command == 'cat-file' and args[0] == 'blob':
                return objects[args[1]]
            if command == 'cat-file' and args[0] == '--batch':
                result = []
                for oid in kwargs['data'].decode().splitlines():
                    body = objects[oid]
                    result.append((oid + ' blob ' + str(len(body)) + '\n').encode() + body + b'\n')
                return b''.join(result)
            if command in ('fetch', 'push'):
                return b''
            raise AssertionError('Unexpected Git operation')
        return git

    def test_prior_readers_and_canonical_stage_resolve_chunks(self):
        path, record, files, header = self.bundle()
        git = self.git_fixture(files)
        self.assertEqual(store.prior_records(Path('.'), 'frozen', [(path, record)], git)[store.identity(record)], (path, record))
        self.assertEqual(backfill.PriorRecords(Path('.'), 'frozen', [(path, record)], git=git).read(record), (path, record))
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaises(codec.EvidenceUnavailableError):
                store.stage([(path, header)], directory)
            saved = store.stage([(path, header)], directory, load_chunk=self.load(files))
            self.assertEqual(saved[0][1], record)
            body = store.encode(header)
            with closing(store.connect(directory)) as db, db:
                db.execute('update captured set body=?,body_digest=?,published_digest=null',
                           (body, hashlib.sha256(body).hexdigest()))
            self.assertEqual(next(store.pending(directory, load_chunk=self.load(files)))[0][1], record)

    def test_preview_writes_complete_bundle_and_reports_distinct_sidecar_bytes(self):
        path, record = fixture()
        with tempfile.TemporaryDirectory() as directory, patch.object(codec, 'THRESHOLD', 1024), patch.object(codec, 'CHUNK_BYTES', 97):
            _, report = backfill.prepare([(path, record)], None, None, directory, retain=False)
            root = Path(directory)
            body = (root / path).read_bytes()
            header = json.loads(body)
            self.assertEqual(codec.decode(header, lambda d: (root / d['path']).read_bytes()), record)
            assets = list((root / 'sessions/evidence').glob('*.json'))
            self.assertEqual(report['chunk_files'], len(assets))
            self.assertEqual(report['chunk_references'], len(header['evidence_encoding']['chunks']))
            self.assertEqual(report['record_bytes'], len(body))
            self.assertEqual(report['evidence_bytes'], sum(p.stat().st_size for p in assets))
            self.assertEqual(report['bytes'], report['record_bytes'] + report['evidence_bytes'])
            self.assertEqual(report['decoded_bytes'], len(store.encode(record)))

    def test_publisher_reconciles_chunked_input_and_writes_one_complete_bundle(self):
        path, prior, old_files, _ = self.bundle()
        prior['capture']['captured_at'] = '2026-11-02T00:00:00Z'
        old_files = codec.archive_files(path, prior, threshold=1024, chunk_bytes=97)
        _, fresh = fixture('fresh')
        fresh['capture']['captured_at'] = '2026-11-03T00:00:00Z'
        fresh['day'] = '2026-11-02'
        new_path = sessions.record_path(fresh)
        incoming = codec.archive_files(new_path, fresh, threshold=1024, chunk_bytes=97)
        captured, writes = {}, []
        def replace(repository, base, files):
            writes.append(1)
            captured.update(files)
            for filename, body in files.items():
                if codec.is_chunk_path(filename):
                    codec.validate_chunk_file(filename, body)
            return 'new-tree'
        def text(repository, command, *args, **kwargs):
            if command == 'commit-tree':
                return 'commit'
            return 'old-tree' if args[0].endswith('^{tree}') else 'base'
        with patch.object(activity.inventory, 'approved_origin', return_value=True), \
             patch.object(activity.inventory, 'git', side_effect=self.git_fixture(old_files)), \
             patch.object(activity.inventory, 'text', side_effect=text), \
             patch.object(activity, 'replace_files', side_effect=replace), \
             patch.object(codec, 'THRESHOLD', 1024), patch.object(codec, 'CHUNK_BYTES', 97):
            self.assertEqual(activity._publish(Path('.'), incoming, 'main', 'Fixture'), 'published')
        self.assertEqual(len(writes), 1)
        self.assertIn(path, captured)
        self.assertNotIn(new_path, captured)
        decoded = codec.decode(captured[path], self.load(captured))
        self.assertEqual({row['id'] for row in decoded['source_items']}, {'prior', 'fresh'})
        self.assertTrue(all(d['path'] in captured for d in json.loads(captured[path])['evidence_encoding']['chunks']))

    def test_archive_rewrite_refuses_a_different_blob_at_an_immutable_sidecar_path(self):
        _, _, files, header = self.bundle()
        descriptor = header['evidence_encoding']['chunks'][0]
        path, body = descriptor['path'], files[descriptor['path']]
        leaf = path.rsplit('/', 1)[1].encode()
        def trees(repository, revision):
            if revision == 'base':
                return {b'sessions': b'040000 tree ' + b'1' * 40 + b'\tsessions'}
            if revision == '1' * 40:
                return {b'evidence': b'040000 tree ' + b'2' * 40 + b'\tevidence'}
            return {leaf: b'100644 blob ' + b'0' * 40 + b'\t' + leaf}
        def text(repository, command, *args, **kwargs):
            self.assertEqual(command, 'hash-object')
            return descriptor['blob']
        with patch.object(activity.inventory, 'tree', side_effect=trees), patch.object(activity.inventory, 'text', side_effect=text):
            with self.assertRaisesRegex(ValueError, 'sidecar identity differs'):
                activity.replace_files(Path('.'), 'base', {path: body})


if __name__ == '__main__':
    unittest.main()
