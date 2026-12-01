"""Readiness metadata and real Git repair, confined to disposable fixtures."""
from contextlib import redirect_stdout
import ctypes
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1] / 'worker'))
import workspace_family as family
import workspace_migration as migration
from repository_process import GIT_EXECUTABLE


SHA = 'a' * 40


def idle(*_args, **_kwargs):
    return {'allow': True, 'reason': None}


def digest_files(path, *, skip_git=False):
    """Fixture-only content assertions, never called against user checkouts."""
    result = {}
    for current, directories, files in os.walk(path):
        if skip_git:
            directories[:] = [name for name in directories if name != '.git']
            files = [name for name in files if name != '.git']
        for name in files:
            target = Path(current) / name
            result[target.relative_to(path).as_posix()] = hashlib.sha256(target.read_bytes()).hexdigest()
    return result


def link(path, target):
    try:
        path.symlink_to(target, target_is_directory=True)
    except OSError:
        if os.name != 'nt' or subprocess.run(['cmd', '/c', 'mklink', '/J', str(path), str(target)],
                                            capture_output=True).returncode:
            raise unittest.SkipTest('Creating a disposable symlink or junction is unavailable')


class MetadataChecks(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='family-metadata-')
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name).resolve()
        self.root = self.base / 'gh'
        self.anchor = self.root / 'project'
        self.common = self.anchor / '.git'
        self.common.mkdir(parents=True)
        self.state = self.base / 'state-not-created'
        (self.common / 'HEAD').write_text('ref: refs/heads/original\n')
        (self.common / 'config').write_text('[core]\n bare = false\n')
        (self.common / 'index').write_bytes(b'original-index')
        self.registrations = [{'path': self.anchor, 'branch': 'refs/heads/original', 'head': SHA}]
        self.add_member('project-main', self.root / 'project-main', 'refs/heads/main')
        self.add_member('project-task', self.root / 'project-task', 'refs/heads/task')

    def add_member(self, admin_id, path, branch=None):
        path.mkdir(parents=True)
        admin = self.common / 'worktrees' / admin_id
        admin.mkdir(parents=True)
        (admin / 'HEAD').write_text(('ref: ' + branch if branch else SHA) + '\n')
        (admin / 'index').write_bytes(('index-' + admin_id).encode())
        (admin / 'gitdir').write_text(str(path / '.git') + '\n')
        (admin / 'commondir').write_text('../..\n')
        (path / '.git').write_text('gitdir: ' + str(admin) + '\n')
        self.registrations.append({'path': path, 'branch': branch, 'head': SHA, 'admin': admin_id})
        return path

    def fake_git(self, path, *args, **_kwargs):
        if args == ('config', '--get', 'remote.origin.url'):
            return 'https://github.com/fixture/project.git\n'
        if args[0] == 'rev-parse':
            return '\n'.join(map(str, (self.anchor, self.common, self.common))) + '\n'
        if args == ('--version',):
            return 'git version fixture\n'
        if args[0] == 'for-each-ref':
            return 'refs/heads/main\0' + SHA + '\0\n'
        if args[0] == 'worktree':
            records = []
            for row in self.registrations:
                values = ['worktree ' + str(row['path']), 'HEAD ' + row['head']]
                values += ['branch ' + row['branch']] if row['branch'] else ['detached']
                records.append('\0'.join(values))
            return '\0\0'.join(records) + '\0\0'
        raise AssertionError(args)

    def inspect(self, **kwargs):
        return family.inspect_family(self.root, self.state, 'project',
                                     activity_probe=kwargs.pop('activity_probe', idle), git=self.fake_git, **kwargs)

    def reasons(self, result):
        return {row['code'] for row in result['blockers']}

    def move_member(self, index, destination):
        row = self.registrations[index]
        destination.parent.mkdir(parents=True, exist_ok=True)
        row['path'].rename(destination)
        row['path'] = destination
        (self.common / 'worktrees' / row['admin'] / 'gitdir').write_text(str(destination / '.git') + '\n')

    def test_fact_manifest_is_complete_but_never_authorizes_apply_or_writes_state(self):
        before = digest_files(self.root)
        result = self.inspect()
        self.assertTrue(result['inspectionComplete'], result['blockers'])
        self.assertFalse(result['applySupported'])
        self.assertFalse(result['cutoverReady'])
        self.assertFalse(self.state.exists())
        self.assertEqual(digest_files(self.root), before)
        self.assertEqual(len(result['evidence']['members']), 3)
        self.assertEqual(result['proposal']['protectedAnchor'], 'project/archive/permanent-anchor')
        self.assertEqual(result['evidence']['coverage']['effectiveGitConfiguration'], 'unverified')
        self.assertIn('cross-os-activity-unverified', self.reasons(result))
        self.assertIn('configuration-layout-compatibility-unverified', self.reasons(result))
        self.assertEqual(result['evidence']['administrativeIds'], ['project-main', 'project-task'])
        self.assertNotIn('destination', json.dumps(result['evidence']))

    def test_evidence_digest_is_independent_of_proposal_policy(self):
        first = self.inspect()
        original = family._proposal
        with patch.object(family, '_proposal', side_effect=lambda source, member: (original(source, member)[0] + '-alternate', 'alternate')):
            second = self.inspect()
        self.assertTrue(second['inspectionComplete'], second['blockers'])
        self.assertEqual(first['evidenceDigest'], second['evidenceDigest'])
        self.assertNotEqual(first['proposalDigest'], second['proposalDigest'])

    def test_active_ancestor_scope_stays_blocked(self):
        result = self.inspect(activity_probe=lambda *_a, **_kw: {'allow': False, 'reason': 'active-session'})
        self.assertIn('active-session', self.reasons(result))
        self.assertTrue(all(not row['allow'] for row in result['evidence']['activity']))
        self.assertFalse(result['cutoverReady'])

    def test_missing_registered_checkout_is_not_silently_omitted(self):
        self.registrations[2]['path'].rename(self.base / 'retained-missing-fixture')
        result = self.inspect()
        self.assertFalse(result['inspectionComplete'])
        self.assertIn('directory-unavailable', self.reasons(result))
        self.assertIn({'code': 'directory-unavailable', 'scope': str(self.registrations[2]['path']), 'kind': 'evidence'}, result['blockers'])

    def test_external_and_archived_members_are_recorded_and_held(self):
        self.move_member(1, self.base / 'external-main')
        self.move_member(2, self.root / '_archive' / 'retained-task')
        result = self.inspect()
        self.assertTrue(result['inspectionComplete'], result['blockers'])
        holds = [row for row in result['blockers'] if row['code'] == 'external-or-archived-member-requires-review']
        self.assertEqual(len(holds), 2)
        self.assertEqual(result['evidence']['coverage']['registeredExternalMembers'], 'complete-at-observation')
        self.assertEqual(result['evidence']['coverage']['outsideUnregisteredConsumers'], 'unverified')

    def test_unknown_admin_consumer_is_refused_even_if_target_missing(self):
        extra = self.root / 'consumer'
        extra.mkdir()
        (extra / '.git').write_text('gitdir: ' + str(self.common / 'worktrees' / 'unknown') + '\n')
        result = self.inspect()
        self.assertIn('unregistered-metadata-consumer', self.reasons(result))
        self.assertIn({'code': 'directory-unavailable', 'scope': str(extra), 'kind': 'evidence'}, result['blockers'])
        self.assertFalse(result['cutoverReady'])

    def test_wrong_reciprocal_common_store_is_refused(self):
        wrong = self.base / 'wrong-store'
        wrong.mkdir()
        (self.common / 'worktrees' / 'project-main' / 'commondir').write_text(str(wrong) + '\n')
        result = self.inspect()
        self.assertIn('reciprocal-pointer-mismatch', self.reasons(result))

    def test_malformed_gitdir_cannot_read_a_non_metadata_file(self):
        notes = self.registrations[1]['path'] / 'notes.txt'
        notes.write_text('private working file, not Git administration')
        (self.common / 'worktrees' / 'project-main' / 'gitdir').write_text(str(notes) + '\n')
        original = Path.open
        def guarded(path, *args, **kwargs):
            if path == notes:
                raise AssertionError('The collector must not open working files')
            return original(path, *args, **kwargs)
        with patch.object(Path, 'open', guarded):
            result = self.inspect()
        self.assertIn('registration-membership-mismatch', self.reasons(result))

    def test_nested_consumer_coverage_is_explicitly_unknown(self):
        nested = self.registrations[2]['path'] / 'nested-consumer'
        nested.mkdir()
        (nested / '.git').write_text('gitdir: ' + str(self.common / 'worktrees' / 'unknown') + '\n')
        result = self.inspect()
        self.assertTrue(result['inspectionComplete'], result['blockers'])
        self.assertEqual(result['evidence']['coverage']['nestedWorkingTreeConsumers'], 'unverified')
        self.assertIn('nested-consumer-coverage-unverified', self.reasons(result))
        self.assertFalse(result['cutoverReady'])

    def test_reparse_consumer_cannot_be_classified_as_complete(self):
        link(self.root / 'redirected', self.registrations[1]['path'])
        result = self.inspect()
        self.assertFalse(result['inspectionComplete'])
        self.assertIn('consumer-evidence-unavailable', self.reasons(result))

    def test_destination_names_must_be_case_insensitively_unique(self):
        self.add_member('task', self.root / 'project-other', 'refs/heads/other')
        result = self.inspect()
        self.assertIn('destination-collision', self.reasons(result))

    def test_default_at_original_anchor_is_not_given_a_linked_main_plan(self):
        self.registrations[0]['branch'] = 'refs/heads/main'
        (self.common / 'HEAD').write_text('ref: refs/heads/main\n')
        self.registrations[1]['branch'] = 'refs/heads/other'
        (self.common / 'worktrees' / 'project-main' / 'HEAD').write_text('ref: refs/heads/other\n')
        result = self.inspect()
        self.assertTrue(result['inspectionComplete'], result['blockers'])
        self.assertIn('default-at-original-anchor-layout-unsupported', self.reasons(result))
        self.assertFalse(result['cutoverReady'])

    def test_nested_registered_member_is_explicitly_blocked(self):
        self.move_member(2, self.anchor / 'nested-task')
        result = self.inspect()
        self.assertIn('overlapping-family-members', self.reasons(result))

    def test_repeated_metadata_capture_never_overwrites_its_baseline(self):
        evidence = family._Evidence()
        path = self.common / 'index'
        evidence.file(path)
        path.write_bytes(b'changed-index')
        with self.assertRaisesRegex(migration.MigrationError, 'metadata-changed'):
            evidence.file(path)
        absent = self.common / 'missing-config'
        other = family._Evidence()
        other.file(absent, optional=True)
        absent.write_text('created after baseline')
        with self.assertRaisesRegex(migration.MigrationError, 'metadata-changed'):
            other.file(absent, optional=True)

    def test_new_operation_during_inspection_is_detected(self):
        def activity(*_args, **_kwargs):
            (self.common / 'index.lock').write_text('fixture lock')
            return idle()
        result = self.inspect(activity_probe=activity)
        self.assertFalse(result['inspectionComplete'])
        self.assertIn('metadata-changed', self.reasons(result))

    def test_added_registration_during_inspection_is_detected(self):
        def activity(*_args, **_kwargs):
            (self.common / 'worktrees' / 'new-admin').mkdir(exist_ok=True)
            return idle()
        result = self.inspect(activity_probe=activity)
        self.assertIn('metadata-changed', self.reasons(result))

    def test_new_estate_consumer_during_inspection_is_detected(self):
        def activity(*_args, **_kwargs):
            extra = self.root / 'new-consumer'
            extra.mkdir(exist_ok=True)
            (extra / '.git').write_text('gitdir: ' + str(self.common / 'worktrees' / 'unknown') + '\n')
            return idle()
        result = self.inspect(activity_probe=activity)
        self.assertIn('metadata-changed', self.reasons(result))
        self.assertFalse(result['inspectionComplete'])

    def test_actual_windows_short_alias_has_same_metadata_identity(self):
        if os.name != 'nt':
            self.skipTest('Windows short paths')
        buffer = ctypes.create_unicode_buffer(32768)
        if not ctypes.windll.kernel32.GetShortPathNameW(str(self.root), buffer, len(buffer)):
            self.skipTest('Short path aliases unavailable')
        if buffer.value.casefold() == str(self.root).casefold():
            self.skipTest('Filesystem did not allocate a short alias')
        result = family.inspect_family(Path(buffer.value), self.state, 'project', activity_probe=idle, git=self.fake_git)
        self.assertTrue(result['inspectionComplete'], result['blockers'])
        self.assertEqual(result['evidence']['root'], str(self.root))

    def test_cli_has_no_apply_and_invalid_source_emits_bounded_json(self):
        output = io.StringIO()
        with redirect_stdout(output):
            status = family.main(['--root', str(self.root), '--state', str(self.state), '--source', '../escape'])
        value = json.loads(output.getvalue())
        self.assertEqual(status, 2)
        self.assertIn('invalid-source-name', self.reasons(value))
        self.assertFalse(value['cutoverReady'])

    def test_fixture_timeout_retains_material_for_process_review(self):
        # The subprocess is mocked, so this test may explicitly clean its own
        # retained scratch directory after checking the timeout behavior.
        temporary = tempfile.TemporaryDirectory(prefix='family-timeout-proof-')
        self.addCleanup(temporary.cleanup)
        case = RepairFixtureChecks('test_native_forward_repair_preserves_every_byte_and_git_identity')
        case.temp = temporary
        case.base = Path(temporary.name).resolve()
        case.base_identity = migration._identity(case.base)
        case.preserve_fixture = False
        working = case.base / 'worktree'
        working.mkdir()
        (working / 'local-only.txt').write_text('retained fixture material')
        with patch.object(subprocess, 'run', side_effect=subprocess.TimeoutExpired(['fixture-git'], 600)):
            with self.assertRaisesRegex(AssertionError, 'retained'):
                case.git(working, 'status')
        self.assertTrue(case.preserve_fixture)
        with redirect_stdout(io.StringIO()):
            case.cleanup_fixture()
        self.assertEqual((working / 'local-only.txt').read_text(), 'retained fixture material')


def git_environment():
    redirects = {'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR',
                 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES',
                 'GIT_CEILING_DIRECTORIES', 'GIT_NAMESPACE', 'GIT_PREFIX',
                 'GIT_SUPER_PREFIX', 'GIT_REPLACE_REF_BASE', 'GIT_EXEC_PATH'}
    return {key: value for key, value in os.environ.items()
            if key.upper() not in redirects and not key.upper().startswith(('GIT_CONFIG', 'GIT_TRACE'))}


class RepairFixtureChecks(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='family-real-git-')
        self.base = Path(self.temp.name).resolve()
        self.base_identity = migration._identity(self.base)
        self.preserve_fixture = False
        self.addCleanup(self.cleanup_fixture)
        self.root = self.base / 'gh'
        self.anchor = self.root / 'project'
        self.anchor.mkdir(parents=True)
        self.state = self.base / 'state'
        self.git(self.anchor, 'init', '-b', 'main')
        self.git(self.anchor, 'config', 'user.name', 'Fixture')
        self.git(self.anchor, 'config', 'user.email', 'fixture@example.invalid')
        self.git(self.anchor, 'config', 'core.autocrlf', 'false')
        self.git(self.anchor, 'config', 'remote.origin.url', 'https://github.com/fixture/project.git')
        (self.anchor / 'tracked.txt').write_bytes(b'initial tracked bytes\n')
        (self.anchor / '.gitignore').write_bytes(b'ignored/\n')
        self.git(self.anchor, 'add', '.')
        self.git(self.anchor, 'commit', '-m', 'Fixture baseline')
        self.git(self.anchor, 'checkout', '-b', 'retained-original')
        self.paths = [self.anchor]
        main = self.root / 'project-main'
        self.git(self.anchor, 'worktree', 'add', str(main), 'main')
        self.paths.append(main)
        for number in range(4):
            target = self.root / ('project-task-' + str(number))
            if number == 3:
                self.git(self.anchor, 'worktree', 'add', '--detach', str(target), 'HEAD')
            else:
                self.git(self.anchor, 'worktree', 'add', '-b', 'task-' + str(number), str(target), 'HEAD')
            self.paths.append(target)
        (self.anchor / 'tracked.txt').write_bytes(b'stashed fixture bytes\n')
        self.git(self.anchor, 'stash', 'push', '-m', 'Preserve fixture stash')
        for number, path in enumerate(self.paths):
            (path / 'tracked.txt').write_bytes(('dirty tracked ' + str(number) + '\n').encode())
            (path / 'untracked.txt').write_bytes(('local only ' + str(number) + '\n').encode())
            (path / 'ignored').mkdir()
            (path / 'ignored' / 'cache.bin').write_bytes(bytes(range(32)) + bytes([number]))
        # The same linked checkout has pending staged and unstaged content.
        # Index hashes must preserve a real user-like staging boundary.
        (main / 'tracked.txt').write_bytes(b'staged linked-main bytes\n')
        self.git(main, 'add', 'tracked.txt')
        (main / 'tracked.txt').write_bytes(b'additional unstaged linked-main bytes\n')

    def cleanup_fixture(self):
        try:
            valid = (Path(self.temp.name).resolve() == self.base
                     and migration._identity(migration._plain_directory(self.base)) == self.base_identity)
        except (OSError, migration.MigrationError):
            valid = False
        if self.preserve_fixture or not valid:
            self.temp._finalizer.detach()
            print('Retained disposable fixture for owned-process review: ' + str(self.base), flush=True)
            return
        self.temp.cleanup()

    def owned(self, path):
        path = Path(path).resolve()
        if self.base not in path.parents:
            raise AssertionError('Fixture operation outside its verified disposable root')
        return path

    def git(self, path, *arguments):
        path = self.owned(path)
        try:
            result = subprocess.run([GIT_EXECUTABLE, '--no-optional-locks', '-c', 'core.fsmonitor=false',
                                     '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=', '-C', str(path), *arguments],
                                    env=git_environment(), capture_output=True, text=True, encoding='utf-8',
                                    errors='strict', timeout=600)
        except subprocess.TimeoutExpired:
            # run() stops its direct child. Native Git may have descendants, so
            # do not remove their files without an exact owned-process review.
            self.preserve_fixture = True
            self.temp._finalizer.detach()
            self.fail('Fixture Git exceeded 600 seconds; retained ' + str(self.base))
        if result.returncode:
            self.fail('Fixture Git command failed: ' + repr(arguments) + '\n' + result.stderr)
        return result.stdout

    def move(self, source, destination):
        source, destination = self.owned(source), self.owned(destination)
        if os.path.lexists(destination):
            raise AssertionError('Fixture destination must be absent')
        source.rename(destination)

    def invariants(self, paths):
        common = paths[0] / '.git'
        return {'working': [digest_files(path, skip_git=True) for path in paths],
                'storeIdentity': migration._identity(common),
                'adminIdentities': {path.name: migration._identity(path) for path in (common / 'worktrees').iterdir()},
                'head': [self.git(path, 'rev-parse', 'HEAD') for path in paths],
                'status': [self.git(path, 'status', '--porcelain=v2', '--untracked-files=all') for path in paths],
                'refs': self.git(paths[0], 'for-each-ref', '--format=%(refname)%00%(objectname)%00%(symref)'),
                'gitMetadata': {name: value for name, value in digest_files(common).items()
                                if not (name.startswith('worktrees/') and name.endswith('/gitdir'))},
                'adminIds': sorted(path.name for path in (common / 'worktrees').iterdir())}

    def relocate(self):
        original = list(self.paths)
        staging = self.root / '.family-fixture-original'
        self.move(self.anchor, staging)
        container = self.root / '.family-fixture-container'
        (container / 'archive').mkdir(parents=True)
        (container / 'worktrees').mkdir()
        self.move(container, self.anchor)
        new_anchor = self.anchor / 'archive' / 'permanent-anchor'
        self.move(staging, new_anchor)
        placed = [new_anchor]
        for index, old in enumerate(original[1:]):
            target = self.anchor / 'main' if index == 0 else self.anchor / 'worktrees' / ('task-' + str(index - 1))
            self.move(old, target)
            placed.append(target)
        # Absolute paths are the native/default format. No extension is set.
        self.git(new_anchor, '-c', 'worktree.useRelativePaths=false', 'worktree', 'repair', *map(str, placed[1:]))
        return original, placed

    def assert_links(self, paths):
        common = paths[0] / '.git'
        for path in paths[1:]:
            admin = Path(self.git(path, 'rev-parse', '--absolute-git-dir').strip()).resolve()
            marker = (path / '.git').read_text().strip()
            self.assertTrue(marker.startswith('gitdir: '))
            self.assertTrue(Path(marker[8:]).is_absolute())
            self.assertEqual(Path(marker[8:]).resolve(), admin)
            self.assertEqual(Path(self.git(path, 'rev-parse', '--path-format=absolute', '--git-common-dir').strip()).resolve(), common)
            self.assertEqual(Path((admin / 'gitdir').read_text().strip()).resolve(), path / '.git')
            self.assertEqual((admin / 'commondir').read_text().strip(), '../..')
        config = self.git(paths[0], 'config', '--local', '--get-regexp', '^(core|extensions)\\.')
        self.assertNotIn('relativeworktrees', config.casefold())
        listing = family._listing(self.git(paths[0], 'worktree', 'list', '--porcelain', '-z'))
        self.assertEqual({str(Path(row['worktree']).resolve()) for row in listing}, {str(path) for path in paths})

    def test_native_forward_repair_preserves_every_byte_and_git_identity(self):
        print('Fixture Git engine: ' + self.git(self.anchor, '--version').strip(), flush=True)
        manifest = family.inspect_family(self.root, self.state, 'project', activity_probe=idle,
                                         git=lambda path, *args, **_kw: self.git(path, *args))
        self.assertTrue(manifest['inspectionComplete'], manifest['blockers'])
        self.assertEqual(len(manifest['evidence']['members']), 6)
        self.assertFalse(manifest['cutoverReady'])
        before = self.invariants(self.paths)
        _original, placed = self.relocate()
        self.assert_links(placed)
        self.assertEqual(self.invariants(placed), before)

    def test_native_repair_then_reverse_placement_preserves_original_state(self):
        before = self.invariants(self.paths)
        original, placed = self.relocate()
        self.assertEqual(self.invariants(placed), before)
        for old, new in reversed(list(zip(original[1:], placed[1:]))):
            self.move(new, old)
        retained = self.root / '.family-fixture-restoring-anchor'
        self.move(placed[0], retained)
        self.move(self.anchor, self.root / '.family-fixture-retained-container')
        self.move(retained, original[0])
        self.git(original[0], '-c', 'worktree.useRelativePaths=false', 'worktree', 'repair', *map(str, original[1:]))
        self.assert_links(original)
        self.assertEqual(self.invariants(original), before)


if __name__ == '__main__':
    unittest.main()
