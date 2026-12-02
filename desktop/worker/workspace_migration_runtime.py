"""Read-only native runtime and executable-binding evidence for migration.

The dispatch barrier is real OS coordination. Provider activity is checked by
the mover independently. Saved app bookmarks are recorded handoff actions,
never an assertion that a session is idle.
"""
from contextlib import contextmanager
import ctypes
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys
from urllib import error as http_error, parse, request as http

from repository_process import run_bounded

PROTOCOL = 1
MAX_JSON = 524_288
MAX_FILE = 16 * 1024 * 1024
MAX_BUNDLE = 64 * 1024 * 1024
SHA = re.compile(r'[a-f0-9]{64}')
SOURCE_SHA = re.compile(r'[a-f0-9]{40}(?:[a-f0-9]{24})?')
PYTHON_IMAGE = re.compile(r'pythonw?(?:[0-9]+(?:\.[0-9]+)*)?\.exe', re.I)
PRODUCER_SCRIPTS = frozenset(('poll_followup.py', 'watch_scan.py', 'schedule_runner.py',
                              'gemini_followup.py', 'errand_runner.py'))
PUBLIC_WRITERS = frozenset(('repositories.py', 'repository_sync.py', 'lenovo_inventory.py',
                            'local_activity.py', 'local_session_backfill.py', 'local_session_store.py',
                            'workspace_writer.py', 'workspace_migration.py', 'workspace_family_migration.py',
                            'workspace_tasks.py'))
REQUIRED_WORKERS = ('workspace_writer.py', 'workspace_layout.py', 'repositories.py',
                    'repository_sync.py', 'lenovo_inventory.py', 'local_activity.py',
                    'repository_process.py', 'workspace_migration_runtime.py',
                    'workspace_migration.py', 'workspace_family.py',
                    'workspace_family_migration.py', 'workspace_tasks.py')


class RuntimeBlocked(Exception):
    def __init__(self, reason):
        super().__init__(reason)
        self.reason = reason


def _writer():
    import workspace_writer
    return workspace_writer


def _plain(path, *, file=False):
    path = Path(path)
    if not path.is_absolute():
        raise RuntimeBlocked('runtime-binding-unavailable')
    try:
        for parent in (path.parent, *path.parent.parents):
            info = parent.lstat()
            if not stat.S_ISDIR(info.st_mode) or stat.S_ISLNK(info.st_mode) or getattr(info, 'st_file_attributes', 0) & 0x400:
                raise RuntimeBlocked('runtime-binding-unavailable')
        info = path.lstat()
        if stat.S_ISLNK(info.st_mode) or getattr(info, 'st_file_attributes', 0) & 0x400:
            raise RuntimeBlocked('runtime-binding-unavailable')
        if not (stat.S_ISREG(info.st_mode) if file else stat.S_ISDIR(info.st_mode)):
            raise RuntimeBlocked('runtime-binding-unavailable')
        return path.resolve()
    except (OSError, ValueError, RuntimeError):
        raise RuntimeBlocked('runtime-binding-unavailable') from None


def _bytes(path, limit=MAX_JSON):
    path = _plain(path, file=True)
    before = path.stat()
    if before.st_size > limit:
        raise RuntimeBlocked('runtime-evidence-limit')
    with path.open('rb') as stream:
        raw = stream.read(limit + 1)
    after = path.lstat()
    fingerprint = lambda item: (item.st_dev, item.st_ino, item.st_size, item.st_mtime_ns)
    if len(raw) > limit or fingerprint(before) != fingerprint(after) or stat.S_ISLNK(after.st_mode) or getattr(after, 'st_file_attributes', 0) & 0x400:
        raise RuntimeBlocked('runtime-evidence-changed')
    return raw


def _json_file(path):
    try:
        value = json.loads(_bytes(path).decode('utf-8-sig'))
    except (ValueError, UnicodeError, RecursionError):
        raise RuntimeBlocked('runtime-evidence-unavailable') from None
    if not isinstance(value, dict):
        raise RuntimeBlocked('runtime-evidence-unavailable')
    return value


def _same(left, right):
    try:
        return _writer().store_identity(_plain(left)) == _writer().store_identity(_plain(right))
    except (OSError, ValueError, TypeError, RuntimeBlocked, _writer().WriterBlocked):
        return False


class _NoRedirect(http.HTTPRedirectHandler):
    def redirect_request(self, *_args, **_kwargs):
        return None


def _get(port, token, path):
    if type(port) is not int or not 1024 <= port <= 65535 or not isinstance(token, str) or not 32 <= len(token) <= 512 or any(ord(char) < 33 or ord(char) > 126 for char in token):
        raise RuntimeBlocked('runtime-access-unavailable')
    opener = http.build_opener(http.ProxyHandler({}), _NoRedirect())
    message = http.Request('http://127.0.0.1:' + str(port) + path,
                           headers={'Authorization': 'Bearer ' + token, 'Accept': 'application/json'})
    try:
        with opener.open(message, timeout=15) as response:
            if response.status != 200:
                raise RuntimeBlocked('runtime-probe-unavailable')
            raw = response.read(MAX_JSON + 1)
        if len(raw) > MAX_JSON:
            raise RuntimeBlocked('runtime-evidence-limit')
        value = json.loads(raw)
    except RuntimeBlocked:
        raise
    except http_error.HTTPError as error:
        error.close()
        raise RuntimeBlocked('runtime-probe-unavailable') from None
    except (OSError, ValueError, UnicodeError, RecursionError):
        raise RuntimeBlocked('runtime-probe-unavailable') from None
    if not isinstance(value, dict):
        raise RuntimeBlocked('runtime-probe-unavailable')
    return value


def _process_identity(pid):
    if os.name != 'nt' or type(pid) is not int or pid <= 0:
        raise RuntimeBlocked('runtime-process-unavailable')
    from ctypes import wintypes
    kernel = ctypes.WinDLL('kernel32', use_last_error=True)
    kernel.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    kernel.OpenProcess.restype = wintypes.HANDLE
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    kernel.GetProcessTimes.argtypes = [wintypes.HANDLE] + [ctypes.POINTER(wintypes.FILETIME)] * 4
    kernel.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
    kernel.GetExitCodeProcess.argtypes = [wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD)]
    handle = kernel.OpenProcess(0x1000, False, pid)
    if not handle:
        if ctypes.get_last_error() in (87, 1168):
            return None
        raise RuntimeBlocked('runtime-process-unavailable')
    try:
        values = [wintypes.FILETIME() for _ in range(4)]
        status = wintypes.DWORD()
        length = wintypes.DWORD(32768)
        image = ctypes.create_unicode_buffer(length.value)
        if not kernel.GetProcessTimes(handle, *(ctypes.byref(item) for item in values)) or not kernel.GetExitCodeProcess(handle, ctypes.byref(status)) or not kernel.QueryFullProcessImageNameW(handle, 0, image, ctypes.byref(length)):
            raise RuntimeBlocked('runtime-process-unavailable')
        if status.value != 259:
            return None
        created = (values[0].dwHighDateTime << 32) | values[0].dwLowDateTime
        return {'pid': pid, 'creationFiletime': str(created), 'image': str(_plain(Path(image.value).parent) / Path(image.value).name)}
    finally:
        kernel.CloseHandle(handle)


def _package_root():
    # Match the installed application, not a caller's cwd or provider HOME.
    if os.name != 'nt':
        raise RuntimeBlocked('runtime-platform-unavailable')
    buffer = ctypes.create_unicode_buffer(32768)
    if ctypes.windll.shell32.SHGetFolderPathW(None, 0x001C, None, 0, buffer) != 0:
        raise RuntimeBlocked('runtime-binding-unavailable')
    return _plain(Path(buffer.value) / 'Programs' / 'WebToolsDesktop')


def _bundle_paths(package, basis, worker):
    result = {package / 'build-info.json'}
    for directory in {package, basis}:
        for pattern in ('*.dll', '*.exe', '*.runtimeconfig.json', '*.deps.json'):
            result.update(directory.glob(pattern))
    for directory in {worker, package / 'worker'}:
        if directory.is_dir():
            _plain(directory)
            result.update(directory.glob('*.py'))
    if not 5 <= len(result) <= 256:
        raise RuntimeBlocked('runtime-bundle-unavailable')
    return {path.relative_to(package).as_posix(): path for path in result}


def _verify_witness(value, root, state):
    if not isinstance(value, dict) or value.get('schemaVersion') != 1 or value.get('protocol') != PROTOCOL or value.get('state') != 'observed' or not _same(value.get('root', ''), root) or not _same(value.get('stateDirectory', ''), state):
        raise RuntimeBlocked('runtime-adoption-unavailable')
    package = _package_root()
    if not _same(value.get('packageRoot', ''), package):
        raise RuntimeBlocked('runtime-binding-unavailable')
    basis = _plain(package / 'companion')
    worker = _plain(value.get('workerRoot', ''))
    if not _same(worker, basis / 'worker'):
        raise RuntimeBlocked('runtime-binding-unavailable')
    process = _process_identity(value.get('pid'))
    try:
        expected_creation = str(int(value.get('processFileTime', ''), 16))
    except (ValueError, TypeError):
        raise RuntimeBlocked('runtime-process-unavailable') from None
    if not process or process['creationFiletime'] != expected_creation or not _same(Path(process['image']).parent, basis) or Path(process['image']).name.casefold() != 'webtools.companion.exe' or os.path.normcase(process['image']) != os.path.normcase(str(value.get('image', ''))):
        raise RuntimeBlocked('runtime-process-changed')
    source = value.get('source')
    version = str(source.get('interfaceVersion', '')) if isinstance(source, dict) else ''
    if not isinstance(source, dict) or source.get('schemaVersion') != 1 or source.get('sourceDirty') is not False or not isinstance(source.get('sourceCommit'), str) or not SOURCE_SHA.fullmatch(source['sourceCommit']) or source.get('usageInterface') is not True or not re.fullmatch(r'[0-9]+\.[0-9]+', version) or tuple(map(int, version.split('.'))) < (26, 24):
        raise RuntimeBlocked('runtime-package-unverified')
    files = value.get('files')
    actual = _bundle_paths(package, basis, worker)
    if not isinstance(files, dict) or set(files) != set(actual):
        raise RuntimeBlocked('runtime-bundle-changed')
    total = 0
    for relative, path in actual.items():
        expected = files[relative]
        if not isinstance(expected, dict) or not isinstance(expected.get('sha256'), str) or not SHA.fullmatch(expected['sha256']) or type(expected.get('bytes')) is not int:
            raise RuntimeBlocked('runtime-bundle-unavailable')
        raw = _bytes(path, MAX_FILE)
        total += len(raw)
        if total > MAX_BUNDLE or len(raw) != expected['bytes'] or hashlib.sha256(raw).hexdigest() != expected['sha256']:
            raise RuntimeBlocked('runtime-bundle-changed')
    for name in REQUIRED_WORKERS:
        left, right = files.get('worker/' + name), files.get('companion/worker/' + name)
        if not left or not right or left != right:
            raise RuntimeBlocked('runtime-worker-copies-differ')
    if source.get('companionSha256') != files.get('companion/WebTools.Companion.dll', {}).get('sha256'):
        raise RuntimeBlocked('runtime-package-unverified')
    return {'pid': process['pid'], 'creationFiletime': expected_creation,
            'sourceCommit': source['sourceCommit'], 'interfaceVersion': source['interfaceVersion'],
            'bundleDigest': hashlib.sha256(json.dumps(files, sort_keys=True, separators=(',', ':')).encode()).hexdigest()}


def _windows_snapshot():
    script = r'''
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)
try {
  $names=@('WebTools.Companion.exe','WebTools.Desktop.exe','git.exe','wsl.exe','wslhost.exe','vmmemWSL')
  $rows=@(Get-CimInstance Win32_Process -OperationTimeoutSec 5 | Where-Object {$_.Name -in $names -or $_.Name -match '^pythonw?([0-9]+(\.[0-9]+)*)?\.exe$'} | Select-Object ProcessId,ParentProcessId,Name,ExecutablePath,CommandLine,@{n='CimCreationFiletime';e={$_.CreationDate.ToUniversalTime().ToFileTimeUtc().ToString()}})
  ConvertTo-Json -InputObject $rows -Compress -Depth 4
} catch { 'null' }
'''
    result = run_bounded(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', script], timeout=20, max_output=MAX_JSON)
    try:
        rows = json.loads(result.stdout) if result is not None and result.returncode == 0 else None
    except (ValueError, TypeError, RecursionError):
        rows = None
    if not isinstance(rows, list) or len(rows) > 4096 or any(not isinstance(row, dict) for row in rows):
        raise RuntimeBlocked('runtime-process-unavailable')
    observed = []
    for row in rows:
        live = _process_identity(row.get('ProcessId'))
        if live is None:
            continue
        try:
            # CIM carries microsecond creation precision; pin the exact native
            # identity only after the original CIM observation matches it.
            same_creation = int(live['creationFiletime']) // 10 == int(row.get('CimCreationFiletime', '')) // 10
        except (ValueError, TypeError):
            same_creation = False
        if not same_creation or Path(live['image']).name.casefold() != str(row.get('Name', '')).casefold():
            raise RuntimeBlocked('runtime-process-changed')
        row['CreationFiletime'] = live['creationFiletime']
        observed.append(row)
    return observed


def _python_payloads(arguments):
    modules, code = [], []
    for index, argument in enumerate(arguments):
        for option, result in (('-m', modules), ('-c', code)):
            if argument == option and index + 1 < len(arguments):
                result.append(arguments[index + 1])
            elif argument.startswith(option) and len(argument) > 2:
                result.append(argument[2:])
    return modules, code


def _named_python_entry(arguments, names):
    stems = {name[:-3].casefold() for name in names}
    modules, code = _python_payloads(arguments)
    return any(module.casefold().split('.')[-1] in stems for module in modules) or any(
        re.search(r'\b' + re.escape(stem) + r'\b', payload.casefold()) for stem in stems for payload in code)


def _wsl_idle(rows):
    if any(str(row.get('Name', '')).casefold() in ('wsl.exe', 'wslhost.exe', 'vmmemwsl') for row in rows):
        raise RuntimeBlocked('wsl-writer-unverified')
    executable = Path(os.environ.get('SystemRoot', r'C:\Windows')) / 'System32' / 'wsl.exe'
    if not executable.is_file():
        return {'runningDistributions': 0, 'installed': False}
    # Microsoft Learn: windows/wsl/basic-commands documents --list --running --quiet.
    result = run_bounded([str(executable), '--list', '--running', '--quiet'], timeout=20, max_output=16384)
    if result is None or result.returncode != 0 or not isinstance(result.stdout, str):
        raise RuntimeBlocked('wsl-writer-unverified')
    if result.stdout.replace('\x00', '').lstrip('\ufeff').strip():
        raise RuntimeBlocked('wsl-writer-unverified')
    return {'runningDistributions': 0, 'installed': True}


def _producer_record(root, state, rows, witness):
    import workspace_activity
    candidates = []
    for row in rows:
        if not PYTHON_IMAGE.fullmatch(str(row.get('Name', ''))):
            continue
        line = row.get('CommandLine')
        if not isinstance(line, str):
            raise RuntimeBlocked('producer-process-unverified')
        try:
            arguments = workspace_activity._windows_argv(line)
        except (workspace_activity.EvidenceError, OSError, ValueError, TypeError):
            raise RuntimeBlocked('producer-process-unverified') from None
        if _named_python_entry(arguments, PRODUCER_SCRIPTS):
            raise RuntimeBlocked('producer-entry-unverified')
        scripts = {Path(argument.replace('\\', '/')).name.casefold() for argument in arguments} & PRODUCER_SCRIPTS
        if scripts:
            if scripts != {'poll_followup.py'} or '--daemon' not in arguments:
                # While the exclusive dispatch barrier is held no protocol child
                # can be running. An old or standalone producer is not covered.
                raise RuntimeBlocked('producer-child-still-active')
            candidates.append(row)
    path = Path(state) / 'workspace-producers' / 'private-poller.json'
    if not candidates and not os.path.lexists(path):
        if os.path.lexists(path.parent):
            _plain(path.parent)
        return {'state': 'absent', 'verifiedParents': 0}
    value = _json_file(path)
    if value.get('schemaVersion') != 1 or value.get('protocol') != PROTOCOL or value.get('producer') != 'web-tools-private/poll_followup' or not _same(value.get('root', ''), root) or not _same(value.get('state', ''), state) or value.get('rootIdentity') != _writer().store_identity(root):
        raise RuntimeBlocked('producer-adoption-unverified')
    if value.get('jobs') != [] or value.get('holderState') not in ('idle', 'stopped'):
        raise RuntimeBlocked('producer-operation-unsettled')
    parent = value.get('parent')
    if not isinstance(parent, dict):
        raise RuntimeBlocked('producer-adoption-unverified')
    namespace = _plain(Path(value.get('namespace', '')).parent) / Path(value.get('namespace', '')).name
    if namespace != Path(state) / 'workspace-dispatch.lock':
        raise RuntimeBlocked('producer-namespace-changed')
    module = _plain(value.get('installedProtocolPath', ''), file=True)
    # _attest verified the complete witness and its companion worker root.
    expected_module = _plain(Path(witness.get('workerRoot', '')) / 'workspace_writer.py', file=True)
    if module != expected_module or hashlib.sha256(_bytes(module, MAX_FILE)).hexdigest() != value.get('installedProtocolSha256'):
        raise RuntimeBlocked('producer-code-changed')
    tools = _plain(value.get('toolsDirectory', ''))
    names = value.get('sourceFiles')
    required = {'poll_followup.py', 'workspace_writer_bridge.py', 'workspace_writer_terminal.py',
                'gemini_followup.py', 'errand_runner.py', 'watch_scan.py', 'schedule_runner.py'}
    if not isinstance(names, dict) or set(names) != required:
        raise RuntimeBlocked('producer-code-unverified')
    for name, digest in names.items():
        if not isinstance(digest, str) or not SHA.fullmatch(digest) or hashlib.sha256(_bytes(tools / name, MAX_FILE)).hexdigest() != digest:
            raise RuntimeBlocked('producer-code-changed')
    marker = _json_file(tools / '.workspace-parent-pin.json')
    if marker.get('sessionId') != value.get('sessionId') or marker.get('parent') != parent or marker.get('sourceFiles') != names:
        raise RuntimeBlocked('producer-cache-unpinned')
    dispatcher = _plain(value.get('dispatcherSource', ''), file=True)
    if dispatcher != tools / 'poll_followup.py':
        raise RuntimeBlocked('producer-entry-unverified')
    live = _process_identity(parent.get('pid'))
    if not live:
        if candidates or value.get('holderState') != 'stopped':
            raise RuntimeBlocked('producer-adoption-unverified')
        return {'state': 'stopped', 'verifiedParents': 0, 'entry': str(dispatcher),
                'sourceDigest': hashlib.sha256(json.dumps(names, sort_keys=True).encode()).hexdigest()}
    if len(candidates) != 1 or candidates[0].get('ProcessId') != live['pid'] or live['creationFiletime'] != candidates[0].get('CreationFiletime') or live['creationFiletime'] != parent.get('creationFiletime') or os.path.normcase(live['image']) != os.path.normcase(str(parent.get('image', ''))):
        raise RuntimeBlocked('producer-process-changed')
    try:
        argv = workspace_activity._windows_argv(candidates[0]['CommandLine'])
    except (workspace_activity.EvidenceError, OSError, ValueError, TypeError):
        raise RuntimeBlocked('producer-entry-unverified') from None
    if not any(os.path.normcase(argument) == os.path.normcase(str(dispatcher)) for argument in argv):
        raise RuntimeBlocked('producer-entry-unverified')
    return {'state': 'idle', 'verifiedParents': 1, 'pid': live['pid'],
            'creationFiletime': live['creationFiletime'], 'sessionId': value['sessionId'], 'entry': str(dispatcher),
            'sourceDigest': hashlib.sha256(json.dumps(names, sort_keys=True).encode()).hexdigest()}


def _public_workers(rows, witness):
    import workspace_activity
    package = _package_root()
    prefix = str(package).casefold().replace('\\', '/') + '/'
    started = int(witness['processFileTime'], 16)
    verified = []
    identities = {}
    for row in rows:
        if row.get('ProcessId') == os.getpid() or not PYTHON_IMAGE.fullmatch(str(row.get('Name', ''))):
            continue
        line = row.get('CommandLine')
        if not isinstance(line, str):
            raise RuntimeBlocked('public-worker-process-unverified')
        try:
            arguments = workspace_activity._windows_argv(line)
        except (workspace_activity.EvidenceError, OSError, ValueError, TypeError):
            raise RuntimeBlocked('public-worker-process-unverified') from None
        scripts = []
        if _named_python_entry(arguments, PUBLIC_WRITERS):
            raise RuntimeBlocked('public-worker-still-active')
        for argument in arguments:
            candidate = Path(argument)
            if not candidate.is_absolute() and candidate.name.casefold() in PUBLIC_WRITERS:
                raise RuntimeBlocked('public-worker-still-active')
            if candidate.is_absolute() and candidate.suffix.casefold() == '.py':
                try:
                    # A deleted script can still have a live interpreter. Its
                    # existing parent directory also resolves Windows 8.3 names.
                    candidate = _plain(candidate.parent) / candidate.name
                    candidate.relative_to(package)
                    scripts.append(candidate)
                except (RuntimeBlocked, ValueError):
                    if candidate.name.casefold() in PUBLIC_WRITERS:
                        raise RuntimeBlocked('public-worker-still-active') from None
                    continue
        if not scripts:
            if prefix in line.casefold().replace('\\', '/'):
                raise RuntimeBlocked('public-worker-process-unverified')
            continue
        identity = _process_identity(row.get('ProcessId'))
        if not identity or identity['creationFiletime'] != row.get('CreationFiletime') or int(identity['creationFiletime']) < started or row.get('ParentProcessId') != witness['pid']:
            raise RuntimeBlocked('public-worker-still-active')
        if any(script.relative_to(package).as_posix() not in witness['files'] for script in scripts):
            raise RuntimeBlocked('public-worker-code-unverified')
        verified.append(identity['pid'])
        identities[str(identity['pid'])] = identity
    return {'verifiedCurrentChildren': sorted(verified), 'identities': identities, 'preUpgradeChildren': 0}


def _git_processes(rows, public, companion=None):
    allowed = dict(public.get('identities', {}))
    if companion is not None:
        live = _process_identity(companion['pid'])
        if not live or live['creationFiletime'] != companion['creationFiletime']:
            raise RuntimeBlocked('runtime-process-changed')
        # The verified new companion's direct Git calls are readers. Its fetch
        # path is the Python writer bridge and holds the shared dispatch lease.
        allowed[str(live['pid'])] = live
    current = _process_identity(os.getpid())
    if not current:
        raise RuntimeBlocked('runtime-process-unavailable')
    allowed[str(current['pid'])] = current
    remaining = [row for row in rows if str(row.get('Name', '')).casefold() == 'git.exe']
    verified = []
    while remaining:
        progress = False
        for row in remaining[:]:
            parent = allowed.get(str(row.get('ParentProcessId')))
            if parent is None:
                continue
            live_parent = _process_identity(parent['pid'])
            child = _process_identity(row.get('ProcessId'))
            if live_parent != parent or not child or child['creationFiletime'] != row.get('CreationFiletime') or Path(child['image']).name.casefold() != 'git.exe' or int(child['creationFiletime']) < int(parent['creationFiletime']):
                raise RuntimeBlocked('git-process-unverified')
            allowed[str(child['pid'])] = child
            verified.append(child['pid'])
            remaining.remove(row)
            progress = True
        if not progress:
            raise RuntimeBlocked('git-process-still-active')
    return {'attributedCurrentProcesses': sorted(verified), 'unattributed': 0}


def _executable_bindings():
    # Read launch metadata only. Raw commands stay in memory and never enter a
    # journal, diagnostics, or the returned migration evidence.
    script = r'''
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)
try {
  $result=[System.Collections.Generic.List[object]]::new()
  $shell=New-Object -ComObject WScript.Shell
  foreach($scope in @('Startup','AllUsersStartup')) {
    $directory=$shell.SpecialFolders.Item($scope)
    if(-not $directory -or -not (Test-Path -LiteralPath $directory -PathType Container)) {throw 'Unavailable'}
    foreach($file in @(Get-ChildItem -LiteralPath $directory -Force -File)) {
      if(($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {throw 'Unsupported'}
      if($file.Extension -ieq '.lnk') {
        $link=$shell.CreateShortcut($file.FullName)
        $result.Add(@{kind='startup';id=$scope+':'+$file.Name;enabled=$true;target=[string]$link.TargetPath;arguments=[string]$link.Arguments;workingDirectory=[string]$link.WorkingDirectory})
      } else {
        $result.Add(@{kind='startup';id=$scope+':'+$file.Name;enabled=$true;target=$file.FullName;arguments='';workingDirectory=$directory})
      }
    }
  }
  foreach($key in @('HKCU:\Software\Microsoft\Windows\CurrentVersion\Run','HKLM:\Software\Microsoft\Windows\CurrentVersion\Run','HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run')) {
    if(Test-Path -LiteralPath $key) {
      $item=Get-Item -LiteralPath $key
      foreach($name in $item.GetValueNames()) {
        $command=$item.GetValue($name,$null,[Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
        if($command -isnot [string]) {throw 'Unsupported'}
        $result.Add(@{kind='run';id=$key+':'+$name;enabled=$true;target='';arguments=$command;workingDirectory=''})
      }
    }
  }
  foreach($task in @(Get-ScheduledTask -ErrorAction Stop)) {
    foreach($action in @($task.Actions)) {
      if($action.Execute) {
        $result.Add(@{kind='task';id=$task.TaskPath+$task.TaskName;enabled=([string]$task.State -ne 'Disabled');target=[string]$action.Execute;arguments=[string]$action.Arguments;workingDirectory=[string]$action.WorkingDirectory})
      }
    }
  }
  if($result.Count -gt 4096) {throw 'Limit'}
  ConvertTo-Json -InputObject @($result.ToArray()) -Compress -Depth 4
} catch { 'null' }
'''
    result = run_bounded(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', script],
                         timeout=30, max_output=MAX_JSON)
    try:
        values = json.loads(result.stdout) if result is not None and result.returncode == 0 else None
    except (ValueError, TypeError, RecursionError):
        values = None
    fields = ('kind', 'id', 'target', 'arguments', 'workingDirectory')
    if not isinstance(values, list) or len(values) > 4096 or any(
            not isinstance(item, dict) or item.get('kind') not in ('startup', 'run', 'task')
            or type(item.get('enabled')) is not bool
            or any(not isinstance(item.get(field), str) or len(item[field]) > 32768 for field in fields)
            for item in values):
        raise RuntimeBlocked('executable-binding-inventory-unavailable')
    return values


def _path_reference(text, path):
    normalized = os.path.expandvars(text).replace('\\', '/').casefold()
    return bool(_reference_pattern(path).search(normalized))


def _reference_pattern(path):
    needle = str(path).replace('\\', '/').rstrip('/').casefold()
    # A sibling such as home-main is not a reference to home. Quoted paths and
    # references to children of a checkout are both covered.
    return re.compile(r'(?<![a-z0-9_./:\\-])' + re.escape(needle) + r'(?=$|[/\s\x22\x27;,])')


def _short_reference(path):
    if os.name != 'nt' or not os.path.exists(path):
        return str(path)
    from ctypes import wintypes
    function = ctypes.WinDLL('kernel32', use_last_error=True).GetShortPathNameW
    function.argtypes = [wintypes.LPCWSTR, wintypes.LPWSTR, wintypes.DWORD]
    function.restype = wintypes.DWORD
    output = ctypes.create_unicode_buffer(32768)
    count = function(str(path), output, len(output))
    if not 0 < count < len(output):
        raise RuntimeBlocked('executable-binding-alias-unavailable')
    return output.value


def _detection_aliases(path):
    result = {path, _short_reference(path)}
    for name in list(result):
        native = str(name).replace('\\', '/')
        if re.match(r'^[a-zA-Z]:/', native):
            result.add('/mnt/' + native[0].lower() + native[2:])
    return result


def _binding_inventory(root, state, request, rows, witness, producer):
    old = request.get('oldRoots') or [request.get('source')]
    new = request.get('newRoots') or [request.get('destination')]
    current = request.get('currentRoots') or old
    if not isinstance(old, list) or not isinstance(new, list) or not isinstance(current, list) or not 1 <= len(old) <= 128 or len(old) != len(new) or len(current) != len(old):
        raise RuntimeBlocked('executable-binding-map-unavailable')
    if any(not isinstance(path, str) or not Path(path).is_absolute() for path in old + new + current):
        raise RuntimeBlocked('executable-binding-map-unavailable')
    aliases = {before: sorted(_detection_aliases(before)) for before in old}
    prior = request.get('priorEvidence')
    if isinstance(prior, dict):
        evidence = prior.get('evidence', {})
        bindings = evidence.get('bindings', {}) if isinstance(evidence, dict) else None
        saved = bindings.get('aliases', {}) if isinstance(bindings, dict) else None
        if not isinstance(saved, dict) or len(saved) > 128:
            raise RuntimeBlocked('executable-binding-map-unavailable')
        for before, names in saved.items():
            if before not in aliases or not isinstance(names, list) or len(names) > 8 or any(
                    not isinstance(name, str) or len(name) > 32768
                    or not (Path(name).is_absolute() or re.fullmatch(r'/mnt/[a-z]/[^\x00]+', name)) for name in names):
                raise RuntimeBlocked('executable-binding-map-unavailable')
            # Prior aliases can only add a handoff/refusal match. They cannot
            # mask a reference or authorize a destination.
            aliases[before] = sorted(set(aliases[before]) | set(names))
    bindings = _executable_bindings()
    actions = []
    for entry in bindings:
        text = ' '.join(entry[field] for field in ('target', 'arguments', 'workingDirectory'))
        identifier = hashlib.sha256((entry['kind'] + ':' + entry['id']).encode()).hexdigest()
        if 'poll_followup.py' in text.casefold() and '--daemon' in text.casefold() and entry['enabled']:
            expected = producer.get('entry')
            if not expected or not _path_reference(text, expected):
                raise RuntimeBlocked('producer-startup-uncoordinated')
        remaining = os.path.expandvars(text).replace('\\', '/').casefold()
        # Mask each verified final reference, rather than skipping a whole
        # command containing one. Another argument or cwd may still be old.
        for after, now in sorted(zip(new, current), key=lambda pair: len(pair[0]), reverse=True):
            if os.path.normcase(os.path.abspath(now)) == os.path.normcase(os.path.abspath(after)):
                for name in sorted({after, _short_reference(after)}, key=len, reverse=True):
                    remaining = _reference_pattern(name).sub('<verified-destination>', remaining)
        matched = []
        for before, after, now in zip(old, new, current):
            if any(_path_reference(remaining, name) for name in aliases[before]):
                matched.append({'from': before, 'to': after})
        if not matched:
            continue
        if entry['kind'] == 'task' and entry['enabled']:
            raise RuntimeBlocked('scheduled-binding-requires-handoff')
        actions.append({'entryId': identifier, 'kind': entry['kind'], 'enabled': entry['enabled'],
                        'action': 'retarget-before-next-launch', 'paths': matched})
    digest = hashlib.sha256(json.dumps(bindings, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
    return {'state': 'observed', 'entries': len(bindings), 'digest': digest, 'handoff': actions, 'aliases': aliases,
            'scope': 'direct-startup-run-and-scheduled-executable-references',
            'savedBookmarks': 'reopen-or-retarget-after-placement',
            'indirectScriptContents': 'not-read-not-an-idleness-claim'}


@contextmanager
def coordination(root, state, request):
    with _writer().dispatch_barrier(root, state) as dispatch:
        yield dispatch


def _attest(root, state, request, dispatch, lease):
    writer = _writer()
    writer.require_dispatch(dispatch, root, state, exclusive=True)
    identity = writer.validate_store_identity(request.get('commonStoreIdentity'))
    writer.require_lease(lease, state, identity)
    common = _plain(request.get('currentCommonPath', ''))
    if writer.store_identity(common) != identity:
        raise RuntimeBlocked('runtime-store-changed')
    recorded = _json_file(Path(state) / 'workspace-runtime.json')
    access = _json_file(Path(state) / 'companion-access.json')
    token, port = access.get('LocalToken'), recorded.get('port')
    observed = _get(port, token, '/api/v1/workspace/protocol')
    if observed != recorded:
        raise RuntimeBlocked('runtime-witness-changed')
    evidence = _verify_witness(observed, root, state)
    challenge = _get(port, token, '/api/v1/workspace/probe?' + parse.urlencode({'identity': json.dumps(identity, sort_keys=True, separators=(',', ':'))}))
    answer = challenge.get('probe')
    if challenge.get('schemaVersion') != 1 or challenge.get('protocol') != PROTOCOL or challenge.get('witness') != observed or not isinstance(answer, dict) or answer.get('protocol') != PROTOCOL or answer.get('state') != 'observed' or answer.get('storeIdentity') != identity or answer.get('storeId') != writer.store_key(identity) or answer.get('namespace') != hashlib.sha256(os.path.normcase(str(_plain(state))).encode()).hexdigest() or answer.get('dispatch') != 'busy' or answer.get('store') != 'busy':
        raise RuntimeBlocked('runtime-lease-probe-failed')
    rows = _windows_snapshot()
    if len([row for row in rows if str(row.get('Name', '')).casefold() == 'webtools.companion.exe']) != 1 or any(str(row.get('Name', '')).casefold() == 'webtools.desktop.exe' for row in rows):
        raise RuntimeBlocked('public-runtime-process-unverified')
    evidence['publicWorkers'] = _public_workers(rows, observed)
    evidence['gitProcesses'] = _git_processes(rows, evidence['publicWorkers'], evidence)
    evidence['wsl'] = _wsl_idle(rows)
    evidence['producer'] = _producer_record(root, state, rows, observed)
    evidence['bindings'] = _binding_inventory(root, state, request, rows, observed, evidence['producer'])
    evidence['namespace'] = answer['namespace']
    evidence['storeIdentity'] = identity
    evidence['dispatchExclusiveObserved'] = True
    evidence['storeExclusiveObserved'] = True
    return {'allow': True, 'reason': None, 'evidence': evidence}


def probe(root, state, request):
    try:
        if os.name != 'nt' or not isinstance(request, dict) or request.get('phase') not in ('plan', 'apply', 'recover'):
            raise RuntimeBlocked('runtime-platform-unavailable')
        root, state = _plain(root), _plain(state)
        writer = _writer()
        dispatch, lease = request.get('dispatchGuard'), request.get('storeLease')
        if dispatch is None and lease is None and request['phase'] == 'plan':
            with coordination(root, state, request) as dispatch:
                with writer.family_writer_lock(state, request.get('commonStoreIdentity'), dispatch=dispatch) as lease:
                    return _attest(root, state, request, dispatch, lease)
        if dispatch is None or lease is None:
            raise RuntimeBlocked('runtime-lease-unavailable')
        return _attest(root, state, request, dispatch, lease)
    except RuntimeBlocked as error:
        return {'allow': False, 'reason': error.reason, 'evidence': {}}
    except _writer().WriterBlocked as error:
        return {'allow': False, 'reason': error.reason, 'evidence': {}}
    except (OSError, ValueError, TypeError, KeyError, RecursionError):
        return {'allow': False, 'reason': 'runtime-evidence-unavailable', 'evidence': {}}
