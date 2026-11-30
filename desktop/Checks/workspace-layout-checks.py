"""Portable discovery, identity and maintenance checks using isolated folders."""
import json
import os
from pathlib import Path
import sys
import subprocess
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1] / 'worker'))
import workspace_layout as layout
import repositories as repos
import repository_sync as sync
import local_files
import lenovo_inventory


class WorkspaceLayoutChecks(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='workspace-layout-')
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / 'gh'
        self.state = Path(self.temp.name) / 'state'
        self.root.mkdir()
        self.state.mkdir()

    def checkout(self, relative):
        path = self.root / relative
        (path / '.git').mkdir(parents=True)
        return path

    def manifest(self, **changes):
        value = dict(schemaVersion=1, recordedRoot=str(self.root.resolve()), aliases={}, maintenance={})
        value.update(changes)
        (self.state / 'workspace-layout.json').write_text(json.dumps(value), encoding='utf-8')

    def relative(self, paths):
        return [layout.checkout_relative(self.root, path) for path in paths]

    def link(self, path, target):
        try:
            path.symlink_to(target, target_is_directory=True)
        except OSError:
            if os.name != 'nt' or subprocess.run(['cmd', '/c', 'mklink', '/J', str(path), str(target)], capture_output=True).returncode:
                self.skipTest('Creating a symlink or junction is unavailable')

    def test_bounded_discovery_preserves_legacy_and_separates_duplicate_main_names(self):
        for name in ('legacy', 'alpha/main', 'beta/main', 'alpha/worktrees/feature',
                     '_archive/old', '.workspace-migration-stage/main', 'legacy/nested/main', 'other/random/deep'):
            self.checkout(name)
        expected = ['alpha/main', 'alpha/worktrees/feature', 'beta/main', 'legacy']
        self.assertEqual(self.relative(layout.discover_checkouts(self.root)), expected)
        self.assertEqual(self.relative(layout.discover_checkouts(self.root, ['beta/main'])), ['beta/main'])
        self.assertEqual(layout.discover_checkouts(self.root, ['legacy/nested/main']), [])

    def test_resolver_prefers_container_then_main_suffix_then_legacy(self):
        legacy = self.checkout('project')
        # A legacy checkout is a leaf, even if its files contain a main checkout.
        self.checkout('project/main')
        self.assertEqual(layout.resolve_repository(self.root, 'project'), legacy)
        suffix = self.checkout('project-main')
        self.assertEqual(layout.resolve_repository(self.root, 'project'), suffix)
        (legacy / '.git').rmdir()
        self.assertEqual(layout.resolve_repository(self.root, 'project'), legacy / 'main')
        self.assertIsNone(layout.resolve_repository(self.root, '../project'))

    def test_invalid_checkout_arguments_are_rejected_as_a_whole(self):
        self.checkout('project/main')
        for value in ('../other', '/project', 'C:/project', 'project\\main', 'project/../main',
                      'project/random', 'project/worktrees/task/deeper', 'project//main',
                      'project/main\n', '_archive/old', '.workspace-migration-stage'):
            with self.subTest(value=value):
                self.assertFalse(layout.valid_relative(value))
                self.assertEqual(layout.discover_checkouts(self.root, ['project/main', value]), [])

    def test_linked_container_cannot_escape_root(self):
        outside = Path(self.temp.name) / 'outside'
        (outside / 'main' / '.git').mkdir(parents=True)
        link = self.root / 'escape'
        self.link(link, outside)
        self.assertEqual(layout.discover_checkouts(self.root), [])
        self.assertEqual(layout.discover_checkouts(self.root, ['escape/main']), [])

    def test_discovery_does_not_walk_symlinked_git_marker(self):
        path = self.root / 'legacy'
        path.mkdir()
        outside = Path(self.temp.name) / 'outside'
        outside.mkdir()
        self.link(path / '.git', outside)
        self.checkout('legacy/main')
        self.assertEqual(layout.discover_checkouts(self.root), [])

    def test_alias_preserves_old_checkout_identity_and_relative_rows(self):
        old = self.root / 'project-main'
        path = self.checkout('project/main')
        self.manifest(aliases={'project/main': 'project-main'})
        expected = repos.key(str(old.resolve()).lower())
        self.assertEqual(layout.checkout_identity(self.root, path, self.state), expected)
        with patch.object(repos, 'git', return_value=None):
            row = repos.local_status({'path': path, '_root': self.root, '_state': self.state})
        self.assertEqual((row['key'], row['name'], row['path'], row['displayName']),
                         (expected, 'project/main', 'project/main', 'main'))
        with patch.object(local_files, 'collect', return_value={'state': 'ready'}) as collect:
            result = local_files.inventories([{'path': path, '_root': self.root, '_state': self.state}], None, repos.key)
        self.assertEqual(collect.call_args.args[1], expected)
        self.assertEqual(result['checkouts'][0]['path'], 'project/main')

    def test_bad_manifest_fails_closed_and_does_not_apply_alias(self):
        path = self.checkout('project/main')
        for changes in ({'recordedRoot': str(self.root.parent)}, {'schemaVersion': True},
                        {'aliases': {'project/main': '../escape'}}, {'maintenance': {'invalid': {}}}):
            self.manifest(**changes)
            self.assertEqual(layout.maintenance_reason(self.root, self.state, 'fixture/project'), 'workspace-layout-unavailable')
            self.assertEqual(layout.checkout_identity(self.root, path, self.state), repos.key(str(path.resolve()).lower()))
        (self.state / 'workspace-layout.json').write_text('{', encoding='utf-8')
        self.assertFalse(layout.load_layout(self.root, self.state)['valid'])

    def test_manifest_maintenance_blocks_by_repository_and_hash(self):
        for phase in ('staged', 'moving', 'verified'):
            self.manifest(maintenance={'Fixture/Project': {'owner': 'fixture', 'phase': phase}})
            self.assertEqual(layout.maintenance_reason(self.root, self.state, 'fixture/project'), 'workspace-maintenance')
            self.assertEqual(layout.maintenance_reason(self.root, self.state, repos.key('fixture/project')), 'workspace-maintenance')
            self.assertIsNone(layout.maintenance_reason(self.root, self.state, 'fixture/other'))

    def test_fetch_maintenance_does_not_discover_or_contact_git(self):
        self.manifest(maintenance={'fixture/project': {'owner': 'fixture', 'phase': 'moving'}})
        with patch.object(repos, 'discover', side_effect=AssertionError('Must not inspect moving checkout')), patch.object(repos, 'git', side_effect=AssertionError('Must not fetch')):
            self.assertFalse(repos.fetch_repository(self.root, self.state, repos.key('fixture/project'), ['project/main'], update_main=True))
        source = repos.read_source(self.state, repos.key('fixture/project'))
        self.assertEqual(source['mainSync']['reason'], 'workspace-maintenance')

    def test_sync_maintenance_blocks_before_git_reads(self):
        path = self.checkout('project/main')
        self.manifest(maintenance={'fixture/project': {'owner': 'fixture', 'phase': 'moving'}})
        result = sync.sync_default([{'path': path, 'repo': 'fixture/project'}], {}, self.state,
                                   lambda *args, **kwargs: self.fail('Must not read moving checkout'), root=self.root)
        self.assertEqual((result['state'], result['reason']), ('blocked', 'workspace-maintenance'))

    def test_inventory_publication_stops_while_any_family_moves(self):
        self.manifest(maintenance={'fixture/project': {'owner': 'fixture', 'phase': 'moving'}})
        with patch.object(lenovo_inventory, 'git', side_effect=AssertionError('Must not publish')):
            result = lenovo_inventory.publish(self.root, build=lambda _: self.fail('Must not census moving folders'), state=self.state)
        self.assertEqual(result['reason'], 'workspace-maintenance')

    def test_retained_transaction_lock_file_does_not_mean_maintenance(self):
        (self.state / 'workspace-layout.transaction.lock').write_bytes(b'0')
        self.assertIsNone(layout.maintenance_reason(self.root, self.state, 'fixture/project'))


if __name__ == '__main__':
    unittest.main()
