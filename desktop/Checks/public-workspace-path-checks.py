"""Public CLI and portable-script paths across flat and nested checkouts."""
import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

SOURCE = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(SOURCE / 'python'))
import web_tools_workspace_paths as paths


def load(relative, portable=False, source=None):
    filename = source or SOURCE / relative
    spec = importlib.util.spec_from_file_location('_public_path_' + Path(relative).stem.replace('-', '_'), filename)
    module = importlib.util.module_from_spec(spec)
    with patch.dict(sys.modules, {'web_tools_workspace_paths': None}) if portable else contextlib.nullcontext():
        spec.loader.exec_module(module)
    return module


class WorkspacePathChecks(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='public-workspace-path-')
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / 'gh'
        self.root.mkdir()
        self.main = self.checkout('project/main')
        self.task = self.checkout('project/worktrees/main', linked=True)
        self.web = self.checkout('web-tools/main')
        self.flat = self.checkout('legacy')

    def checkout(self, relative, linked=False):
        path = self.root / relative
        path.mkdir(parents=True)
        if linked:
            (path / '.git').write_text('gitdir: /fixture/metadata\n')
        else:
            (path / '.git').mkdir()
        return path

    def test_estate_and_identity_use_actual_git_boundary_worktrees_first(self):
        for checkout in (self.main, self.task, self.web, self.flat):
            self.assertEqual(paths.estate_root(checkout), self.root)
        self.assertEqual(paths.repository_name(self.task), 'project')
        nested = self.task / 'src' / 'worktrees' / 'web-tools'
        nested.mkdir(parents=True)
        self.assertEqual(paths.checkout_root(nested), self.task)
        self.assertEqual(paths.sibling_checkout(nested, 'project'), self.task)
        self.assertEqual(paths.sibling_checkout(nested, 'web-tools'), self.web)

    def test_embedded_clone_is_not_interpreted_as_an_estate_task(self):
        embedded = self.checkout('project/main/worktrees/embedded')
        self.assertEqual(paths.estate_root(embedded), embedded.parent)
        self.assertNotEqual(paths.sibling_checkout(embedded, 'web-tools'), self.web)
        self.checkout('legacy/main')
        self.assertEqual(paths.resolve_repository(self.root, 'legacy'), self.flat)

    def test_discovery_preserves_flat_linked_and_nested_checkouts(self):
        self.assertEqual(set(paths.discover_checkouts(self.root)), {self.main, self.task, self.web, self.flat})
        old_main = self.checkout('home-main')
        self.assertEqual(paths.resolve_repository(self.root, 'home'), old_main)
        self.assertEqual(paths.sibling_checkout(self.task, 'project'), self.task)

    def test_full_checkout_adapter_remains_usable_without_desktop(self):
        with patch.object(paths, '_layout', None):
            self.assertEqual(set(paths.discover_checkouts(self.root)), {self.main, self.task, self.web, self.flat})
            self.assertEqual(paths.resolve_repository(self.root, 'web-tools'), self.web)

    def test_public_loader_is_independent_of_worker_path_and_generic_modules(self):
        code = '''
import importlib.util, json, sys, types
original = list(sys.path)
foreign = types.ModuleType('workspace_writer')
sys.modules['workspace_writer'] = foreign
spec = importlib.util.spec_from_file_location('isolated_public_paths', sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
assert list(sys.path) == original
assert sys.modules['workspace_writer'] is foreign
assert module._layout.valid_relative('project/main')
assert not module._layout.valid_relative('../outside')
assert module._layout.load_layout(sys.argv[2], None)['valid']
assert str(module.resolve_repository(sys.argv[2], 'project')) == sys.argv[3]
print('qualified public helper works')
'''
        result = subprocess.run([sys.executable, '-I', '-c', code,
            str(SOURCE / 'python/web_tools_workspace_paths.py'), str(self.root), str(self.main)],
            cwd=self.temp.name, capture_output=True, text=True, timeout=20)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.strip(), 'qualified public helper works')

    def test_portable_lookup_handles_task_names_and_preserves_source(self):
        named_target = self.checkout('project/worktrees/web-tools')
        for script in ('python/showing.py', 'python/dead-links.py', 'python/declared-paths.py'):
            module = load(script, portable=True)
            self.assertEqual(module._workspace_sibling_checkout(named_target, 'web-tools'), self.web, script)
            self.assertEqual(module._workspace_sibling_checkout(self.task, 'project'), self.task, script)
            self.checkout('legacy/main') if not (self.flat / 'main').exists() else None
            self.assertEqual(module._workspace_sibling_checkout(self.main, 'legacy'), self.flat, script)

    def test_portable_declaration_and_link_checks_find_own_and_other_main(self):
        (self.main / 'README.md').write_text('project')
        (self.web / 'README.md').write_text('web')
        declared = load('python/declared-paths.py', portable=True)
        self.assertEqual(declared.classify(self.main, 'owner/project:README.md', 'landing')[0], 'ok')
        self.assertEqual(declared.classify(self.main, 'owner/web-tools:README.md', 'landing')[0], 'ok')
        dead = load('python/dead-links.py', portable=True)
        dead.GH_URL, dead.RAW_URL = dead.build_patterns('owner')
        for name in ('project', 'web-tools'):
            verdict = dead.classify(self.main, 'owner', self.main / 'README.md',
                                    'https://github.com/owner/' + name + '/blob/main/README.md')
            self.assertEqual(verdict[1], 'ok')
        explicit = self.root / 'explicit'
        explicit.mkdir()
        with patch.dict(os.environ, {'WEB_TOOLS_REPO': str(explicit)}):
            self.assertEqual(dead.sibling_root(self.main, 'web-tools'), explicit)

    def test_showing_pin_support_finds_nested_renderer_without_dependency(self):
        module = load('python/showing.py', portable=True)
        calls = []
        def git_show(*args, **kwargs):
            calls.append(kwargs['cwd'])
            return 'splitPin'
        with patch.object(module, 'ROOT', self.task), patch.object(module, 'sh', git_show):
            self.assertTrue(module.pin_ready('origin/main', True))
        self.assertEqual(calls, [self.web, self.web])

    def test_session_links_scan_mixed_layout_and_use_repository_labels(self):
        module = load('python/session-render-links.py')
        def git(checkout, *args):
            return 'codex/topic' if args[0] == 'branch' else '1'
        # scan() reads branch and head from each checkout's git files and asks
        # git only for the ahead count, side by side; the fixture's .git markers
        # hold no refs, so both seams are stubbed: a branch with one commit ahead.
        refs = lambda checkout: ('codex/topic', 'a' * 40, 'b' * 40, None)
        gits = lambda calls: ['1' for _ in calls]
        with patch.object(module, 'git', git), patch.object(module, 'refs_of', refs), \
                patch.object(module, 'gits', gits), patch.dict(os.environ, {'TMPDIR': self.temp.name}), \
                patch.object(module, 'showing', return_value=(['No render link: fixture'], [])), \
                patch.object(sys, 'argv', ['session-render-links', '--json', '--root', str(self.root)]), \
                contextlib.redirect_stdout(io.StringIO()) as output:
            module.main()
        found = json.loads(output.getvalue())
        self.assertEqual(sorted(row['repo'] for row in found), ['legacy', 'project', 'project', 'web-tools'])
        with patch.object(module, 'git', return_value=str(self.task)):
            self.assertEqual(module.project_root(), self.root)

    def test_annotation_store_discovery_prefers_selected_branch(self):
        module = load('python/annotate/anchors.py')
        def git(checkout, *args):
            return ('https://github.com/owner/' + paths.repository_name(checkout) + '.git').encode()
        with patch.object(module, 'git', git):
            found = module.checkouts(self.task)
        self.assertEqual(found['owner/project'], self.task)
        self.assertEqual(found['owner/web-tools'], self.web)

    def test_portable_stop_hook_finds_nested_checkouts_within_its_scope(self):
        copy = Path(self.temp.name) / 'standalone' / 'hooks' / 'reply-check.py'
        copy.parent.mkdir(parents=True)
        shutil.copyfile(SOURCE / 'skills/hooks/reply-check.py', copy)
        module = load('skills/hooks/reply-check.py', source=copy)
        self.assertEqual(set(module.workspace_checkouts(self.root)), {self.main, self.task, self.web, self.flat})


class PublicCliGitChecks(unittest.TestCase):
    def test_session_links_and_catalog_execute_from_a_nested_real_checkout(self):
        with tempfile.TemporaryDirectory(prefix='public-workspace-git-') as temporary:
            root = Path(temporary) / 'gh'
            checkout = root / 'project' / 'main'
            checkout.mkdir(parents=True)
            env = {key: value for key, value in os.environ.items()
                   if not key.startswith('GIT_CONFIG') and key not in ('GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE',
                   'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES')}
            # showing.py emits UTF-8 symbols even when Windows defaults to a
            # legacy code page. The parent CLI must decode and emit them too.
            env.update(PYTHONUTF8='0', PYTHONIOENCODING='cp1252')
            def run(*args, cwd=checkout):
                result = subprocess.run([str(arg) for arg in args], cwd=cwd, env=env, capture_output=True,
                                        text=True, encoding='utf-8', timeout=30)
                self.assertEqual(result.returncode, 0, result.stderr[-1000:])
                return result.stdout
            run('git', 'init', '-q', '-b', 'main')
            (checkout / 'README.md').write_text('# Fixture\n')
            run('git', 'add', 'README.md')
            identity = ('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
                        '-c', 'core.hooksPath=.fixture-no-hooks')
            run('git', *identity, 'commit', '-qm', 'baseline')
            run('git', 'update-ref', 'refs/remotes/origin/main', 'HEAD')
            run('git', 'remote', 'add', 'origin', 'https://github.com/owner/project.git')
            run('git', 'checkout', '-qb', 'codex/topic')
            (checkout / 'README.md').write_text('# Changed fixture\n')
            run('git', 'add', 'README.md')
            run('git', *identity, 'commit', '-qm', 'change')
            found = json.loads(run(sys.executable, SOURCE / 'python/session-render-links.py', '--json'))
            self.assertEqual([(row['repo'], row['branch']) for row in found], [('project', 'codex/topic')])
            catalog = run(sys.executable, SOURCE / 'python/doc-catalog.py', root, '--repo', 'project', 'project:README.md')
            self.assertIn('project,README.md,', catalog)


if __name__ == '__main__':
    unittest.main()
