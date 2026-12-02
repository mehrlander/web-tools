"""Real Git and filesystem migration checks, confined to disposable fixtures."""
from datetime import datetime, timedelta, timezone
import ctypes
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1] / 'worker'))
import workspace_migration as migration
import workspace_migration_runtime as runtime
from repository_process import GIT_EXECUTABLE


def git_environment():
    redirects = {'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY',
                 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_CEILING_DIRECTORIES', 'GIT_NAMESPACE',
                 'GIT_PREFIX', 'GIT_SUPER_PREFIX', 'GIT_REPLACE_REF_BASE', 'GIT_EXEC_PATH'}
    return {key: value for key, value in os.environ.items()
            if not key.upper().startswith('GIT_CONFIG') and key.upper() not in redirects}


def command(*args):
    result = subprocess.run([GIT_EXECUTABLE, '-c', 'commit.gpgsign=false', *map(str, args)], env=git_environment(),
                            capture_output=True, encoding='utf-8', errors='replace', timeout=30)
    if result.returncode:
        raise AssertionError(result.stderr)
    return result.stdout.strip()


def fixture_git(path, *args, timeout=30, strip=True):
    # Exercise actual Git and filesystem state without repeating the separate
    # owned-process implementation's platform tests for every metadata read.
    env = git_environment()
    env['GIT_OPTIONAL_LOCKS'] = '0'
    result = subprocess.run([GIT_EXECUTABLE, '--no-optional-locks', '-c', 'core.fsmonitor=false',
                             '-C', str(path), *args], env=env, capture_output=True,
                            encoding='utf-8', errors='replace', timeout=timeout)
    return (result.stdout.strip() if strip else result.stdout) if result.returncode == 0 else None


def idle(_path, _profile, **_kwargs):
    return {'allow': True, 'reason': None}


class CanonicalAdmissionChecks(unittest.TestCase):
    def deadline(self, remaining=240, fingerprint='a' * 64):
        return {'scope': 'ordinary-primary', 'observedAt': 1000, 'expiresAt': 1300,
                'remainingSeconds': remaining, 'receiptFingerprint': fingerprint}

    def test_missing_receipt_uses_strict_baseline_without_opting_in(self):
        with patch.object(migration.workspace_activity, 'canonical_interruption_deadline', return_value=None), \
                patch.object(migration.workspace_activity, 'probe', return_value={'allow': True}) as probe:
            self.assertTrue(migration._activity('fixture', None, 'state', None, canonical_primary=True)['allow'])
            probe.assert_called_once_with('fixture', None, state='state')

    def test_valid_receipt_is_revalidated_before_and_after_explicit_ordinary_probe(self):
        with patch.object(migration.workspace_activity, 'canonical_interruption_deadline',
                          side_effect=[self.deadline(240), self.deadline(239)]) as deadline, \
                patch.object(migration.workspace_activity, 'probe', return_value={'allow': True}) as probe:
            self.assertTrue(migration._activity('fixture', None, 'state', None, canonical_primary=True)['allow'])
            self.assertEqual(deadline.call_count, 2)
            probe.assert_called_once_with('fixture', None, state='state', canonical_scope='ordinary-primary')

    def test_receipt_with_insufficient_scan_margin_never_starts_probe(self):
        with patch.object(migration.workspace_activity, 'canonical_interruption_deadline',
                          return_value=self.deadline(migration.CANONICAL_MIN_REMAINING_SECONDS - 1)), \
                patch.object(migration.workspace_activity, 'probe') as probe:
            result = migration._activity('fixture', None, 'state', None, canonical_primary=True)
            self.assertEqual(result, {'allow': False, 'reason': 'activity-uncertain'})
            probe.assert_not_called()

    def test_receipt_disappearance_replacement_and_elapsed_margin_block(self):
        for after in (None, self.deadline(239, 'b' * 64),
                      self.deadline(migration.CANONICAL_MIN_REMAINING_SECONDS - 1)):
            with self.subTest(after=after), \
                    patch.object(migration.workspace_activity, 'canonical_interruption_deadline',
                                 side_effect=[self.deadline(), after]), \
                    patch.object(migration.workspace_activity, 'probe', return_value={'allow': True}):
                result = migration._activity('fixture', None, 'state', None, canonical_primary=True)
                self.assertEqual(result, {'allow': False, 'reason': 'activity-uncertain'})

    def test_default_family_and_recovery_style_calls_do_not_consume_receipt(self):
        with patch.object(migration.workspace_activity, 'canonical_interruption_deadline') as deadline, \
                patch.object(migration.workspace_activity, 'probe', return_value={'allow': False, 'reason': 'active-session'}) as probe:
            self.assertFalse(migration._activity('fixture', None, 'state', None)['allow'])
            deadline.assert_not_called()
            probe.assert_called_once_with('fixture', None, state='state')

    def test_receipt_never_overrides_other_activity_or_probe_failure(self):
        with patch.object(migration.workspace_activity, 'canonical_interruption_deadline', return_value=self.deadline()), \
                patch.object(migration.workspace_activity, 'probe', return_value={'allow': False, 'reason': 'active-session'}):
            self.assertEqual(migration._activity('fixture', None, 'state', None, canonical_primary=True),
                             {'allow': False, 'reason': 'active-session'})

    def test_isolated_injected_probe_keeps_original_interface_and_no_native_receipt_reads(self):
        calls = []
        def fixture(path, profile, *, state):
            calls.append((path, profile, state))
            return {'allow': True}
        with patch.object(migration.workspace_activity, 'canonical_interruption_deadline') as deadline:
            self.assertTrue(migration._activity('fixture', None, 'state', fixture, canonical_primary=True)['allow'])
            self.assertEqual(calls, [('fixture', None, 'state')])
            deadline.assert_not_called()


class MetadataConsumerChecks(unittest.TestCase):
    def test_only_plain_absolute_missing_foreign_admin_is_isolated_without_changing_material(self):
        with tempfile.TemporaryDirectory(prefix='workspace-dangling-consumer-') as temporary:
            root = Path(temporary).resolve() / 'gh'
            source, foreign, consumer = root / 'project', root / 'project-other', root / 'orphan'
            for path in (source / '.git', foreign / '.git', consumer):
                path.mkdir(parents=True)
            missing = foreign / '.git' / 'worktrees' / 'missing'
            marker = consumer / '.git'
            original = 'gitdir: ' + str(missing) + '\n'
            marker.write_text(original)
            result = migration._consumers(root, source)
            self.assertEqual(result['isolatedDanglingConsumers'],
                             [{'checkout': str(consumer), 'administrationPath': str(missing),
                               'reason': 'missing-unrelated-administration'}])
            self.assertEqual(marker.read_text(), original)
            self.assertFalse(missing.exists())
            # A missing pointer into the moving store remains a consumer.
            marker.write_text('gitdir: ' + str(source / '.git' / 'worktrees' / 'missing') + '\n')
            with self.assertRaises(migration.MigrationError) as error:
                migration._consumers(root, source)
            self.assertEqual(error.exception.reason, 'unregistered-metadata-consumer')

    def test_relative_missing_and_existing_foreign_admins_keep_strict_inspection(self):
        with tempfile.TemporaryDirectory(prefix='workspace-dangling-relative-') as temporary:
            root = Path(temporary).resolve() / 'gh'
            source, consumer, foreign = root / 'project', root / 'orphan', root / 'foreign'
            (source / '.git').mkdir(parents=True)
            consumer.mkdir()
            foreign.mkdir()
            marker = consumer / '.git'
            marker.write_text('gitdir: ../foreign/missing\n')
            with self.assertRaises(migration.MigrationError) as error:
                migration._consumers(root, source)
            self.assertEqual(error.exception.reason, 'consumer-evidence-unavailable')
            marker.write_text('gitdir: ' + str(foreign) + '\n')
            (foreign / 'commondir').write_text(str(source / '.git') + '\n')
            with self.assertRaises(migration.MigrationError) as error:
                migration._consumers(root, source)
            self.assertEqual(error.exception.reason, 'unregistered-metadata-consumer')

    def test_missing_admin_cannot_be_isolated_in_moving_or_canceled_unsafe_paths(self):
        with tempfile.TemporaryDirectory(prefix='workspace-dangling-scopes-') as temporary:
            root = Path(temporary).resolve()
            source, consumer = root / 'project', root / 'orphan'
            source.mkdir()
            consumer.mkdir()
            for target in (source / 'main' / 'missing', source / 'archive' / 'missing',
                           source / 'worktrees' / 'missing'):
                self.assertIsNone(migration._isolated_missing_admin(str(target), consumer, [source]))
            file = root / 'file'
            file.write_text('preserve')
            self.assertIsNone(migration._isolated_missing_admin(str(file / '..' / 'missing'), consumer, [source]))
            with self.assertRaises(migration.MigrationError):
                migration._isolated_missing_admin(str(file / 'missing'), consumer, [source])
            link = root / 'link'
            try:
                link.symlink_to(consumer, target_is_directory=True)
            except OSError:
                if os.name != 'nt' or subprocess.run(['cmd', '/c', 'mklink', '/J', str(link), str(consumer)],
                                                   capture_output=True).returncode:
                    self.skipTest('Fixture symlink and junction creation are unavailable.')
            with self.assertRaises(migration.MigrationError):
                migration._isolated_missing_admin(str(link / 'missing'), consumer, [source])

    def short_path(self, path):
        if os.name != 'nt':
            self.skipTest('Windows 8.3 aliases are platform-specific.')
        canonical = path.resolve()
        buffer = ctypes.create_unicode_buffer(32768)
        length = ctypes.windll.kernel32.GetShortPathNameW(str(canonical), buffer, len(buffer))
        if not length or length >= len(buffer):
            self.skipTest('A Windows short alias is unavailable.')
        short = Path(buffer.value)
        if str(short).casefold() == str(canonical).casefold():
            self.skipTest('The fixture volume does not provide a different short alias.')
        self.assertTrue(short.is_dir())
        return short

    def test_short_aliases_still_block_external_common_store_and_missing_admin(self):
        with tempfile.TemporaryDirectory(prefix='workspace-short-alias-consumer-') as temporary:
            base = self.short_path(Path(temporary))
            root, admin = base / 'gh', base / 'separate-admin'
            source, consumer = root / 'project', root / 'consumer'
            (source / '.git').mkdir(parents=True)
            consumer.mkdir()
            admin.mkdir()
            marker = consumer / '.git'
            marker.write_text('gitdir: ' + os.path.relpath(admin, consumer) + '\n')
            (admin / 'commondir').write_text(os.path.relpath(source / '.git', admin) + '\n')
            self.assertEqual(migration._reference(str(source / '.git'), root),
                             migration._reference(str(source.resolve() / '.git'), root.resolve()))
            with self.assertRaises(migration.MigrationError) as error:
                migration._consumers(root, source)
            self.assertEqual(error.exception.reason, 'unregistered-metadata-consumer')
            target = str(source / '.git' / 'worktrees' / 'unregistered')
            target = '/mnt/' + target[0].lower() + '/' + target[3:].replace('\\', '/')
            marker.write_text('gitdir: ' + target + '\n')
            with self.assertRaises(migration.MigrationError) as error:
                migration._consumers(root.resolve(), source.resolve())
            self.assertEqual(error.exception.reason, 'unregistered-metadata-consumer')

    def test_short_alias_journal_parent_reaches_content_validation(self):
        with tempfile.TemporaryDirectory(prefix='workspace-short-alias-journal-') as temporary:
            base = self.short_path(Path(temporary))
            root, state = base / 'gh', base / 'state'
            root.mkdir()
            directory = state / 'workspace-migrations'
            directory.mkdir(parents=True)
            journal = directory / ('a' * 32 + '.json')
            journal.write_text('{}')
            with self.assertRaises(migration.MigrationError) as error:
                migration.recover_journal(root.resolve(), state, journal, 'codex:fixture-layout-owner')
            self.assertEqual(error.exception.reason, 'invalid-journal')

    def test_missing_parent_tail_is_normalized_before_state_containment(self):
        with tempfile.TemporaryDirectory(prefix='workspace-state-tail-') as temporary:
            root = Path(temporary).resolve() / 'gh'
            source = root / 'project'
            source.mkdir(parents=True)
            state = source / 'missing' / '..' / 'state'
            with self.assertRaises(migration.MigrationError) as error:
                migration._validate_context(root, state, 'project')
            self.assertEqual(error.exception.reason, 'state-inside-checkout')
            self.assertFalse((source / 'missing').exists())
            self.assertFalse((source / 'state').exists())

    def test_canceled_regular_file_component_is_not_normalized_away(self):
        with tempfile.TemporaryDirectory(prefix='workspace-state-file-') as temporary:
            base = Path(temporary).resolve()
            root = base / 'gh'
            root.mkdir()
            file = base / 'file'
            file.write_text('preserve')
            with self.assertRaises(migration.MigrationError) as error:
                migration._validate_context(root, file / '..' / 'state', 'project')
            self.assertEqual(error.exception.reason, 'directory-unavailable')
            self.assertEqual(file.read_text(), 'preserve')

    def test_canceled_reparse_component_is_not_normalized_away(self):
        with tempfile.TemporaryDirectory(prefix='workspace-state-reparse-') as temporary:
            base = Path(temporary).resolve()
            root, target, link = base / 'gh', base / 'target', base / 'link'
            root.mkdir()
            target.mkdir()
            try:
                link.symlink_to(target, target_is_directory=True)
            except OSError:
                if os.name != 'nt' or subprocess.run(['cmd', '/c', 'mklink', '/J', str(link), str(target)],
                                                   capture_output=True).returncode:
                    self.skipTest('Fixture symlink and junction creation are unavailable.')
            with self.assertRaises(migration.MigrationError) as error:
                migration._validate_context(root, link / '..' / 'state', 'project')
            self.assertEqual(error.exception.reason, 'linked-directory')
            self.assertFalse((base / 'state').exists())

    def test_journal_outside_guarded_state_directory_is_rejected(self):
        with tempfile.TemporaryDirectory(prefix='workspace-journal-outside-') as temporary:
            base = Path(temporary).resolve()
            root, state = base / 'gh', base / 'state'
            root.mkdir()
            (state / 'workspace-migrations').mkdir(parents=True)
            outside = base / ('a' * 32 + '.json')
            outside.write_text('{}')
            with self.assertRaises(migration.MigrationError) as error:
                migration.recover_journal(root, state, outside, 'codex:fixture-layout-owner')
            self.assertEqual(error.exception.reason, 'invalid-journal-file')

    def test_external_admin_commondir_blocks_shared_anchor(self):
        with tempfile.TemporaryDirectory(prefix='web-tools-metadata-consumer-') as temporary:
            base = Path(temporary)
            root = base / 'gh'
            source = root / 'project'
            (source / '.git').mkdir(parents=True)
            consumer = root / 'consumer'
            consumer.mkdir()
            admin = base / 'separate-admin'
            admin.mkdir()
            (consumer / '.git').write_text('gitdir: ' + os.path.relpath(admin, consumer) + '\n', encoding='utf-8')
            migration._consumers(root, source)
            independent = base / 'independent-store'
            independent.mkdir()
            common = admin / 'commondir'
            common.write_text(os.path.relpath(independent, admin) + '\n', encoding='utf-8')
            migration._consumers(root, source)
            common.write_text(os.path.relpath(source / '.git', admin) + '\n', encoding='utf-8')
            with self.assertRaises(migration.MigrationError) as error:
                migration._consumers(root, source)
            self.assertEqual(error.exception.reason, 'unregistered-metadata-consumer')


class WorkspaceMigrationChecks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.suite = tempfile.TemporaryDirectory(prefix='web-tools-layout-template-')
        cls.addClassCleanup(cls.suite.cleanup)
        cls.template = Path(cls.suite.name) / 'project'
        command('init', '--initial-branch=main', cls.template)
        command('-C', cls.template, 'config', 'user.name', 'Fixture')
        command('-C', cls.template, 'config', 'user.email', 'fixture@example.test')
        command('-C', cls.template, 'config', 'core.hooksPath', str(Path(cls.suite.name) / 'no-hooks'))
        command('-C', cls.template, 'config', 'remote.origin.url', 'https://github.com/fixture/project.git')
        (cls.template / '.gitignore').write_text('ignored.txt\n', encoding='utf-8')
        (cls.template / 'tracked.txt').write_text('original\n', encoding='utf-8')
        command('-C', cls.template, 'add', '.')
        command('-C', cls.template, 'commit', '-m', 'fixture')
        cls.head = command('-C', cls.template, 'rev-parse', 'HEAD')
        command('-C', cls.template, 'update-ref', 'refs/remotes/origin/main', cls.head)
        command('-C', cls.template, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main')

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='web-tools-layout-case-')
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name)
        self.root = self.base / 'gh'
        self.root.mkdir()
        self.source = self.root / 'project'
        shutil.copytree(self.template, self.source)
        self.state = self.base / 'state'
        self.owner = 'codex:fixture-layout-owner'
        self.transport = patch.object(migration.repositories, 'git', fixture_git)
        self.transport.start()
        self.addCleanup(self.transport.stop)
        # Runtime adoption is mocked only within this disposable fixture class.
        # Production never infers adoption from an injected activity callback.
        self.runtime_probe = patch.object(runtime, 'probe', return_value={'allow': True, 'reason': None, 'evidence': {'fixture': True}})
        self.runtime_probe.start()
        self.addCleanup(self.runtime_probe.stop)

    def plan(self, **kwargs):
        return migration.create_plan(self.root, self.state, 'project', activity_probe=kwargs.pop('activity_probe', idle), **kwargs)

    def apply(self, plan=None, **kwargs):
        return migration.apply_plan(plan or self.plan(), self.owner, root=self.root, state=self.state,
                                    activity_probe=kwargs.pop('activity_probe', idle), **kwargs)

    def layout(self):
        return json.loads((self.state / migration.LAYOUT_FILE).read_text(encoding='utf-8'))

    def journal(self, error):
        return json.loads(Path(error.journal).read_text(encoding='utf-8'))

    def assert_unchanged(self):
        self.assertEqual(command('-C', self.source, 'rev-parse', 'HEAD'), self.head)
        self.assertFalse((self.source / 'main').exists())

    def test_plan_is_read_only_and_reports_activity_without_a_bypass(self):
        before = migration._inventory(self.source)
        plan = self.plan()
        self.assertTrue(plan['ready'], plan)
        self.assertEqual(plan['destination'], 'project/main')
        self.assertEqual(plan['git']['head'], self.head)
        self.assertFalse(self.state.exists())
        self.assertEqual(migration._inventory(self.source), before)
        blocked = self.plan(activity_probe=lambda *_args, **_kwargs: {'allow': False, 'reason': 'active-session'})
        self.assertFalse(blocked['ready'])
        self.assertEqual(blocked['reasons'], ['active-session'])
        self.assertFalse(self.state.exists())

    def test_apply_preserves_staged_dirty_untracked_ignored_and_git_state(self):
        (self.source / 'tracked.txt').write_text('staged edit\n', encoding='utf-8')
        command('-C', self.source, 'add', 'tracked.txt')
        (self.source / 'tracked.txt').write_text('later working edit\n', encoding='utf-8')
        (self.source / 'untracked.txt').write_bytes(b'local only\x00\xff')
        (self.source / 'ignored.txt').write_bytes(b'ignored local bytes')
        before_status = command('-C', self.source, 'status', '--porcelain=v2', '--untracked-files=all')
        before_refs = command('-C', self.source, 'show-ref')
        original_identity = migration._identity(self.source)
        plan = self.plan()
        result = self.apply(plan)
        destination = self.source / 'main'
        self.assertEqual(result['state'], 'complete')
        self.assertFalse(result['deleted'])
        self.assertEqual(migration._identity(destination), original_identity)
        self.assertEqual(command('-C', destination, 'status', '--porcelain=v2', '--untracked-files=all'), before_status)
        self.assertEqual(command('-C', destination, 'show-ref'), before_refs)
        self.assertEqual((destination / 'tracked.txt').read_text(), 'later working edit\n')
        self.assertEqual(command('-C', destination, 'show', ':tracked.txt'), 'staged edit')
        self.assertEqual((destination / 'untracked.txt').read_bytes(), b'local only\x00\xff')
        self.assertEqual((destination / 'ignored.txt').read_bytes(), b'ignored local bytes')
        self.assertTrue((destination / '.git').is_dir())
        self.assertEqual(self.layout()['aliases'], {'project/main': 'project'})
        self.assertEqual(self.layout()['maintenance'], {})
        self.assertEqual(json.loads(Path(result['journal']).read_text())['phase'], 'complete')

    def test_changed_plan_or_context_is_refused_before_moves(self):
        plan = self.plan()
        plan['destination'] = 'elsewhere/main'
        with self.assertRaises(migration.MigrationError):
            self.apply(plan)
        plan = self.plan()
        with self.assertRaises(migration.MigrationError) as error:
            migration.apply_plan(plan, self.owner, root=self.base, state=self.state, activity_probe=idle)
        self.assertEqual(error.exception.reason, 'plan-context-mismatch')
        self.assert_unchanged()

    def test_recomputed_digest_cannot_retarget_maintenance_or_alias(self):
        for key, value in (('destination', '../escape'), ('repository', 'other/project')):
            plan = self.plan()
            plan[key] = value
            plan.pop('digest')
            plan['digest'] = migration._digest(plan)
            with self.assertRaises(migration.MigrationError):
                self.apply(plan)
        self.assert_unchanged()

    def test_changed_working_material_refuses_stale_manifest(self):
        plan = self.plan()
        (self.source / 'new.txt').write_text('new work')
        with self.assertRaises(migration.MigrationError) as error:
            self.apply(plan)
        self.assertEqual(error.exception.reason, 'git-state-changed')
        self.assertEqual((self.source / 'new.txt').read_text(), 'new work')
        self.assert_unchanged()

    def test_expired_plan_is_refused(self):
        plan = self.plan()
        plan['recordedAt'] = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
        plan.pop('digest')
        plan['digest'] = migration._digest(plan)
        with self.assertRaises(migration.MigrationError) as error:
            self.apply(plan)
        self.assertEqual(error.exception.reason, 'stale-plan')
        self.assert_unchanged()

    def test_owner_token_does_not_override_new_activity(self):
        plan = self.plan()
        with self.assertRaises(migration.MigrationError) as error:
            self.apply(plan, activity_probe=lambda *_args, **_kwargs: {'allow': False, 'reason': 'active-session'})
        self.assertEqual(error.exception.reason, 'active-session')
        self.assertEqual(self.journal(error.exception)['phase'], 'rolled-back')
        self.assertEqual(self.layout()['maintenance'], {})
        self.assert_unchanged()

    def test_second_activity_gate_blocks_a_new_writer(self):
        calls = []
        def changing(*_args, **_kwargs):
            calls.append(1)
            return {'allow': len(calls) == 1, 'reason': None if len(calls) == 1 else 'active-session'}
        with self.assertRaises(migration.MigrationError) as error:
            self.apply(activity_probe=changing)
        self.assertEqual(error.exception.reason, 'active-session')
        self.assertEqual(len(calls), 2)
        self.assert_unchanged()

    def test_failures_after_each_move_restore_original_without_deleting_container(self):
        for failing_phase in ('staged', 'container-created', 'moved', 'verified'):
            def stop(phase):
                if phase == failing_phase:
                    raise RuntimeError('fixture interruption')
            with self.assertRaises(migration.MigrationError) as error:
                self.apply(checkpoint=stop)
            journal = self.journal(error.exception)
            self.assertEqual(journal['phase'], 'rolled-back', journal)
            self.assert_unchanged()
            self.assertEqual(self.layout()['maintenance'], {})
            self.assertEqual(self.layout()['aliases'], {})
            if failing_phase != 'staged':
                self.assertTrue((self.root / journal['retainedContainer']).is_dir())

    def test_foreign_destination_is_never_overwritten_and_recovery_hold_survives(self):
        def race(source, destination):
            migration._rename_noreplace(source, destination)
            if str(destination).endswith('-source'):
                self.source.mkdir()
                (self.source / 'foreign.txt').write_text('preserve foreign work')
        with self.assertRaises(migration.MigrationError) as error:
            self.apply(rename=race)
        journal = self.journal(error.exception)
        self.assertEqual(journal['phase'], 'recovery-required')
        self.assertEqual((self.source / 'foreign.txt').read_text(), 'preserve foreign work')
        staged = self.root / journal['staging']
        self.assertEqual(command('-C', staged, 'rev-parse', 'HEAD'), self.head)
        self.assertEqual(self.layout()['maintenance']['fixture/project']['phase'], 'recovery-required')

    def test_linked_families_are_deferred_even_if_the_secondary_is_outside_root(self):
        linked = self.base / 'external-worktree'
        command('-C', self.source, 'worktree', 'add', '-b', 'codex/fixture', linked)
        plan = self.plan()
        self.assertFalse(plan['ready'])
        self.assertIn('linked-worktrees-require-family-migration', plan['reasons'])
        self.assertEqual(command('-C', linked, 'rev-parse', 'HEAD'), self.head)

    def test_feature_primary_and_sparse_checkouts_are_deferred(self):
        command('-C', self.source, 'switch', '-c', 'codex/work')
        self.assertIn('not-default-main', self.plan()['reasons'])
        command('-C', self.source, 'switch', 'main')
        command('-C', self.source, 'config', 'core.sparseCheckout', 'true')
        self.assertIn('sparse-checkout-requires-review', self.plan()['reasons'])

    def test_invalid_layout_state_fails_closed(self):
        self.state.mkdir()
        for value in ('{bad', json.dumps({'schemaVersion': 1, 'recordedRoot': str(self.base), 'aliases': {}, 'maintenance': {}})):
            (self.state / migration.LAYOUT_FILE).write_text(value)
            self.assertIn('invalid-layout-state', self.plan()['reasons'])
        self.assert_unchanged()

    def test_existing_alias_claiming_source_is_refused_before_move(self):
        self.state.mkdir()
        value = {'schemaVersion': 1, 'recordedRoot': str(self.root),
                 'aliases': {'elsewhere/main': 'project'}, 'maintenance': {}}
        (self.state / migration.LAYOUT_FILE).write_text(json.dumps(value), encoding='utf-8')
        plan = self.plan()
        self.assertFalse(plan['ready'])
        self.assertEqual(plan['reasons'], ['alias-conflict'])
        self.assertEqual(self.layout(), value)
        self.assert_unchanged()

    def test_unavailable_configuration_is_not_treated_as_unset(self):
        with patch.object(migration.repositories, 'git', return_value=None):
            with self.assertRaises(migration.MigrationError) as error:
                migration._config(self.source, 'core.sparseCheckout', boolean=True)
        self.assertEqual(error.exception.reason, 'git-unavailable')
        self.assertEqual(migration._config(self.source, 'core.sparseCheckout', boolean=True), 'false')
        self.assertEqual(migration._config(self.source, 'core.worktree'), '')

    def test_linked_content_is_not_followed_or_moved(self):
        outside = self.base / 'outside'
        outside.mkdir()
        (outside / 'preserve.txt').write_text('external')
        try:
            (self.source / 'outside-link').symlink_to(outside, target_is_directory=True)
        except OSError:
            self.skipTest('The platform does not permit fixture directory symlinks.')
        self.assertIn('linked-content-requires-review', self.plan()['reasons'])
        self.assertEqual((outside / 'preserve.txt').read_text(), 'external')

    def test_traversal_and_state_inside_source_are_refused(self):
        for source in ('../project', '.', '/project', 'a/b'):
            with self.assertRaises(migration.MigrationError):
                migration.create_plan(self.root, self.state, source, activity_probe=idle)
        with self.assertRaises(migration.MigrationError) as error:
            migration.create_plan(self.root, self.source / 'state', 'project', activity_probe=idle)
        self.assertEqual(error.exception.reason, 'state-inside-checkout')
        with self.assertRaises(migration.MigrationError) as error:
            migration.create_plan(self.root, self.source / 'missing' / '..' / 'state', 'project', activity_probe=idle)
        self.assertEqual(error.exception.reason, 'state-inside-checkout')
        self.assertFalse((self.source / 'state').exists())

    def test_unregistered_sibling_pointer_blocks_primary_move(self):
        consumer = self.root / 'unregistered'
        consumer.mkdir()
        target = str(self.source / '.git' / 'worktrees' / 'unregistered')
        if os.name == 'nt':
            target = '/mnt/' + target[0].lower() + '/' + target[3:].replace('\\', '/')
        (consumer / '.git').write_text('gitdir: ' + target + '\n', encoding='utf-8')
        self.assertEqual(command('-C', self.source, 'worktree', 'list', '--porcelain').count('worktree '), 1)
        self.assertIn('unregistered-metadata-consumer', self.plan()['reasons'])
        self.assert_unchanged()

    def test_consumer_scan_never_treats_truncation_as_no_consumers(self):
        for limit in ('MAX_DISCOVERY_CHILDREN', 'MAX_DISCOVERY_ENTRIES'):
            with patch.object(migration, limit, 0):
                with self.assertRaises(migration.MigrationError) as error:
                    migration._consumers(self.root, self.source)
            self.assertEqual(error.exception.reason, 'consumer-scan-limit')

    def test_archived_and_staged_unregistered_consumers_are_not_skipped(self):
        (self.base / 'independent-store').mkdir()
        for relative in ('_archive/old-family/task', '.workspace-migration-other-staging'):
            consumer = self.root / relative
            consumer.mkdir(parents=True)
            marker = consumer / '.git'
            marker.write_text('gitdir: ' + str(self.source / '.git' / 'worktrees' / 'old') + '\n')
            with self.assertRaises(migration.MigrationError) as error:
                migration._consumers(self.root, self.source)
            self.assertEqual(error.exception.reason, 'unregistered-metadata-consumer')
            marker.write_text('gitdir: ' + str(self.base / 'independent-store') + '\n')
        with patch.object(migration, 'MAX_CHECKOUTS', 0):
            with self.assertRaises(migration.MigrationError) as error:
                migration._consumers(self.root, self.source)
        self.assertEqual(error.exception.reason, 'consumer-scan-limit')

    def test_new_consumer_before_staging_is_refused_without_moving_primary(self):
        def create_consumer(phase):
            if phase == 'container-prepared':
                consumer = self.root / 'new-consumer'
                consumer.mkdir()
                (consumer / '.git').write_text('gitdir: ' + str(self.source / '.git' / 'worktrees' / 'new') + '\n')
        with self.assertRaises(migration.MigrationError) as error:
            self.apply(checkpoint=create_consumer)
        self.assertEqual(error.exception.reason, 'unregistered-metadata-consumer')
        self.assert_unchanged()

    def test_atomic_move_refuses_an_existing_empty_destination(self):
        original = self.base / 'a'
        destination = self.base / 'b'
        original.mkdir()
        destination.mkdir()
        (original / 'value').write_text('keep')
        with self.assertRaises(OSError):
            migration._rename_noreplace(original, destination)
        self.assertEqual((original / 'value').read_text(), 'keep')
        self.assertTrue(destination.is_dir())

    def interrupt(self, failing_phase):
        class Crash(BaseException):
            pass
        def stop(phase):
            if phase == failing_phase:
                raise Crash()
        before = set((self.state / 'workspace-migrations').glob('*.json')) if self.state.exists() else set()
        with self.assertRaises(Crash):
            self.apply(checkpoint=stop)
        files = list(set((self.state / 'workspace-migrations').glob('*.json')) - before)
        self.assertEqual(len(files), 1)
        return files[0]

    def test_recover_interrupted_staging_and_completed_move_without_deleting(self):
        journal = self.interrupt('moved')
        self.assertTrue((self.source / 'main' / '.git').is_dir())
        result = migration.recover_journal(self.root, self.state, journal, self.owner, activity_probe=idle)
        self.assertEqual(result['state'], 'rolled-back')
        self.assertFalse(result['deleted'])
        self.assert_unchanged()
        self.assertEqual(self.layout()['maintenance'], {})
        self.assertTrue((self.root / json.loads(journal.read_text())['retainedContainer']).is_dir())

    def test_recovery_requires_same_owner_and_fresh_idle_evidence(self):
        journal = self.interrupt('staged')
        with self.assertRaises(migration.MigrationError) as error:
            migration.recover_journal(self.root, self.state, journal, 'codex:another-owner', activity_probe=idle)
        self.assertEqual(error.exception.reason, 'invalid-journal')
        with self.assertRaises(migration.MigrationError) as error:
            migration.recover_journal(self.root, self.state, journal, self.owner,
                                      activity_probe=lambda *_args, **_kwargs: {'allow': False, 'reason': 'active-session'})
        self.assertEqual(error.exception.reason, 'active-session')
        self.assertIn('fixture/project', self.layout()['maintenance'])
        self.assertFalse(self.source.exists())
        result = migration.recover_journal(self.root, self.state, journal, self.owner, activity_probe=idle)
        self.assertEqual(result['state'], 'rolled-back')
        self.assert_unchanged()

    def test_recovery_covers_intent_and_precreated_container_windows(self):
        for phase in ('planned', 'maintenance', 'container-prepared', 'container-created'):
            journal = self.interrupt(phase)
            record = json.loads(journal.read_text())
            if phase == 'planned':
                self.assertFalse((self.state / migration.LAYOUT_FILE).exists())
            if phase in ('container-prepared', 'container-created'):
                self.assertIsInstance(record.get('containerIdentity'), list)
            result = migration.recover_journal(self.root, self.state, journal, self.owner, activity_probe=idle)
            self.assertEqual(result['state'], 'rolled-back')
            self.assert_unchanged()

    def test_committed_placement_recovery_clears_remaining_hold(self):
        journal = self.interrupt('complete')
        self.assertIn('fixture/project', self.layout()['maintenance'])
        result = migration.recover_journal(self.root, self.state, journal, self.owner, activity_probe=idle)
        self.assertEqual(result['state'], 'complete')
        self.assertEqual(self.layout()['maintenance'], {})
        self.assertEqual(command('-C', self.source / 'main', 'rev-parse', 'HEAD'), self.head)

    def test_committed_placement_recovery_accepts_already_released_hold(self):
        journal = self.interrupt('maintenance-released')
        self.assertEqual(self.layout()['maintenance'], {})
        result = migration.recover_journal(self.root, self.state, journal, self.owner, activity_probe=idle)
        self.assertEqual(result['state'], 'complete')
        self.assertEqual(command('-C', self.source / 'main', 'rev-parse', 'HEAD'), self.head)


if __name__ == '__main__':
    unittest.main()
