"""Capture from real SQLite fixtures and publish without altering a checkout."""
import json
import base64
from contextlib import closing, nullcontext
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1] / 'worker'))
import local_activity as activity
import local_sessions as sessions


class CaptureChecks(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.profile = Path(self.temp.name)
        self.root = self.profile / 'gh'
        self.root.mkdir()
        self.state = self.profile / 'state'

    def test_codex_history_survives_absent_rollout_and_keeps_metadata_stubs(self):
        root = self.profile / '.codex'
        root.mkdir()
        with closing(sqlite3.connect(root / 'state_5.sqlite')) as db, db:
            db.execute('create table threads(id,title,cwd,rollout_path,created_at,updated_at)')
            for identity in ['thread-0001', 'thread-0002']:
                db.execute('insert into threads values(?,?,?,?,?,?)', (identity, 'Fixture work', str(self.root / 'project'), 'missing.jsonl', 1700000000, 1700000020))
        with closing(sqlite3.connect(root / 'thread_history_1.sqlite')) as db, db:
            db.execute('create table thread_items(thread_id,item_json,item_type,created_at_ms,rollout_ordinal)')
            values = [('userMessage', {'content': [{'type': 'text', 'text': 'Preserve this ask'}]}),
                      ('agentMessage', {'text': 'Preserve this reply'}), ('reasoning', {'summary': [{'text': 'Exposed source summary'}]})]
            for i, (kind, value) in enumerate(values):
                db.execute('insert into thread_items values(?,?,?,?,?)', ('thread-0001', json.dumps(value), kind, 1700000000000 + i * 1000, i))
        checkouts = [{'id': 'co', 'path': self.root / 'project', 'repo': 'fixture/project'}]
        records, coverage = sessions.codex(self.profile, checkouts)
        self.assertEqual((coverage['captured'], coverage['metadata_only']), (2, 1))
        record = records[0][1]
        self.assertEqual(record['capture']['source'], 'history-database')
        self.assertEqual(record['repos'][0]['checkout'], 'co')
        self.assertEqual(record['replies'][0]['text'], 'Preserve this reply')
        self.assertIn('Exposed source summary', json.dumps(record['source_items']))
        self.assertEqual(record['capture']['state'], 'partial')
        self.assertNotEqual(record['short'], 'thread-0')

    def test_gemini_new_root_duplicate_steps_and_exposed_thinking(self):
        root = self.profile / '.gemini/antigravity'
        root.mkdir(parents=True)
        with closing(sqlite3.connect(root / 'conversation_summaries.db')) as db, db:
            db.execute('create table conversation_summaries(conversation_id,title,workspace_uris,killed,last_modified_time)')
            db.execute('insert into conversation_summaries values(?,?,?,?,?)', ('gemini-0001', 'New root', json.dumps([(self.root / 'project').as_uri()]), 0, '2026-11-11T00:00:00Z'))
        path = root / 'brain/gemini-0001/.system_generated/logs/transcript.jsonl'
        path.parent.mkdir(parents=True)
        rows = [dict(step_index=0, source='USER_EXPLICIT', type='USER_INPUT', content='Ask', created_at='2026-11-11T00:00:00Z'),
                dict(step_index=1, source='MODEL', type='PLANNER_RESPONSE', content='Draft reply', created_at='2026-11-11T00:00:01Z'),
                dict(step_index=1, source='MODEL', type='PLANNER_RESPONSE', content='Final reply', thinking='Exposed source summary', created_at='2026-11-11T00:00:01Z',
                     tool_calls=[{'name': 'view_file', 'args': {'AbsolutePath': str(self.root / 'project/readme.txt')}}])]
        path.write_text('\n'.join(map(json.dumps, rows)))
        records, coverage = sessions.gemini(self.profile, [{'id': 'co', 'path': self.root / 'project', 'repo': 'fixture/project'}])
        record = records[0][1]
        self.assertEqual(coverage['captured'], 1)
        self.assertEqual([r['text'] for r in record['replies']], ['Final reply'])
        self.assertEqual(record['repos'][0]['checkout'], 'co')
        self.assertEqual(record['thinking'][0]['text'], 'Exposed source summary')

    def git(self, repo, *args):
        value = subprocess.run(['git', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=' + str(self.profile / 'no-hooks'), '-C', str(repo), *args], capture_output=True, text=True)
        self.assertEqual(value.returncode, 0, value.stderr)
        return value.stdout.strip()

    def repo(self, path):
        path.mkdir(parents=True)
        self.git(path, 'init', '--initial-branch=main')
        self.git(path, 'config', 'user.name', 'Fixture')
        self.git(path, 'config', 'user.email', 'fixture@example.test')
        (path / 'keep.txt').write_text('Keep source')
        self.git(path, 'add', 'keep.txt')
        self.git(path, 'commit', '-m', 'seed')
        return path

    def probe_private_writer(self, repository, state):
        source = '''
from pathlib import Path
import sys
sys.path.insert(0, sys.argv[1])
import workspace_writer as writer
root, state, repository = map(Path, sys.argv[2:5])
try:
    with writer.mutation_lease(root, state, repository):
        print('acquired')
except writer.WriterBlocked as error:
    print(error.reason)
    sys.exit(3)
'''
        return subprocess.run([sys.executable, '-B', '-c', source, str(Path(activity.__file__).parent),
                               str(self.root), str(state), str(repository)],
                              capture_output=True, text=True, timeout=30)

    def stage_fairness_records(self, state, count):
        records = [sessions.record('codex', 'fairness-' + str(index), 'Fixture',
                                   '2026-11-01T00:00:00Z', '2026-11-02T00:00:00Z',
                                   [], [], {}, '', [], [], 'fixture', kind='user',
                                   source_items=[{'id': str(index), 'data': {'text': 'Preserved evidence'}}])
                   for index in range(count)]
        activity.session_store.stage(records, state)

    def test_publication_batches_yield_after_acknowledgement_with_private_store_unlocked(self):
        repository = self.repo(self.root / 'web-tools-private')
        self.stage_fairness_records(self.state, 33)
        snapshot = {'checkouts': [], 'sessions': [], 'observedAt': '2026-11-24T00:00:00Z'}
        publications, remaining = [], []
        def publish(path, files, branch, subject, *, acquire=None):
            if not publications:
                self.assertIsNotNone(acquire)
                with acquire() if acquire else nullcontext():
                    blocked = self.probe_private_writer(repository, self.state)
                    self.assertEqual((blocked.returncode, blocked.stdout.strip()), (3, 'updater-busy'), blocked.stderr)
            publications.append((branch, len(files)))
            return 'published' if len(publications) % 2 else 'unchanged'
        def yield_turn(seconds):
            self.assertGreater(seconds, 0)
            self.assertLessEqual(seconds, .5, 'The cooperative yield must stay short and bounded')
            available = self.probe_private_writer(repository, self.state)
            self.assertEqual((available.returncode, available.stdout.strip()), (0, 'acquired'), available.stderr)
            remaining.append(sum(len(batch) for batch in activity.session_store.pending(self.state)))
        with patch.object(activity, 'build', return_value=(snapshot, [])), \
             patch.object(activity, '_publish', side_effect=publish), \
             patch.object(activity, 'time', SimpleNamespace(sleep=yield_turn)):
            result = activity.run(self.root, self.state, self.profile, push=True)
        self.assertEqual(publications, [('main', 16), ('main', 16), ('main', 1), ('background', 1)])
        self.assertEqual(remaining, [17, 1, 0], 'Only acknowledged progress may yield to another publisher')
        self.assertEqual(result['records'], 33)
        self.assertEqual(list(activity.session_store.pending(self.state)), [])

    def test_failed_or_empty_publication_makes_no_acknowledgement_or_progress_pause(self):
        repository = self.repo(self.root / 'web-tools-private')
        snapshot = {'checkouts': [], 'sessions': [], 'observedAt': '2026-11-24T00:00:00Z'}
        for name, outcome in [('empty', 'published'), ('superseded', 'superseded'),
                              ('unavailable', 'unavailable'), ('failed', activity.inventory.InventoryError('fixture'))]:
            with self.subTest(outcome=name):
                state = self.state / name
                self.stage_fairness_records(state, 0 if name == 'empty' else 1)
                with patch.object(activity, 'build', return_value=(snapshot, [])), \
                     patch.object(activity, '_publish', side_effect=outcome if isinstance(outcome, Exception) else None,
                                  return_value=outcome), \
                     patch.object(activity.session_store, 'acknowledge', wraps=activity.session_store.acknowledge) as ack, \
                     patch.object(activity, 'time') as clock:
                    if isinstance(outcome, Exception):
                        with self.assertRaises(activity.inventory.InventoryError):
                            activity.run(self.root, state, self.profile, push=True)
                    else:
                        result = activity.run(self.root, state, self.profile, push=True)
                        self.assertEqual(result['records'], 0)
                    ack.assert_not_called()
                    clock.sleep.assert_not_called()
                self.assertEqual(sum(len(batch) for batch in activity.session_store.pending(state)),
                                 0 if name == 'empty' else 1)

    def test_worktrees_share_stash_store_and_failed_comparisons_stay_unknown(self):
        repo = self.repo(self.root / 'project')
        sibling = self.root / 'second'
        self.git(repo, 'worktree', 'add', '-b', 'feature', str(sibling))
        (repo / '.git/info/exclude').write_text('ignored.log\n')
        (repo / 'ignored.log').write_text('generated content')
        (repo / 'keep.txt').write_text('stashed work')
        self.git(repo, 'stash', 'push', '-m', 'fixture')
        (repo / 'keep.txt').write_text('local work')
        snapshot, _ = activity.build(self.root, self.state, self.profile, legacy=False)
        self.assertEqual(len(snapshot['checkouts']), 2)
        self.assertEqual(len(snapshot['stores']), 1)
        self.assertEqual(snapshot['stores'][0]['stashes'], 1)
        self.assertEqual({r['integration'] for r in snapshot['checkouts']}, {'unknown'})
        changed = next(r for r in snapshot['checkouts'] if r['path'] == 'project')
        self.assertEqual((changed['publication'], changed['changed']), ('unknown', 1))
        self.assertEqual(changed['ignored'], 1)

    def test_named_publication_preserves_index_files_and_remote_siblings(self):
        repo = self.repo(self.root / 'store')
        remote = self.profile / 'remote.git'
        self.git(repo, 'init', '--bare', str(remote))
        self.git(repo, 'remote', 'add', 'origin', str(remote))
        self.git(repo, 'push', 'origin', 'main')
        (repo / 'keep.txt').write_text('STAGED_WORK_MUST_SURVIVE')
        self.git(repo, 'add', 'keep.txt')
        before = (repo / '.git/index').read_bytes()
        head = self.git(repo, 'rev-parse', 'HEAD')
        files = {'sessions/2026/11/2026-11-11-aabbccdd.json': b'{"prompts":[]}\n',
                 'sessions/2026/11/2026-11-11-eeff0011.json': '{"title":"Native café"}\n'.encode()}
        scratch = self.profile / 'capture scratch with spaces'
        scratch.mkdir()
        temporary = tempfile.TemporaryDirectory
        with patch.object(activity.inventory, 'approved_origin', return_value=True), \
             patch.object(activity.tempfile, 'TemporaryDirectory', side_effect=lambda **kw: temporary(dir=scratch, **kw)):
            with patch.object(activity.inventory, 'git', wraps=activity.inventory.git) as operations:
                self.assertEqual(activity.publish(repo, files, 'main', 'Capture fixture', root=self.root, state=self.state), 'published')
                writes = [c for c in operations.call_args_list if 'hash-object' in c.args]
                self.assertEqual(len(writes), 1, 'Captured records must share one Git object-writing process')
            self.assertEqual(activity.publish(repo, files, 'main', 'Capture fixture', root=self.root, state=self.state), 'unchanged')
        self.assertEqual(list(scratch.iterdir()), [])
        for path, body in files.items():
            actual = subprocess.run(['git', '-C', str(repo), 'show', 'origin/main:' + path], capture_output=True)
            self.assertEqual(actual.returncode, 0)
            self.assertEqual(actual.stdout, body)
        self.assertEqual((repo / '.git/index').read_bytes(), before)
        self.assertEqual(self.git(repo, 'rev-parse', 'HEAD'), head)
        self.assertEqual((repo / 'keep.txt').read_text(), 'STAGED_WORK_MUST_SURVIVE')
        self.assertEqual(self.git(repo, 'show', 'origin/main:keep.txt'), 'Keep source')
        self.assertFalse((repo / 'sessions').exists())

    def test_publication_matches_checked_tips_without_one_process_per_tip(self):
        repo = self.repo(self.root / 'project')
        ancestor = self.git(repo, 'rev-parse', 'HEAD')
        (repo / 'keep.txt').write_text('remote content')
        self.git(repo, 'commit', '-am', 'remote tip')
        tip = self.git(repo, 'rev-parse', 'HEAD')
        sibling = self.root / 'older'
        self.git(repo, 'worktree', 'add', '--detach', str(sibling), ancestor)
        source = {'checkedAt': '2026-11-17T00:00:00Z', 'defaultBranch': 'main',
                  'tips': {**{str(i): format(i + 1, '040x') for i in range(30)}, 'main': tip}}
        def observe():
            return activity.observe({'id': 'older', 'path': sibling, 'scope': 'repositories', 'relative': 'older'}, self.state)
        with patch.object(activity.repositories, 'read_source', return_value=source), \
             patch.object(activity.repositories, 'git', wraps=activity.repositories.git) as operations:
            self.assertEqual(observe()['publication'], 'pushed')
            reference_reads = [c for c in operations.call_args_list if 'for-each-ref' in c.args]
            self.assertEqual(len(reference_reads), 1)
            self.assertFalse(any('--is-ancestor' in c.args for c in operations.call_args_list))
            self.git(sibling, 'switch', '-c', 'local-work')
            (sibling / 'keep.txt').write_text('unpublished content')
            self.git(sibling, 'commit', '-am', 'local work')
            source['tips']['local-work'] = ancestor
            self.assertEqual(observe()['publication'], 'local-commits')

    def test_activity_publishes_before_file_inventory_and_survives_its_failure(self):
        order = []
        def capture(*args, **kwargs):
            order.append('activity')
            return {'snapshot': 'published'}
        def inventory(*args, **kwargs):
            order.append('inventory')
            raise activity.inventory.InventoryError('fixture')
        with patch.object(sys, 'argv', ['repositories', '--root', str(self.root), '--state', str(self.state), '--publish-lenovo-files']), \
             patch.object(activity, 'run', side_effect=capture), \
             patch.object(activity.inventory, 'publish', side_effect=inventory), \
             patch('builtins.print') as output:
            activity.repositories.main()
        self.assertEqual(order, ['activity', 'inventory'])
        self.assertEqual(json.loads(output.call_args.args[0])['activity'], {'snapshot': 'published'})

    def test_gh_only_discovery_excludes_legacy_and_archive_folders_while_keeping_sessions(self):
        alpha = self.repo(self.root / 'alpha/main')
        self.git(alpha, 'worktree', 'add', '-b', 'feature', str(self.root / 'alpha/worktrees/feature'))
        self.repo(self.root / 'legacy')
        self.repo(self.root / '_archive/old')
        self.repo(self.root / '_checks/verify')
        self.repo(self.root / 'alpha/archive/anchor')
        self.repo(self.profile / 'Code/experiment')
        outside = self.repo(self.profile / 'Documents/Codex/2026-09-11/thread/repo')
        codex_root = self.profile / '.codex'
        codex_root.mkdir(parents=True)
        with closing(sqlite3.connect(codex_root / 'state_5.sqlite')) as db, db:
            db.execute('create table threads(id,title,cwd,rollout_path,created_at,updated_at)')
            db.execute('insert into threads values(?,?,?,?,?,?)',
                       ('thread-outside-1', 'Outside work', str(outside), 'missing.jsonl', 1700000000, 1700000020))
        snapshot, _ = activity.build(self.root, self.state, self.profile)
        self.assertEqual(snapshot['coverage']['roots'], ['repositories'])
        self.assertEqual(snapshot['standalone'], [])
        self.assertEqual([row['path'] for row in snapshot['checkouts']],
                         ['alpha/main', 'alpha/worktrees/feature', 'legacy'])
        self.assertEqual(len(snapshot['sessions']), 1)
        self.assertEqual(snapshot['sessions'][0]['id'], activity.local_sessions.short_id('codex', 'thread-outside-1'))

    def test_build_projects_display_name_branch_status_and_main_sync(self):
        alpha = self.repo(self.root / 'alpha/main')
        self.git(alpha, 'remote', 'add', 'origin', 'https://github.com/fixture/alpha.git')
        main_head = self.git(alpha, 'rev-parse', 'HEAD')
        feat = self.root / 'alpha/worktrees/feat'
        self.git(alpha, 'worktree', 'add', '-b', 'codex/feat', str(feat))
        (feat / 'keep.txt').write_text('branch work')
        self.git(feat, 'commit', '-am', 'feat commit')
        feat_head = self.git(feat, 'rev-parse', 'HEAD')
        repo_key = activity.repositories.key('fixture/alpha')
        activity.repositories.write_source(self.state, repo_key, {
            'checkedAt': '2026-12-08T12:00:00+00:00',
            'defaultBranch': 'main',
            'tips': {'main': main_head, 'codex/feat': feat_head},
            'pullRequestsCheckedAt': '2026-12-08T12:00:00+00:00',
            'pullRequests': {
                'codex/feat': {
                    'number': 42, 'title': 'Fix view',
                    'url': 'https://github.com/fixture/alpha/pull/42',
                    'state': 'open', 'head': feat_head,
                }
            },
            'mainSync': {
                'state': 'blocked', 'reason': 'local-changes', 'folder': 'alpha/main',
                'checkedAt': '2026-12-08T12:00:00+00:00', 'updatedAt': None,
            },
            'mainSyncBasis': {
                'defaultBranch': 'main', 'target': main_head,
                'branch': 'main', 'head': main_head, 'defaultFolders': ['alpha/main'],
            },
        })
        snapshot, _ = activity.build(self.root, self.state, self.profile)
        by_path = {row['path']: row for row in snapshot['checkouts']}
        main_row = by_path['alpha/main']
        feat_row = by_path['alpha/worktrees/feat']
        self.assertEqual(main_row['displayName'], 'main')
        self.assertEqual(main_row['branchStatus']['state'], 'main')
        self.assertEqual(main_row['mainSync']['state'], 'blocked')
        self.assertEqual(main_row['mainSync']['reason'], 'local-changes')
        self.assertEqual(feat_row['displayName'], 'feat')
        self.assertEqual(feat_row['branchStatus']['state'], 'open')
        self.assertEqual(feat_row['branchStatus']['number'], 42)
        self.assertNotIn('mainSync', feat_row)

    def test_cached_session_links_follow_layout_ids_without_rewriting_evidence(self):
        main = self.repo(self.root / 'alpha/main')
        feature = self.root / 'alpha/worktrees/feature'
        self.git(main, 'remote', 'add', 'origin', 'https://github.com/fixture/alpha.git')
        self.git(main, 'worktree', 'add', '-b', 'codex/feature', str(feature))
        outside = self.repo(self.profile / 'Code/outside')
        self.git(outside, 'remote', 'add', 'origin', 'https://github.com/fixture/alpha.git')
        self.state.mkdir()
        (self.state / 'workspace-layout.json').write_text(json.dumps({
            'schemaVersion': 1, 'recordedRoot': str(self.root.resolve()),
            'aliases': {'alpha/main': 'alpha', 'alpha/worktrees/feature': 'alpha-feature'},
            'maintenance': {},
        }), encoding='utf-8')
        canonical = activity.workspace_layout.checkout_identity(self.root, main, self.state)
        current_feature = activity.workspace_layout.checkout_identity(self.root, feature, self.state)
        previous = activity.repositories.key(str(main.resolve()).casefold())
        outside_id = activity.repositories.key(str(outside.resolve()).casefold())
        self.assertNotEqual(canonical, previous, 'The fixture exercises an actual layout alias')

        def cached(identity, checkout_ids):
            return {'id': identity, 'provider': 'codex', 'title': 'Cached fixture',
                    'ended': '2026-12-08T12:00:00Z', 'capture': {'state': 'partial'},
                    'repos': [{'name': 'fixture/alpha', 'checkout': value, 'basis': 'observed-path'}
                              for value in checkout_ids]}

        saved = [cached('old-only', [previous]), cached('current-id', [current_feature]),
                 cached('both-ids', [previous, canonical]), cached('outside-gh', [outside_id]),
                 cached('no-checkout', [])]
        with closing(activity.session_store.connect(self.state)) as db, db:
            for row in saved:
                # Deliberately opaque bodies make a prose reread fail. The
                # projection only needs the collector's cached summary column.
                db.execute('insert into captured(provider,session_id,body,body_digest,published_digest,summary) '
                           'values(?,?,?,?,?,?)', ('codex', row['id'], b'OPAQUE_CAPTURE_MUST_SURVIVE',
                                                'unchanged-body', 'unchanged-published', json.dumps(row)))
            before = db.execute('select * from captured order by session_id').fetchall()
        with patch.object(activity.session_collect, 'catalog',
                          side_effect=lambda profile, provider: ([], {'provider': provider, 'state': 'ready'})), \
             patch.object(activity.session_collect, '_reader', side_effect=AssertionError('No prose reread')) as source:
            snapshot, records = activity.build(self.root, self.state, self.profile, durable=True, limit=0)
        source.assert_not_called()
        by_path = {row['path']: row for row in snapshot['checkouts']}
        self.assertEqual(by_path['alpha/main']['id'], canonical)
        self.assertEqual([row['id'] for row in by_path['alpha/main']['sessions']], ['old-only', 'both-ids'])
        self.assertEqual([row['id'] for row in by_path['alpha/worktrees/feature']['sessions']], ['current-id'])
        self.assertEqual(snapshot['sessions'], saved, 'Cached links and outside-gh conversations are retained')
        self.assertEqual(records, [])
        self.assertNotIn('OPAQUE_CAPTURE_MUST_SURVIVE', json.dumps(snapshot))
        with closing(activity.session_store.connect(self.state)) as db:
            self.assertEqual(db.execute('select * from captured order by session_id').fetchall(), before)

    def test_network_publication_uses_available_cli_credentials_without_prompts(self):
        result = subprocess.CompletedProcess([], 0, stdout=b'ok')
        with patch.object(activity.inventory.shutil, 'which', return_value='C:/Tools With Spaces/gh.exe'), \
             patch.object(activity.inventory.subprocess, 'run', return_value=result) as command:
            self.assertEqual(activity.inventory.git(self.root, 'fetch', 'origin'), b'ok')
        arguments = command.call_args.args[0]
        self.assertIn('credential.helper=', arguments)
        self.assertIn("credential.helper=!'C:/Tools With Spaces/gh.exe' auth git-credential", arguments)
        self.assertEqual(command.call_args.kwargs['env']['GH_PROMPT_DISABLED'], '1')

    def test_snapshot_retries_file_conflicts_without_replacing_a_newer_observation(self):
        old = json.dumps({'observedAt': '2026-11-13T00:00:00+00:00'}).encode()
        body = json.dumps({'observedAt': '2026-11-17T00:00:00+00:00'}).encode()
        def metadata(sha, content):
            return {'type': 'file', 'path': activity.TARGET, 'sha': sha, 'encoding': 'base64',
                    'content': base64.b64encode(content).decode()}
        with patch.object(activity, 'github_api', side_effect=[(200, metadata('first', old)), (409, {}),
                                                               (200, metadata('next', old)), (200, {})]) as api:
            self.assertEqual(activity.publish_snapshot('gh', body, 'Fixture'), 'published')
        self.assertEqual(api.call_args_list[1].args[3]['sha'], 'first')
        self.assertEqual(api.call_args_list[3].args[3]['sha'], 'next')
        for call in (api.call_args_list[1], api.call_args_list[3]):
            self.assertTrue(call.args[1].endswith('/contents/state/local-work.json'))
            self.assertEqual(call.args[3]['branch'], 'background')
            self.assertEqual(base64.b64decode(call.args[3]['content']), body)
            self.assertIn('Co-Authored-By: Codex', call.args[3]['message'])
        with patch.object(activity, 'github_api', return_value=(200, metadata('new', body))) as api:
            self.assertEqual(activity.publish_snapshot('gh', old, 'Fixture'), 'superseded')
            self.assertEqual(api.call_count, 1)

    def test_snapshot_publishes_via_git_plumbing_and_skips_superseded(self):
        repo = self.repo(self.root / 'store')
        remote = self.profile / 'remote.git'
        self.git(repo, 'init', '--bare', str(remote))
        self.git(repo, 'remote', 'add', 'origin', str(remote))
        self.git(repo, 'checkout', '--orphan', 'background')
        self.git(repo, 'rm', '-rf', '.')
        old = json.dumps({'observedAt': '2026-11-13T00:00:00+00:00'}).encode()
        body = json.dumps({'observedAt': '2026-11-17T00:00:00+00:00'}).encode()
        (repo / 'state').mkdir()
        (repo / 'state/local-work.json').write_bytes(old)
        self.git(repo, 'add', 'state/local-work.json')
        self.git(repo, 'commit', '-m', 'seed background')
        self.git(repo, 'push', 'origin', 'background')
        self.git(repo, 'checkout', 'main')
        with patch.object(activity.inventory, 'approved_origin', return_value=True), \
             patch.object(activity, 'github_api', side_effect=AssertionError('must not use REST API')):
            self.assertEqual(activity._publish(repo, {activity.TARGET: body}, 'background', 'Observe local work'), 'published')
            self.assertEqual(activity._publish(repo, {activity.TARGET: body}, 'background', 'Observe local work'), 'unchanged')
            self.assertEqual(activity._publish(repo, {activity.TARGET: old}, 'background', 'Observe local work'), 'superseded')
        pushed = subprocess.run(['git', '-C', str(repo), 'show', 'origin/background:state/local-work.json'], capture_output=True)
        self.assertEqual(pushed.returncode, 0)
        self.assertEqual(pushed.stdout, body)

    def test_snapshot_api_parses_headers_without_exposing_response_errors(self):
        response = subprocess.CompletedProcess([], 0, stdout=b'HTTP/2.0 200 OK\r\nContent-Type: application/json\r\n\r\n{"sha":"fixture"}')
        with patch.object(activity.subprocess, 'run', return_value=response) as command:
            self.assertEqual(activity.github_api('gh', 'fixture', 'PUT', {'content': 'bytes'}), (200, {'sha': 'fixture'}))
        self.assertEqual(json.loads(command.call_args.kwargs['input']), {'content': 'bytes'})
        self.assertEqual(command.call_args.kwargs['env']['GH_PROMPT_DISABLED'], '1')

    def test_reconcile_and_archive_run_without_private_store_lock(self):
        repository = self.repo(self.root / 'store')
        remote = self.profile / 'remote.git'
        self.git(repository, 'init', '--bare', str(remote))
        self.git(repository, 'remote', 'add', 'origin', str(remote))
        self.git(repository, 'push', 'origin', 'main')
        path, candidate = sessions.record('codex', 'lock-free-reconcile', 'Fixture', 1700000000, 1700000001,
                                          [], [], {}, '', [], [], 'fixture', kind='user',
                                          source_items=[{'id': 'one', 'data': {'text': 'Evidence'}}])
        observed = {}
        orig_reconcile = activity.session_store.reconcile
        orig_archive = activity.session_codec.archive_files
        orig_git = activity.inventory.git

        def spy_reconcile(*args, **kwargs):
            probe = self.probe_private_writer(repository, self.state)
            observed['reconcile'] = (probe.returncode, probe.stdout.strip())
            return orig_reconcile(*args, **kwargs)

        def spy_archive(*args, **kwargs):
            probe = self.probe_private_writer(repository, self.state)
            observed['archive'] = (probe.returncode, probe.stdout.strip())
            return orig_archive(*args, **kwargs)

        def spy_git(repo, *args, **kwargs):
            if args and args[0] == 'push':
                probe = self.probe_private_writer(repository, self.state)
                observed['push'] = (probe.returncode, probe.stdout.strip())
            return orig_git(repo, *args, **kwargs)

        with patch.object(activity.inventory, 'approved_origin', return_value=True), \
             patch.object(activity.session_store, 'reconcile', side_effect=spy_reconcile), \
             patch.object(activity.session_codec, 'archive_files', side_effect=spy_archive), \
             patch.object(activity.inventory, 'git', side_effect=spy_git):
            outcome = activity.publish(repository, {path: candidate}, 'main', 'Fixture',
                                       root=self.root, state=self.state)
        self.assertEqual(outcome, 'published')
        self.assertEqual(observed, {
            'reconcile': (0, 'acquired'),
            'archive': (0, 'acquired'),
            'push': (3, 'updater-busy'),
        })

    def test_push_retry_reuses_reconciled_blobs_when_unrelated_main_advances(self):
        repository = self.repo(self.root / 'store')
        remote = self.profile / 'remote.git'
        self.git(repository, 'init', '--bare', str(remote))
        self.git(repository, 'remote', 'add', 'origin', str(remote))
        self.git(repository, 'push', 'origin', 'main')
        peer = self.profile / 'peer'
        self.git(self.profile, 'clone', '-b', 'main', str(remote), str(peer))
        self.git(peer, 'config', 'user.name', 'Peer')
        self.git(peer, 'config', 'user.email', 'peer@example.test')

        path, candidate = sessions.record('codex', 'retry-blob-reuse', 'Fixture', 1700000000, 1700000001,
                                          [], [], {}, '', [], [], 'fixture', kind='user',
                                          source_items=[{'id': 'one', 'data': {'text': 'Evidence'}}])
        counts = {'reconcile': 0, 'archive': 0, 'hash_object': 0, 'push': 0}
        orig_reconcile = activity.session_store.reconcile
        orig_archive = activity.session_codec.archive_files
        orig_git = activity.inventory.git

        def count_reconcile(*args, **kwargs):
            counts['reconcile'] += 1
            return orig_reconcile(*args, **kwargs)

        def count_archive(*args, **kwargs):
            counts['archive'] += 1
            return orig_archive(*args, **kwargs)

        def intercept_git(repo, *args, **kwargs):
            if args and args[0] == 'hash-object':
                counts['hash_object'] += 1
            if args and args[0] == 'push':
                counts['push'] += 1
                if counts['push'] == 1:
                    (peer / 'unrelated.txt').write_text('concurrent unrelated write\n', encoding='utf-8')
                    self.git(peer, 'add', 'unrelated.txt')
                    self.git(peer, 'commit', '-m', 'unrelated')
                    self.git(peer, 'push', 'origin', 'main')
            return orig_git(repo, *args, **kwargs)

        with patch.object(activity.inventory, 'approved_origin', return_value=True), \
             patch.object(activity.session_store, 'reconcile', side_effect=count_reconcile), \
             patch.object(activity.session_codec, 'archive_files', side_effect=count_archive), \
             patch.object(activity.inventory, 'git', side_effect=intercept_git), \
             patch.object(activity.time, 'sleep'):
            outcome = activity.publish(repository, {path: candidate}, 'main', 'Fixture',
                                       root=self.root, state=self.state)
        self.assertEqual(outcome, 'published')
        self.assertEqual(counts, {'reconcile': 1, 'archive': 1, 'hash_object': 1, 'push': 2})
        self.assertEqual(self.git(repository, 'show', 'origin/main:unrelated.txt'), 'concurrent unrelated write')
        self.assertIn('retry-blob-reuse', self.git(repository, 'show', 'origin/main:' + path))

    def test_failing_oversized_batch_does_not_block_other_batches_or_snapshot(self):
        repository = self.repo(self.root / 'web-tools-private')
        small_path, small = sessions.record('codex', 'small-0001', 'Small', 1700000000, 1700000001,
                                            [], [], {}, '', [], [], 'fixture', kind='user',
                                            source_items=[{'id': 's1', 'data': {'text': 'ok'}}])
        huge_path, huge = sessions.record('codex', 'huge-0002', 'Huge', 1700000002, 1700000003,
                                          [], [], {}, '', [], [], 'fixture', kind='user',
                                          source_items=[{'id': 'h1', 'data': {'text': 'x' * 4096}}])
        activity.session_store.stage([(huge_path, huge)], self.state)
        activity.session_store.stage([(small_path, small)], self.state)
        snapshot = {'checkouts': [], 'sessions': [], 'observedAt': '2026-11-24T00:00:00Z'}
        orig_pending = activity.session_store.pending
        seen = []

        def fake_publish(repo_path, files, branch, subject, *, acquire=None):
            seen.append((branch, sorted(files)))
            if huge_path in files:
                raise activity.inventory.InventoryError('oversized-push-failed')
            return 'published'

        with patch.object(activity, 'build', return_value=(snapshot, [])), \
             patch.object(activity.session_store, 'pending',
                          side_effect=lambda st: orig_pending(st, max_bytes=2048)), \
             patch.object(activity, '_publish', side_effect=fake_publish), \
             patch.object(activity.time, 'sleep'):
            with self.assertRaisesRegex(activity.inventory.InventoryError, 'oversized-push-failed'):
                activity.run(self.root, self.state, self.profile, push=True)

        self.assertEqual(seen, [('main', [small_path]), ('main', [huge_path]), ('background', [activity.TARGET])])
        remaining = [p for batch in orig_pending(self.state) for p, _, _ in batch]
        self.assertEqual(remaining, [huge_path])


if __name__ == '__main__': unittest.main()
