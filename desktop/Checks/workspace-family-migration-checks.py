"""Native family transaction and recovery checks in verified temporary roots."""
from contextlib import ExitStack, contextmanager
import copy
import ctypes
import importlib.util
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1] / 'worker'))
import workspace_family_migration as migration
import workspace_writer as writer
import workspace_layout as layout

spec = importlib.util.spec_from_file_location('web_tools_family_fixture_helpers', Path(__file__).with_name('workspace-family-checks.py'))
helpers = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helpers)
OWNER = 'fixture-family-owner-123456789'


class Crash(BaseException):
    pass


class DanglingConsumerChecks(unittest.TestCase):
    def test_family_isolation_reports_partial_foreign_evidence_and_rechecks_existing_admin(self):
        with tempfile.TemporaryDirectory(prefix='family-dangling-coverage-') as temporary:
            root = Path(temporary).resolve()
            source, consumer, foreign = root / 'project', root / 'orphan', root / 'foreign'
            common = source / '.git'
            for path in (common, consumer, foreign / '.git'):
                path.mkdir(parents=True)
            target = foreign / '.git' / 'worktrees' / 'missing'
            marker = consumer / '.git'
            original = 'gitdir: ' + str(target) + '\n'
            marker.write_text(original)
            members = [{'path': str(source), 'directoryIdentity': migration.ordinary._identity(source), 'administrativeId': None}]
            coverage = migration._consumer_coverage(root, common, members)
            self.assertEqual(coverage['foreignAdministration'], 'partial-with-isolated-dangling-admins')
            self.assertEqual(coverage['isolatedDanglingConsumers'][0]['administrationPath'], str(target))
            self.assertEqual(marker.read_text(), original)
            target.mkdir(parents=True)
            (target / 'commondir').write_text(str(common) + '\n')
            with self.assertRaises(migration.MigrationError) as error:
                migration._consumer_coverage(root, common, members)
            self.assertEqual(error.exception.reason, 'unregistered-metadata-consumer')

    def test_family_staging_and_future_members_cannot_be_isolated(self):
        with tempfile.TemporaryDirectory(prefix='family-dangling-staging-') as temporary:
            root = Path(temporary).resolve()
            source, consumer = root / 'project', root / 'orphan'
            common = source / '.git'
            common.mkdir(parents=True)
            consumer.mkdir()
            staging = root / '.workspace-migration-fixture-member-1'
            (consumer / '.git').write_text('gitdir: ' + str(staging / 'missing') + '\n')
            members = [{'path': str(source), 'directoryIdentity': migration.ordinary._identity(source), 'administrativeId': None}]
            with self.assertRaises(migration.MigrationError):
                migration._consumer_coverage(root, common, members, affected_roots=[staging])


class RuntimeFixture:
    def __init__(self):
        self.allow = True

    @contextmanager
    def coordination(self, root, state, request):
        with writer.dispatch_barrier(root, state) as dispatch:
            yield dispatch

    def probe(self, root, state, request):
        if not self.allow:
            return {'allow': False, 'reason': 'fixture-runtime-unavailable'}
        if request['phase'] == 'plan':
            with writer.dispatch_lease(root, state) as dispatch:
                with writer.family_writer_lock(state, request['commonStoreIdentity'], dispatch=dispatch):
                    pass
        else:
            writer.require_lease(request['storeLease'], state, request['commonStoreIdentity'])
        return {'allow': True, 'reason': None, 'evidence': {'fixtureOnly': True, 'phase': request['phase']}}


def engine_fixture(path, *, runner=None):
    return {'platform': sys.platform, 'version': 'fixture engine', 'pointerNamespace': 'fixture-absolute'}


def rehash(plan):
    plan['digest'] = migration.ordinary._digest({key: value for key, value in plan.items() if key != 'digest'})
    return plan


def rewrite_metadata(path, text):
    # Git hides linked .git files on Windows. Opening an existing handle avoids
    # CREATE_ALWAYS's hidden-file restriction and preserves the file attributes.
    with path.open('r+b') as stream:
        stream.write(text.encode('utf-8'))
        stream.truncate()


class MetadataChecks(unittest.TestCase):
    def setUp(self):
        self.fixture = helpers.MetadataChecks('test_fact_manifest_is_complete_but_never_authorizes_apply_or_writes_state')
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)
        self.root, self.state = self.fixture.root, self.fixture.state
        self.runtime = RuntimeFixture()
        self.context = ExitStack()
        self.addCleanup(self.context.close)
        self.context.enter_context(patch.object(migration, '_native_engine', engine_fixture))
        self.context.enter_context(patch.object(migration, '_native_absolute', lambda value: Path(value).is_absolute()))

    def git(self, path, *args, **kwargs):
        if args[:3] == ('config', '--null', '--list'):
            return 'core.repositoryformatversion\n0\0core.bare\nfalse\0'
        if args[:2] == ('ls-files', '-v'):
            return 'H tracked.txt\0'
        if args[0] == 'status':
            return ''
        return self.fixture.fake_git(path, *args, **kwargs)

    def plan(self, **kwargs):
        return migration.create_plan(self.root, self.state, 'project', activity_probe=kwargs.pop('activity_probe', helpers.idle),
                                     runtime=kwargs.pop('runtime', self.runtime), runner=kwargs.pop('runner', self.git), **kwargs)

    def assert_reason(self, plan, reason):
        self.assertFalse(plan['ready'])
        self.assertIn(reason, plan['reasons'])

    def test_positive_scoped_plan_requires_all_independent_gates(self):
        before = helpers.digest_files(self.root)
        plan = self.plan()
        self.assertTrue(plan['ready'], plan['reasons'])
        self.assertEqual(helpers.digest_files(self.root), before)
        coverage = plan['snapshot']['estateCoverage']
        self.assertEqual(coverage['nestedArchiveAndStaging'], 'complete-at-observation')
        self.assertEqual(coverage['outsideUnregisteredConsumers'], 'outside-supported-estate-unverified')
        self.assertEqual(plan['kind'], migration.PLAN_KIND)
        self.assertEqual(plan['snapshot']['storeIdentity'], writer.store_identity(self.fixture.common))

    def test_provider_activity_is_independent_of_runtime_permission(self):
        self.assert_reason(self.plan(activity_probe=lambda *_a, **_kw: {'allow': False, 'reason': 'active-session'}), 'active-session')

    def test_unknown_runtime_blocks_even_with_idle_providers(self):
        self.runtime.allow = False
        self.assert_reason(self.plan(), 'fixture-runtime-unavailable')

    def test_native_execution_gate_is_not_removed_from_production(self):
        with patch.object(migration, '_native_engine', side_effect=migration.MigrationError('native-windows-git-required')):
            self.assert_reason(self.plan(), 'native-windows-git-required')

    def test_nested_independent_checkout_blocks_full_estate_coverage(self):
        nested = self.fixture.registrations[2]['path'] / 'nested'
        (nested / '.git').mkdir(parents=True)
        self.assert_reason(self.plan(), 'nested-store-requires-review')

    def test_unregistered_pointer_inside_another_checkout_is_found(self):
        other = self.root / 'other'
        (other / '.git').mkdir(parents=True)
        consumer = other / 'nested'
        consumer.mkdir()
        (consumer / '.git').write_text('gitdir: ' + str(self.fixture.common / 'worktrees' / 'unknown') + '\n')
        self.assert_reason(self.plan(), 'unregistered-metadata-consumer')

    def test_foreign_administration_reverse_common_edge_is_found(self):
        other = self.root / 'other' / '.git'
        admin = other / 'worktrees' / 'unregistered'
        admin.mkdir(parents=True)
        (admin / 'commondir').write_text(str(self.fixture.common) + '\n')
        self.assert_reason(self.plan(), 'unregistered-metadata-consumer')

    def test_estate_bound_cannot_be_silently_truncated(self):
        with patch.object(migration, 'MAX_ENTRIES', 1):
            self.assert_reason(self.plan(), 'consumer-scan-limit')

    def test_windows_git_marker_case_does_not_become_working_content(self):
        if os.name != 'nt':
            self.skipTest('Native Windows case-insensitive marker alias')
        self.fixture.common.rename(self.fixture.common.with_name('.GIT'))
        plan = self.plan()
        self.assertTrue(plan['ready'], plan['reasons'])
        self.assertEqual(plan['snapshot']['members'][0]['workingInventory']['entries'], 0)

    def test_original_main_has_an_explicit_distinct_physical_owner_plan(self):
        self.fixture.registrations[0]['branch'] = 'refs/heads/main'
        (self.fixture.common / 'HEAD').write_text('ref: refs/heads/main\n')
        self.fixture.registrations[1]['branch'] = 'refs/heads/feature'
        (self.fixture.common / 'worktrees' / 'project-main' / 'HEAD').write_text('ref: refs/heads/feature\n')
        plan = self.plan()
        self.assertTrue(plan['ready'], plan['reasons'])
        self.assertEqual(plan['snapshot']['shape'], 'anchor-main')
        record, aliases = migration._family_record(plan['snapshot'])
        self.assertEqual(record['commonPath'], 'project/main/.git')
        self.assertEqual(record['members'][0]['role'], 'logical-default-main')
        self.assertIsNone(record['members'][0]['administrativeId'])
        self.assertEqual(aliases['project/main'], 'project')
        self.assertFalse(any(member['role'] == 'protected-original-anchor' for member in record['members']))

    def test_effective_config_and_special_index_flags_block(self):
        original = self.git
        def special(path, *args, **kwargs):
            if args[:3] == ('config', '--null', '--list'):
                return original(path, *args, **kwargs) + 'extensions.relativeworktrees\nfalse\0'
            return original(path, *args, **kwargs)
        self.assert_reason(self.plan(runner=special), 'special-git-configuration')
        def flags(path, *args, **kwargs):
            return 'S hidden.txt\0' if args[:2] == ('ls-files', '-v') else original(path, *args, **kwargs)
        self.assert_reason(self.plan(runner=flags), 'special-index-flags')
        def linked_path(path, *args, **kwargs):
            if args[:3] == ('config', '--null', '--list'):
                return original(path, *args, **kwargs) + 'core.hookspath\n' + str(self.fixture.anchor / '.githooks') + '\0'
            return original(path, *args, **kwargs)
        self.assert_reason(self.plan(runner=linked_path), 'checkout-specific-configuration')

    def test_forged_stale_or_readiness_documents_are_not_apply_plans(self):
        plan = self.plan()
        self.assertTrue(plan['ready'], plan['reasons'])
        for mutate, reason in ((lambda p: p.update(kind='workspace-family-readiness'), 'invalid-family-plan'),
                               (lambda p: p.update(recordedAt='2000-01-01T00:00:00+00:00'), 'stale-plan')):
            value = copy.deepcopy(plan)
            mutate(value)
            rehash(value)
            with self.assertRaisesRegex(migration.MigrationError, reason):
                migration.apply_plan(value, OWNER, activity_probe=helpers.idle, runtime=self.runtime, runner=self.git)

    def test_outside_destination_or_backup_path_cannot_enter_a_plan(self):
        plan = self.plan()
        self.assertTrue(plan['ready'], plan['reasons'])
        plan['snapshot']['proposal']['members'][1]['destination'] = '../outside'
        rehash(plan)
        with self.assertRaisesRegex(migration.MigrationError, 'invalid-family-plan'):
            migration.apply_plan(plan, OWNER, activity_probe=helpers.idle, runtime=self.runtime, runner=self.git)

    def test_same_byte_pointer_attribute_drift_is_not_silently_accepted(self):
        plan = self.plan()
        self.assertTrue(plan['ready'], plan['reasons'])
        path, journal = migration._journal(self.root, self.state, plan, OWNER)
        locations = [Path(member['path']) for member in plan['snapshot']['members']]
        migration._backups(path, journal, locations)
        marker = locations[1] / '.git'
        before = marker.stat()
        try:
            if os.name == 'nt':
                self.assertTrue(ctypes.windll.kernel32.SetFileAttributesW(str(marker), before.st_file_attributes ^ 2))
            else:
                marker.chmod(0o600 if before.st_mode & 0o777 != 0o600 else 0o644)
            with self.assertRaisesRegex(migration.MigrationError, 'pointer-attributes-changed'):
                migration._verify_pointers(self.root, journal, locations)
            with self.assertRaisesRegex(migration.MigrationError, 'pointer-attributes-changed'):
                migration._restore_pointers(path, journal, locations)
        finally:
            if os.name == 'nt':
                ctypes.windll.kernel32.SetFileAttributesW(str(marker), before.st_file_attributes)
            else:
                marker.chmod(before.st_mode & 0o777)


class NativeFixtureChecks(unittest.TestCase):
    def setUp(self):
        self.context = ExitStack()
        self.addCleanup(self.context.close)
        original_environment = helpers.git_environment
        self.context.enter_context(patch.object(helpers, 'git_environment', side_effect=lambda: {
            **original_environment(), 'GIT_CONFIG_NOSYSTEM': '1', 'GIT_CONFIG_GLOBAL': os.devnull}))
        self.fixture = helpers.RepairFixtureChecks('test_native_forward_repair_preserves_every_byte_and_git_identity')
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)
        self.root, self.state = self.fixture.root, self.fixture.state
        self.runtime = RuntimeFixture()
        if os.name != 'nt':
            self.context.enter_context(patch.object(migration, '_native_engine', engine_fixture))
            self.context.enter_context(patch.object(migration, '_native_absolute', lambda value: Path(value).is_absolute()))
        self.baseline = self.fixture.invariants(self.fixture.paths)

    def git(self, path, *args, **_kwargs):
        return self.fixture.git(path, *args)

    def plan(self):
        value = migration.create_plan(self.root, self.state, 'project', activity_probe=helpers.idle,
                                      runtime=self.runtime, runner=self.git)
        self.assertTrue(value['ready'], value['reasons'])
        return value

    def apply(self, plan, checkpoint=None, runner=None, activity_probe=helpers.idle):
        return migration.apply_plan(plan, OWNER, activity_probe=activity_probe,
                                    runtime=self.runtime, runner=runner or self.git, checkpoint=checkpoint)

    def journal(self):
        files = sorted((self.state / 'workspace-family-migrations').glob('*.json'), key=lambda path: path.stat().st_mtime_ns)
        self.assertTrue(files)
        return files[-1]

    def recover(self, path, **kwargs):
        return migration.recover_journal(self.root, self.state, path, kwargs.pop('owner', OWNER),
                                         activity_probe=kwargs.pop('activity_probe', helpers.idle),
                                         runtime=self.runtime, runner=kwargs.pop('runner', self.git), **kwargs)

    def assert_originals(self):
        self.assertEqual(self.fixture.invariants(self.fixture.paths), self.baseline)
        self.fixture.assert_links(self.fixture.paths)
        document = layout.load_layout_document(self.root, self.state)
        self.assertFalse(document['maintenance'])

    def test_full_native_family_preserves_staging_data_and_terminal_confirmation(self):
        plan = self.plan()
        def crash(point):
            if point == 'maintenance-released':
                raise Crash()
        with self.assertRaises(Crash):
            self.apply(plan, checkpoint=crash)
        journal_path = self.journal()
        placed = [self.root / row['destination'] for row in plan['snapshot']['proposal']['members']]
        self.assertEqual(self.fixture.invariants(placed), self.baseline)
        self.fixture.assert_links(placed)
        self.assertEqual(self.recover(journal_path)['state'], 'complete')
        document = layout.load_layout_document(self.root, self.state)
        record = document['families'][writer.store_key(plan['snapshot']['storeIdentity'])]
        self.assertEqual(record['members'][0]['role'], 'protected-original-anchor')
        self.assertFalse(document['maintenance'])

    def test_partial_official_repair_failure_restores_originals(self):
        plan = self.plan()
        failed = False
        def runner(path, *args, **kwargs):
            nonlocal failed
            if 'repair' in args and not failed:
                failed = True
                # One legitimate transaction-derived pointer changed before
                # Git's failure. Recovery must handle the mixed pointer state.
                paths = [self.root / row['destination'] for row in plan['snapshot']['proposal']['members']]
                admin = paths[0] / '.git' / 'worktrees' / plan['snapshot']['members'][1]['administrativeId']
                rewrite_metadata(paths[1] / '.git', 'gitdir: ' + str(admin) + '\n')
                raise migration.MigrationError('fixture-partial-repair')
            return self.git(path, *args, **kwargs)
        with self.assertRaisesRegex(migration.MigrationError, 'fixture-partial-repair'):
            self.apply(plan, runner=runner)
        self.assert_originals()

    def test_original_main_store_is_moved_intact_and_can_roll_back(self):
        # These branch operations establish disposable initial conditions only.
        # The transaction itself never creates or switches a branch.
        self.git(self.fixture.paths[1], 'checkout', '-b', 'fixture-linked-feature')
        self.git(self.fixture.paths[0], 'checkout', 'main')
        self.baseline = self.fixture.invariants(self.fixture.paths)
        plan = self.plan()
        self.assertEqual(plan['snapshot']['shape'], 'anchor-main')
        def crash(point):
            if point == 'after:repair':
                raise Crash()
        with self.assertRaises(Crash):
            self.apply(plan, checkpoint=crash)
        placed = [self.root / row['destination'] for row in plan['snapshot']['proposal']['members']]
        self.assertTrue((self.root / 'project' / 'main' / '.git').is_dir())
        self.assertFalse((self.root / 'project' / 'archive').exists())
        self.assertEqual(self.fixture.invariants(placed), self.baseline)
        self.assertEqual(self.recover(self.journal())['state'], 'rolled-back')
        self.assert_originals()
        result = self.apply(self.plan())
        self.assertEqual(result['state'], 'complete')
        record = next(iter(layout.load_layout_document(self.root, self.state)['families'].values()))
        self.assertEqual(record['members'][0]['role'], 'logical-default-main')
        self.assertEqual(record['commonPath'], 'project/main/.git')

    def test_changed_material_wrong_owner_and_activity_refuse_recovery(self):
        plan = self.plan()
        def crash(point):
            if point == 'after:stage-0':
                raise Crash()
        with self.assertRaises(Crash):
            self.apply(plan, checkpoint=crash)
        path = self.journal()
        with self.assertRaisesRegex(migration.MigrationError, 'invalid-family-journal'):
            self.recover(path, owner='another-owner-123456789')
        with self.assertRaisesRegex(migration.MigrationError, 'active-session'):
            self.recover(path, activity_probe=lambda *_a, **_kw: {'allow': False, 'reason': 'active-session'})
        journal = json.loads(path.read_text())
        staged = self.root / journal['staging'][0]
        (staged / 'new-work.txt').write_text('new work must remain intact')
        with self.assertRaisesRegex(migration.MigrationError, 'contents-changed'):
            self.recover(path)
        self.assertEqual((staged / 'new-work.txt').read_text(), 'new work must remain intact')
        self.assertTrue(layout.load_layout_document(self.root, self.state)['maintenance'])

    def test_foreign_folder_at_old_root_is_never_overwritten(self):
        plan = self.plan()
        def crash(point):
            if point == 'after:stage-1':
                raise Crash()
        with self.assertRaises(Crash):
            self.apply(plan, checkpoint=crash)
        old = self.fixture.paths[1]
        old.mkdir()
        (old / 'foreign.txt').write_text('foreign material')
        with self.assertRaisesRegex(migration.MigrationError, 'foreign-member-location'):
            self.recover(self.journal())
        self.assertEqual((old / 'foreign.txt').read_text(), 'foreign material')

    def test_tampered_journal_cannot_restore_a_working_file(self):
        plan = self.plan()
        def crash(point):
            if point == 'before:stage-0':
                raise Crash()
        with self.assertRaises(Crash):
            self.apply(plan, checkpoint=crash)
        path = self.journal()
        value = json.loads(path.read_text())
        value['backups'][0]['relative'] = '../tracked.txt'
        path.write_text(json.dumps(value))
        with self.assertRaisesRegex(migration.MigrationError, 'invalid-metadata-backups'):
            self.recover(path)

    def test_recovery_can_resume_after_moves_repair_and_pointer_restoration(self):
        member = self.fixture.paths[1]
        admin = Path(self.git(member, 'rev-parse', '--absolute-git-dir').strip())
        # Preserve a valid, noncanonical absolute pointer. Official repair writes
        # its canonical spelling; byte-exact rollback must restore the original.
        original_attributes = getattr((member / '.git').stat(), 'st_file_attributes', 0)
        rewrite_metadata(member / '.git', 'gitdir: ' + str(admin.parent / '..' / 'worktrees' / admin.name) + '\n')
        plan = self.plan()
        def initial(point):
            if point == 'after:repair':
                raise Crash()
        with self.assertRaises(Crash):
            self.apply(plan, checkpoint=initial)
        path = self.journal()
        for target in ('after:rollback-stage-0', 'after:rollback-repair', 'after:restore-pointer-2'):
            def crash(point):
                if point == target:
                    raise Crash()
            with self.assertRaises(Crash):
                self.recover(path, checkpoint=crash)
        self.assertEqual(self.recover(path)['state'], 'rolled-back')
        self.assert_originals()
        self.assertEqual((member / '.git').read_text(), 'gitdir: ' + str(admin.parent / '..' / 'worktrees' / admin.name) + '\n')
        self.assertEqual(getattr((member / '.git').stat(), 'st_file_attributes', 0), original_attributes)

    def test_every_move_repair_layout_and_terminal_crash_boundary(self):
        count = len(self.fixture.paths)
        names = ['publish-maintenance', 'prepare-container',
                 *['stage-' + str(index) for index in range(count)], 'install-container',
                 *['place-' + str(index) for index in range(count)], 'repair', 'publish-layout']
        points = [when + ':' + name for name in names for when in ('before', 'after')]
        points += ['terminal:complete']
        for target in points:
            with self.subTest(crash=target):
                plan = self.plan()
                def crash(point):
                    if point == target:
                        raise Crash()
                with self.assertRaises(Crash):
                    self.apply(plan, checkpoint=crash)
                path = self.journal()
                result = self.recover(path)
                if target == 'terminal:complete':
                    self.assertEqual(result['state'], 'complete')
                    # Completion is committed. It is never implicitly reversed.
                    return
                self.assertEqual(result['state'], 'rolled-back')
                self.assert_originals()


def discover_test_names(module):
    """Return the loader's real methods without constructing any fixtures."""
    def methods(suite):
        for test in suite:
            if isinstance(test, unittest.TestSuite):
                yield from methods(test)
            else:
                yield type(test).__name__ + '.' + test._testMethodName
    return sorted(methods(unittest.defaultTestLoader.loadTestsFromModule(module)))


def select_test_shard(names, environment=None):
    """Partition whole methods; every method's recovery scenarios stay intact."""
    environment = os.environ if environment is None else environment
    ordered = sorted(names)
    if not ordered or len(ordered) != len(set(ordered)):
        raise ValueError('Family checks require a nonempty set of unique test methods.')
    index_key, count_key = 'WEBTOOLS_FAMILY_CHECK_SHARD_INDEX', 'WEBTOOLS_FAMILY_CHECK_SHARD_COUNT'
    if (index_key in environment) != (count_key in environment):
        raise ValueError('Set both WEBTOOLS_FAMILY_CHECK_SHARD_INDEX and WEBTOOLS_FAMILY_CHECK_SHARD_COUNT, or neither.')
    index, count = 0, 1
    if index_key in environment:
        values = [environment[index_key], environment[count_key]]
        if any(not isinstance(value, str) or not value.isascii() or not value.isdecimal() for value in values):
            raise ValueError('Family check shard index and count must be unsigned decimal integers.')
        index, count = map(int, values)
        if not 1 <= count <= len(ordered) or not 0 <= index < count:
            raise ValueError('Family check shards require 1 <= count <= method count and 0 <= index < count.')
    selected = ordered[index::count]
    if not selected:
        raise ValueError('A family check shard cannot be empty.')
    return selected, index, count


if __name__ == '__main__':
    all_names = discover_test_names(sys.modules[__name__])
    try:
        selected_names, shard_index, shard_count = select_test_shard(all_names)
    except ValueError as error:
        raise SystemExit(str(error)) from error
    print('Family check shard ' + str(shard_index + 1) + '/' + str(shard_count) + ': '
          + str(len(selected_names)) + '/' + str(len(all_names)) + ' test methods', flush=True)
    unittest.main(defaultTest=selected_names, verbosity=2)
