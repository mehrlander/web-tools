"""Isolated real-Git and synthetic provider-metadata updater regressions."""
from datetime import datetime, timedelta, timezone
from contextlib import contextmanager
import importlib.util
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1] / 'worker'))
import repository_sync as sync
import workspace_activity as activity


def command(*args):
    result = subprocess.run(['git', '-c', 'commit.gpgsign=false', *map(str, args)], capture_output=True, encoding='utf-8', errors='replace', timeout=30)
    if result.returncode:
        raise AssertionError(result.stderr)
    return result.stdout.strip()


@contextmanager
def database(path):
    conn = sqlite3.connect(path)
    try:
        with conn:
            yield conn
    finally:
        conn.close()


class RepositorySyncChecks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.suite = tempfile.TemporaryDirectory(prefix='web-tools-main-sync-')
        cls.addClassCleanup(cls.suite.cleanup)
        cls.template = Path(cls.suite.name) / 'template'
        command('init', '--initial-branch=main', cls.template)
        command('-C', cls.template, 'config', 'user.name', 'Fixture')
        command('-C', cls.template, 'config', 'user.email', 'fixture@example.test')
        command('-C', cls.template, 'config', 'remote.origin.url', 'https://github.com/fixture/project.git')
        command('-C', cls.template, 'config', 'core.hooksPath', str(Path(cls.suite.name) / 'no-hooks'))
        (cls.template / '.gitignore').write_text('ignored.txt\ncached/\n', encoding='utf-8')
        (cls.template / 'base.txt').write_text('base', encoding='utf-8')
        command('-C', cls.template, 'add', '.')
        command('-C', cls.template, 'commit', '-m', 'base')
        cls.base_head = command('-C', cls.template, 'rev-parse', 'HEAD')
        (cls.template / 'remote.txt').write_text('remote', encoding='utf-8')
        command('-C', cls.template, 'add', '.')
        command('-C', cls.template, 'commit', '-m', 'remote')
        cls.target = command('-C', cls.template, 'rev-parse', 'HEAD')
        command('-C', cls.template, 'update-ref', 'refs/remotes/origin/main', cls.target)
        command('-C', cls.template, 'reset', '--hard', cls.base_head)

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='web-tools-main-sync-case-')
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.local = self.root / 'laptop'
        shutil.copytree(self.template, self.local)
        self.profile = self.root / 'profile'
        self.profile.mkdir()
        self.state = self.root / 'state'
        self.entries = [self.entry(self.local)]
        self.source = {'defaultBranch': 'main', 'checkedAt': datetime.now(timezone.utc).isoformat(), 'tips': {'main': self.target}}
        self.calls = []

    def entry(self, path):
        return {'path': path, 'repo': 'fixture/project', 'common': command('-C', path, 'rev-parse', '--path-format=absolute', '--git-common-dir')}

    def git(self, path, *args, timeout=30, strip=True, input=None, max_output=None):
        self.calls.append(args)
        result = subprocess.run(['git', '--no-lazy-fetch', '--no-optional-locks', '-c', 'core.fsmonitor=false', '-C', str(path), *args],
                                input=input, capture_output=True, encoding='utf-8', errors='replace', timeout=timeout)
        if max_output is not None and len(result.stdout.encode('utf-8')) > max_output:
            return None
        return (result.stdout.strip() if strip else result.stdout) if result.returncode == 0 else None

    def run_sync(self, **kwargs):
        return sync.sync_default(self.entries, self.source, self.state, self.git, profile=self.profile,
                                 activity_probe=kwargs.pop('activity_probe', lambda _path, _profile: {'allow': True, 'reason': None}), **kwargs)

    def head(self):
        return command('-C', self.local, 'rev-parse', 'HEAD')

    def assert_blocked(self, reason, **kwargs):
        row = self.run_sync(**kwargs)
        self.assertEqual((row['state'], row['reason']), ('blocked', reason), row)
        self.assertEqual(self.head(), self.base_head)
        self.assertFalse(any('merge' in call for call in self.calls))
        return row

    def test_fast_forward_has_safe_flags_and_retains_last_update_on_current(self):
        row = self.run_sync()
        self.assertEqual((row['state'], row['reason'], row['folder']), ('updated', None, 'laptop'))
        self.assertEqual(self.head(), self.target)
        merge = next(call for call in self.calls if 'merge' in call)
        self.assertEqual(merge, ('-c', 'merge.autoStash=false', '-c', 'submodule.recurse=false', 'merge', '--ff-only', '--no-autostash', '--no-overwrite-ignore', self.target))
        self.assertFalse(any(set(call) & {'reset', 'stash', 'switch', 'checkout', 'push', 'clean'} for call in self.calls))
        self.source['mainSync'] = row
        self.assertEqual(self.run_sync()['updatedAt'], row['updatedAt'])
        self.assertEqual(self.run_sync()['state'], 'current')

    def ordinary_clone(self):
        # Advertise the future target so a complete clone receives its objects,
        # while keeping the checked-out main at the old commit.
        command('-C', self.local, 'branch', 'fixture/server-target', self.target)
        checkout = self.root / 'ordinary-clone'
        command('clone', '--no-local', str(self.local), checkout)
        self.local = checkout
        command('-C', checkout, 'config', 'remote.origin.url', 'https://github.com/fixture/project.git')
        command('-C', checkout, 'config', 'core.hooksPath', str(self.root / 'no-hooks'))
        command('-C', checkout, 'update-ref', 'refs/remotes/origin/main', self.target)
        self.entries = [self.entry(checkout)]

    def assert_complete_clone_needs_no_download(self, *, simulate_large_tree=False):
        real_git = self.git
        def only_missing_output(path, *args, **kwargs):
            if 'rev-list' in args and '--objects' in args:
                self.assertIn('--quiet', args)
                if simulate_large_tree:
                    self.calls.append(args)
                    # Quiet missing-object enumeration has the same empty
                    # result for a huge fully present tree and a small one.
                    return ''
            if 'fetch' in args:
                raise AssertionError('A complete clone must not fetch hydration content')
            return real_git(path, *args, **kwargs)
        self.git = only_missing_output
        with patch.object(sync, 'MAX_MISSING_CHECKOUT_OBJECTS', 0):
            row = self.run_sync()
        self.assertEqual((row['state'], row['reason']), ('updated', None), row)
        self.assertEqual(self.head(), self.target)
        self.assertEqual((self.local / 'remote.txt').read_text(encoding='utf-8'), 'remote')
        self.assertFalse(any('fetch' in call for call in self.calls))
        self.assertTrue(any('rev-list' in call and '--objects' in call and '--quiet' in call for call in self.calls))

    def test_complete_clone_updates_without_hydration_or_target_tree_limit(self):
        self.ordinary_clone()
        self.assert_complete_clone_needs_no_download()

    def test_large_complete_target_needs_no_existing_object_output_budget(self):
        self.ordinary_clone()
        self.assert_complete_clone_needs_no_download(simulate_large_tree=True)

    def test_false_promisor_flag_keeps_the_complete_clone_update_path(self):
        self.ordinary_clone()
        command('-C', self.local, 'config', 'remote.origin.promisor', 'false')
        self.assert_complete_clone_needs_no_download()
        self.assertEqual(command('-C', self.local, 'config', '--bool', 'remote.origin.promisor'), 'false')

    def test_nested_default_folder_retains_relative_sync_observation(self):
        container = self.root / 'project'
        container.mkdir()
        path = container / 'main'
        self.local.rename(path)
        self.local = path
        self.entries = [self.entry(path)]
        row = self.run_sync(root=self.root)
        self.assertEqual((row['state'], row['folder']), ('updated', 'project/main'))
        import repositories
        source = {**self.source, 'mainSync': row, 'mainSyncBasis': {
            'defaultBranch': 'main', 'target': self.target, 'branch': 'main', 'head': self.target,
            'defaultFolders': ['project/main']}}
        observation = repositories.main_sync_observation(source, [{'name': 'project/main', 'branch': 'main', 'head': self.target}])
        self.assertEqual(observation['folder'], 'project/main')

    def test_maintenance_published_during_activity_check_prevents_merge(self):
        self.entries[0]['_root'] = self.root
        self.state.mkdir()
        def busy(_path, _profile):
            (self.state / 'workspace-layout.json').write_text(json.dumps({
                'schemaVersion': 1, 'recordedRoot': str(self.root.resolve()), 'aliases': {},
                'maintenance': {'fixture/project': {'owner': 'fixture', 'phase': 'moving'}}}), encoding='utf-8')
            return {'allow': True}
        self.assert_blocked('workspace-maintenance', activity_probe=busy)

    def test_dirty_tracked_and_untracked_files_stay_untouched(self):
        (self.local / 'base.txt').write_text('owner edit', encoding='utf-8')
        (self.local / 'note.txt').write_text('local only', encoding='utf-8')
        self.assert_blocked('local-changes')
        self.assertEqual((self.local / 'base.txt').read_text(), 'owner edit')
        self.assertEqual((self.local / 'note.txt').read_text(), 'local only')

    def test_feature_folder_is_never_switched(self):
        command('-C', self.local, 'switch', '-c', 'codex/feature')
        self.assert_blocked('no-default-worktree')
        self.assertEqual(command('-C', self.local, 'branch', '--show-current'), 'codex/feature')

    def test_two_default_folders_are_ambiguous(self):
        other = self.root / 'second'
        shutil.copytree(self.template, other)
        self.entries.append(self.entry(other))
        self.assert_blocked('ambiguous-default-worktree')

    def test_fresh_fetch_is_mandatory(self):
        for delta in (-301, 60):
            self.source['checkedAt'] = (datetime.now(timezone.utc) + timedelta(seconds=delta)).isoformat()
            self.assert_blocked('fetch-stale')

    def test_unknown_and_active_activity_never_expire_into_idle(self):
        for reason in ('active-session', 'activity-uncertain', 'activity-unavailable',
                       'activity-process-unavailable', 'activity-provider-unavailable', 'gemini-scope-unknown'):
            self.assert_blocked(reason, activity_probe=lambda _p, _profile, reason=reason: {'allow': False, 'reason': reason})
        self.assert_blocked('activity-uncertain', activity_probe=lambda _p, _profile: {'allow': False, 'reason': 'a private path'})

    def test_refs_changed_during_activity_probe(self):
        def changed(_path, _profile):
            command('-C', self.local, 'update-ref', 'refs/remotes/origin/main', self.base_head)
            return {'allow': True}
        self.assert_blocked('refs-changed', activity_probe=changed)

    def test_unreadable_remote_ref_at_every_checkpoint_never_merges(self):
        real_git = self.git
        for checkpoint in (1, 2, 3):
            with self.subTest(checkpoint=checkpoint):
                self.calls = []
                self.source['checkedAt'] = datetime.now(timezone.utc).isoformat()
                seen = [0]
                def unavailable(path, *args, **kwargs):
                    if args == ('rev-parse', '--verify', 'refs/remotes/origin/main^{commit}'):
                        seen[0] += 1
                        if seen[0] == checkpoint:
                            self.calls.append(args)
                            return None
                    return real_git(path, *args, **kwargs)
                self.git = unavailable
                self.assert_blocked('refs-unavailable')
                self.assertEqual(seen[0], checkpoint)

    def test_remote_ref_requires_a_valid_sha_before_comparing(self):
        for value in (None, '', 'not a SHA', self.target + '\n', 123):
            with self.subTest(value=value):
                with self.assertRaises(sync.Blocked) as blocked:
                    sync._remote_ref(self.local, 'main', self.target, lambda *_args: value)
                self.assertEqual(blocked.exception.reason, 'refs-unavailable')
        with self.assertRaises(sync.Blocked) as changed:
            sync._remote_ref(self.local, 'main', self.target, lambda *_args: self.base_head)
        self.assertEqual(changed.exception.reason, 'refs-changed')

    def test_branch_changed_during_activity_probe(self):
        def changed(_path, _profile):
            command('-C', self.local, 'switch', '-c', 'codex/new-work')
            return {'allow': True}
        self.assert_blocked('identity-changed', activity_probe=changed)

    def test_head_changed_during_activity_probe(self):
        def changed(_path, _profile):
            command('-C', self.local, 'commit', '--allow-empty', '-m', 'new work')
            return {'allow': True}
        row = self.run_sync(activity_probe=changed)
        self.assertEqual((row['state'], row['reason']), ('blocked', 'identity-changed'))
        self.assertFalse(any('merge' in call for call in self.calls))

    def test_branch_switch_during_final_clean_is_caught_before_merge(self):
        real_git, seen = self.git, [0]
        def changed(path, *args, **kwargs):
            value = real_git(path, *args, **kwargs)
            if args and args[0] == 'status':
                seen[0] += 1
                if seen[0] == 2:
                    command('-C', self.local, 'switch', '-c', 'codex/started-during-scan')
            return value
        self.git = changed
        self.assert_blocked('identity-changed')

    def test_git_operation_and_updater_lock_block(self):
        marker = self.local / '.git' / 'MERGE_HEAD'
        marker.write_text(self.target, encoding='ascii')
        self.assert_blocked('git-operation')
        marker.unlink()
        with sync._lock(self.state, self.entries[0]['common']):
            self.assert_blocked('updater-busy')

    def test_hidden_index_changes_are_not_clean_proof(self):
        command('-C', self.local, 'update-index', '--assume-unchanged', 'base.txt')
        (self.local / 'base.txt').write_text('hidden edit', encoding='utf-8')
        self.assert_blocked('index-flags')

    def test_sparse_checkout_is_identified_before_its_skip_worktree_flags(self):
        command('-C', self.local, 'config', 'core.sparseCheckout', 'true')
        command('-C', self.local, 'update-index', '--skip-worktree', 'base.txt')
        (self.local / 'base.txt').unlink()
        self.assertIn('S base.txt', command('-C', self.local, 'ls-files', '-v'))
        self.assert_blocked('sparse-checkout')

    def test_local_commits_are_not_rebased_or_discarded(self):
        command('-C', self.local, 'commit', '--allow-empty', '-m', 'local commit')
        before = self.head()
        row = self.run_sync()
        self.assertEqual((row['state'], row['reason']), ('blocked', 'local-commits'))
        self.assertEqual(self.head(), before)

    def test_ignored_incoming_file_is_preserved(self):
        command('-C', self.local, 'switch', '-c', 'fixture/incoming', self.target)
        (self.local / 'ignored.txt').write_text('upstream version', encoding='utf-8')
        command('-C', self.local, 'add', '-f', 'ignored.txt')
        command('-C', self.local, 'commit', '-m', 'incoming ignored name')
        target = self.head()
        command('-C', self.local, 'switch', 'main')
        command('-C', self.local, 'update-ref', 'refs/remotes/origin/main', target)
        self.source['tips']['main'] = target
        (self.local / 'ignored.txt').write_text('irreplaceable local content', encoding='utf-8')
        row = self.run_sync()
        self.assertEqual((row['state'], row['reason']), ('blocked', 'ignored-collision'))
        self.assertEqual(self.head(), self.base_head)
        self.assertEqual((self.local / 'ignored.txt').read_text(), 'irreplaceable local content')

    def test_ignored_directory_prefix_collision_is_preserved(self):
        command('-C', self.local, 'switch', '-c', 'fixture/incoming', self.target)
        (self.local / 'cached').write_text('upstream file', encoding='utf-8')
        command('-C', self.local, 'add', '-f', 'cached')
        command('-C', self.local, 'commit', '-m', 'incoming directory prefix')
        target = self.head()
        command('-C', self.local, 'switch', 'main')
        command('-C', self.local, 'update-ref', 'refs/remotes/origin/main', target)
        self.source['tips']['main'] = target
        (self.local / 'cached').mkdir()
        (self.local / 'cached' / 'kept.txt').write_text('keep', encoding='utf-8')
        row = self.run_sync()
        self.assertEqual((row['state'], row['reason']), ('blocked', 'ignored-collision'))
        self.assertEqual(self.head(), self.base_head)
        self.assertEqual((self.local / 'cached' / 'kept.txt').read_text(), 'keep')

    def test_normal_post_merge_hook_runs_and_changes_are_reported(self):
        hooks = self.root / 'hooks'
        hooks.mkdir()
        script = hooks / 'post-merge'
        script.write_text('#!/bin/sh\nprintf hook-edit > base.txt\n', encoding='utf-8', newline='\n')
        script.chmod(0o755)
        command('-C', self.local, 'config', 'core.hooksPath', hooks)
        row = self.run_sync()
        self.assertEqual((row['state'], row['reason']), ('blocked', 'post-update-changes'))
        self.assertEqual(self.head(), self.target)
        self.assertIsNotNone(row['updatedAt'])
        self.assertEqual((self.local / 'base.txt').read_text(), 'hook-edit')

    def test_post_merge_identity_failure_is_failed_not_pre_update_blocked(self):
        real_git, merged = self.git, [False]
        def failed_after_merge(path, *args, **kwargs):
            if merged[0] and '--show-toplevel' in args:
                return None
            value = real_git(path, *args, **kwargs)
            if 'merge' in args:
                merged[0] = True
            return value
        self.git = failed_after_merge
        row = self.run_sync()
        self.assertEqual((row['state'], row['reason']), ('failed', 'git-unavailable'))
        self.assertEqual(self.head(), self.target)

    def test_inherited_git_redirection_is_rejected_without_git_calls(self):
        for name in ('GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_GLOBAL'):
            self.calls.clear()
            with patch.dict(os.environ, {name: 'fixture-redirection'}):
                row = self.run_sync()
            self.assertEqual((row['state'], row['reason']), ('blocked', 'update-unavailable'))
            self.assertEqual(self.calls, [])

    def test_folder_alias_is_rejected(self):
        alias = self.root / 'alias'
        try:
            alias.symlink_to(self.local, target_is_directory=True)
        except OSError:
            if os.name != 'nt':
                raise
            result = subprocess.run(['cmd', '/c', 'mklink', '/J', str(alias), str(self.local)], capture_output=True)
            if result.returncode:
                self.skipTest('The fixture cannot create an alias')
        self.entries[0]['path'] = alias
        self.assert_blocked('identity-changed')

    def test_result_is_bounded_typed_metadata(self):
        self.source['mainSync'] = {'updatedAt': '2026-01-01T00:00:00+00:00'}
        row = self.run_sync(activity_probe=lambda _path, _profile: (_ for _ in ()).throw(OSError('private diagnostic')))
        self.assertEqual(set(row), {'state', 'reason', 'folder', 'checkedAt', 'updatedAt'})
        self.assertEqual(row['reason'], 'activity-unavailable')
        self.assertEqual(row['updatedAt'], '2026-01-01T00:00:00+00:00')
        self.assertNotIn(str(self.root), json.dumps(row))
        self.assertNotIn('private diagnostic', json.dumps(row))


class PartialCloneSyncChecks(unittest.TestCase):
    """A real promisor store must hydrate checkout blobs without filling history."""

    def setUp(self):
        clean_environment = {name: value for name, value in os.environ.items() if not name.upper().startswith('GIT_')}
        environment = patch.dict(os.environ, clean_environment, clear=True)
        environment.start()
        self.addCleanup(environment.stop)
        self.temp = tempfile.TemporaryDirectory(prefix='web-tools-partial-main-sync-')
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.remote = self.root / 'origin.git'
        self.seed = self.root / 'seed'
        self.local = self.root / 'laptop'
        self.state = self.root / 'state'
        self.profile = self.root / 'profile'
        self.profile.mkdir()
        command('init', '--bare', '--initial-branch=main', self.remote)
        command('-C', self.remote, 'config', 'uploadpack.allowFilter', 'true')
        command('-C', self.remote, 'config', 'uploadpack.allowAnySHA1InWant', 'true')
        command('init', '--initial-branch=main', self.seed)
        command('-C', self.seed, 'config', 'user.name', 'Fixture')
        command('-C', self.seed, 'config', 'user.email', 'fixture@example.test')
        (self.seed / 'history-only.txt').write_text('Historical content is not needed for this checkout.', encoding='utf-8')
        command('-C', self.seed, 'add', '.')
        command('-C', self.seed, 'commit', '-m', 'historical content')
        self.history_blob = command('-C', self.seed, 'rev-parse', 'HEAD:history-only.txt')
        command('-C', self.seed, 'rm', 'history-only.txt')
        (self.seed / 'base.txt').write_text('base content', encoding='utf-8')
        command('-C', self.seed, 'add', '.')
        command('-C', self.seed, 'commit', '-m', 'current base')
        self.base_head = command('-C', self.seed, 'rev-parse', 'HEAD')
        self.base_blob = command('-C', self.seed, 'rev-parse', 'HEAD:base.txt')
        command('-C', self.seed, 'push', str(self.remote), 'main')
        command('clone', '--no-local', '--filter=blob:none', '--no-checkout', self.remote.as_uri(), self.local)
        # Initial checkout content is fetched explicitly; historical blobs stay
        # absent. The update under test introduces another genuinely absent blob.
        command('-C', self.local, 'fetch', '--no-write-fetch-head', 'origin', self.base_blob)
        command('-C', self.local, 'reset', '--hard', 'HEAD')
        self.new_content = b'Updated workbook fixture\x00with binary content\n'
        (self.seed / 'report.xlsx').write_bytes(self.new_content)
        command('-C', self.seed, 'add', 'report.xlsx')
        command('-C', self.seed, 'commit', '-m', 'new workbook')
        self.target = command('-C', self.seed, 'rev-parse', 'HEAD')
        self.new_blob = command('-C', self.seed, 'rev-parse', 'HEAD:report.xlsx')
        command('-C', self.seed, 'push', str(self.remote), 'main')
        command('-C', self.local, 'fetch', '--filter=blob:none', '--no-write-fetch-head', 'origin',
                '+refs/heads/main:refs/remotes/origin/main')
        self.assertFalse(self.has_object(self.new_blob))
        self.assertFalse(self.has_object(self.history_blob))
        self.assertEqual(command('-C', self.local, 'config', '--bool', 'remote.origin.promisor'), 'true')
        self.assertEqual(command('-C', self.local, 'config', 'remote.origin.partialclonefilter'), 'blob:none')
        command('-C', self.local, 'config', 'remote.origin.url', 'https://github.com/fixture/project.git')
        self.entries = [{'path': self.local, 'repo': 'fixture/project',
                         'common': command('-C', self.local, 'rev-parse', '--path-format=absolute', '--git-common-dir')}]
        self.source = {'defaultBranch': 'main', 'checkedAt': datetime.now(timezone.utc).isoformat(),
                       'tips': {'main': self.target}}
        self.calls = []

    def has_object(self, oid):
        result = subprocess.run(['git', '--no-lazy-fetch', '-C', str(self.local), 'cat-file', '-e', oid],
                                capture_output=True, timeout=15)
        return result.returncode == 0

    def git(self, path, *args, timeout=30, strip=True, input=None, max_output=None):
        self.calls.append(args)
        # Only transport routing is substituted. Enumeration, object negotiation,
        # partial-store behavior and fast-forwarding all run through actual Git.
        routed = [self.remote.as_uri() if value == 'https://github.com/fixture/project.git' else value for value in args]
        env = {name: value for name, value in os.environ.items() if not name.upper().startswith('GIT_')}
        env.update(GIT_NO_LAZY_FETCH='1', GIT_TERMINAL_PROMPT='0', GCM_INTERACTIVE='Never')
        result = subprocess.run(['git', '--no-lazy-fetch', '--no-optional-locks', '-c', 'core.fsmonitor=false',
                                 '-c', 'core.hooksPath=' + str(self.root / 'no-hooks'), '-C', str(path), *routed],
                                input=input.encode('utf-8') if isinstance(input, str) else input,
                                capture_output=True, env=env, timeout=timeout)
        if max_output is not None and len(result.stdout) > max_output:
            return None
        output = result.stdout.decode('utf-8', errors='replace')
        return (output.strip() if strip else output) if result.returncode == 0 else None

    def run_sync(self):
        return sync.sync_default(self.entries, self.source, self.state, self.git, root=self.root,
                                 profile=self.profile, activity_probe=lambda _path, _profile: {'allow': True})

    def working_files(self):
        return {path.relative_to(self.local).as_posix(): path.read_bytes()
                for path in self.local.rglob('*') if path.is_file() and '.git' not in path.relative_to(self.local).parts}

    def tree_filtered_checkout(self, filter_spec='tree:0'):
        # tree:0 omits the root and child trees; tree:1 keeps the root but
        # omits child trees. Materialize only the old working state first.
        reports = self.seed / 'reports'
        reports.mkdir()
        (reports / 'nested.xlsx').write_bytes(b'Nested workbook fixture\x00\n')
        command('-C', self.seed, 'add', 'reports/nested.xlsx')
        command('-C', self.seed, 'commit', '-m', 'nested target subtree')
        self.target = command('-C', self.seed, 'rev-parse', 'HEAD')
        self.target_tree = command('-C', self.seed, 'rev-parse', 'HEAD^{tree}')
        self.target_subtree = command('-C', self.seed, 'rev-parse', 'HEAD:reports')
        base_tree = command('-C', self.seed, 'rev-parse', self.base_head + '^{tree}')
        command('-C', self.seed, 'push', str(self.remote), 'main')
        checkout = self.root / 'tree-filtered'
        command('clone', '--no-local', '--filter=' + filter_spec, '--no-checkout', self.remote.as_uri(), checkout)
        self.local = checkout
        self.assertEqual(self.has_object(self.target_tree), filter_spec == 'tree:1')
        self.assertFalse(self.has_object(self.target_subtree))
        command('--no-lazy-fetch', '-C', checkout, '-c', 'fetch.negotiationAlgorithm=noop',
                'fetch', '--no-write-fetch-head', '--refmap=', self.remote.as_uri(), base_tree, self.base_blob)
        command('-C', checkout, 'update-ref', 'refs/heads/main', self.base_head, self.target)
        command('-C', checkout, 'reset', '--hard', 'HEAD')
        self.assertEqual(self.has_object(self.target_tree), filter_spec == 'tree:1')
        self.assertFalse(self.has_object(self.target_subtree))
        self.assertFalse(self.has_object(self.new_blob))
        self.assertFalse(self.has_object(self.history_blob))
        self.assertEqual(command('-C', checkout, 'config', 'remote.origin.partialclonefilter'), filter_spec)
        command('-C', checkout, 'config', 'remote.origin.url', 'https://github.com/fixture/project.git')
        self.entries = [{'path': checkout, 'repo': 'fixture/project',
                         'common': command('-C', checkout, 'rev-parse', '--path-format=absolute', '--git-common-dir')}]
        self.source.update(checkedAt=datetime.now(timezone.utc).isoformat(), tips={'main': self.target})
        self.calls = []

    def test_tree_filtered_target_hydrates_missing_root_and_subtree(self):
        self.tree_filtered_checkout()
        before_config = (self.local / '.git' / 'config').read_bytes()
        row = self.run_sync()
        self.assertEqual((row['state'], row['reason']), ('updated', None), row)
        self.assertEqual(command('-C', self.local, 'rev-parse', 'HEAD'), self.target)
        self.assertEqual((self.local / 'report.xlsx').read_bytes(), self.new_content)
        self.assertEqual((self.local / 'reports' / 'nested.xlsx').read_bytes(), b'Nested workbook fixture\x00\n')
        self.assertTrue(self.has_object(self.target_tree))
        self.assertTrue(self.has_object(self.target_subtree))
        self.assertFalse(self.has_object(self.history_blob))
        self.assertEqual((self.local / '.git' / 'config').read_bytes(), before_config)
        self.assertFalse((self.local / '.git' / 'FETCH_HEAD').exists())

    def test_tree_filtered_target_hydrates_missing_subtree_below_present_root(self):
        self.tree_filtered_checkout('tree:1')
        before_config = (self.local / '.git' / 'config').read_bytes()
        row = self.run_sync()
        self.assertEqual((row['state'], row['reason']), ('updated', None), row)
        self.assertEqual(command('-C', self.local, 'rev-parse', 'HEAD'), self.target)
        self.assertEqual((self.local / 'reports' / 'nested.xlsx').read_bytes(), b'Nested workbook fixture\x00\n')
        self.assertTrue(self.has_object(self.target_tree))
        self.assertTrue(self.has_object(self.target_subtree))
        self.assertFalse(self.has_object(self.history_blob))
        self.assertEqual((self.local / '.git' / 'config').read_bytes(), before_config)
        self.assertFalse((self.local / '.git' / 'FETCH_HEAD').exists())

    def test_ignored_file_arriving_during_tree_download_is_preserved(self):
        self.tree_filtered_checkout()
        (self.local / '.git' / 'info' / 'exclude').write_text('report.xlsx\n', encoding='utf-8')
        before_index = (self.local / '.git' / 'index').read_bytes()
        original_git = self.git
        inserted = []
        def insert_after_download(path, *args, **kwargs):
            result = original_git(path, *args, **kwargs)
            if 'fetch' in args and result is not None and not inserted:
                (self.local / 'report.xlsx').write_bytes(b'Owner workbook retained during download\x00\n')
                inserted.append(True)
            return result
        self.git = insert_after_download
        row = self.run_sync()
        self.assertTrue(inserted)
        self.assertTrue(self.has_object(self.target_tree))
        self.assertEqual((row['state'], row['reason']), ('blocked', 'ignored-collision'), row)
        self.assertEqual(command('-C', self.local, 'rev-parse', 'HEAD'), self.base_head)
        self.assertEqual((self.local / 'report.xlsx').read_bytes(), b'Owner workbook retained during download\x00\n')
        self.assertEqual((self.local / '.git' / 'index').read_bytes(), before_index)
        self.assertFalse((self.local / 'reports').exists())
        self.assertFalse(any('merge' in call for call in self.calls))

    def test_partial_clone_hydrates_target_blobs_without_historical_content(self):
        before_refs = command('-C', self.local, 'for-each-ref', '--format=%(refname) %(objectname)')
        before_config = (self.local / '.git' / 'config').read_bytes()
        row = self.run_sync()
        self.assertEqual((row['state'], row['reason']), ('updated', None), row)
        self.assertEqual(command('-C', self.local, 'rev-parse', 'HEAD'), self.target)
        self.assertEqual((self.local / 'report.xlsx').read_bytes(), self.new_content)
        self.assertTrue(self.has_object(self.new_blob))
        self.assertFalse(self.has_object(self.history_blob))
        self.assertEqual(command('-C', self.local, 'config', 'remote.origin.partialclonefilter'), 'blob:none')
        self.assertEqual((self.local / '.git' / 'config').read_bytes(), before_config)
        fetches = [call for call in self.calls if 'fetch' in call]
        self.assertTrue(fetches, self.calls)
        self.assertTrue(all('--no-write-fetch-head' in call and '--refmap=' in call for call in fetches), fetches)
        self.assertFalse((self.local / '.git' / 'FETCH_HEAD').exists())
        # The only ref changed by the whole operation is the intended local main.
        self.assertEqual(command('-C', self.local, 'for-each-ref', '--format=%(refname) %(objectname)'),
                         before_refs.replace('refs/heads/main ' + self.base_head, 'refs/heads/main ' + self.target))

    def test_unavailable_checkout_blob_preserves_head_index_and_working_bytes(self):
        before_head = command('-C', self.local, 'rev-parse', 'HEAD')
        before_index = (self.local / '.git' / 'index').read_bytes()
        before_config = (self.local / '.git' / 'config').read_bytes()
        before_work = self.working_files()
        before_refs = command('-C', self.local, 'for-each-ref', '--format=%(refname) %(objectname)')
        self.remote.rename(self.root / 'unavailable-origin.git')
        row = self.run_sync()
        self.assertEqual((row['state'], row['reason']), ('blocked', 'checkout-content-unavailable'), row)
        self.assertEqual(command('-C', self.local, 'rev-parse', 'HEAD'), before_head)
        self.assertEqual((self.local / '.git' / 'index').read_bytes(), before_index)
        self.assertEqual((self.local / '.git' / 'config').read_bytes(), before_config)
        self.assertEqual(self.working_files(), before_work)
        self.assertEqual(command('-C', self.local, 'for-each-ref', '--format=%(refname) %(objectname)'), before_refs)
        self.assertFalse(self.has_object(self.new_blob))
        self.assertFalse(any('merge' in call for call in self.calls))

    def test_dirty_partial_checkout_is_preserved_without_hydration(self):
        (self.local / 'base.txt').write_text('owner edit', encoding='utf-8')
        row = self.run_sync()
        self.assertEqual((row['state'], row['reason']), ('blocked', 'local-changes'), row)
        self.assertEqual((self.local / 'base.txt').read_text(encoding='utf-8'), 'owner edit')
        self.assertEqual(command('-C', self.local, 'rev-parse', 'HEAD'), self.base_head)
        self.assertFalse(self.has_object(self.new_blob))
        self.assertFalse(any('fetch' in call for call in self.calls))

    def test_owner_edit_during_hydration_blocks_the_fast_forward(self):
        original_git = self.git
        edited = []
        def edit_after_download(path, *args, **kwargs):
            result = original_git(path, *args, **kwargs)
            if 'fetch' in args and result is not None:
                (self.local / 'base.txt').write_text('owner edit during download', encoding='utf-8')
                edited.append(True)
            return result
        self.git = edit_after_download
        row = self.run_sync()
        self.assertTrue(edited)
        self.assertTrue(self.has_object(self.new_blob))
        self.assertEqual((row['state'], row['reason']), ('blocked', 'local-changes'), row)
        self.assertEqual(command('-C', self.local, 'rev-parse', 'HEAD'), self.base_head)
        self.assertEqual((self.local / 'base.txt').read_text(encoding='utf-8'), 'owner edit during download')
        self.assertFalse((self.local / 'report.xlsx').exists())
        self.assertFalse(any('merge' in call for call in self.calls))


class ActivityChecks(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='web-tools-workspace-evidence-')
        self.addCleanup(self.temp.cleanup)
        self.profile = Path(self.temp.name)
        self.target = self.profile / 'gh' / 'project'
        self.target.mkdir(parents=True)
        self.original_cli = activity._cli_processes
        process_probe = patch.object(activity, '_cli_processes', return_value=None)
        process_probe.start()
        self.addCleanup(process_probe.stop)

    def codex(self, cwd=None, events=None, archived=0):
        root = self.profile / '.codex'
        (root / 'sessions').mkdir(parents=True, exist_ok=True)
        rollout = root / 'sessions' / 'fixture.jsonl'
        rollout.write_text(''.join(json.dumps({'type': 'event_msg', 'payload': event}) + '\n' for event in events or []), encoding='utf-8')
        with database(root / 'state_5.sqlite') as conn:
            conn.execute('CREATE TABLE IF NOT EXISTS threads(id TEXT,cwd TEXT,rollout_path TEXT,archived INTEGER,updated_at_ms INTEGER,source TEXT,thread_source TEXT)')
            conn.execute('INSERT INTO threads VALUES(?,?,?,?,?,?,?)', ('fixture', str(cwd or self.target), str(rollout), archived, 1577836800000, 'cli', None))
        return rollout

    def history(self, status='completed', end=None):
        with database(self.profile / '.codex' / 'thread_history_2.sqlite') as conn:
            conn.execute('CREATE TABLE IF NOT EXISTS thread_turns(thread_id TEXT,status TEXT,started_at INTEGER,completed_at INTEGER,rollout_ordinal INTEGER,rollout_end_byte_offset INTEGER,rollout_end_ordinal INTEGER,turn_id TEXT,root_turn_id TEXT)')
            conn.execute('CREATE TABLE IF NOT EXISTS thread_history_projection_state(thread_id TEXT,next_rollout_byte_offset INTEGER,next_rollout_ordinal INTEGER)')
            conn.execute('INSERT INTO thread_turns VALUES(?,?,?,?,?,?,?,?,?)', ('fixture', status, 1577836800, 1577836801 if status != 'inProgress' else None, 1, end or 0, 2, 'turn-fixture', 'turn-fixture'))
            conn.execute('INSERT INTO thread_history_projection_state VALUES(?,?,?)', ('fixture', end or 0, 3))

    def probe(self, **kwargs):
        return activity.probe(self.target, self.profile, **kwargs)

    def confirmation_fixture(self):
        rollout = self.codex()
        self.history()
        rollout.unlink()
        with database(self.profile / '.codex' / 'state_5.sqlite') as conn:
            conn.execute('UPDATE threads SET updated_at_ms=1577836900000')
        proposal = activity.propose_idle_confirmations(['fixture'], self.profile)
        self.assertEqual(len(proposal['entries']), 1)
        self.assertNotIn('confirmedAt', proposal)
        state = self.profile / 'companion-state'
        self.assertFalse(state.exists())
        state.mkdir()
        self.write_confirmation(state, proposal)
        return state, proposal, rollout

    def write_confirmation(self, state, proposal):
        value = dict(proposal, confirmedAt=datetime.now(timezone.utc).isoformat())
        (state / activity.CONFIRMATION_FILE).write_text(json.dumps(value), encoding='utf-8')

    def test_absent_provider_stores_are_not_unreadable_installed_stores(self):
        self.assertEqual(self.probe(), {'allow': True, 'reason': None})
        (self.profile / '.codex').mkdir()
        self.assertEqual(self.probe()['reason'], 'activity-provider-unavailable')

    def test_active_provider_does_not_start_process_inspection(self):
        self.codex(events=[{'type': 'task_started', 'turn_id': 'working'}])
        with patch.object(activity, '_cli_processes', side_effect=AssertionError('Process probe must not run')):
            self.assertEqual(self.probe(), {'allow': False, 'reason': 'active-session'})

    def test_idle_provider_evidence_still_requires_fresh_process_inspection(self):
        with patch.object(activity, '_cli_processes', return_value='activity-process-unavailable') as process:
            self.assertEqual(self.probe(), {'allow': False, 'reason': 'activity-process-unavailable'})
            process.return_value = None
            self.assertTrue(self.probe()['allow'])
            self.assertEqual(process.call_count, 2)

    def test_provider_read_failure_is_distinct_and_does_not_expose_diagnostics(self):
        with patch.object(activity, '_codex', side_effect=sqlite3.Error('private path and provider diagnostics')):
            with patch.object(activity, '_cli_processes', side_effect=AssertionError('Process probe must not run')):
                result = self.probe()
        self.assertEqual(result, {'allow': False, 'reason': 'activity-provider-unavailable'})
        self.assertNotIn('private', json.dumps(result))

    def test_unavailable_profile_keeps_legacy_boundary_reason(self):
        self.assertEqual(activity.probe(self.target, self.profile / 'missing')['reason'], 'activity-unavailable')

    def test_codex_stale_unfinished_turn_blocks_and_completed_turn_clears(self):
        rollout = self.codex(events=[{'type': 'task_started', 'turn_id': 'a'}])
        old = datetime.now().timestamp() - 30 * 86400
        os.utime(rollout, (old, old))
        self.assertEqual(self.probe()['reason'], 'active-session')
        with rollout.open('a', encoding='utf-8') as stream:
            stream.write(json.dumps({'type': 'event_msg', 'payload': {'type': 'task_complete', 'turn_id': 'a'}}) + '\n')
        self.assertTrue(self.probe()['allow'])

    @unittest.skipUnless(os.name == 'nt', 'Win32 extended path fixture')
    def test_codex_extended_paths_still_block_matching_workspace(self):
        rollout = self.codex(cwd='\\\\?\\' + str(self.target), events=[{'type': 'task_started', 'turn_id': 'a'}])
        with database(self.profile / '.codex' / 'state_5.sqlite') as conn:
            conn.execute('UPDATE threads SET rollout_path=?', ('\\\\?\\' + str(rollout),))
        self.assertEqual(self.probe()['reason'], 'active-session')

    def test_broad_root_session_blocks_descendant_and_unrelated_scope_does_not(self):
        self.codex(cwd=self.target.parent, events=[{'type': 'task_started', 'turn_id': 'a'}])
        self.assertEqual(self.probe()['reason'], 'active-session')
        self.assertTrue(activity.probe(self.profile / 'elsewhere', self.profile)['allow'])

    def test_other_turn_completion_cannot_clear_running_turn(self):
        self.codex(events=[{'type': 'task_started', 'turn_id': 'a'}, {'type': 'task_complete', 'turn_id': 'b'}])
        self.assertEqual(self.probe()['reason'], 'active-session')

    def test_legacy_terminal_without_turn_id_remains_terminal(self):
        self.codex(events=[{'type': 'task_started', 'turn_id': 'a'}, {'type': 'task_complete'}])
        self.assertTrue(self.probe()['allow'])

    def test_unknown_missing_and_partial_lifecycle_fail_closed(self):
        path = self.codex()
        self.assertEqual(self.probe()['reason'], 'activity-uncertain')
        path.write_text('{"type":"event_msg"', encoding='utf-8')
        self.assertEqual(self.probe()['reason'], 'activity-provider-unavailable')

    def test_archived_codex_threads_do_not_block(self):
        self.codex(events=[{'type': 'task_started'}], archived=1)
        self.assertTrue(self.probe()['allow'])

    def test_durable_terminal_history_clears_missing_rollout_only_with_coverage(self):
        path = self.codex()
        path.unlink()
        self.assertEqual(self.probe()['reason'], 'activity-uncertain')
        self.history()
        self.assertTrue(self.probe()['allow'])
        with database(self.profile / '.codex' / 'state_5.sqlite') as conn:
            conn.execute('UPDATE threads SET updated_at_ms=1577836900000')
        self.assertEqual(self.probe()['reason'], 'activity-uncertain')

    def test_only_exact_read_only_guardian_role_is_excluded(self):
        path = self.codex()
        path.unlink()
        with database(self.profile / '.codex' / 'state_5.sqlite') as conn:
            conn.execute('UPDATE threads SET thread_source=?,source=?', ('guardian_review', json.dumps({'subagent': {'other': 'guardian'}})))
        self.assertTrue(self.probe()['allow'])
        with database(self.profile / '.codex' / 'state_5.sqlite') as conn:
            conn.execute('UPDATE threads SET source=?', (json.dumps({'subagent': {'other': 'guardian', 'thread_spawn': {'parent_thread_id': 'parent'}}}),))
        self.assertEqual(self.probe()['reason'], 'activity-uncertain')

    def test_terminal_history_coverage_does_not_hide_new_available_work(self):
        path = self.codex(events=[{'type': 'task_complete', 'turn_id': 'old'}])
        self.history(end=path.stat().st_size)
        with database(self.profile / '.codex' / 'state_5.sqlite') as conn:
            conn.execute('UPDATE threads SET updated_at_ms=1577836900000')
        self.assertTrue(self.probe()['allow'])
        with path.open('a', encoding='utf-8') as stream:
            stream.write(json.dumps({'type': 'event_msg', 'payload': {'type': 'task_started', 'turn_id': 'new'}}) + '\n')
        self.assertEqual(self.probe()['reason'], 'active-session')

    def test_missing_file_needs_past_quiet_terminal_timestamp(self):
        path = self.codex()
        path.unlink()
        self.history()
        with database(self.profile / '.codex' / 'thread_history_2.sqlite') as conn:
            conn.execute('UPDATE thread_turns SET started_at=?,completed_at=?', (int(datetime.now(timezone.utc).timestamp()) - 1, int(datetime.now(timezone.utc).timestamp())))
        self.assertEqual(self.probe()['reason'], 'activity-uncertain')
        with database(self.profile / '.codex' / 'thread_history_2.sqlite') as conn:
            conn.execute('UPDATE thread_turns SET completed_at=?', (int(datetime.now(timezone.utc).timestamp()) + 1000,))
        self.assertEqual(self.probe()['reason'], 'activity-uncertain')

    def test_unprojected_user_suffix_cannot_inherit_finished_history(self):
        path = self.codex(events=[{'type': 'task_complete', 'turn_id': 'old'}])
        self.history(end=path.stat().st_size)
        with path.open('a', encoding='utf-8') as stream:
            stream.write(json.dumps({'type': 'response_item', 'payload': {'type': 'message', 'role': 'user'}}) + '\n')
        self.assertEqual(self.probe()['reason'], 'activity-uncertain')

    def test_uncovered_history_is_not_missing_file_completion_proof(self):
        path = self.codex()
        self.history()
        path.unlink()
        with database(self.profile / '.codex' / 'thread_history_2.sqlite') as conn:
            conn.execute('UPDATE thread_history_projection_state SET next_rollout_ordinal=2')
        self.assertEqual(self.probe()['reason'], 'activity-uncertain')

    def test_durable_in_progress_vetoes_even_terminal_rollout_and_old_age(self):
        self.codex(events=[{'type': 'task_complete'}])
        self.history(status='inProgress')
        self.assertEqual(self.probe()['reason'], 'active-session')

    def test_terminal_index_reads_only_appended_suffix_and_new_work_vetoes(self):
        path = self.codex(events=[{'type': 'task_complete'}])
        path.write_text(json.dumps({'type': 'metadata', 'ignored': 'x' * (activity.MAX_TOTAL_READ + 1)}) + '\n', encoding='utf-8')
        self.history(end=path.stat().st_size)
        self.assertTrue(self.probe()['allow'])
        with path.open('a', encoding='utf-8') as stream:
            stream.write(json.dumps({'type': 'event_msg', 'payload': {'type': 'task_started', 'turn_id': 'new'}}) + '\n')
        self.assertEqual(self.probe()['reason'], 'active-session')

    def test_unknown_durable_status_and_malformed_coverage_fail_closed(self):
        self.codex(events=[{'type': 'task_complete'}])
        self.history(status='unknown')
        self.assertEqual(self.probe()['reason'], 'activity-uncertain')

    def test_gemini_busy_stays_blocked_and_old_idle_is_clear(self):
        root = self.profile / '.gemini' / 'antigravity'
        root.mkdir(parents=True)
        path = root / 'conversation_summaries.db'
        with database(path) as conn:
            conn.execute('CREATE TABLE conversation_summaries(workspace_uris TEXT,status TEXT,not_fully_idle INTEGER,killed INTEGER,last_modified_time TEXT)')
            conn.execute('INSERT INTO conversation_summaries VALUES(?,?,?,?,?)', (json.dumps([self.target.as_uri()]), 'CASCADE_RUN_STATUS_RUNNING', 1, 0, '2020-01-01T00:00:00Z'))
        self.assertEqual(self.probe()['reason'], 'active-session')
        with database(path) as conn:
            conn.execute("UPDATE conversation_summaries SET status='CASCADE_RUN_STATUS_IDLE',not_fully_idle=0")
        self.assertTrue(self.probe()['allow'])

    def test_gemini_unknown_workspace_and_partial_schema_fail_closed(self):
        root = self.profile / '.gemini' / 'antigravity'
        root.mkdir(parents=True)
        path = root / 'conversation_summaries.db'
        with database(path) as conn:
            conn.execute('CREATE TABLE conversation_summaries(workspace_uris TEXT,status TEXT)')
        self.assertEqual(self.probe()['reason'], 'activity-provider-unavailable')

    def test_gemini_old_terminal_record_does_not_need_historical_scope(self):
        root = self.profile / '.gemini' / 'antigravity'
        root.mkdir(parents=True)
        path = root / 'conversation_summaries.db'
        with database(path) as conn:
            conn.execute('CREATE TABLE conversation_summaries(workspace_uris TEXT,status TEXT,not_fully_idle INTEGER,killed INTEGER,last_modified_time TEXT)')
            conn.execute('INSERT INTO conversation_summaries VALUES(?,?,?,?,?)', ('legacy serialized scope', 'CASCADE_RUN_STATUS_IDLE', 0, 0, '2020-01-01T00:00:00Z'))
        self.assertTrue(self.probe()['allow'])
        with database(path) as conn:
            conn.execute("UPDATE conversation_summaries SET status='CASCADE_RUN_STATUS_RUNNING',not_fully_idle=1")
        self.assertEqual(self.probe(), {'allow': False, 'reason': 'gemini-scope-unknown'})

    def test_claude_unarchived_metadata_is_not_idle_proof(self):
        root = self.profile / 'AppData' / 'Roaming' / 'Claude' / 'claude-code-sessions'
        root.mkdir(parents=True)
        path = root / 'local_fixture.json'
        path.write_text(json.dumps({'cwd': str(self.target), 'isArchived': False, 'lastActivityAt': 1}), encoding='utf-8')
        self.assertEqual(self.probe()['reason'], 'activity-uncertain')
        path.write_text(json.dumps({'cwd': str(self.target), 'isArchived': True}), encoding='utf-8')
        self.assertTrue(self.probe()['allow'])

    def test_windows_uri_scope_uses_path_components(self):
        self.assertTrue(activity._scope('c:/users/owner/gh/project', ['file:///C:/Users/owner/gh']))  # machine-path-ok: synthetic Windows URI fixture.
        self.assertFalse(activity._scope('c:/users/owner/gh/project', ['C:\\Users\\owner\\gh\\project-old']))  # machine-path-ok: synthetic Windows boundary fixture.
        self.assertIsNone(activity._scope('c:/users/owner/gh/project', ['relative/path']))  # machine-path-ok: synthetic Windows scope fixture.
        self.assertTrue(activity._scope('c:/users/owner/gh/project', ['\\\\?\\C:\\Users\\owner\\gh']))  # machine-path-ok: synthetic extended Windows path fixture.
        self.assertEqual(activity._path('\\\\?\\UNC\\server\\share\\folder'), '//server/share/folder')

    def test_invalid_numeric_timestamp_is_bounded_and_unknown(self):
        for value in ('inf', 'nan', 1e100, True, None):
            self.assertIsNone(activity._time(value))
        self.assertEqual(activity._time('1795417200000'), 1795417200)

    def test_exact_owner_confirmation_only_waives_missing_catalog_drift(self):
        state, proposal, rollout = self.confirmation_fixture()
        before = (self.profile / '.codex' / 'state_5.sqlite').read_bytes()
        self.assertEqual(self.probe()['reason'], 'activity-uncertain')
        self.assertTrue(self.probe(state=state)['allow'])
        self.assertEqual(before, (self.profile / '.codex' / 'state_5.sqlite').read_bytes())
        self.assertNotIn(str(self.profile), json.dumps(proposal))
        self.assertEqual(set(proposal['entries'][0]), {'threadId', 'catalogUpdatedAt', 'rolloutIdentity', 'terminalFingerprint'})
        rollout.write_text(json.dumps({'type': 'event_msg', 'payload': {'type': 'task_started', 'turn_id': 'new'}}) + '\n', encoding='utf-8')
        self.assertEqual(self.probe(state=state)['reason'], 'active-session')

    def test_confirmation_invalidates_on_catalog_history_projection_or_path_change(self):
        state, _proposal, _rollout = self.confirmation_fixture()
        cases = [
            ('state_5.sqlite', 'UPDATE threads SET updated_at_ms=updated_at_ms+1', 'UPDATE threads SET updated_at_ms=1577836900000'),
            ('thread_history_2.sqlite', 'UPDATE thread_turns SET completed_at=completed_at+1', 'UPDATE thread_turns SET completed_at=1577836801'),
            ('thread_history_2.sqlite', 'UPDATE thread_history_projection_state SET next_rollout_ordinal=next_rollout_ordinal+1', 'UPDATE thread_history_projection_state SET next_rollout_ordinal=3'),
            ('thread_history_2.sqlite', 'UPDATE thread_turns SET turn_id=\'another-turn\'', 'UPDATE thread_turns SET turn_id=\'turn-fixture\'')]
        for name, change, restore in cases:
            with self.subTest(change=change):
                with database(self.profile / '.codex' / name) as conn:
                    conn.execute(change)
                self.assertEqual(self.probe(state=state)['reason'], 'activity-uncertain')
                with database(self.profile / '.codex' / name) as conn:
                    conn.execute(restore)
                self.assertTrue(self.probe(state=state)['allow'])
        with database(self.profile / '.codex' / 'state_5.sqlite') as conn:
            conn.execute('UPDATE threads SET rollout_path=?', (str(self.profile / '.codex' / 'sessions' / 'changed.jsonl'),))
        self.assertEqual(self.probe(state=state)['reason'], 'activity-uncertain')

    def test_active_and_unrecognized_history_veto_confirmations(self):
        state, _proposal, _rollout = self.confirmation_fixture()
        for status, expected in (('inProgress', 'active-session'), ('unknown', 'activity-uncertain')):
            with database(self.profile / '.codex' / 'thread_history_2.sqlite') as conn:
                conn.execute('UPDATE thread_turns SET status=?', (status,))
            self.assertEqual(self.probe(state=state)['reason'], expected)
            self.assertEqual(activity.propose_idle_confirmations(['fixture'], self.profile)['entries'], [])

    def test_confirmation_file_is_bounded_validated_and_cannot_confirm_the_future(self):
        state, proposal, _rollout = self.confirmation_fixture()
        path = state / activity.CONFIRMATION_FILE
        original = json.loads(path.read_text(encoding='utf-8'))
        malformed = [None, {'version': 1, 'entries': []}, dict(original, version=True),
                     dict(original, proposedAt={}), dict(original, unknownFlag=True),
                     dict(original, confirmedAt=(datetime.now(timezone.utc) + timedelta(days=1)).isoformat()),
                     dict(original, confirmedAt='2020-01-01T00:00:02+00:00'),
                     dict(original, entries=original['entries'] * 2)]
        for value in malformed:
            path.write_text(json.dumps(value), encoding='utf-8')
            self.assertEqual(self.probe(state=state)['reason'], 'activity-uncertain')
        path.write_text(' ' * (activity.MAX_CONFIRMATION_BYTES + 1), encoding='utf-8')
        self.assertEqual(self.probe(state=state)['reason'], 'activity-uncertain')
        path.write_text('{', encoding='utf-8')
        self.assertEqual(self.probe(state=state)['reason'], 'activity-uncertain')
        self.write_confirmation(state, proposal)
        with database(self.profile / '.codex' / 'state_5.sqlite') as conn:
            conn.execute('UPDATE threads SET updated_at_ms=?', (round((datetime.now(timezone.utc).timestamp() + 1000) * 1000),))
        self.assertEqual(activity.propose_idle_confirmations(['fixture'], self.profile)['entries'], [])
        self.assertEqual(self.probe(state=state)['reason'], 'activity-uncertain')

    def test_default_probe_gets_state_and_injected_two_argument_probe_stays_compatible(self):
        state = self.profile / 'companion-state'
        with patch.object(activity, 'probe', return_value={'allow': True, 'reason': None}) as default:
            sync._activity(self.target, self.profile, None, state)
            default.assert_called_once_with(self.target, self.profile, state=state)
        seen = []
        sync._activity(self.target, self.profile, lambda path, profile: seen.append((path, profile)) or {'allow': True}, state)
        self.assertEqual(seen, [(self.target, self.profile)])


class ProcessEvidenceChecks(unittest.TestCase):
    @staticmethod
    def row(name='codex.exe', line='fixture', executable='C:\\fixture\\process.exe'):
        return {'Name': name, 'CommandLine': line, 'ExecutablePath': executable}

    def test_modes_and_initial_script_arguments_control_classification(self):
        cases = [
            ('codex.exe', ['codex.exe', '-c', 'setting=value', 'app-server'], None),
            ('codex.exe', ['codex.exe', '-c', 'a=b', '--config', 'c=d', 'exec-server'], None),
            ('codex.exe', ['codex.exe', '--config=a=b', 'mcp-server'], None),
            ('codex.exe', ['codex.exe', 'exec', 'codex.exe app-server'], 'activity-uncertain'),
            ('codex.exe', ['codex.exe', '--unknown', 'app-server'], 'activity-process-unavailable'),
            ('codex.exe', ['codex.exe', '-c'], 'activity-process-unavailable'),
            ('node.exe', ['node.exe', r'C:\fixture\node_modules\@google\gemini-cli\dist\index.js', '--prompt', 'hello'], 'activity-uncertain'),
            ('bun.exe', ['bun.exe', r'C:\fixture\node_modules\@anthropic-ai\claude-code\cli.JS'], 'activity-uncertain'),
            ('node.exe', ['node.exe', r'C:\fixture\safe.js', r'C:\node_modules\@google\gemini-cli\dist\index.js'], None),
            ('node.exe', ['node.exe', r'C:\fixture\safe.js', '--prompt', r'C:\node_modules\@anthropic-ai\claude-code\cli.js'], None)]
        for name, tokens, expected in cases:
            with self.subTest(name=name, tokens=tokens):
                with patch.object(activity, '_windows_argv', return_value=tokens):
                    self.assertEqual(activity._processes_reason([self.row(name)]), expected)

    def test_direct_vendor_binaries_and_missing_process_fields_remain_conservative(self):
        self.assertEqual(activity._processes_reason([self.row('gemini.exe')]), 'activity-uncertain')
        self.assertEqual(activity._processes_reason([self.row('gemini.exe', None)]), 'activity-process-unavailable')
        self.assertIsNone(activity._processes_reason([self.row('claude.exe')]))
        self.assertEqual(activity._processes_reason([self.row('claude.exe', executable=r'C:\fixture\.local\bin\claude.exe')]), 'activity-uncertain')
        self.assertEqual(activity._processes_reason([self.row('claude.exe', executable=None)]), 'activity-process-unavailable')
        self.assertEqual(activity._processes_reason([self.row('codex.exe', None)]), 'activity-process-unavailable')
        self.assertEqual(activity._processes_reason([self.row('gemini.exe'), self.row('codex.exe', None)]), 'activity-uncertain')

    def test_malformed_or_oversized_process_records_never_establish_idle(self):
        cases = [None, {}, [None], [{}], [self.row('unexpected.exe')],
                 [dict(self.row(), CommandLine=123)], [dict(self.row(), ExecutablePath=[])],
                 [dict(self.row(), CommandLine='a\0b')],
                 [dict(self.row(), CommandLine='x' * (activity.MAX_PROCESS_CHARS + 1))],
                 [self.row()] * (activity.MAX_PROCESS_ROWS + 1)]
        for rows in cases:
            with self.subTest(case=type(rows).__name__):
                with self.assertRaises(activity.EvidenceError):
                    activity._processes_reason(rows)
        self.assertIsNone(activity._processes_reason([]))

    def test_process_command_failures_and_output_limits_have_distinct_reason(self):
        results = [None, subprocess.CompletedProcess([], 1, '[]'),
                   subprocess.CompletedProcess([], 0, 'not JSON'),
                   subprocess.CompletedProcess([], 0, 'null'),
                   subprocess.CompletedProcess([], 0, '{}'),
                   subprocess.CompletedProcess([], 0, '[' * 2000 + '0' + ']' * 2000),
                   subprocess.CompletedProcess([], 0, ' ' * (activity.MAX_PROCESS_BYTES + 1)),
                   subprocess.CompletedProcess([], 0, '\ud800')]
        with patch.object(activity, 'os', SimpleNamespace(name='nt')):
            for result in results:
                with self.subTest(result_type=type(result).__name__):
                    with patch.object(activity, 'run_bounded', return_value=result):
                        self.assertEqual(activity._cli_processes(), 'activity-process-unavailable')
            for error in (OSError('private process diagnostic'), subprocess.TimeoutExpired('private command', 15)):
                with patch.object(activity, 'run_bounded', side_effect=error):
                    self.assertEqual(activity._cli_processes(), 'activity-process-unavailable')
            with patch.object(activity, 'run_bounded', return_value=subprocess.CompletedProcess([], 0, '[]')) as bounded:
                self.assertIsNone(activity._cli_processes())
                self.assertEqual(bounded.call_args.kwargs['timeout'], 15)
                self.assertEqual(bounded.call_args.kwargs['max_output'], activity.MAX_PROCESS_BYTES)

    def test_unreadable_windows_arguments_do_not_become_idle(self):
        row = self.row()
        with patch.object(activity, 'os', SimpleNamespace(name='nt')):
            with patch.object(activity, 'run_bounded', return_value=subprocess.CompletedProcess([], 0, json.dumps([row]))):
                with patch.object(activity, '_windows_argv', side_effect=activity.EvidenceError):
                    self.assertEqual(activity._cli_processes(), 'activity-process-unavailable')

    @unittest.skipUnless(os.name == 'nt', 'Native Windows argument parsing')
    def test_native_argument_parser_round_trips_quotes_spaces_and_backslashes(self):
        cases = [
            [r'C:\Program Files\codex.exe', '-c', 'setting=value', 'app-server'],
            ['node.exe', r'C:\with spaces\node_modules\@google\gemini-cli\index.js', '--prompt', 'hello "quoted" world'],
            ['node.exe', 'trailing\\', 'slash\\"quote', '', 'café']]
        for tokens in cases:
            with self.subTest(tokens=tokens):
                self.assertEqual(activity._windows_argv(subprocess.list2cmdline(tokens)), tokens)
        with patch.object(activity, 'run_bounded', return_value=subprocess.CompletedProcess([], 0, json.dumps([
                self.row(line=subprocess.list2cmdline(cases[0]))]))):
            self.assertIsNone(activity._cli_processes())

    @unittest.skipUnless(os.name == 'nt', 'Windows PowerShell JSON boundary')
    def test_cim_empty_result_is_an_explicit_json_array(self):
        with patch.object(activity, 'run_bounded', return_value=subprocess.CompletedProcess([], 0, '[]')) as bounded:
            self.assertIsNone(activity._cli_processes())
            script = bounded.call_args.args[0][-1]
        fixture = 'function Get-CimInstance { param($ClassName,$Filter,$OperationTimeoutSec) @() }\n' + script
        result = subprocess.run(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', fixture],
                                capture_output=True, encoding='utf-8', errors='replace', timeout=25)
        self.assertEqual(result.returncode, 0)
        self.assertEqual(json.loads(result.stdout), [])


if __name__ == '__main__':
    unittest.main(verbosity=2)
