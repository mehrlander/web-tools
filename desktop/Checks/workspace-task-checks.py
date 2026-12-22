"""Real Git task lifecycle checks, confined to verified disposable fixtures."""
from copy import deepcopy
import hashlib
import json
import os
from pathlib import Path
import shlex
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).parents[1] / 'worker'))
from repository_process import GIT_EXECUTABLE
import workspace_layout as layout
import workspace_tasks as tasks
import workspace_writer as writer


def git_environment():
    redirects = {'GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE',
                 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_NAMESPACE', 'GIT_EXEC_PATH'}
    value = {key: entry for key, entry in os.environ.items()
             if key.upper() not in redirects and not key.upper().startswith(('GIT_CONFIG', 'GIT_TRACE'))}
    value.update(GIT_TERMINAL_PROMPT='0', GCM_INTERACTIVE='Never')
    return value


class NativeTaskChecks(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='workspace-task-fixture-')
        self.base = Path(self.temp.name).resolve()
        self.base_identity = writer.store_identity(self.base)
        self.retain = False
        self.links = []
        self.addCleanup(self.cleanup_fixture)
        self.root, self.state = self.base / 'gh', self.base / 'state'
        self.main = self.root / 'project' / 'main'
        self.main.mkdir(parents=True)
        self.git(self.main, 'init', '-q', '-b', 'main')
        self.git(self.main, 'config', 'user.name', 'Fixture')
        self.git(self.main, 'config', 'user.email', 'fixture@example.invalid')
        self.git(self.main, 'config', 'remote.origin.url', 'https://github.com/fixture/project.git')
        (self.main / 'tracked.txt').write_bytes(b'baseline\n')
        (self.main / '.gitignore').write_bytes(b'ignored.bin\n')
        self.git(self.main, 'add', 'tracked.txt', '.gitignore')
        self.git(self.main, 'commit', '-qm', 'baseline')
        self.commit = self.git(self.main, 'rev-parse', 'HEAD').strip()
        self.common = self.main / '.git'
        self.existing = self.new_task('existing')
        self.identity = writer.store_identity(self.common)
        self.family_key = writer.store_key(self.identity)
        admin = Path(self.git(self.existing, 'rev-parse', '--absolute-git-dir').strip()).name
        self.family = {'repository': 'fixture/project', 'storeIdentity': self.identity,
                       'commonPath': 'project/main/.git', 'unknownFamilyField': {'keep': ['original']},
                       'members': [
                           {'path': 'project/main', 'role': 'logical-default-main',
                            'originalPath': 'project', 'administrativeId': None},
                           {'path': 'project/worktrees/existing', 'role': 'task-worktree',
                            'originalPath': 'project-existing', 'administrativeId': admin}]}
        self.document = {'schemaVersion': 2, 'writerProtocol': 1, 'recordedRoot': str(self.root),
                         'rootIdentity': writer.store_identity(self.root), 'maintenance': {},
                         'families': {self.family_key: self.family},
                         'aliases': {'project/main': 'project', 'project/worktrees/existing': 'project-existing',
                                     'unrelated': 'old-unrelated'}, 'unknownTopField': {'keep': 17}}
        self.save(self.document)

    def cleanup_fixture(self):
        try:
            valid = (self.base.parent == Path(tempfile.gettempdir()).resolve()
                     and self.base.name.startswith('workspace-task-fixture-')
                     and writer.store_identity(self.base) == self.base_identity)
        except (OSError, writer.WriterBlocked):
            valid = False
        if self.retain or not valid:
            self.temp._finalizer.detach()
            print('Retained disposable task fixture: ' + str(self.base), flush=True)
            return
        for path in self.links:
            if os.path.lexists(path):
                if path.is_symlink():
                    path.unlink()
                else:
                    path.rmdir()
        self.temp.cleanup()

    def owned(self, path):
        path = Path(path).resolve()
        if self.base not in path.parents:
            raise AssertionError('Fixture command outside verified temporary root')
        return path

    def git(self, path, *args):
        path = self.owned(path)
        try:
            value = subprocess.run([GIT_EXECUTABLE, '--no-optional-locks', '-c', 'commit.gpgsign=false',
                                    '-c', 'core.hooksPath=', '-C', str(path), *args],
                                   capture_output=True, text=True, encoding='utf-8', errors='strict',
                                   env=git_environment(), timeout=600)
        except subprocess.TimeoutExpired:
            self.retain = True
            self.fail('Fixture Git exceeded 600 seconds; retained ' + str(self.base))
        self.assertEqual(value.returncode, 0, 'Fixture Git failed: ' + repr(args) + '\n' + value.stderr)
        return value.stdout

    def new_task(self, name, *, repository=None):
        path = self.root / 'project' / 'worktrees' / name
        self.git(repository or self.main, '-c', 'worktree.useRelativePaths=false',
                 'worktree', 'add', '-b', 'codex/' + name, str(path), 'HEAD')
        return path

    def save(self, document):
        self.state.mkdir(exist_ok=True)
        (self.state / 'workspace-layout.json').write_text(json.dumps(document), encoding='utf-8')

    def read(self):
        return layout.load_layout_document(self.root, self.state)

    def register(self, name, **kwargs):
        return tasks.register_task(self.root, self.state, 'fixture/project', name, **kwargs)

    def create(self, name, **kwargs):
        return tasks.create_task(self.root, self.state, 'fixture/project', name,
                                 commit=self.commit, branch='codex/' + name, **kwargs)

    def invariant(self, path):
        path = self.owned(path)
        admin = Path(self.git(path, 'rev-parse', '--absolute-git-dir').strip())
        names = ('tracked.txt', 'local-only.txt', 'ignored.bin')
        return {'head': self.git(path, 'rev-parse', 'HEAD'),
                'status': self.git(path, 'status', '--porcelain=v2', '--untracked-files=all'),
                'index': hashlib.sha256((admin / 'index').read_bytes()).hexdigest(),
                'working': {name: (path / name).read_bytes() for name in names if (path / name).exists()}}

    def test_register_preserves_material_aliases_and_accepts_unrelated_shared_jobs(self):
        target = self.new_task('register')
        (target / 'tracked.txt').write_bytes(b'staged\n')
        self.git(target, 'add', 'tracked.txt')
        (target / 'tracked.txt').write_bytes(b'unstaged\n')
        (target / 'local-only.txt').write_bytes(b'local only\n')
        (target / 'ignored.bin').write_bytes(b'ignored bytes\x00')
        before, refs = self.invariant(target), self.git(self.main, 'show-ref')
        with writer.dispatch_lease(self.root, self.state):
            result = self.register('register')
        self.assertEqual(result['state'], 'ready', result)
        self.assertEqual(self.invariant(target), before)
        self.assertEqual(self.git(self.main, 'show-ref'), refs)
        actual = self.read()
        self.assertEqual(actual['unknownTopField'], self.document['unknownTopField'])
        self.assertEqual(actual['families'][self.family_key]['unknownFamilyField'], self.family['unknownFamilyField'])
        self.assertTrue(all(actual['aliases'][key] == value for key, value in self.document['aliases'].items()))
        self.assertEqual(actual['aliases']['project/worktrees/register'], 'project/worktrees/register')
        with writer.dispatch_lease(self.root, self.state) as dispatch:
            with writer.family_writer_lock(self.state, self.identity, dispatch=dispatch) as lease:
                writer.check_mutation(self.root, self.state, writer.checkout_context(target, git=tasks._git), lease)
        self.assertEqual(self.register('register')['outcome'], 'already-registered')

    def test_create_uses_explicit_commit_and_preserves_existing_pending_work(self):
        (self.main / 'tracked.txt').write_bytes(b'pending original\n')
        self.git(self.main, 'add', 'tracked.txt')
        (self.main / 'tracked.txt').write_bytes(b'pending original unstaged\n')
        (self.main / 'local-only.txt').write_bytes(b'original local\n')
        before = self.invariant(self.main)
        result = self.create('created')
        self.assertEqual(result['state'], 'ready', result)
        target = self.root / 'project/worktrees/created'
        self.assertEqual(self.git(target, 'rev-parse', 'HEAD').strip(), self.commit)
        self.assertEqual(self.git(target, 'branch', '--show-current').strip(), 'codex/created')
        self.assertEqual(self.invariant(self.main), before)
        receipt = json.loads(Path(result['receipt']).read_text())
        self.assertEqual((receipt['kind'], receipt['phase']), ('workspace-task-creation', 'registered'))
        self.assertEqual(list(Path(receipt['hooksDirectory']).iterdir()), [])
        self.assertEqual(self.create('created')['reason'], 'task-name-retained')

    def test_created_material_survives_registration_failure_and_retry(self):
        def interrupted(phase):
            if phase == 'created':
                raise tasks.TaskError('synthetic-registration-interruption')
        result = self.create('retry', checkpoint=interrupted)
        self.assertEqual(result['state'], 'blocked', result)
        target = self.root / 'project/worktrees/retry'
        self.assertTrue((target / 'tracked.txt').is_file())
        self.assertEqual(self.git(target, 'rev-parse', 'HEAD').strip(), self.commit)
        self.assertEqual(self.git(self.main, 'rev-parse', 'refs/heads/codex/retry').strip(), self.commit)
        self.assertNotIn('project/worktrees/retry', self.read()['aliases'])
        self.assertEqual(json.loads(Path(result['receipt']).read_text())['phase'], 'created-unregistered')
        self.assertEqual(self.register('retry')['state'], 'ready')
        document = self.read()
        member = document['families'][self.family_key]['members'][-1]
        # A retained registration is never reassigned to another native directory generation.
        member['taskRegistration']['checkoutIdentity'] = writer.store_identity(self.main)
        self.save(document)
        self.assertEqual(self.register('retry')['reason'], 'task-name-retained')

    def test_foreign_store_and_broken_reciprocal_are_refused_without_state_change(self):
        foreign = self.base / 'foreign'
        foreign.mkdir()
        self.git(foreign, 'init', '-q', '-b', 'main')
        self.git(foreign, 'config', 'user.name', 'Fixture')
        self.git(foreign, 'config', 'user.email', 'fixture@example.invalid')
        (foreign / 'file.txt').write_text('foreign')
        self.git(foreign, 'add', 'file.txt')
        self.git(foreign, 'commit', '-qm', 'foreign')
        self.git(foreign, 'config', 'remote.origin.url', 'https://github.com/fixture/project.git')
        self.new_task('foreign', repository=foreign)
        before = self.read()
        self.assertEqual(self.register('foreign')['reason'], 'foreign-task-store')
        self.assertEqual(self.read(), before)
        target = self.new_task('broken')
        admin = Path(self.git(target, 'rev-parse', '--absolute-git-dir').strip())
        pointer = admin / 'gitdir'
        original = pointer.read_bytes()
        with pointer.open('r+b') as stream:
            stream.write((str(self.existing / '.git') + '\n').encode()); stream.truncate()
        try:
            self.assertEqual(self.register('broken')['reason'], 'task-reciprocal-mismatch')
            self.assertEqual(self.read(), before)
        finally:
            with pointer.open('r+b') as stream:
                stream.write(original); stream.truncate()

    def test_retained_names_maintenance_and_exclusive_coordination_refuse_creation(self):
        retained = deepcopy(self.document)
        retained['aliases']['project/worktrees/old-slot'] = 'project-old-slot'
        self.save(retained)
        self.assertEqual(self.create('old-slot')['reason'], 'task-name-retained')
        self.assertFalse((self.root / 'project/worktrees/old-slot').exists())
        self.save(self.document)
        with writer.dispatch_barrier(self.root, self.state):
            self.assertEqual(self.create('blocked')['reason'], 'updater-busy')
        with writer.dispatch_lease(self.root, self.state) as dispatch:
            with writer.family_writer_lock(self.state, self.identity, dispatch=dispatch):
                self.assertEqual(self.create('blocked')['reason'], 'updater-busy')
        held = deepcopy(self.document)
        held['maintenance']['fixture/project'] = {'owner': 'unrelated-owner', 'phase': 'moving'}
        self.save(held)
        self.assertEqual(self.create('blocked')['reason'], 'workspace-maintenance')
        self.assertFalse((self.root / 'project/worktrees/blocked').exists())
        self.save(self.document)
        for name in ('../escape', 'nested/name', 'CON', 'trailing.'):
            with self.subTest(name=name):
                self.assertEqual(self.create(name)['reason'], 'invalid-task-name')
        result = tasks.create_task(self.root, self.state, 'fixture/project', 'short-sha',
                                   commit=self.commit[:8], branch='codex/short-sha')
        self.assertEqual(result['reason'], 'invalid-create-source')
        self.assertFalse((self.root / 'project/worktrees/short-sha').exists())

    def test_ordinary_canonical_conversion_needs_no_family_promotion(self):
        ordinary = {'schemaVersion': 1, 'recordedRoot': str(self.root), 'aliases': self.document['aliases'],
                    'maintenance': {}, 'unknownTopField': {'preserve': 'ordinary'}}
        self.save(ordinary)
        before = (self.state / 'workspace-layout.json').read_bytes()
        result = self.create('ordinary')
        self.assertEqual((result['state'], result.get('outcome')), ('ready', 'registration-not-required'), result)
        target = self.root / 'project/worktrees/ordinary'
        self.assertEqual(self.git(target, 'rev-parse', 'HEAD').strip(), self.commit)
        self.assertEqual(self.register('ordinary')['outcome'], 'registration-not-required')
        self.assertEqual((self.state / 'workspace-layout.json').read_bytes(), before)
        # A legacy flat checkout has no canonical conversion alias.
        ordinary['aliases'] = {}
        self.save(ordinary)
        self.assertEqual(self.create('legacy')['reason'], 'converted-repository-required')

    def test_unused_filter_definition_is_allowed_but_actual_smudge_is_not_executed(self):
        self.git(self.main, 'config', 'filter.lfs.smudge', 'fixture-command-must-not-execute')
        self.assertEqual(self.create('unused-filter')['state'], 'ready')
        (self.main / '.gitattributes').write_text('*.txt filter=lfs\n', encoding='utf-8')
        self.git(self.main, 'add', '.gitattributes')
        self.git(self.main, 'commit', '-qm', 'attributes fixture')
        actual = self.git(self.main, 'rev-parse', 'HEAD').strip()
        result = tasks.create_task(self.root, self.state, 'fixture/project', 'needs-filter',
                                   commit=actual, branch='codex/needs-filter')
        self.assertEqual(result['reason'], 'checkout-filter-required', result)
        self.assertFalse((self.root / 'project/worktrees/needs-filter').exists())
        self.assertEqual(self.git(self.main, 'for-each-ref', 'refs/heads/codex/needs-filter'), '')

    def smudge_command(self):
        marker = self.base / 'smudge-executed.txt'
        script = self.base / 'smudge-fixture.py'
        script.write_text('import pathlib, sys\npathlib.Path(' + repr(str(marker))
                          + ').write_text("executed")\nsys.stdout.buffer.write(sys.stdin.buffer.read())\n', encoding='utf-8')
        return marker, shlex.quote(Path(sys.executable).as_posix()) + ' ' + shlex.quote(script.as_posix())

    def attributes_commit(self, driver):
        (self.main / '.gitattributes').write_text('*.txt filter=' + driver + '\n', encoding='utf-8')
        self.git(self.main, 'add', '.gitattributes')
        self.git(self.main, 'commit', '-qm', 'attributes ' + driver)
        return self.git(self.main, 'rev-parse', 'HEAD').strip()

    def test_reserved_attribute_outputs_cannot_hide_literal_filter_drivers(self):
        marker, command = self.smudge_command()
        control = None
        for driver in ('unspecified', 'unset', 'set'):
            with self.subTest(driver=driver):
                self.git(self.main, 'config', 'filter.' + driver + '.smudge', command)
                commit = self.attributes_commit(driver)
                control = control or commit
                name = 'literal-' + driver
                result = tasks.create_task(self.root, self.state, 'fixture/project', name,
                                           commit=commit, branch='codex/' + name)
                self.assertEqual(result['reason'], 'checkout-filter-required', result)
                self.assertFalse((self.root / 'project/worktrees' / name).exists())
                self.assertFalse(marker.exists(), 'The helper must not execute a literal reserved-name smudge')
        # Positive native control: the exact literal "unspecified" driver really
        # executes during a normal checkout of the first attributed commit.
        self.git(self.main, 'worktree', 'add', '--detach', str(self.base / 'smudge-control'), control)
        self.assertEqual(marker.read_text(), 'executed')

    def test_filter_subsection_case_is_preserved(self):
        marker, command = self.smudge_command()
        self.git(self.main, 'config', 'filter.MixedCase.smudge', command)
        commit = self.attributes_commit('mixedcase')
        result = tasks.create_task(self.root, self.state, 'fixture/project', 'case-distinct',
                                   commit=commit, branch='codex/case-distinct')
        self.assertEqual(result['state'], 'ready', result)
        self.assertFalse(marker.exists(), 'A differently cased driver must remain unused')
        commit = self.attributes_commit('MixedCase')
        result = tasks.create_task(self.root, self.state, 'fixture/project', 'case-exact',
                                   commit=commit, branch='codex/case-exact')
        self.assertEqual(result['reason'], 'checkout-filter-required', result)
        self.assertFalse(marker.exists(), 'The exact driver must be refused before its smudge executes')

    def test_inactive_conditional_include_and_relative_attributes_are_refused(self):
        marker, command = self.smudge_command()
        commit = self.attributes_commit('conditional')
        include = self.base / 'conditional.gitconfig'
        # Let Git quote the command as config syntax, without a shell.
        self.git(self.main, 'config', '--file', str(include), 'filter.conditional.smudge', command)
        directive = 'includeIf.onbranch:codex/conditional.path'
        self.git(self.main, 'config', directive, str(include))
        for path in (self.main, self.existing):
            self.assertEqual(Path(self.git(path, 'rev-parse', '--path-format=absolute', '--git-path',
                                           'info/attributes').strip()), self.common / 'info/attributes')
        result = tasks.create_task(self.root, self.state, 'fixture/project', 'conditional',
                                   commit=commit, branch='codex/conditional')
        self.assertEqual(result['reason'], 'included-configuration-unsupported', result)
        self.assertFalse((self.root / 'project/worktrees/conditional').exists())
        self.assertFalse(marker.exists())
        # Native positive control: the include is inactive on main but becomes
        # active on this new branch and really executes the configured smudge.
        self.git(self.main, 'worktree', 'add', '-b', 'codex/conditional',
                 str(self.base / 'conditional-control'), commit)
        self.assertEqual(marker.read_text(), 'executed')
        self.git(self.main, 'config', '--unset', directive)
        self.git(self.main, 'config', 'core.attributesFile', 'relative.attributes')
        result = tasks.create_task(self.root, self.state, 'fixture/project', 'relative-attributes',
                                   commit=commit, branch='codex/relative-attributes')
        self.assertEqual(result['reason'], 'checkout-attributes-context-unsupported', result)
        self.assertFalse((self.root / 'project/worktrees/relative-attributes').exists())


if __name__ == '__main__':
    unittest.main()
