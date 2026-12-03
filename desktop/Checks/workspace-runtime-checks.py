"""Runtime adoption, direct launch references and bounded loopback observations."""
from contextlib import ExitStack
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import shlex
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1] / 'worker'))
import workspace_migration_runtime as runtime
import workspace_activity as activity
import workspace_writer as writer


class RuntimeChecks(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='workspace-runtime-check-')
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name).resolve()
        self.root, self.state, self.package = [self.base / name for name in ('gh', 'state', 'package')]
        for path in (self.root, self.state, self.package / 'worker', self.package / 'companion' / 'worker'):
            path.mkdir(parents=True)
        self.common = self.root / 'project' / '.git'
        self.common.mkdir(parents=True)
        self.identity = writer.store_identity(self.common)
        self.context = ExitStack()
        self.addCleanup(self.context.close)
        self.context.enter_context(patch.object(runtime, '_package_root', return_value=self.package))
        self.context.enter_context(patch.object(activity, '_windows_argv', side_effect=shlex.split))
        for directory in (self.package / 'worker', self.package / 'companion' / 'worker'):
            for name in runtime.REQUIRED_WORKERS:
                (directory / name).write_bytes(b'# fixture protocol source\n')
        for name in ('build-info.json', 'WebTools.Desktop.exe', 'WebTools.Desktop.dll',
                     'companion/WebTools.Companion.exe', 'companion/WebTools.Companion.dll'):
            (self.package / name).write_bytes(b'fixture-binary-metadata')
        paths = runtime._bundle_paths(self.package, self.package / 'companion', self.package / 'companion' / 'worker')
        self.files = {key: {'sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'bytes': path.stat().st_size}
                      for key, path in paths.items()}
        self.witness = {'schemaVersion': 1, 'protocol': 1, 'state': 'observed', 'root': str(self.root),
            'stateDirectory': str(self.state), 'pid': 12345, 'processFileTime': '0000000000000080',
            'image': str(self.package / 'companion' / 'WebTools.Companion.exe'),
            'packageRoot': str(self.package), 'workerRoot': str(self.package / 'companion' / 'worker'),
            'files': self.files, 'port': 12345, 'source': {'schemaVersion': 1, 'sourceDirty': False,
                'sourceCommit': 'a' * 40, 'interfaceVersion': '26.24', 'usageInterface': True,
                'companionSha256': self.files['companion/WebTools.Companion.dll']['sha256']}}
        self.live = {'pid': 12345, 'creationFiletime': '128', 'image': self.witness['image']}
        self.mapping = {'oldRoots': [str(self.root / 'project')],
                        'newRoots': [str(self.root / 'project' / 'main')]}

    def assertBlocked(self, reason, function, *args):
        with self.assertRaises(runtime.RuntimeBlocked) as caught:
            function(*args)
        self.assertEqual(caught.exception.reason, reason)

    def test_frozen_bundle_and_process_identity(self):
        with patch.object(runtime, '_process_identity', return_value=self.live):
            self.assertEqual(runtime._verify_witness(self.witness, self.root, self.state)['interfaceVersion'], '26.24')
            self.witness['source']['interfaceVersion'] = '27.0'
            runtime._verify_witness(self.witness, self.root, self.state)
            self.witness['source']['sourceDirty'] = True
            self.assertBlocked('runtime-package-unverified', runtime._verify_witness, self.witness, self.root, self.state)
            self.witness['source']['sourceDirty'] = False
            (self.package / 'worker' / 'workspace_writer.py').write_bytes(b'changed')
            self.assertBlocked('runtime-bundle-changed', runtime._verify_witness, self.witness, self.root, self.state)

    def test_extra_file_and_reused_pid_are_not_adoption(self):
        with patch.object(runtime, '_process_identity', return_value={**self.live, 'creationFiletime': '129'}):
            self.assertBlocked('runtime-process-changed', runtime._verify_witness, self.witness, self.root, self.state)
        with patch.object(runtime, '_process_identity', return_value=self.live):
            (self.package / 'companion' / 'worker' / 'unrecorded.py').write_bytes(b'new')
            self.assertBlocked('runtime-bundle-changed', runtime._verify_witness, self.witness, self.root, self.state)

    def test_worker_copies_must_be_identical(self):
        path = self.package / 'worker' / 'workspace_writer.py'
        path.write_bytes(b'other coherent package copy')
        self.files['worker/workspace_writer.py'] = {'sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'bytes': path.stat().st_size}
        with patch.object(runtime, '_process_identity', return_value=self.live):
            self.assertBlocked('runtime-worker-copies-differ', runtime._verify_witness, self.witness, self.root, self.state)

    def test_task_lifecycle_support_must_be_part_of_the_running_package(self):
        for relative in ('worker/workspace_tasks.py', 'companion/worker/workspace_tasks.py'):
            (self.package / relative).unlink()
            del self.files[relative]
        with patch.object(runtime, '_process_identity', return_value=self.live):
            self.assertBlocked('runtime-worker-copies-differ', runtime._verify_witness,
                               self.witness, self.root, self.state)

    def test_versioned_python_and_legacy_children(self):
        for name in ('python.exe', 'pythonw.exe', 'python3.11.exe', 'pythonw3.11.exe'):
            self.assertTrue(runtime.PYTHON_IMAGE.fullmatch(name))
            for script in runtime.PRODUCER_SCRIPTS:
                row = {'Name': name, 'CommandLine': 'python ' + script + ' --once'}
                self.assertBlocked('producer-child-still-active', runtime._producer_record,
                                   self.root, self.state, [row], self.witness)
        self.assertEqual(runtime._producer_record(self.root, self.state, [], self.witness)['state'], 'absent')
        row = {'Name': 'pythonw3.11.exe', 'CommandLine': 'python poll_followup.py --daemon'}
        self.assertBlocked('runtime-binding-unavailable', runtime._producer_record,
                           self.root, self.state, [row], self.witness)
        for line in ('python -m sessions.tools.poll_followup --daemon',
                     'python -c "import sessions.tools.poll_followup"',
                     'python -mSESSIONS.TOOLS.POLL_FOLLOWUP --daemon',
                     'python -c"import sessions.tools.poll_followup"'):
            row['CommandLine'] = line
            self.assertBlocked('producer-entry-unverified', runtime._producer_record,
                               self.root, self.state, [row], self.witness)

    def test_unsettled_record_refuses_without_age_override(self):
        directory = self.state / 'workspace-producers'
        directory.mkdir()
        value = {'schemaVersion': 1, 'protocol': 1, 'producer': 'web-tools-private/poll_followup',
                 'root': str(self.root), 'state': str(self.state), 'rootIdentity': writer.store_identity(self.root),
                 'jobs': [{'state': 'unsettled', 'ageDays': 999}], 'holderState': 'stopped'}
        (directory / 'private-poller.json').write_text(json.dumps(value), encoding='utf-8')
        self.assertBlocked('producer-operation-unsettled', runtime._producer_record,
                           self.root, self.state, [], self.witness)

    def producer_fixture(self, holder='idle'):
        tools = self.base / 'private-pin' / 'sessions' / 'tools'
        tools.mkdir(parents=True, exist_ok=True)
        names = {}
        for name in ('poll_followup.py', 'workspace_writer_bridge.py', 'workspace_writer_terminal.py',
                     'gemini_followup.py', 'errand_runner.py', 'watch_scan.py', 'schedule_runner.py'):
            raw = ('# pinned fixture ' + name + '\n').encode()
            (tools / name).write_bytes(raw)
            names[name] = hashlib.sha256(raw).hexdigest()
        parent = {'pid': 24680, 'creationFiletime': '256', 'image': str(self.base / 'python.exe')}
        module = Path(self.witness['workerRoot']) / 'workspace_writer.py'
        value = {'schemaVersion': 1, 'protocol': 1, 'producer': 'web-tools-private/poll_followup',
            'root': str(self.root), 'state': str(self.state), 'rootIdentity': writer.store_identity(self.root),
            'jobs': [], 'holderState': holder, 'parent': parent, 'sessionId': 'fixture-private-parent',
            'namespace': str(self.state / 'workspace-dispatch.lock'), 'installedProtocolPath': str(module),
            'installedProtocolSha256': hashlib.sha256(module.read_bytes()).hexdigest(),
            'toolsDirectory': str(tools), 'sourceFiles': names, 'dispatcherSource': str(tools / 'poll_followup.py')}
        (tools / '.workspace-parent-pin.json').write_text(json.dumps(
            {'sessionId': value['sessionId'], 'parent': parent, 'sourceFiles': names}), encoding='utf-8')
        directory = self.state / 'workspace-producers'
        directory.mkdir(exist_ok=True)
        record = directory / 'private-poller.json'
        record.write_text(json.dumps(value), encoding='utf-8')
        rows = [] if holder == 'stopped' else [{'Name': 'python.exe', 'ProcessId': parent['pid'],
            'CreationFiletime': parent['creationFiletime'],
            'CommandLine': 'python ' + shlex.quote(value['dispatcherSource']) + ' --daemon'}]
        def processes(pid):
            return self.live if pid == self.live['pid'] else parent if pid == parent['pid'] and holder == 'idle' else None
        return value, record, rows, processes

    def test_registered_producer_accepts_exact_verified_companion_protocol(self):
        for holder in ('idle', 'stopped'):
            with self.subTest(holder=holder):
                _value, _record, rows, processes = self.producer_fixture(holder)
                with patch.object(runtime, '_process_identity', side_effect=processes):
                    runtime._verify_witness(self.witness, self.root, self.state)
                    result = runtime._producer_record(self.root, self.state, rows, self.witness)
                self.assertEqual(result['state'], holder)
                self.assertEqual(result['verifiedParents'], 1 if holder == 'idle' else 0)

    def test_byte_identical_protocol_mirror_is_not_the_registered_companion_path(self):
        value, record, rows, processes = self.producer_fixture()
        mirror = self.package / 'worker' / 'workspace_writer.py'
        self.assertEqual(mirror.read_bytes(), Path(value['installedProtocolPath']).read_bytes())
        value['installedProtocolPath'] = str(mirror)
        record.write_text(json.dumps(value), encoding='utf-8')
        with patch.object(runtime, '_process_identity', side_effect=processes):
            runtime._verify_witness(self.witness, self.root, self.state)
            self.assertBlocked('producer-code-changed', runtime._producer_record,
                               self.root, self.state, rows, self.witness)

    def test_verified_protocol_path_preserves_native_generation_and_source_pin_gates(self):
        value, _record, rows, processes = self.producer_fixture()
        with patch.object(runtime, '_process_identity', side_effect=lambda pid:
                {**processes(pid), 'creationFiletime': '257'} if pid == value['parent']['pid'] else processes(pid)):
            self.assertBlocked('producer-process-changed', runtime._producer_record,
                               self.root, self.state, rows, self.witness)
        (Path(value['toolsDirectory']) / 'errand_runner.py').write_bytes(b'# changed pinned source\n')
        with patch.object(runtime, '_process_identity', side_effect=processes):
            self.assertBlocked('producer-code-changed', runtime._producer_record,
                               self.root, self.state, rows, self.witness)

    def test_only_current_companion_children_are_public_adoption(self):
        script = self.package / 'companion' / 'worker' / 'workspace_writer.py'
        row = {'ProcessId': 98765, 'ParentProcessId': self.witness['pid'], 'Name': 'python3.11.exe', 'CreationFiletime': '129',
               'CommandLine': 'python ' + shlex.quote(str(script))}
        with patch.object(runtime, '_process_identity', return_value={'pid': 98765, 'creationFiletime': '129'}):
            self.assertEqual(runtime._public_workers([row], self.witness)['verifiedCurrentChildren'], [98765])
            row['ParentProcessId'] = 123
            self.assertBlocked('public-worker-still-active', runtime._public_workers, [row], self.witness)
        row['ParentProcessId'] = self.witness['pid']
        with patch.object(runtime, '_process_identity', return_value={'pid': 98765, 'creationFiletime': '127'}):
            self.assertBlocked('public-worker-still-active', runtime._public_workers, [row], self.witness)
        row['CommandLine'] = 'python ' + shlex.quote(str(self.base / 'old-package' / 'repositories.py'))
        self.assertBlocked('public-worker-still-active', runtime._public_workers, [row], self.witness)
        row['CommandLine'] = 'python -m repositories --fetch all'
        self.assertBlocked('public-worker-still-active', runtime._public_workers, [row], self.witness)
        row['CommandLine'] = 'python repositories.py --fetch all'
        self.assertBlocked('public-worker-still-active', runtime._public_workers, [row], self.witness)
        for line in ('python -mREPOSITORIES --fetch all', 'python -c"import local_activity"'):
            row['CommandLine'] = line
            self.assertBlocked('public-worker-still-active', runtime._public_workers, [row], self.witness)
        for script in ('workspace_writer.py', 'workspace_family_migration.py', 'workspace_migration.py', 'workspace_tasks.py'):
            for argument in (script, str(self.base / 'old-package' / script)):
                row['CommandLine'] = 'python ' + shlex.quote(argument)
                self.assertBlocked('public-worker-still-active', runtime._public_workers, [row], self.witness)
        for line in ('python -m workspace_tasks create', 'python -c"import workspace_tasks"'):
            row['CommandLine'] = line
            self.assertBlocked('public-worker-still-active', runtime._public_workers, [row], self.witness)

    def test_unattributed_git_is_not_drained_by_protocol_locks(self):
        current = {'pid': os.getpid(), 'creationFiletime': '100', 'image': 'python.exe'}
        parent = {'pid': 24680, 'creationFiletime': '110', 'image': 'python.exe'}
        child = {'pid': 24681, 'creationFiletime': '120', 'image': 'git.exe'}
        identities = {current['pid']: current, parent['pid']: parent, child['pid']: child}
        row = {'Name': 'git.exe', 'ProcessId': child['pid'], 'ParentProcessId': parent['pid'], 'CreationFiletime': '120'}
        with patch.object(runtime, '_process_identity', side_effect=lambda pid: identities.get(pid)):
            self.assertBlocked('git-process-still-active', runtime._git_processes, [row], {})
            self.assertEqual(runtime._git_processes([row], {'identities': {str(parent['pid']): parent}})['attributedCurrentProcesses'], [child['pid']])
            row['CreationFiletime'] = '119'
            self.assertBlocked('git-process-unverified', runtime._git_processes, [row], {'identities': {str(parent['pid']): parent}})
            row['CreationFiletime'] = '120'
            identities[parent['pid']] = {**parent, 'creationFiletime': '130'}
            self.assertBlocked('git-process-unverified', runtime._git_processes, [row], {'identities': {str(parent['pid']): parent}})

    def test_launch_handoff_is_bounded_private_and_component_aware(self):
        entry = {'kind': 'startup', 'id': 'private shortcut', 'enabled': True,
                 'target': 'python.exe', 'arguments': '"' + str(self.root / 'project' / 'run.py') + '" SECRET',
                 'workingDirectory': str(self.root / 'project')}
        with patch.object(runtime, '_executable_bindings', return_value=[entry]):
            result = runtime._binding_inventory(self.root, self.state, self.mapping, [], self.witness, {})
            self.assertEqual(len(result['handoff']), 1)
            self.assertNotIn('SECRET', json.dumps(result))
            self.assertNotIn('private shortcut', json.dumps(result))
            entry['arguments'] = str(self.root / 'project-sibling' / 'run.py')
            entry['workingDirectory'] = ''
            self.assertEqual(runtime._binding_inventory(self.root, self.state, self.mapping, [], self.witness, {})['handoff'], [])

    def test_scheduled_writer_requires_explicit_handoff(self):
        entry = {'kind': 'task', 'id': 'job', 'enabled': True, 'target': 'python.exe',
                 'arguments': '"' + str(self.root / 'project' / 'run.py') + '"', 'workingDirectory': ''}
        with patch.object(runtime, '_executable_bindings', return_value=[entry]):
            self.assertBlocked('scheduled-binding-requires-handoff', runtime._binding_inventory,
                               self.root, self.state, self.mapping, [], self.witness, {})
            entry['enabled'] = False
            self.assertEqual(len(runtime._binding_inventory(self.root, self.state, self.mapping, [], self.witness, {})['handoff']), 1)

    def test_new_nested_target_is_complete_only_after_actual_placement(self):
        entry = {'kind': 'startup', 'id': 'job', 'enabled': True, 'target': 'python.exe',
                 'arguments': '"' + str(self.root / 'project' / 'main' / 'run.py') + '"', 'workingDirectory': ''}
        with patch.object(runtime, '_executable_bindings', return_value=[entry]):
            self.assertEqual(len(runtime._binding_inventory(self.root, self.state, self.mapping, [], self.witness, {})['handoff']), 1)
            self.mapping['currentRoots'] = self.mapping['newRoots']
            self.assertEqual(runtime._binding_inventory(self.root, self.state, self.mapping, [], self.witness, {})['handoff'], [])
            entry['workingDirectory'] = str(self.root / 'project')
            self.assertEqual(len(runtime._binding_inventory(self.root, self.state, self.mapping, [], self.witness, {})['handoff']), 1)
            entry['kind'] = 'task'
            self.assertBlocked('scheduled-binding-requires-handoff', runtime._binding_inventory,
                               self.root, self.state, self.mapping, [], self.witness, {})

    def test_old_daemon_startup_is_not_a_qualified_parent(self):
        entry = {'kind': 'startup', 'id': 'daemon', 'enabled': True, 'target': 'pythonw.exe',
                 'arguments': '"' + str(self.root / 'private' / 'poll_followup.py') + '" --daemon', 'workingDirectory': ''}
        with patch.object(runtime, '_executable_bindings', return_value=[entry]):
            self.assertBlocked('producer-startup-uncoordinated', runtime._binding_inventory,
                               self.root, self.state, self.mapping, [], self.witness, {})
            result = runtime._binding_inventory(self.root, self.state, self.mapping, [], self.witness,
                                               {'entry': str(self.root / 'private' / 'poll_followup.py')})
            self.assertEqual(result['handoff'], [])

    def test_saved_aliases_only_add_refusal_matches(self):
        before = self.mapping['oldRoots'][0]
        alias = str(self.root / 'PROJEC~1')
        self.mapping['priorEvidence'] = {'evidence': {'bindings': {'aliases': {before: [alias]}}}}
        entry = {'kind': 'task', 'id': 'job', 'enabled': True, 'target': 'python.exe',
                 'arguments': '"' + alias + '/run.py"', 'workingDirectory': ''}
        with patch.object(runtime, '_executable_bindings', return_value=[entry]):
            self.assertBlocked('scheduled-binding-requires-handoff', runtime._binding_inventory,
                               self.root, self.state, self.mapping, [], self.witness, {})
        self.mapping['priorEvidence'] = {'evidence': 'malformed'}
        self.assertBlocked('executable-binding-map-unavailable', runtime._binding_inventory,
                           self.root, self.state, self.mapping, [], self.witness, {})

    def test_wsl_scheduled_reference_requires_handoff_while_wsl_is_stopped(self):
        native = 'C:/workspace/gh/project'
        self.assertIn('/mnt/c/workspace/gh/project', runtime._detection_aliases(native))
        before = self.mapping['oldRoots'][0]
        self.mapping['priorEvidence'] = {'evidence': {'bindings': {'aliases': {before: ['/mnt/c/workspace/gh/project']}}}}
        entry = {'kind': 'task', 'id': 'WSL task', 'enabled': True, 'target': 'wsl.exe',
                 'arguments': '--cd /mnt/c/workspace/gh/project python tool.py', 'workingDirectory': ''}
        with patch.object(runtime, '_executable_bindings', return_value=[entry]):
            self.assertBlocked('scheduled-binding-requires-handoff', runtime._binding_inventory,
                               self.root, self.state, self.mapping, [], self.witness, {})

    def test_complete_attestation_challenges_real_held_locks(self):
        observed = self.witness
        (self.state / 'workspace-runtime.json').write_text(json.dumps(observed), encoding='utf-8')
        (self.state / 'companion-access.json').write_text(json.dumps({'LocalToken': 'x' * 64}), encoding='utf-8')
        requests = []
        def reading(port, token, path):
            self.assertEqual(port, observed['port'])
            self.assertEqual(token, 'x' * 64)
            requests.append(path)
            if path == '/api/v1/workspace/protocol':
                return observed
            return {'schemaVersion': 1, 'protocol': 1, 'witness': observed,
                    'probe': writer.probe_locks(self.root, self.state, self.identity)}
        for name, value in (('_get', reading), ('_process_identity', lambda _: self.live),
                            ('_windows_snapshot', lambda: [{'Name': 'WebTools.Companion.exe'}]),
                            ('_wsl_idle', lambda _: {'runningDistributions': 0}),
                            ('_executable_bindings', lambda: [])):
            self.context.enter_context(patch.object(runtime, name, side_effect=value))
        with writer.dispatch_barrier(self.root, self.state) as dispatch:
            with writer.family_writer_lock(self.state, self.identity, dispatch=dispatch) as lease:
                request = {**self.mapping, 'commonStoreIdentity': self.identity, 'currentCommonPath': str(self.common)}
                result = runtime._attest(self.root, self.state, request, dispatch, lease)
                self.assertTrue(result['allow'])
                self.assertTrue(result['evidence']['dispatchExclusiveObserved'])
                self.assertEqual(len(requests), 2)
                self.assertNotIn('x' * 64, json.dumps(result))

    def test_loopback_get_never_redirects_or_uses_proxy(self):
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass
            def do_GET(self):
                if self.path == '/redirect':
                    self.send_response(302); self.send_header('Location', '/secret'); self.end_headers()
                else:
                    self.send_response(200); self.end_headers()
                    self.wfile.write(json.dumps({'authorized': self.headers.get('Authorization') == 'Bearer ' + 'x' * 64}).encode())
        server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        with patch.dict(os.environ, {'http_proxy': 'http://127.0.0.1:1', 'no_proxy': ''}):
            self.assertTrue(runtime._get(server.server_port, 'x' * 64, '/observe')['authorized'])
            self.assertBlocked('runtime-probe-unavailable', runtime._get, server.server_port, 'x' * 64, '/redirect')
        self.assertBlocked('runtime-access-unavailable', runtime._get, server.server_port, 'x\n' * 32, '/observe')


if __name__ == '__main__':
    unittest.main(verbosity=2)
