"""Exercise durable evidence across shortened sources and concurrent writers."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1] / 'worker'))
import local_activity as activity
import local_session_backfill as backfill
import local_session_store as store
import local_sessions as sessions


def record(items=(), **extras):
    prompts, replies = extras.pop('prompts', []), extras.pop('replies', [])
    return sessions.record('codex', 'thread-00001', 'Fixture', '2026-11-01T00:00:00Z',
                           '2026-11-02T00:00:00Z', prompts, replies, {}, '', [], [], 'fixture',
                           kind='user', source_items=list(items), **extras)


class BackfillStreamingChecks(unittest.TestCase):
    def record(self, identity, day='2026-11-01'):
        return sessions.record('codex', identity, 'Fixture', day + 'T00:00:00Z',
                               '2026-11-03T00:00:00Z', [], [], {}, '', [], [], 'fixture',
                               kind='user', source_items=[{'id': identity, 'data': {'text': 'Preserved evidence'}}])

    def fake_git(self, records):
        entries = {format(index + 1, '040x'): (path, store.encode(value))
                   for index, (path, value) in enumerate(records)}
        calls = []
        def git(repository, command, *args, **kwargs):
            calls.append((command, args))
            if command == 'ls-tree':
                return b''.join(('100644 blob ' + oid + '\t' + path).encode() + b'\0'
                                for oid, (path, _) in entries.items())
            if command == 'cat-file' and args[0] == 'blob':
                return entries[args[1]][1]
            raise AssertionError('Unexpected Git operation')
        return git, calls

    def test_preview_reconciles_first_record_before_reading_second_prior_body(self):
        old = [self.record('thread-0001'), self.record('thread-0002')]
        fresh = [self.record('thread-0001', '2026-11-02'), self.record('thread-0002', '2026-11-02')]
        git, calls = self.fake_git(old)
        reader = backfill.PriorRecords(Path('.'), 'frozen-revision', fresh, git=git)
        self.assertEqual([command for command, _ in calls], ['ls-tree'])
        def candidates():
            self.assertEqual(sum(command == 'cat-file' for command, _ in calls), 0)
            yield fresh[0]
            self.assertEqual(sum(command == 'cat-file' for command, _ in calls), 1)
            yield fresh[1]
        reconciled = []
        def observed(path, value):
            reconciled.append(path)
            self.assertEqual(sum(command == 'cat-file' for command, _ in calls), len(reconciled))
        with tempfile.TemporaryDirectory() as directory:
            retained, report = backfill.prepare(candidates(), Path('.'), 'frozen-revision', directory,
                                                prior=reader, retain=False, on_record=observed)
            self.assertEqual(retained, [])
            self.assertEqual(report['records'], 2)
            self.assertEqual(reconciled, [path for path, _ in old])
            self.assertTrue(all((Path(directory) / path).is_file() for path, _ in old))
            self.assertTrue(all(not (Path(directory) / path).exists() for path, _ in fresh))
        self.assertEqual(sum(command == 'ls-tree' for command, _ in calls), 1)
        self.assertEqual(sum(command == 'cat-file' for command, _ in calls), 2)

    def test_prepare_default_prior_reader_does_not_materialize_candidate_generator(self):
        old = [self.record('thread-0001'), self.record('thread-0002')]
        git, calls = self.fake_git(old)
        produced = []
        def candidates():
            for index, value in enumerate(old):
                if index:
                    self.assertEqual(sum(command == 'cat-file' for command, _ in calls), index)
                produced.append(index)
                yield value
        with tempfile.TemporaryDirectory() as directory, patch.object(backfill.inventory, 'git', side_effect=git):
            _, report = backfill.prepare(candidates(), Path('.'), 'frozen-revision', directory, retain=False)
        self.assertEqual(produced, [0, 1])
        self.assertEqual(report['records'], 2)
        self.assertEqual(sum(command == 'ls-tree' for command, _ in calls), 1)

    def test_lazy_prior_reader_rejects_swapped_identity_and_duplicate_archive_paths(self):
        first, second = self.record('thread-0001'), self.record('thread-0002')
        git, calls = self.fake_git([(first[0], second[1])])
        reader = backfill.PriorRecords(Path('.'), 'frozen-revision', [first, second], git=git)
        with self.assertRaises(ValueError):
            reader.read(first[1])
        duplicate = self.record('thread-0001', '2026-11-02')
        git, calls = self.fake_git([first, duplicate])
        reader = backfill.PriorRecords(Path('.'), 'frozen-revision', [first], git=git)
        with self.assertRaises(ValueError):
            reader.read(first[1])
        self.assertEqual(sum(command == 'cat-file' for command, _ in calls), 0)

    def test_hint_collision_is_rejected_before_reading_a_tree(self):
        first, second = self.record('thread-0001'), self.record('thread-0002')
        foreign = dict(second[1], short=first[1]['short'])
        git, calls = self.fake_git([])
        with self.assertRaises(ValueError):
            backfill.PriorRecords(Path('.'), 'frozen-revision', [first, ('', foreign)], git=git)
        self.assertEqual(calls, [])


class StoreChecks(unittest.TestCase):
    def test_metadata_reads_do_not_walk_the_stored_bodies(self):
        # `summary` and the digests are stored after `body`, so a read of them
        # from the table costs every body. Each must be answered by the index.
        with tempfile.TemporaryDirectory() as directory:
            store.stage([record([{'id': 'one', 'data': {}}])], directory)
            self.assertEqual(store.staged(directory, 'codex'), {'thread-00001'})
            self.assertEqual(store.staged(directory, 'gemini'), set())
            plans = []
            with closing(store.connect(directory)) as conn:
                for query in ("select provider,session_id from captured where json_extract(cast(summary as text),'$.id')='x'",
                              'select rowid,summary from captured where summary is not null',
                              'select rowid from captured where published_digest is null or body_digest!=published_digest'):
                    plans.append(' '.join(row[3] for row in conn.execute('explain query plan ' + query)))
            for plan in plans:
                self.assertIn('INDEX captured_meta', plan)

    def test_an_archived_record_comes_back_only_with_new_activity(self):
        def capture(state, ended='2026-11-02T00:00:00Z', source='fixture'):
            store.stage([sessions.record('codex', 'thread-00001', 'Fixture', '2026-11-01T00:00:00Z', ended, [], [], {},
                                         '', [], [], source, kind='user', source_items=[])], state)
            return next(store.pending(state), [])
        def publish(batch, state, on_main):
            path = batch[0][0]
            tree = {path: b'{}'} if on_main else {}
            git = lambda repo, command, *a, **k: b''.join(b'100644 blob ' + b'a' * 40 + b'\t' + p.encode() + b'\0' for p in tree)
            wrote = []
            with patch.object(activity.inventory, 'approved_origin', return_value=True), \
                 patch.object(activity.inventory, 'git', side_effect=git), \
                 patch.object(activity, '_fetch_base', return_value='base'), \
                 patch.object(activity.inventory, 'text', return_value='tree'), \
                 patch.object(activity.session_store, 'reconcile', side_effect=lambda r, b, rows, g: rows), \
                 patch.object(activity, 'replace_files', side_effect=lambda r, b, files: wrote.extend(files) or 'tree'):
                activity._publish(Path('.'), {p: r for p, r, _ in batch}, 'main', 'Fixture', reread=store.rereads(state, batch))
            return path in wrote
        with tempfile.TemporaryDirectory() as state:
            first = capture(state)
            self.assertTrue(publish(first, state, on_main=False), 'a first capture is published')
            store.acknowledge(state, first)
            again = capture(state, source='rollout moved')
            self.assertTrue(publish(again, state, on_main=True), 'a record main holds is still corrected')
            self.assertFalse(publish(again, state, on_main=False), 'an archived one stays archived')
            store.acknowledge(state, again)
            self.assertFalse(publish(capture(state, source='moved again'), state, on_main=False))
            self.assertTrue(publish(capture(state, ended='2026-12-24T00:00:00Z'), state, on_main=False), 'new activity returns it')
            self.assertTrue(publish(capture(state, ended='2026-12-24T00:00:00Z', source='x'), state, on_main=False),
                            'a reread does not hide activity main never had')

    def test_pending_reads_only_unpublished_records_in_order(self):
        with tempfile.TemporaryDirectory() as directory:
            rows = [sessions.record('codex', 'thread-0000' + str(n), 'Fixture', '2026-11-01T00:00:00Z',
                                    '2026-11-02T00:00:00Z', [], [], {}, '', [], [], 'fixture', kind='user',
                                    source_items=[]) for n in range(5)]
            store.stage(rows, directory)
            batches = list(store.pending(directory, max_records=2))
            self.assertEqual([len(batch) for batch in batches], [2, 2, 1])
            self.assertEqual([path for batch in batches for path, _, _ in batch], [path for path, _ in rows])
            store.acknowledge(directory, batches[0])
            self.assertEqual([path for batch in store.pending(directory) for path, _, _ in batch],
                             [path for path, _ in rows[2:]])

    def test_a_message_kept_in_two_codex_sources_is_one_prompt(self):
        def row(basis, ident, at, text, turn='t1'):
            return {'id': ident, 'at': at, 'text': text, 'turn_id': turn, 'provenance': {'kind': 'user', 'basis': basis}}
        rollout, history = 'provider-provenance', 'history-userMessage'
        prompts = [row(rollout, 'r1', '2026-11-01T00:00:00.100Z', 'Go\n<image>tag</image>'),
                   row(history, 'h1', '2026-11-01T00:00:00.120Z', 'Go'),
                   # Sent again in the same turn: a second message, kept.
                   row(rollout, 'r2', '2026-11-01T00:00:09.100Z', 'Go'),
                   row(history, 'h2', '2026-11-01T00:00:09.120Z', 'Go'),
                   # In one source only: kept.
                   row(rollout, 'r3', '2026-11-01T00:01:00.100Z', 'Alone', 't2')]
        doubled = record([{'id': 'r1', 'data': 'both copies stay as evidence'}], prompts=prompts)[1]
        self.assertEqual([p['id'] for p in store.one_per_message(prompts)], ['h1', 'h2', 'r3'])
        # An archived record that still holds both copies does not restore one.
        merged = store.merge(doubled, doubled)
        store.recalculate(merged)
        again = store.merge(doubled, merged)
        for value in (merged, again):
            self.assertEqual([p['id'] for p in value['prompts']], ['h1', 'h2', 'r3'])
            self.assertEqual((value['exchanges'], value['prompts_stored'], value['opening_ask']), (3, 3, 'Go'))
            self.assertEqual(len(value['source_items']), 1)

    def test_shorter_source_retains_evidence_and_truthful_counters(self):
        _, prior = record([{'id': 'one', 'data': {'value': 'original'}}, {'id': 'two', 'data': {}}],
                          calls=[{'id': 'call', 'name': 'command', 'body': 'Result'}],
                          injected=[{'id': 'context', 'body': 'Instructions'}])
        _, fresh = record([{'id': 'two', 'data': {}}])
        value = store.merge(prior, fresh)
        self.assertEqual({r['id'] for r in value['source_items']}, {'one', 'two'})
        self.assertEqual(value['calls_total'], 1)
        self.assertEqual(value['injected_total'], 1)
        self.assertEqual(value['capture']['state'], 'partial')
        self.assertEqual(value['capture']['retained_from_prior']['source_items'], 1)

    def test_revision_updates_view_without_erasing_earlier_source(self):
        _, prior = record([{'id': 'draft', 'latest': True, 'data': {'text': 'Draft'}}],
                          replies=[{'id': 'draft', 'source_item': 'draft', 'text': 'Draft'}])
        _, fresh = record([{'id': 'draft', 'latest': False, 'data': {'text': 'Draft'}},
                           {'id': 'final', 'latest': True, 'supersedes': 'draft', 'data': {'text': 'Final'}}],
                          replies=[{'id': 'final', 'source_item': 'final', 'text': 'Final'}])
        value = store.merge(prior, fresh)
        self.assertEqual([r['text'] for r in value['replies']], ['Final'])
        self.assertEqual(len(value['source_items']), 2)
        prior['capture']['captured_at'] = '2026-11-01T00:00:00Z'
        fresh['capture']['captured_at'] = '2026-11-02T00:00:00Z'
        self.assertEqual([r['text'] for r in store.merge(fresh, prior)['replies']], ['Final'])

    def test_timestamps_order_whole_seconds_before_fractional_seconds(self):
        _, prior = record()
        _, fresh = record()
        prior['ended'] = '2026-11-02T00:00:00Z'
        fresh['ended'] = '2026-11-02T00:00:00.500000Z'
        self.assertEqual(store.merge(prior, fresh)['ended'], fresh['ended'])
        self.assertLess(store.order({'at': prior['ended']}), store.order({'at': fresh['ended']}))

    def test_newer_observation_of_shortened_source_keeps_current_gap_report(self):
        _, prior = record([{'id': 'tail', 'data': {}}], source_metadata={'catalog': {'updated_at': 1700000000}})
        _, fresh = record(source_metadata={'catalog': {'updated_at': 1700000000}},
                          capture={'state': 'partial', 'gaps': ['Source became unavailable']})
        prior['capture']['captured_at'] = '2026-11-02T00:00:00Z'
        fresh['capture']['captured_at'] = '2026-11-03T00:00:00Z'
        fresh['ended'] = '2026-11-01T00:00:00Z'
        value = store.merge(prior, fresh)
        self.assertIn('Source became unavailable', value['capture']['gaps'])
        self.assertEqual(value['ended'], prior['ended'])

    def test_updated_native_item_keeps_prior_payload_as_revision(self):
        _, prior = record([{'id': 'one', 'data': {'status': 'running'}}])
        _, fresh = record([{'id': 'one', 'data': {'status': 'completed'}}])
        value = store.merge(prior, fresh)
        self.assertEqual(value['source_items'][0]['data']['status'], 'completed')
        self.assertEqual(value['source_revisions'][0]['data']['status'], 'running')

    def test_attachment_siblings_relationships_and_owner_provenance_survive(self):
        _, prior = record(attachments=[{'source_item': 'same', 'kind': 'media', 'data': ['image']},
                                      {'source_item': 'same', 'kind': 'artifact', 'data': ['file']}],
                          relationships=[{'session_id': 'parent-one'}])
        _, fresh = record()
        value = store.merge(prior, fresh)
        self.assertEqual(len(value['attachments']), 2)
        self.assertEqual(value['relationships'], [{'session_id': 'parent-one'}])
        args = ('codex', 'thread-00001', '', 1700000000, 1700000001,
                [{'text': 'Owner', 'origin': {'kind': 'user'}}], [], {}, '', [], [], 'fixture')
        owner = sessions.record(*args)[1]['prompts'][0]
        self.assertNotIn('origin', owner)
        self.assertEqual(owner['provenance']['kind'], 'user')

    def test_path_is_pinned_and_unverified_legacy_prose_is_not_owner_input(self):
        _, prior = record()
        prior.update(format='local-conversation/1', schema=5,
                     prompts=[{'at': '2026-11-01T00:00:00Z', 'text': 'Inherited context'}])
        _, fresh = record()
        fresh['day'] = '2026-11-02'
        value = store.merge(prior, fresh)
        self.assertEqual(value['day'], '2026-11-01')
        self.assertEqual(value['prompts'], [])
        self.assertEqual(value['legacy_entries'][0]['text'], 'Inherited context')
        bad = dict(fresh, session_id='other-thread')
        with self.assertRaises(ValueError):
            store.merge(prior, bad)
        with self.assertRaises(ValueError):
            store.merge(fresh, prior)

    def test_prior_owner_history_remains_readable_when_source_disappears(self):
        _, prior = record(prompts=[{'at': '2026-11-01T00:00:00Z', 'text': 'Owner ask'}],
                          replies=[{'at': '2026-11-01T00:00:01Z', 'text': 'Saved answer'}])
        prior.update(format='local-conversation/1', schema=5)
        prior['capture']['source'] = 'history-database'
        _, fresh = record()
        value = store.merge(prior, fresh)
        self.assertEqual(value['prompts'][0]['text'], 'Owner ask')
        self.assertEqual(value['replies'][0]['text'], 'Saved answer')
        self.assertEqual(value['exchanges'], 1)
        self.assertEqual(value['prompts'][0]['provenance']['basis'], 'prior-history-projection')
        _, restored = record(prompts=[{'id': 'real', 'at': '2026-11-01T00:00:00Z', 'text': 'Owner ask'}])
        self.assertEqual(len(store.merge(value, restored)['prompts']), 1)

    def test_concurrent_staging_serializes_union_and_unchanged_poll_keeps_time(self):
        with tempfile.TemporaryDirectory() as directory:
            path, first = record([{'id': 'one', 'data': {}}])
            first['capture']['captured_at'] = '2026-11-01T01:00:00Z'
            store.stage([(path, first)], directory)
            _, second = record([{'id': 'two', 'data': {}}])
            _, third = record([{'id': 'three', 'data': {}}])
            with ThreadPoolExecutor(max_workers=2) as pool:
                list(pool.map(lambda r: store.stage([r], directory), [(path, second), (path, third)]))
            with closing(sqlite3.connect(Path(directory) / 'local-sessions/captured.sqlite')) as conn:
                import json
                value = json.loads(conn.execute('select body from captured').fetchone()[0])
            self.assertEqual({r['id'] for r in value['source_items']}, {'one', 'two', 'three'})
            fresh = dict(value, capture={**value['capture'], 'captured_at': '2026-11-03T00:00:00Z'})
            self.assertEqual(store.merge(value, fresh)['capture']['captured_at'], value['capture']['captured_at'])

    def test_narrow_omissions_leave_command_code_and_unknown_fields_whole(self):
        counts = {}
        original = {'code': 'data:image/png;base64,sample', 'data': 'ordinary text', 'binary_catalog': b'opaque metadata',
                    'unknown': {'a': 'b'}, 'media': [{'uri': 'data:image/png;base64,AAAA'}],
                    'encrypted_content': 'opaque'}
        value = sessions.clean_payload(original, counts)
        self.assertEqual(value['code'], original['code'])
        self.assertEqual(value['data'], original['data'])
        self.assertEqual(value['unknown'], original['unknown'])
        self.assertEqual(value['binary_catalog']['encoding'], 'base64')
        self.assertEqual(value['binary_catalog']['bytes'], len(original['binary_catalog']))
        self.assertEqual(value['media'][0]['uri']['omitted'], 'media_bytes')
        self.assertEqual(counts, {'media_bytes': 1, 'encrypted_content': 1})
        self.assertEqual(sessions.clean_payload(value), value)

    def test_pending_survives_no_new_capture_and_ack_does_not_hide_newer_evidence(self):
        with tempfile.TemporaryDirectory() as directory:
            path, first = record([{'id': 'one', 'data': {}}])
            store.stage([(path, first)], directory)
            batch = next(store.pending(directory))
            self.assertEqual(len(batch), 1)
            store.stage([], directory)
            self.assertEqual(len(next(store.pending(directory))), 1)
            _, fresh = record([{'id': 'two', 'data': {}}])
            store.stage([(path, fresh)], directory)
            store.acknowledge(directory, batch)
            updated = next(store.pending(directory))
            self.assertEqual(len(updated[0][1]['source_items']), 2)
            store.acknowledge(directory, updated)
            self.assertEqual(list(store.pending(directory)), [])

    def test_second_identical_collection_does_not_queue_a_new_publication(self):
        with tempfile.TemporaryDirectory() as directory:
            path, candidate = record([{'id': 'one', 'data': {}}])
            store.stage([(path, candidate)], directory)
            batch = next(store.pending(directory))
            store.acknowledge(directory, batch)
            _, fresh = record([{'id': 'one', 'data': {}}])
            store.stage([(path, fresh)], directory)
            self.assertEqual(list(store.pending(directory)), [])

    def test_stage_rejects_foreign_path_and_join_key_collision(self):
        with tempfile.TemporaryDirectory() as directory:
            path, first = record()
            store.stage([(path, first)], directory)
            wrong = dict(first, session_id='another-thread')
            with self.assertRaises(ValueError):
                store.stage([(path, wrong)], directory)
            with self.assertRaises(ValueError):
                store.stage([('sessions/2026/11/2026-11-01-0000000000000000.json', first)], directory)

    def test_remote_blob_with_swapped_filename_is_rejected(self):
        path, candidate = record()
        foreign = path.replace(candidate['short'], '0' * 16)
        body = store.encode(candidate)
        oid = 'a' * 40
        def git(repository, command, *args, **kwargs):
            if command == 'ls-tree':
                # The filename selects another wanted join key, while its body
                # claims the first identity. Both claims must agree.
                return ('100644 blob ' + oid + '\t' + foreign).encode() + b'\0'
            return (oid + ' blob ' + str(len(body)) + '\n').encode() + body + b'\n'
        hint = {'assistant': 'codex', 'session_id': 'other-thread', 'short': '0' * 16}
        with self.assertRaises(ValueError):
            store.prior_records(Path('.'), 'revision', [(path, candidate), (foreign, hint)], git)

    def test_run_retries_pending_evidence_even_without_current_source_records(self):
        with tempfile.TemporaryDirectory() as directory:
            path, candidate = record([{'id': 'saved', 'data': {'text': 'Saved before source vanished'}}])
            store.stage([(path, candidate)], directory)
            snapshot = {'checkouts': [], 'sessions': [], 'observedAt': '2026-11-24T00:00:00Z'}
            with patch.object(activity, 'build', return_value=(snapshot, [])), \
                 patch('workspace_layout.resolve_repository', return_value=Path(directory) / 'web-tools-private'), \
                 patch.object(activity, 'publish', return_value='published') as publish:
                result = activity.run(Path(directory), Path(directory), Path(directory), push=True)
            self.assertEqual(result['records'], 1)
            self.assertEqual(publish.call_args_list[0].args[2], 'main')
            self.assertIn(path, publish.call_args_list[0].args[1])
            self.assertEqual(list(store.pending(directory)), [])

    def test_preview_streams_without_retaining_prepared_records(self):
        with tempfile.TemporaryDirectory() as directory:
            path, candidate = record()
            staged = []
            prepared, report = backfill.prepare(iter([(path, candidate)]), None, None, directory,
                                                prior={}, retain=False,
                                                on_record=lambda p, r: staged.append(p))
            self.assertEqual(prepared, [])
            self.assertEqual(staged, [path])
            self.assertEqual(report['records'], 1)

    def git(self, path, *arguments):
        result = subprocess.run(['git', '-C', str(path), '-c', 'core.hooksPath=' + str(Path(path) / 'no-hooks'),
                                 '-c', 'commit.gpgsign=false', *arguments], capture_output=True, check=True)
        return result.stdout.decode().strip()

    def test_publisher_unions_remote_evidence_and_keeps_existing_path_and_index(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            repository, remote = base / 'repo', base / 'remote.git'
            repository.mkdir()
            self.git(repository, 'init', '--initial-branch=main')
            self.git(repository, 'config', 'user.name', 'Fixture')
            self.git(repository, 'config', 'user.email', 'fixture@example.test')
            path, prior = record([{'id': 'old', 'data': {'result': 'Evidence'}}])
            target = repository / path
            target.parent.mkdir(parents=True)
            target.write_bytes(store.encode(prior))
            self.git(repository, 'add', path)
            self.git(repository, 'commit', '-m', 'seed')
            self.git(repository, 'init', '--bare', str(remote))
            self.git(repository, 'remote', 'add', 'origin', str(remote))
            self.git(repository, 'push', 'origin', 'main')
            index = (repository / '.git/index').read_bytes()
            head = self.git(repository, 'rev-parse', 'HEAD')
            _, fresh = record([{'id': 'new', 'data': {}}])
            fresh['day'] = '2026-11-02'
            new_path = sessions.record_path(fresh)
            with patch.object(activity.inventory, 'approved_origin', return_value=True):
                result = activity.publish(repository, {new_path: store.encode(fresh)}, 'main', 'Fixture', root=base, state=base / 'state')
            self.assertEqual(result, 'published')
            import json
            value = json.loads(self.git(repository, 'show', 'origin/main:' + path))
            self.assertEqual({r['id'] for r in value['source_items']}, {'old', 'new'})
            paths = self.git(repository, 'ls-tree', '-r', '--name-only', 'origin/main')
            self.assertNotIn(new_path, paths)
            self.assertEqual((repository / '.git/index').read_bytes(), index)
            self.assertEqual(self.git(repository, 'rev-parse', 'HEAD'), head)

    def test_backfill_defaults_to_preview_and_reports_counts_without_content(self):
        with tempfile.TemporaryDirectory() as directory:
            path, candidate = record([{'id': 'one', 'data': {'text': 'PRIVATE CONTENT'}}])
            rows, report = backfill.prepare([(path, candidate)], None, None, directory)
            self.assertTrue((Path(directory) / path).is_file())
            self.assertEqual(report['new'], 1)
            self.assertNotIn('PRIVATE CONTENT', store.encode(report).decode())
            self.assertEqual(rows[0][1]['format'], 'local-conversation/2')

    def test_pending_yields_normal_batches_before_oversized_solo_records(self):
        with tempfile.TemporaryDirectory() as directory:
            big_path, big = sessions.record(
                'codex', 'oversized-1', 'Big', 1700000000, 1700000001,
                [], [], {}, '', [], [], 'fixture', kind='user',
                source_items=[{'id': 'b1', 'data': {'text': 'x' * 4096}}],
            )
            small1_path, small1 = sessions.record('codex', 'small-2', 'Small 2', 1700000002, 1700000003,
                                                  [], [], {}, '', [], [], 'fixture', kind='user')
            small2_path, small2 = sessions.record('codex', 'small-3', 'Small 3', 1700000004, 1700000005,
                                                  [], [], {}, '', [], [], 'fixture', kind='user')
            store.stage([(big_path, big)], directory)
            store.stage([(small1_path, small1)], directory)
            store.stage([(small2_path, small2)], directory)
            batches = list(store.pending(directory, max_records=16, max_bytes=2048))
            self.assertEqual([[path for path, _, _ in batch] for batch in batches],
                             [[small1_path, small2_path], [big_path]])


if __name__ == '__main__':
    unittest.main()
