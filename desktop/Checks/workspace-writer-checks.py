"""Metadata-only writer protocol, native identity and lock regressions."""
from copy import deepcopy
import importlib.util
import io
import json
import os
from pathlib import Path
import sys
import subprocess
import tempfile
import unittest
from unittest.mock import patch

WORKER = Path(__file__).parents[1] / 'worker'
sys.path.insert(0, str(WORKER))
import workspace_writer as writer
import workspace_layout as layout


class WriterChecks(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='workspace-writer-')
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name).resolve()
        self.root, self.state = self.base / 'gh', self.base / 'state'
        self.root.mkdir()
        self.store = self.root / 'project' / '.git'
        self.store.mkdir(parents=True)
        self.identity = writer.store_identity(self.store)

    def document(self):
        return {'schemaVersion': 1, 'recordedRoot': str(self.root), 'aliases': {}, 'maintenance': {}}

    def save(self, document):
        self.state.mkdir(exist_ok=True)
        (self.state / 'workspace-layout.json').write_text(json.dumps(document), encoding='utf-8')

    def family(self):
        return {'repository': 'fixture/project', 'storeIdentity': self.identity,
                'commonPath': 'project/archive/permanent-anchor/.git',
                'members': [
                    {'path': 'project/archive/permanent-anchor', 'role': 'protected-original-anchor',
                     'originalPath': 'project', 'administrativeId': None},
                    {'path': 'project/main', 'role': 'logical-default-main',
                     'originalPath': 'project-main', 'administrativeId': 'project-main'},
                    {'path': 'project/worktrees/task', 'role': 'task-worktree',
                     'originalPath': 'project-task', 'administrativeId': 'project-task'}]}

    def test_native_identity_survives_rename_and_separates_independent_stores(self):
        moved = self.store.parent / 'retained-store'
        self.store.rename(moved)
        self.assertEqual(writer.store_identity(moved), self.identity)
        other = self.root / 'other-store'
        other.mkdir()
        self.assertNotEqual(writer.store_key(writer.store_identity(other)), writer.store_key(self.identity))
        if os.name == 'nt':
            self.assertEqual(self.identity['scheme'], 'windows-file-id-v1')
            self.assertEqual(len(self.identity['fileId']), 32)

    def test_shared_jobs_and_exclusive_barrier_are_nonblocking(self):
        with writer.dispatch_lease(self.root, self.state) as first:
            with writer.dispatch_lease(self.root, self.state):
                with self.assertRaisesRegex(writer.WriterBlocked, 'updater-busy'):
                    with writer.dispatch_barrier(self.root, self.state):
                        self.fail('exclusive barrier admitted while shared jobs run')
            with writer.dispatch_lease(self.root, self.state, existing=first) as nested:
                self.assertIs(nested, first)
        with self.assertRaisesRegex(writer.WriterBlocked, 'identity-changed'):
            writer.require_dispatch(first, self.root, self.state)
        with writer.dispatch_barrier(self.root, self.state):
            with self.assertRaisesRegex(writer.WriterBlocked, 'updater-busy'):
                with writer.dispatch_lease(self.root, self.state):
                    self.fail('job admitted during exclusive barrier')

    def test_probe_observes_both_locks_independently_without_git(self):
        with writer.dispatch_barrier(self.root, self.state) as barrier:
            with writer.family_writer_lock(self.state, self.identity, dispatch=barrier):
                result = writer.probe_locks(self.root, self.state, self.identity)
                self.assertEqual((result['dispatch'], result['store']), ('busy', 'busy'))
                self.assertEqual(result['storeId'], writer.store_key(self.identity))
        result = writer.probe_locks(self.root, self.state, self.identity)
        self.assertEqual((result['dispatch'], result['store']), ('available', 'available'))

    def test_independent_probe_process_observes_held_native_locks(self):
        with writer.dispatch_barrier(self.root, self.state) as barrier:
            with writer.family_writer_lock(self.state, self.identity, dispatch=barrier):
                result = subprocess.run([sys.executable, '-B', str(WORKER / 'workspace_writer.py'),
                    '--root', str(self.root), '--state', str(self.state), '--operation', 'probe',
                    '--store-identity', json.dumps(self.identity)], capture_output=True, text=True,
                    encoding='utf-8', timeout=30)
        self.assertEqual(result.returncode, 0, result.stderr)
        response = json.loads(result.stdout)
        self.assertEqual((response['dispatch'], response['store']), ('busy', 'busy'))
        self.assertEqual(response['storeIdentity'], self.identity)

    def test_store_lease_requires_active_dispatch_and_rejects_reacquisition(self):
        with writer.dispatch_lease(self.root, self.state) as dispatch:
            with writer.family_writer_lock(self.state, self.identity, dispatch=dispatch) as lease:
                writer.require_lease(lease, self.state, self.identity)
                with self.assertRaisesRegex(writer.WriterBlocked, 'updater-busy'):
                    with writer.family_writer_lock(self.state, self.identity, dispatch=dispatch):
                        self.fail('same store reacquired')
        with self.assertRaisesRegex(writer.WriterBlocked, 'identity-changed'):
            writer.require_lease(lease, self.state, self.identity)

    def test_maintenance_and_unknown_schema_deny_new_job_admission(self):
        document = self.document()
        document['maintenance']['fixture/project'] = {'owner': 'codex:fixture-owner'}
        self.save(document)
        with self.assertRaisesRegex(writer.WriterBlocked, 'workspace-maintenance'):
            with writer.dispatch_lease(self.root, self.state):
                self.fail('maintenance bypassed')
        document['schemaVersion'] = 999
        self.save(document)
        with self.assertRaisesRegex(writer.WriterBlocked, 'workspace-layout-unavailable'):
            with writer.dispatch_lease(self.root, self.state):
                self.fail('unsupported state bypassed')

    def test_qualified_bridge_import_never_uses_generic_layout_module(self):
        spec = importlib.util.spec_from_file_location('private_qualified_workspace_writer', WORKER / 'workspace_writer.py')
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        def metadata(path, *arguments, **_kwargs):
            if arguments[0] == 'rev-parse':
                return '\n'.join(map(str, (self.store.parent, self.store, self.store)))
            return 'https://github.com/fixture/project.git'
        with patch.dict(sys.modules, {'workspace_layout': object(), 'repositories': object()}):
            with module.dispatch_lease(self.root, self.state):
                self.assertEqual(module.store_identity(self.store), self.identity)
            with module.mutation_lease(self.root, self.state, self.store.parent, git=metadata) as (lease, context):
                module.check_mutation(self.root, self.state, context, lease)

    def test_v2_patch_is_idempotent_preserves_foreign_fields_and_can_reverse(self):
        before = self.document()
        before['retainedExtension'] = {'opaque': ['preserve']}
        aliases = {'project/main': 'project-main', 'project/worktrees/task': 'project-task'}
        patch_value = layout.prepare_family_layout_patch(self.root, before, self.family(), aliases,
                                                        store_identity=self.identity, owner='codex:fixture-owner')
        after = layout.apply_family_layout_patch(self.root, before, patch_value, owner='codex:fixture-owner')
        self.assertEqual(after['schemaVersion'], 2)
        self.assertEqual(after['retainedExtension'], before['retainedExtension'])
        self.save(after)
        import workspace_migration
        self.assertEqual(workspace_migration._load_state(self.root, self.state), after)
        with self.assertRaisesRegex(workspace_migration.MigrationError, 'alias-conflict'):
            workspace_migration._require_alias_available(after, 'project/main', 'project')
        workspace_migration._require_alias_available(after, 'independent/main', 'independent')
        self.assertEqual(layout.apply_family_layout_patch(self.root, after, patch_value, owner='codex:fixture-owner'), after)
        restored = layout.apply_family_layout_patch(self.root, after, patch_value, owner='codex:fixture-owner', reverse=True)
        self.assertEqual(restored, before)
        self.assertEqual(layout.apply_family_layout_patch(self.root, restored, patch_value, owner='codex:fixture-owner', reverse=True), before)
        foreign = deepcopy(before)
        foreign['retainedExtension']['opaque'].append('new foreign state')
        with self.assertRaises(layout.LayoutError):
            layout.apply_family_layout_patch(self.root, foreign, patch_value, owner='codex:fixture-owner')

    def test_protected_role_cannot_be_smuggled_into_ordinary_aliases(self):
        self.assertFalse(layout.valid_relative('project/archive/permanent-anchor'))
        with self.assertRaises(layout.LayoutError):
            layout.prepare_family_layout_patch(self.root, self.document(), self.family(),
                {'project/archive/permanent-anchor': 'project'}, store_identity=self.identity, owner='codex:fixture-owner')

    def test_public_publisher_requires_binding_and_defers_before_git_during_maintenance(self):
        import local_activity
        import repositories
        with patch.object(repositories, 'git', side_effect=AssertionError('No Git before admission')):
            with self.assertRaisesRegex(local_activity.inventory.InventoryError, 'state unavailable'):
                local_activity.publish(self.store.parent, {}, 'main', 'Fixture')
            document = self.document()
            document['maintenance']['fixture/project'] = {'owner': 'codex:fixture-owner'}
            self.save(document)
            with self.assertRaisesRegex(local_activity.inventory.InventoryError, 'workspace-maintenance'):
                local_activity.publish(self.store.parent, {}, 'main', 'Fixture', root=self.root, state=self.state)

    def test_backfill_publication_requires_state_before_reading_sources(self):
        import local_session_backfill as backfill
        arguments = ['backfill', '--root', str(self.root), '--store', str(self.store.parent),
                     '--out', str(self.base / 'preview'), '--publish']
        with patch.object(sys, 'argv', arguments), patch.object(sys, 'stderr', io.StringIO()), \
             patch.object(backfill.inventory, 'text', side_effect=AssertionError('No Git before admission')), \
             patch.object(backfill, 'collect', side_effect=AssertionError('No provider reads before admission')):
            with self.assertRaises(SystemExit) as stopped:
                backfill.main()
        self.assertEqual(stopped.exception.code, 2)

    def test_backfill_holds_shared_dispatch_and_store_for_the_entire_job(self):
        import local_session_backfill as backfill
        import repositories
        arguments = ['backfill', '--root', str(self.root), '--store', str(self.store.parent),
                     '--state', str(self.state), '--out', str(self.base / 'preview'), '--publish']
        def metadata(path, *arguments, **_kwargs):
            return ('\n'.join(map(str, (path, self.store, self.store)))
                    if arguments[0] == 'rev-parse' else 'https://github.com/fixture/project.git')
        def job(_args, *, lease):
            writer.require_lease(lease, self.state, self.identity)
            with self.assertRaisesRegex(writer.WriterBlocked, 'updater-busy'):
                with writer.dispatch_barrier(self.root, self.state):
                    self.fail('migration admitted during the publishing job')
            with self.assertRaisesRegex(writer.WriterBlocked, 'updater-busy'):
                with writer.family_writer_lock(self.state, self.identity, dispatch=lease.dispatch):
                    self.fail('store writer admitted during the publishing job')
            with patch.object(backfill.local_activity, '_publish', return_value='published'):
                self.assertEqual(backfill.local_activity.publish(self.store.parent, {}, 'main', 'Fixture',
                    root=self.root, state=self.state, dispatch=lease.dispatch, lease=lease), 'published')
        with patch.object(sys, 'argv', arguments), patch.object(repositories, 'git', side_effect=metadata), \
             patch.object(backfill, '_run', side_effect=job) as execute:
            backfill.main()
        execute.assert_called_once()

    def test_root_identity_and_lease_namespace_are_pinned(self):
        aliases = {'project/main': 'project-main', 'project/worktrees/task': 'project-task'}
        patch_value = layout.prepare_family_layout_patch(self.root, self.document(), self.family(), aliases,
                                                        store_identity=self.identity, owner='codex:fixture-owner')
        document = layout.apply_family_layout_patch(self.root, self.document(), patch_value, owner='codex:fixture-owner')
        other = self.base / 'other-root'
        other.mkdir()
        with self.assertRaises(layout.LayoutError):
            writer.validate_layout_document(other, document)
        with writer.dispatch_lease(self.root, self.state) as dispatch:
            with writer.family_writer_lock(self.state, self.identity, dispatch=dispatch) as lease:
                with self.assertRaises(writer.WriterBlocked):
                    writer.require_lease(lease, self.base / 'different-state', self.identity)

    def test_published_family_allows_main_but_never_mutates_protected_anchor(self):
        aliases = {'project/main': 'project-main', 'project/worktrees/task': 'project-task'}
        patch_value = layout.prepare_family_layout_patch(self.root, self.document(), self.family(), aliases,
                                                        store_identity=self.identity, owner='codex:fixture-owner')
        document = layout.apply_family_layout_patch(self.root, self.document(), patch_value, owner='codex:fixture-owner')
        staged = self.base / 'staged-anchor'
        self.store.parent.rename(staged)
        anchor = self.root / 'project/archive/permanent-anchor'
        anchor.parent.mkdir(parents=True)
        staged.rename(anchor)
        common = anchor / '.git'
        main = self.root / 'project/main'
        main.mkdir()
        admin = common / 'worktrees/project-main'
        admin.mkdir(parents=True)
        self.save(document)
        def metadata(path, *arguments, **_kwargs):
            return ('\n'.join(map(str, (path, common, admin if path == main else common)))
                    if arguments[0] == 'rev-parse' else 'https://github.com/fixture/project.git')
        with writer.mutation_lease(self.root, self.state, main, git=metadata):
            pass
        swapped_admin = common / 'worktrees/project-task'
        swapped_admin.mkdir()
        def swapped_metadata(path, *arguments, **_kwargs):
            return ('\n'.join(map(str, (path, common, swapped_admin)))
                    if arguments[0] == 'rev-parse' else 'https://github.com/fixture/project.git')
        with self.assertRaisesRegex(writer.WriterBlocked, 'identity-changed'):
            with writer.mutation_lease(self.root, self.state, main, git=swapped_metadata):
                self.fail('different worktree admin inherited the registered main identity')
        with self.assertRaisesRegex(writer.WriterBlocked, 'workspace-maintenance'):
            with writer.mutation_lease(self.root, self.state, anchor, git=metadata):
                self.fail('protected anchor admitted for mutation')

    def fetch_fixture(self, publish_hold=False):
        import repositories
        sha = 'a' * 40
        key = repositories.key('fixture/project')
        entry = {'path': self.store.parent, 'key': key, 'repo': 'fixture/project', 'common': str(self.store)}
        rows = [{'name': 'project', 'branch': 'main', 'head': sha, 'upstream': 'origin/main'}]
        calls = []
        def git(path, *arguments, **_kwargs):
            calls.append(arguments)
            if arguments[0] == 'config':
                return 'false' if arguments[-1] == 'core.sparseCheckout' else 'https://github.com/fixture/project.git'
            if arguments[0] == 'rev-parse':
                if '--show-toplevel' in arguments:
                    values = [str(self.store.parent), str(self.store), str(self.store)]
                    return '\n'.join(values + (['main'] if '--abbrev-ref' in arguments else []))
                return 'main' if '--abbrev-ref' in arguments else sha
            if arguments[0] == 'ls-remote':
                if publish_hold:
                    document = self.document()
                    document['maintenance']['fixture/project'] = {'owner': 'codex:foreign-owner'}
                    self.save(document)
                return 'ref: refs/heads/main\tHEAD\n' + sha + '\tHEAD\n' + sha + '\trefs/heads/main\n'
            return ''
        with patch.object(repositories, 'discover', return_value=[entry]), \
             patch.object(repositories, 'git', side_effect=git), \
             patch.object(repositories, 'status_rows', return_value=rows), \
             patch.object(repositories, 'pull_requests', return_value=[]):
            result = repositories.fetch_repository(self.root, self.state, key, update_main=True)
        return result, repositories.read_source(self.state, key), calls

    def test_fetch_and_default_update_share_the_existing_store_lease(self):
        result, source, calls = self.fetch_fixture()
        self.assertTrue(result)
        self.assertEqual(source['mainSync']['state'], 'current')
        self.assertEqual(sum(call[0] == 'fetch' for call in calls), 1)

    def test_local_and_bare_unregistered_stores_do_not_require_remote_labels(self):
        def local(path, *arguments, **_kwargs):
            return '\n'.join(map(str, (path, self.store, self.store))) if arguments[0] == 'rev-parse' else None
        with writer.mutation_lease(self.root, self.state, self.store.parent, git=local) as (_lease, context):
            self.assertIsNone(context['repository'])
        bare = self.base / 'existing-cache.git'
        bare.mkdir()
        def bare_metadata(path, *arguments, **_kwargs):
            if arguments[0] == 'config' or '--show-toplevel' in arguments:
                return None
            return '\n'.join(('true', str(bare), str(bare)))
        with writer.mutation_lease(self.root, self.state, bare, git=bare_metadata) as (_lease, context):
            self.assertEqual(context['common'], bare)
            self.assertIsNone(context['repository'])

    def test_physical_main_owner_preserves_original_alias_without_archive(self):
        family_value = self.family()
        family_value['members'] = [
            {'path': 'project/main', 'role': 'logical-default-main', 'originalPath': 'project', 'administrativeId': None},
            family_value['members'][2]]
        family_value['commonPath'] = 'project/main/.git'
        aliases = {'project/main': 'project', 'project/worktrees/task': 'project-task'}
        patch_value = layout.prepare_family_layout_patch(self.root, self.document(), family_value, aliases,
                                                        store_identity=self.identity, owner='codex:fixture-owner')
        document = layout.apply_family_layout_patch(self.root, self.document(), patch_value, owner='codex:fixture-owner')
        self.assertEqual(document['families'][writer.store_key(self.identity)]['commonPath'], 'project/main/.git')
        self.assertEqual(document['aliases']['project/main'], 'project')
        self.assertFalse(any(member['role'] == 'protected-original-anchor' for member in family_value['members']))

    def test_ordinary_activity_callback_cannot_bypass_runtime_adoption(self):
        import workspace_migration as migration
        import workspace_migration_runtime as runtime
        identity = {'repository': 'fixture/project', 'branch': 'main', 'head': 'a' * 40,
                    'refsDigest': 'b' * 64, 'statusDigest': 'c' * 64, 'defaultRemoteHead': None}
        idle = lambda *_args, **_kwargs: {'allow': True, 'reason': None}
        with patch.object(migration, '_git_state', return_value=identity), \
             patch.object(runtime, 'probe', return_value={'allow': True, 'reason': None, 'evidence': {'fixture': True}}) as observe:
            plan = migration.create_plan(self.root, self.state, 'project', activity_probe=idle)
        self.assertTrue(plan['ready'], plan)
        request = observe.call_args.args[2]
        self.assertEqual(request['oldRoots'], [str(self.store.parent)])
        self.assertEqual(request['newRoots'], [str(self.store.parent / 'main')])
        self.assertEqual(request['currentRoots'], [str(self.store.parent)])
        with patch.object(runtime, 'probe', return_value={'allow': False, 'reason': 'runtime-evidence-unavailable', 'evidence': {}}):
            with self.assertRaisesRegex(migration.MigrationError, 'runtime-evidence-unavailable'):
                migration.apply_plan(plan, 'codex:fixture-owner', activity_probe=idle)
        self.assertTrue(self.store.is_dir())
        self.assertFalse((self.store.parent / 'main').exists())

    def test_ordinary_recovery_runtime_mapping_keeps_canonical_targets(self):
        import workspace_migration as migration
        import workspace_migration_runtime as runtime
        source = self.store.parent
        destination = source / 'main'
        staged = self.root / '.workspace-migration-fixture-source'
        source.rename(staged)
        prior = {'allow': True, 'evidence': {'bindings': {'oldRootAliases': ['short-name-evidence']}}}
        with patch.object(runtime, 'probe', return_value={'allow': True, 'reason': None, 'evidence': {}}) as observe:
            with migration._writer_barrier(self.root, self.state, self.identity, phase='recover',
                    candidates=(source, staged, destination), old_roots=(source,), new_roots=(destination,),
                    prior_evidence=prior):
                request = observe.call_args.args[2]
                self.assertEqual(request['oldRoots'], [str(source)])
                self.assertEqual(request['newRoots'], [str(destination)])
                self.assertEqual(request['currentRoots'], [str(staged)])
                self.assertEqual(request['priorEvidence'], prior)
                writer.require_lease(request['storeLease'], self.state, self.identity)
                writer.require_dispatch(request['dispatchGuard'], self.root, self.state, exclusive=True)

    def test_old_ordinary_artifacts_require_explicit_protocol_refresh(self):
        import workspace_migration as migration
        with self.assertRaisesRegex(migration.MigrationError, 'writer-protocol-unavailable'):
            migration._validate_plan({'schemaVersion': 1})

    def test_new_hold_is_rechecked_before_fetch_mutation(self):
        result, source, calls = self.fetch_fixture(publish_hold=True)
        self.assertFalse(result)
        self.assertEqual(source['mainSync']['reason'], 'workspace-maintenance')
        self.assertFalse(any(call[0] == 'fetch' for call in calls))

    def test_family_demotion_patch_preserves_aliases_and_round_trips(self):
        before = self.document()
        aliases = {'project/main': 'project-main', 'project/worktrees/task': 'project-task'}
        create_patch = layout.prepare_family_layout_patch(self.root, before, self.family(), aliases,
                                                         store_identity=self.identity, owner='codex:fixture-owner')
        promoted = layout.apply_family_layout_patch(self.root, before, create_patch, owner='codex:fixture-owner')
        demote_patch = layout.prepare_family_layout_patch(self.root, promoted, None, aliases,
                                                         store_identity=self.identity, owner='gemini:fixture-owner')
        demoted = layout.apply_family_layout_patch(self.root, promoted, demote_patch, owner='gemini:fixture-owner')
        self.assertNotIn(writer.store_key(self.identity), demoted['families'])
        self.assertEqual(demoted['aliases'], aliases)
        layout.validate_layout_document(self.root, demoted)
        self.assertEqual(layout.apply_family_layout_patch(self.root, demoted, demote_patch,
                                                          owner='gemini:fixture-owner', reverse=True), promoted)
        with self.assertRaises(layout.LayoutError):
            layout.prepare_family_layout_patch(self.root, before, None, aliases,
                                               store_identity=self.identity, owner='gemini:fixture-owner')


if __name__ == '__main__':
    unittest.main()
