"""Exercise real Git graphs and fetches against isolated local bare repositories."""
from contextlib import ExitStack
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1] / 'worker'))
spec = importlib.util.spec_from_file_location('repositories', Path(__file__).parents[1] / 'worker' / 'repositories.py')
repos = importlib.util.module_from_spec(spec)
spec.loader.exec_module(repos)


class RepositoryChecks(unittest.TestCase):
    def setUp(self):
        # Isolate local fixture creation from the caller's repository redirects.
        # The dedicated inherited-environment case supplies its own hostile
        # values. Restoring empty Windows GIT_CONFIG_VALUE entries otherwise
        # turns them into absent variables and poisons later fixture commands.
        environment = patch.dict(os.environ, {name: value for name, value in os.environ.items()
                                             if not name.upper().startswith('GIT_')}, clear=True)
        environment.start()
        self.addCleanup(environment.stop)
        self.temp = tempfile.TemporaryDirectory(prefix='web-tools-repository-check-')
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name)
        self.root = self.base / 'checkouts'
        self.root.mkdir()
        self.state = self.base / 'state'
        self.remote, self.writer, self.local = self.base / 'remote.git', self.base / 'writer', self.root / 'laptop'
        self.cmd('init', '--bare', '--initial-branch=main', str(self.remote))
        self.cmd('init', '--initial-branch=main', str(self.writer))
        self.configure(self.writer)
        self.commit(self.writer, 'base.txt', 'base')
        self.cmd('-C', str(self.writer), 'push', str(self.remote), 'main')
        self.cmd('clone', str(self.remote), str(self.local))
        self.configure(self.local)
        self.cmd('-C', str(self.local), 'remote', 'set-url', 'origin', 'https://github.com/fixture/project.git')
        self.process_observations = []
        self.fixture_git_timeout = None
        real_process = repos.run_bounded
        def fixture_process(argv, **kwargs):
            started = time.monotonic()
            result = real_process(argv, **kwargs)
            operation = next((arg for arg in argv if arg in ('config', 'rev-parse', 'status', 'fetch', 'ls-remote', 'merge', 'ls-files', 'diff', 'merge-base', 'rev-list')), 'other')
            self.process_observations.append({'operation': operation, 'seconds': round(time.monotonic() - started, 3),
                                              'timeout': kwargs.get('timeout'), 'available': result is not None,
                                              'exit': result.returncode if result is not None else None})
            return result
        self.process_patch = patch.object(repos, 'run_bounded', fixture_process)
        self.process_patch.start()
        self.addCleanup(self.process_patch.stop)
        real_git = repos.git
        def fixture_git(path, *args, **kwargs):
            args = [str(self.remote) if a == 'https://github.com/fixture/project.git' else a for a in args]
            if self.fixture_git_timeout is not None:
                kwargs['timeout'] = max(kwargs.get('timeout', 8), self.fixture_git_timeout)
            return real_git(path, *args, **kwargs)
        self.mock = patch.object(repos, 'git', fixture_git)
        self.mock.start()
        self.addCleanup(self.mock.stop)
        self.reviews = patch.object(repos, 'pull_requests', side_effect=lambda _repo, branches: {branch: None for branch in branches})
        self.reviews.start()
        self.addCleanup(self.reviews.stop)
        self.repo_key = repos.key('fixture/project')

    def cmd(self, *args):
        result = subprocess.run(['git', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=' + str(self.base / 'no-hooks'), *args], capture_output=True, encoding='utf-8', errors='replace')
        self.assertEqual(result.returncode, 0, result.stderr)
        return result.stdout.strip()

    def configure(self, path):
        self.cmd('-C', str(path), 'config', 'user.name', 'Fixture')
        self.cmd('-C', str(path), 'config', 'user.email', 'fixture@example.test')

    def commit(self, path, name, text):
        (path / name).write_text(text, encoding='utf-8')
        self.cmd('-C', str(path), 'add', name)
        self.cmd('-C', str(path), 'commit', '-m', text)

    def remote_commit(self):
        self.commit(self.writer, 'remote.txt', 'remote work')
        self.cmd('-C', str(self.writer), 'push', str(self.remote), 'main')

    def row(self):
        return repos.snapshot(self.root, self.state)['repositories'][0]['checkouts'][0]

    def fetch(self):
        self.assertTrue(repos.fetch_repository(self.root, self.state, self.repo_key))

    def test_nested_fetch_targets_only_validated_relative_checkout(self):
        container = self.root / 'project'
        container.mkdir()
        moved = container / 'main'
        self.local.rename(moved)
        self.local = moved
        self.remote_commit()
        self.assertTrue(repos.fetch_repository(self.root, self.state, self.repo_key, ['project/main']))
        row = self.row()
        self.assertEqual((row['name'], row['path'], row['displayName']), ('project/main', 'project/main', 'main'))
        self.assertEqual((row['tracked']['ahead'], row['tracked']['behind']), (0, 1))
        before = self.cmd('-C', str(self.local), 'rev-parse', 'refs/remotes/origin/main')
        self.assertFalse(repos.fetch_repository(self.root, self.state, self.repo_key, ['../writer']))
        self.assertEqual(self.cmd('-C', str(self.local), 'rev-parse', 'refs/remotes/origin/main'), before)

    def test_no_network_check_is_not_reported_as_current(self):
        self.assertEqual(self.row()['tracked']['state'], 'not-checked')
        self.assertEqual(self.row()['main']['state'], 'not-checked')
        self.remote_commit()
        self.assertEqual(self.row()['tracked']['state'], 'not-checked')

    def test_fetch_refreshes_remote_refs_without_changing_checkout(self):
        self.remote_commit()
        (self.local / 'base.txt').write_text('uncommitted', encoding='utf-8')
        (self.local / 'scratch.txt').write_text('untracked', encoding='utf-8')
        before = [self.cmd('-C', str(self.local), 'rev-parse', 'HEAD'), (self.local / '.git' / 'index').read_bytes(), (self.local / 'base.txt').read_bytes()]
        self.fetch()
        after = [self.cmd('-C', str(self.local), 'rev-parse', 'HEAD'), (self.local / '.git' / 'index').read_bytes(), (self.local / 'base.txt').read_bytes()]
        self.assertEqual(before, after)
        row = self.row()
        self.assertEqual((row['tracked']['ahead'], row['tracked']['behind']), (0, 1))
        self.assertEqual((row['changed'], row['untracked']), (1, 1))
        self.assertTrue((self.local / 'scratch.txt').exists())

    def test_scheduled_fetch_updates_only_the_clean_default_folder(self):
        # Real Git startup can exceed the production fail-closed 8s observation
        # deadline on a contended Windows host. This case tests the successful
        # integration path, while the deadline checks exercise timeout behavior.
        self.fixture_git_timeout = 30
        self.remote_commit()
        before = self.cmd('-C', str(self.local), 'rev-parse', 'HEAD')
        with patch('workspace_activity.probe', return_value={'allow': True, 'reason': None}):
            self.assertTrue(repos.fetch_repository(self.root, self.state, self.repo_key, update_main=True))
        observation = repos.read_source(self.state, self.repo_key).get('mainSync')
        self.assertIsInstance(observation, dict)
        self.assertEqual(observation.get('state'), 'updated', json.dumps({'mainSync': observation, 'git': self.process_observations[-12:]}))
        after = self.cmd('-C', str(self.local), 'rev-parse', 'HEAD')
        self.assertNotEqual(before, after)
        self.assertEqual((self.local / 'remote.txt').read_text(encoding='utf-8'), 'remote work')
        snapshot = repos.snapshot(self.root, self.state)['repositories'][0]
        self.assertEqual(snapshot['mainSync']['state'], 'updated')
        self.assertEqual(snapshot['mainSync']['folder'], 'laptop')
        self.assertEqual((snapshot['checkouts'][0]['tracked']['ahead'], snapshot['checkouts'][0]['tracked']['behind']), (0, 0))

    def test_inherited_repository_environment_cannot_redirect_discovery_or_fetch(self):
        self.fixture_git_timeout = 30
        foreign = self.base / 'foreign'
        self.cmd('init', '--initial-branch=foreign', str(foreign))
        self.configure(foreign)
        self.commit(foreign, 'foreign.txt', 'foreign')
        foreign_head = self.cmd('-C', str(foreign), 'rev-parse', 'HEAD')
        self.remote_commit()
        with patch.dict(os.environ, {'GIT_DIR': str(foreign / '.git'), 'GIT_WORK_TREE': str(foreign),
                                     'GIT_INDEX_FILE': str(foreign / '.git' / 'index'),
                                     'GIT_CONFIG_COUNT': '1', 'GIT_CONFIG_KEY_0': 'remote.origin.url',
                                     'GIT_CONFIG_VALUE_0': 'https://github.com/foreign/project.git'}):
            self.assertEqual(repos.discover(self.root)[0]['repo'], 'fixture/project', json.dumps({'git': self.process_observations[-6:]}))
            self.assertTrue(repos.fetch_repository(self.root, self.state, self.repo_key))
        self.assertEqual(self.cmd('-C', str(foreign), 'rev-parse', 'HEAD'), foreign_head)
        self.assertEqual(self.cmd('-C', str(foreign), 'for-each-ref', '--format=%(refname)', 'refs/remotes'), '')
        self.assertFalse((foreign / 'remote.txt').exists())

    def test_divergence_counts_commits_on_each_side(self):
        self.commit(self.local, 'local.txt', 'local work')
        self.remote_commit()
        self.fetch()
        self.assertEqual(self.row()['tracked'], {'branch': 'main', 'state': 'diverged', 'ahead': 1, 'behind': 1})

    def test_feature_tracking_is_separate_from_main_and_worktrees_group(self):
        self.cmd('-C', str(self.local), 'switch', '-c', 'feature/working')
        self.commit(self.local, 'feature.txt', 'feature work')
        self.cmd('-C', str(self.local), 'push', str(self.remote), 'feature/working')
        self.cmd('-C', str(self.local), 'config', 'branch.feature/working.remote', 'origin')
        self.cmd('-C', str(self.local), 'config', 'branch.feature/working.merge', 'refs/heads/feature/working')
        self.cmd('-C', str(self.local), 'worktree', 'add', str(self.root / 'second'), 'main')
        self.remote_commit()
        self.fetch()
        group = repos.snapshot(self.root, self.state)['repositories'][0]
        self.assertEqual(len(group['checkouts']), 2)
        feature = next(c for c in group['checkouts'] if c['branch'] == 'feature/working')
        self.assertEqual(feature['tracked']['state'], 'current')
        self.assertEqual((feature['main']['ahead'], feature['main']['behind']), (1, 1))

    def test_failed_fetch_preserves_prior_observation_and_sanitizes_errors(self):
        self.fetch()
        before = repos.read_source(self.state, self.repo_key)
        normal = repos.git
        with patch.object(repos, 'git', side_effect=lambda path, *args, **kwargs: None if 'ls-remote' in args else normal(path, *args, **kwargs)):
            self.assertFalse(repos.fetch_repository(self.root, self.state, self.repo_key))
        after = repos.read_source(self.state, self.repo_key)
        self.assertEqual(after['checkedAt'], before['checkedAt'])
        self.assertEqual(after['tips'], before['tips'])
        self.assertIn('failed', after['notice'])

    def test_unknown_keys_never_fetch_and_paths_do_not_enter_snapshot(self):
        with patch.object(repos, 'git', wraps=repos.git) as observed:
            self.assertFalse(repos.fetch_repository(self.root, self.state, '../../escape'))
            self.assertFalse(any('fetch' in call.args for call in observed.call_args_list))
        self.fetch()
        value = json.dumps(repos.snapshot(self.root, self.state))
        self.assertNotIn(str(self.base), value)
        self.assertNotIn('remote.git', value)

    def test_missing_remote_branch_is_distinct_from_no_upstream(self):
        self.cmd('-C', str(self.local), 'switch', '-c', 'feature/no-counterpart')
        self.cmd('-C', str(self.local), 'config', 'branch.feature/no-counterpart.remote', 'origin')
        self.cmd('-C', str(self.local), 'config', 'branch.feature/no-counterpart.merge', 'refs/heads/gone')
        self.fetch()
        self.assertEqual(self.row()['tracked']['state'], 'remote-missing')
        self.cmd('-C', str(self.local), 'config', '--unset', 'branch.feature/no-counterpart.remote')
        self.assertEqual(self.row()['tracked']['state'], 'no-upstream')

    def feature(self):
        self.cmd('-C', str(self.local), 'switch', '-c', 'feature/work')
        self.commit(self.local, 'feature.txt', 'feature work')
        self.cmd('-C', str(self.local), 'push', str(self.remote), 'feature/work')
        self.cmd('-C', str(self.local), 'config', 'branch.feature/work.remote', 'origin')
        self.cmd('-C', str(self.local), 'config', 'branch.feature/work.merge', 'refs/heads/feature/work')

    def test_matching_branch_wins_over_main_upstream_without_changing_configuration(self):
        self.feature()
        self.cmd('-C', str(self.local), 'config', 'branch.feature/work.merge', 'refs/heads/main')
        self.remote_commit()
        self.fetch()
        row = self.row()
        self.assertEqual(row['tracked'], {'branch': 'feature/work', 'state': 'current', 'ahead': 0, 'behind': 0})
        self.assertEqual(row['upstream'], 'origin/main')
        self.assertEqual(self.cmd('-C', str(self.local), 'config', 'branch.feature/work.merge'), 'refs/heads/main')

    def test_configured_branch_is_discovered_when_its_local_remote_ref_is_missing(self):
        self.feature()
        self.cmd('-C', str(self.local), 'update-ref', '-d', 'refs/remotes/origin/feature/work')
        self.assertEqual(self.row()['upstream'], 'origin/feature/work')
        self.fetch()
        self.assertEqual(self.row()['tracked']['state'], 'current')

    def review_source(self, state, head=None):
        source = repos.read_source(self.state, self.repo_key)
        source.update(pullRequestsCheckedAt=repos.stamp(), pullRequests={'feature/work': {
            'number': 1, 'title': 'Feature work', 'url': 'https://github.com/fixture/project/pull/1',
            'state': state, 'head': head or self.cmd('-C', str(self.local), 'rev-parse', 'HEAD')}})
        repos.write_source(self.state, self.repo_key, source)

    def test_open_pr_merged_pr_and_post_merge_work_remain_distinct(self):
        self.feature()
        self.fetch()
        self.review_source('open')
        self.assertEqual(self.row()['branchStatus']['state'], 'open')
        self.review_source('merged')
        self.assertEqual(self.row()['branchStatus']['state'], 'merged')
        self.commit(self.local, 'later.txt', 'later work')
        self.assertEqual(self.row()['branchStatus']['state'], 'review')

    def test_main_and_incorporated_feature_need_no_pr(self):
        self.fetch()
        self.assertEqual(self.row()['branchStatus']['state'], 'main')
        self.cmd('-C', str(self.local), 'switch', '-c', 'feature/incorporated')
        self.assertEqual(self.row()['branchStatus']['state'], 'incorporated')
        self.cmd('-C', str(self.local), 'switch', '--detach')
        self.assertEqual(self.row()['branchStatus']['state'], 'snapshot')
        self.assertEqual(self.row()['tracked']['branch'], 'main')

    def test_unreviewed_feature_is_not_called_merged_when_lookup_is_unknown(self):
        self.feature()
        self.fetch()
        self.assertEqual(self.row()['branchStatus']['state'], 'review')
        source = repos.read_source(self.state, self.repo_key)
        source.pop('pullRequestsCheckedAt')
        repos.write_source(self.state, self.repo_key, source)
        self.assertEqual(self.row()['branchStatus']['state'], 'unknown')

    def test_failed_pr_lookup_retains_its_last_observation_time(self):
        self.feature()
        self.fetch()
        self.review_source('open')
        before = repos.read_source(self.state, self.repo_key)
        with patch.object(repos, 'pull_requests', return_value=None):
            self.fetch()
        after = repos.read_source(self.state, self.repo_key)
        self.assertEqual(after['pullRequestsCheckedAt'], before['pullRequestsCheckedAt'])
        self.assertEqual(after['pullRequests'], before['pullRequests'])

    def test_only_github_identities_are_accepted(self):
        self.assertEqual(repos.github_name('git@github.com:owner/repo.git'), 'owner/repo')
        self.assertEqual(repos.github_name('https://token@github.com/owner/repo.git'), 'owner/repo')
        for value in ['https://github.com.evil.test/o/r', 'file:///tmp/repo', 'ext::run-command', 'https://github.com/o/r?token=secret']:
            self.assertIsNone(repos.github_name(value))

    def test_configured_pruning_and_fetch_destinations_are_not_adopted(self):
        self.cmd('-C', str(self.local), 'config', 'fetch.prune', 'true')
        self.cmd('-C', str(self.local), 'config', 'fetch.pruneTags', 'true')
        self.cmd('-C', str(self.local), 'config', 'remote.origin.fetch', '+refs/heads/*:refs/heads/*')
        head = self.cmd('-C', str(self.local), 'rev-parse', 'HEAD')
        self.cmd('-C', str(self.local), 'update-ref', 'refs/remotes/origin/keep', head)
        self.cmd('-C', str(self.local), 'tag', 'keep-local-tag')
        self.remote_commit()
        self.fetch()
        self.assertEqual(self.cmd('-C', str(self.local), 'rev-parse', 'HEAD'), head)
        self.assertEqual(self.cmd('-C', str(self.local), 'rev-parse', 'refs/remotes/origin/keep'), head)
        self.assertEqual(self.cmd('-C', str(self.local), 'rev-parse', 'refs/tags/keep-local-tag'), head)


class RepositoryMetadataChecks(unittest.TestCase):
    def test_an_unqueried_branch_never_inherits_another_branches_review(self):
        row = {'branch': 'feature/new', 'head': 'a' * 40, 'key': 'b' * 24, 'main': {'ahead': None}}
        source = {'pullRequestsCheckedAt': repos.stamp(), 'pullRequests': {}}
        result = repos.branch_status({'path': Path('.')}, row, source, {})
        self.assertEqual(result['state'], 'unknown')
        self.assertIsNone(result['checkedAt'])
        source['pullRequests']['feature/new'] = None
        self.assertEqual(repos.branch_status({'path': Path('.')}, row, source, {})['state'], 'review')

    def test_lookup_uses_json_stdin_and_filters_other_repositories(self):
        branch = 'feature/"quoted'
        foreign = {'number': 9, 'title': 'Other work', 'url': 'https://github.com/other/project/pull/9',
                   'state': 'OPEN', 'headRefName': branch, 'headRefOid': 'a' * 40,
                   'headRepository': {'nameWithOwner': 'other/project'}}
        owned = {**foreign, 'number': 4, 'title': 'Local <work>',
                 'url': 'https://github.com/fixture/project/pull/4', 'headRepository': {'nameWithOwner': 'fixture/project'}}
        payload = {'data': {'repository': {'b0': {'nodes': [foreign, owned]}}}}
        response = SimpleNamespace(returncode=0, stdout=json.dumps(payload))
        with patch.object(repos.shutil, 'which', return_value='gh'), patch.object(repos.subprocess, 'run', return_value=response) as run:
            result = repos.pull_requests('fixture/project', {branch})
        self.assertEqual(result[branch]['number'], 4)
        self.assertEqual(result[branch]['state'], 'open')
        self.assertEqual(run.call_args.args[0], ['gh', 'api', 'graphql', '--input', '-'])
        self.assertIn(json.dumps(branch), json.loads(run.call_args.kwargs['input'])['query'])
        self.assertEqual(run.call_args.kwargs['timeout'], 25)

    def test_failed_or_oversized_metadata_never_becomes_an_empty_success(self):
        for response in [SimpleNamespace(returncode=1, stdout=''), SimpleNamespace(returncode=0, stdout=' ' * 1_048_577),
                         SimpleNamespace(returncode=0, stdout='{"errors":[{"message":"unavailable"}]}')]:
            with patch.object(repos.shutil, 'which', return_value='gh'), patch.object(repos.subprocess, 'run', return_value=response):
                self.assertIsNone(repos.pull_requests('fixture/project', {'feature/work'}))

    def test_empty_success_distinguishes_absent_pr_from_unavailable_lookup(self):
        response = SimpleNamespace(returncode=0, stdout='{"data":{"repository":{"b0":{"nodes":[]}}}}')
        with patch.object(repos.shutil, 'which', return_value='gh'), patch.object(repos.subprocess, 'run', return_value=response):
            self.assertEqual(repos.pull_requests('fixture/project', {'feature/work'}), {'feature/work': None})


class RemoteDiscoveryDeadlineChecks(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='repository-deadline-')
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve() / 'checkouts'
        self.state = Path(self.temp.name).resolve() / 'state'
        self.checkout = self.root / 'fixture-main'
        self.common = self.checkout / '.git'
        self.common.mkdir(parents=True)
        self.clock = 100.0
        self.authentication_seconds = 15.0
        self.lookup_seconds = 30.0
        self.calls = []
        self.tip = 'b' * 40
        self.repo_key = repos.key('fixture/project')
        self.entry = {'path': self.checkout, 'repo': 'fixture/project',
                      'common': str(self.common), 'key': self.repo_key, '_root': self.root}
        self.source = {'checkedAt': 'prior-success', 'defaultBranch': 'main', 'tips': {'main': 'a' * 40}}
        stack = ExitStack()
        self.addCleanup(stack.close)
        # Keep real admission, native store identities and dispatch/store locks.
        # Only this disposable checkout's Git metadata uses a synthetic transport,
        # leaving authentication and remote discovery on the timed transport below.
        import workspace_writer
        checkout_context = workspace_writer.checkout_context

        def metadata(path, *args):
            self.assertEqual(Path(path), self.checkout)
            if args == ('rev-parse', '--show-toplevel', '--path-format=absolute',
                        '--git-common-dir', '--absolute-git-dir'):
                return '\n'.join(map(str, (self.checkout, self.common, self.common)))
            self.assertEqual(args, ('config', '--get', 'remote.origin.url'))
            return 'https://github.com/fixture/project.git'

        def context(path, git=None):
            self.assertTrue(git is None or git is metadata or git is repos.git)
            return checkout_context(path, git=metadata)

        stack.enter_context(patch.object(workspace_writer, 'checkout_context', side_effect=context))
        stack.enter_context(patch.object(repos, 'discover', return_value=[self.entry]))
        stack.enter_context(patch.object(repos, 'status_rows', return_value=[{'branch': 'main', 'upstream': 'origin/main'}]))
        stack.enter_context(patch.object(repos, 'read_source', return_value=self.source))
        self.writer = stack.enter_context(patch.object(repos, 'write_source'))
        stack.enter_context(patch.object(repos, 'pull_requests', return_value=None))
        stack.enter_context(patch.object(repos.shutil, 'which', return_value='fixture-gh'))
        stack.enter_context(patch.object(repos, 'GIT_EXECUTABLE', 'fixture-git'))
        stack.enter_context(patch.object(repos.time, 'monotonic', side_effect=lambda: self.clock))
        stack.enter_context(patch.object(repos, 'run_bounded', side_effect=self.process))

    def process(self, argv, **kwargs):
        self.calls.append({'argv': list(argv), 'timeout': kwargs['timeout']})
        if argv[0] == 'fixture-gh':
            self.clock += self.authentication_seconds
            return SimpleNamespace(returncode=0, stdout='fixture_token\n')
        if 'ls-remote' in argv:
            seconds = self.lookup_seconds
            if seconds > kwargs['timeout']:
                self.clock += max(0, kwargs['timeout'])
                return None
            self.clock += seconds
            reply = f'ref: refs/heads/main\tHEAD\n{self.tip}\tHEAD\n{self.tip}\trefs/heads/main\n'
        else:
            reply = ''
        return SimpleNamespace(returncode=0, stdout=reply)

    def fetch(self):
        return repos.fetch_repository(self.root, self.state, self.repo_key)

    def test_slow_authenticated_discovery_uses_one_finite_allowance(self):
        self.assertTrue(self.fetch())
        lookup = next(call for call in self.calls if 'ls-remote' in call['argv'])
        self.assertEqual(self.calls[0]['timeout'], 60)
        self.assertEqual(lookup['timeout'], 45)
        self.assertEqual(self.authentication_seconds + lookup['timeout'], 60)
        self.assertEqual(sum('ls-remote' in call['argv'] for call in self.calls), 1)
        self.assertIsNone(self.writer.call_args.args[2]['notice'])

    def test_discovery_timeout_retains_the_last_success_without_fetching(self):
        self.lookup_seconds = 90
        self.assertFalse(self.fetch())
        self.assertEqual(self.clock, 160)
        self.assertEqual(self.source['checkedAt'], 'prior-success')
        self.assertEqual(self.source['tips'], {'main': 'a' * 40})
        self.assertIn('failed', self.writer.call_args.args[2]['notice'])
        self.assertFalse(any('fetch' in call['argv'] for call in self.calls))

    def test_exhausted_authentication_does_not_start_git_or_reset_the_deadline(self):
        self.authentication_seconds = 60
        self.assertFalse(self.fetch())
        self.assertEqual(self.clock, 160)
        self.assertEqual([call['argv'][0] for call in self.calls], ['fixture-gh'])
        self.assertEqual(self.source['checkedAt'], 'prior-success')


if __name__ == '__main__':
    unittest.main()
