"""Plan and relocate one ordinary checkout without deleting working material.

The first apply path deliberately excludes linked families and special Git
layouts. A maintenance owner identifies this transaction; it never overrides
fresh activity evidence. Every filesystem move uses no-replacement semantics.
"""
from contextlib import contextmanager
from datetime import datetime, timezone
import argparse
import ctypes
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys
import time
import uuid

import repositories
import repository_sync
import workspace_activity
import workspace_layout
import workspace_writer


SCHEMA = 1
LAYOUT_FILE = 'workspace-layout.json'
LOCK_FILE = 'workspace-layout.transaction.lock'
MAX_STATE_BYTES = 1_048_576
MAX_ENTRIES = 100_000
MAX_SCAN_SECONDS = 120
# Ordinary admission must leave room for one bounded scan plus a minute of
# checks. This is a freshness margin, never an operation timeout or renewal.
CANONICAL_MIN_REMAINING_SECONDS = MAX_SCAN_SECONDS + 60
MAX_PLAN_AGE = 900
MAX_CHECKOUTS = 256
MAX_DISCOVERY_CHILDREN = 4096
MAX_DISCOVERY_ENTRIES = 250_000
NAME = re.compile(r'^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$')
OWNER = re.compile(r'^[A-Za-z0-9][A-Za-z0-9._:-]{15,127}$')
SHA = re.compile(r'^[0-9a-f]{40}(?:[0-9a-f]{24})?$')
JOURNAL_PHASES = ('planned', 'maintenance', 'container-prepared', 'staged', 'container-created', 'moved', 'verified',
                  'complete', 'rolled-back', 'recovery-required')


class MigrationError(Exception):
    """A bounded reason safe to return without raw Git diagnostics."""

    def __init__(self, reason, *, journal=None):
        super().__init__(reason)
        self.reason = reason
        self.journal = journal


def _stamp():
    return datetime.now(timezone.utc).isoformat()


def _digest(value):
    raw = json.dumps(value, sort_keys=True, ensure_ascii=True, separators=(',', ':')).encode('utf-8')
    return hashlib.sha256(raw).hexdigest()


def _reparse(path):
    value = Path(path).lstat()
    return stat.S_ISLNK(value.st_mode) or bool(getattr(value, 'st_file_attributes', 0) & 0x400)


def _raw_absolute(path):
    path = Path(path)
    return path if path.is_absolute() else Path.cwd() / path


def _directory_path(path):
    """Canonicalize aliases only after checking the uncollapsed components.

    Missing tails are allowed, including a missing component followed by '..'.
    Existing links and files remain forbidden even when '..' cancels them.
    """
    path = Path(path)
    if not path.is_absolute():
        raise MigrationError('directory-unavailable')
    cursor = Path(path.anchor)
    try:
        for part in ('', *path.parts[1:]):
            if part == '..':
                cursor = cursor.parent
            elif part:
                cursor /= part
            try:
                value = cursor.lstat()
            except FileNotFoundError:
                continue
            if stat.S_ISLNK(value.st_mode) or getattr(value, 'st_file_attributes', 0) & 0x400:
                raise MigrationError('linked-directory')
            if not stat.S_ISDIR(value.st_mode):
                raise MigrationError('directory-unavailable')
        # resolve expands Windows 8.3 aliases for existing ancestors, including
        # when a metadata reference ends in a not-yet-existing admin directory.
        return Path(os.path.abspath(path)).resolve()
    except (OSError, ValueError, RuntimeError):
        raise MigrationError('directory-unavailable') from None


def _plain_directory(path):
    path = _directory_path(path)
    try:
        if not path.is_dir():
            raise MigrationError('directory-unavailable')
        return path
    except OSError:
        raise MigrationError('directory-unavailable') from None


def _identity(path):
    value = Path(path).stat()
    if not value.st_ino:
        raise MigrationError('file-identity-unavailable')
    return [value.st_dev, value.st_ino]


def _same(left, right):
    return os.path.normcase(str(Path(left).resolve())) == os.path.normcase(str(Path(right).resolve()))


def _relative(value):
    return (isinstance(value, str) and bool(value) and '\\' not in value and '\0' not in value
            and not value.startswith('/') and all(NAME.fullmatch(part) for part in value.split('/')))


def _validate_context(root, state, source):
    root = _plain_directory(_raw_absolute(root))
    state = _directory_path(_raw_absolute(state))
    if not NAME.fullmatch(source or '') or source in ('.', '..') or source.startswith('.'):
        raise MigrationError('invalid-source-name')
    path = root / source
    # Validate every existing ancestor, including when the state directory has
    # not yet been created. Planning never creates it.
    if state == path or path in state.parents:
        raise MigrationError('state-inside-checkout')
    parent = state
    while not parent.exists():
        parent = parent.parent
    _plain_directory(parent)
    if state.exists():
        _plain_directory(state)
    return root, state, path


def _load_state(root, state):
    # Layout versions are independent of schema-1 ordinary plans and journals.
    try:
        value = workspace_layout.load_layout_document(root, state)
        for record in value['maintenance'].values():
            if not OWNER.fullmatch(str(record.get('owner', ''))):
                raise MigrationError('invalid-layout-state')
        return value
    except workspace_layout.LayoutError:
        raise MigrationError('invalid-layout-state') from None


def _git(path, *arguments, optional=False):
    value = repositories.git(path, *arguments, timeout=30, strip=False)
    if value is None:
        if optional:
            return None
        raise MigrationError('git-unavailable')
    return value.strip() if arguments[0] != 'status' else value


def _config(path, name, *, local=False, boolean=False):
    # A successful defaulted read distinguishes an unset key from an unavailable
    # Git command. Unknown safety configuration cannot authorize a move.
    arguments = ['config'] + (['--local'] if local else []) + (['--bool'] if boolean else [])
    return _git(path, *arguments, '--default', 'false' if boolean else '', '--get', name)


def _reference_path(value, base):
    value = value.strip().replace('\\', '/')
    native = str(base).replace('\\', '/')
    if re.match(r'^[A-Za-z]:/', native) and re.match(r'^/mnt/[A-Za-z]/', value):
        value = value[5] + ':/' + value[7:]
    elif re.match(r'^/mnt/[A-Za-z]/', native) and re.match(r'^[A-Za-z]:/', value):
        value = '/mnt/' + value[0].lower() + '/' + value[3:]
    candidate = Path(value)
    if not candidate.is_absolute():
        candidate = base / candidate
    try:
        return _directory_path(candidate)
    except MigrationError:
        raise MigrationError('consumer-evidence-unavailable') from None


def _reference(value, base):
    return os.path.normcase(str(_reference_path(value, base))).replace('\\', '/').casefold().rstrip('/')


def _isolated_missing_admin(value, base, protected):
    """Recognize only an absent, absolute foreign administration directory.

    Missing metadata is not global coverage. Existing directories still need
    their normal commondir inspection, and an ambiguous path cannot be isolated.
    """
    if (not isinstance(value, str) or not value or len(value) > 4096
            or any(ord(character) < 32 for character in value)):
        return None
    normalized = value.replace('\\', '/')
    if any(part in ('.', '..') for part in normalized.split('/')):
        return None
    if os.name == 'nt':
        if not re.match(r'^[A-Za-z]:/', normalized) and not re.match(r'^/mnt/[A-Za-z]/', normalized):
            return None
    elif not normalized.startswith('/'):
        return None
    # The shared resolver checks every existing raw component for files,
    # reparse points and unreadability before canonicalizing a missing tail.
    target = _reference_path(value, base)
    try:
        target.lstat()
        return None
    except FileNotFoundError:
        pass
    except OSError:
        raise MigrationError('consumer-evidence-unavailable') from None
    scopes = [_reference(str(path), base) for path in protected]
    for candidate in (_reference(str(target), base), _reference(str(base), base)):
        if any(candidate == scope or candidate.startswith(scope + '/') or scope.startswith(candidate + '/')
               for scope in scopes):
            return None
    return target


def _consumer_checkouts(root):
    """Include archived/staged consumers, stopping at checkout metadata roots."""
    started, inspected = time.monotonic(), 0
    def children(path):
        nonlocal inspected
        try:
            found = []
            with os.scandir(path) as entries:
                for index, entry in enumerate(entries):
                    inspected += 1
                    if (index >= MAX_DISCOVERY_CHILDREN or inspected > MAX_DISCOVERY_ENTRIES
                            or time.monotonic() - started > MAX_SCAN_SECONDS):
                        raise MigrationError('consumer-scan-limit')
                    item = Path(entry.path)
                    # Directory enumeration already carries the attributes used
                    # here on Windows. Avoid reopening every archived file just
                    # to distinguish folders and reparse points.
                    info = entry.stat(follow_symlinks=False)
                    if stat.S_ISLNK(info.st_mode) or getattr(info, 'st_file_attributes', 0) & 0x400:
                        raise MigrationError('consumer-evidence-unavailable')
                    if stat.S_ISDIR(info.st_mode):
                        found.append(item)
            return found
        except OSError:
            raise MigrationError('consumer-evidence-unavailable') from None

    def marker(path):
        try:
            info = (path / '.git').lstat()
        except FileNotFoundError:
            return False
        except OSError:
            raise MigrationError('consumer-evidence-unavailable') from None
        if (stat.S_ISLNK(info.st_mode) or getattr(info, 'st_file_attributes', 0) & 0x400
                or not (stat.S_ISDIR(info.st_mode) or stat.S_ISREG(info.st_mode))):
            raise MigrationError('consumer-evidence-unavailable')
        return True

    checkouts, pending = [], children(root)
    while pending:
        path = pending.pop()
        if marker(path):
            checkouts.append(path)
        else:
            pending.extend(children(path))
        if len(checkouts) > MAX_CHECKOUTS:
            raise MigrationError('consumer-scan-limit')
    return checkouts


def _consumers(root, source, original_source=None):
    stores = {_reference(str(item / '.git'), root) for item in (source, original_source or source)}
    protected = (source, original_source or source)
    isolated = []

    def read_reference(record, base, prefix='', *, text=False):
        try:
            info = record.lstat()
            if (stat.S_ISLNK(info.st_mode) or getattr(info, 'st_file_attributes', 0) & 0x400
                    or not stat.S_ISREG(info.st_mode) or info.st_size > 4096):
                raise MigrationError('consumer-evidence-unavailable')
            with record.open('rb') as stream:
                raw = stream.read(4097)
            if len(raw) > 4096:
                raise MigrationError('consumer-evidence-unavailable')
            value = raw.decode('utf-8').strip()
            if prefix:
                if not value.startswith(prefix):
                    raise MigrationError('consumer-evidence-unavailable')
                value = value[len(prefix):]
            if not value or '\n' in value or '\0' in value:
                raise MigrationError('consumer-evidence-unavailable')
            return value if text else _reference_path(value, base)
        except FileNotFoundError:
            if prefix:
                raise MigrationError('consumer-evidence-unavailable') from None
            return None
        except (OSError, UnicodeError):
            raise MigrationError('consumer-evidence-unavailable') from None

    def inspect_directory(path):
        target = _reference(str(path), root)
        if any(target == store or target.startswith(store + '/') for store in stores):
            raise MigrationError('unregistered-metadata-consumer')
        try:
            return _plain_directory(path)
        except MigrationError:
            raise MigrationError('consumer-evidence-unavailable') from None

    for checkout in _consumer_checkouts(root):
        if _same(checkout, source):
            continue
        marker = checkout / '.git'
        if marker.is_file():
            raw = read_reference(marker, checkout, 'gitdir: ', text=True)
            absent = _isolated_missing_admin(raw, checkout, protected)
            if absent is not None:
                isolated.append({'checkout': str(checkout), 'administrationPath': str(absent),
                                 'reason': 'missing-unrelated-administration'})
                continue
            admin = _reference_path(raw, checkout)
        else:
            admin = marker
        admin = inspect_directory(admin)
        common = read_reference(admin / 'commondir', admin)
        if common is not None:
            inspect_directory(common)
    return {'isolatedDanglingConsumers': sorted(isolated, key=lambda row: row['checkout'].casefold())}


def _git_state(path):
    root = _git(path, 'rev-parse', '--show-toplevel')
    metadata = _git(path, 'rev-parse', '--path-format=absolute', '--git-common-dir', '--absolute-git-dir').splitlines()
    if len(metadata) != 2 or not _same(root, path) or any(not _same(item, path / '.git') for item in metadata):
        raise MigrationError('not-structural-primary')
    head = _git(path, 'rev-parse', '--verify', 'HEAD^{commit}')
    branch = _git(path, 'symbolic-ref', '--quiet', '--short', 'HEAD')
    if not SHA.fullmatch(head) or branch != 'main':
        raise MigrationError('not-default-main')
    remote_head = _git(path, 'symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD', optional=True)
    if remote_head not in (None, 'refs/remotes/origin/main'):
        raise MigrationError('different-default-branch')
    origin = _git(path, 'config', '--get', 'remote.origin.url')
    repo = repositories.github_name(origin)
    if not repo:
        raise MigrationError('github-identity-unavailable')
    repo = repo.casefold()
    trees = _git(path, 'worktree', 'list', '--porcelain', '-z')
    if trees.count('worktree ') != 1:
        raise MigrationError('linked-worktrees-require-family-migration')
    if _config(path, 'core.sparseCheckout', boolean=True) == 'true':
        raise MigrationError('sparse-checkout-requires-review')
    if _config(path, 'core.worktree'):
        raise MigrationError('explicit-worktree-path-requires-review')
    if (path / '.gitmodules').exists() or (path / '.git' / 'modules').exists():
        raise MigrationError('submodules-require-review')
    if (path / '.git' / 'objects' / 'info' / 'alternates').exists():
        raise MigrationError('alternate-object-store-requires-review')
    flags = _git(path, 'ls-files', '-v', '-z')
    if any(row and (row[0] == 'S' or row[0].islower()) for row in flags.split('\0')):
        raise MigrationError('special-index-flags-require-review')
    try:
        repository_sync._operations({'common': str(path / '.git'), 'gitdir': str(path / '.git')}, branch)
    except repository_sync.Blocked as error:
        raise MigrationError(error.reason) from None
    # Relative configuration remains portable. Absolute links back inside this
    # checkout require an explicit configuration migration, not a silent edit.
    for key in ('core.hooksPath', 'core.fsmonitor', 'core.attributesFile', 'core.excludesFile'):
        value = _config(path, key)
        if value and (os.path.isabs(value) or re.match(r'^[A-Za-z]:[\\/]', value)):
            normalized = value.replace('\\', '/').casefold()
            prefix = str(path).replace('\\', '/').casefold().rstrip('/')
            prefixes = {prefix}
            if re.match(r'^[a-z]:/', prefix):
                prefixes.add('/mnt/' + prefix[0] + '/' + prefix[3:])
            elif re.match(r'^/mnt/[a-z]/', prefix):
                prefixes.add(prefix[5] + ':/' + prefix[7:])
            if any(normalized == item or normalized.startswith(item + '/') for item in prefixes):
                raise MigrationError('checkout-specific-config-requires-review')
    refs = _git(path, 'for-each-ref', '--format=%(refname)%00%(objectname)%00%(symref)')
    status = _git(path, 'status', '--porcelain=v2', '-z', '--untracked-files=all', '--ignore-submodules=none')
    return {'repository': repo, 'branch': branch, 'head': head, 'refsDigest': _digest(refs),
            'statusDigest': _digest(status), 'defaultRemoteHead': remote_head}


def _inventory(path):
    """Hash names and filesystem metadata, never user-file contents."""
    started = time.monotonic()
    queue, rows, files, total = [path], [], 0, 0
    while queue:
        directory = queue.pop()
        with os.scandir(directory) as entries:
            for entry in entries:
                if len(rows) >= MAX_ENTRIES or time.monotonic() - started > MAX_SCAN_SECONDS:
                    raise MigrationError('inventory-limit')
                item = Path(entry.path)
                if _reparse(item):
                    raise MigrationError('linked-content-requires-review')
                value = item.stat()
                relative = item.relative_to(path).as_posix()
                if relative.startswith('.git/') and relative.endswith('.lock'):
                    raise MigrationError('git-operation')
                if entry.is_dir(follow_symlinks=False):
                    kind = 'folder'
                    queue.append(item)
                elif entry.is_file(follow_symlinks=False):
                    kind = 'file'
                    files += 1
                    total += value.st_size
                else:
                    raise MigrationError('unsupported-content-type')
                rows.append([relative, kind, value.st_dev, value.st_ino,
                             value.st_size if kind == 'file' else 0, value.st_mtime_ns, stat.S_IMODE(value.st_mode)])
    rows.sort(key=lambda item: item[0])
    return {'files': files, 'bytes': total, 'entries': len(rows), 'metadataDigest': _digest(rows)}


def _activity(path, profile, state, activity_probe, *, canonical_primary=False):
    try:
        before = None
        if canonical_primary and activity_probe is None:
            actual_profile = Path(profile) if profile is not None else Path.home()
            before = workspace_activity.canonical_interruption_deadline(actual_profile, path, state)
            if before is not None and before['remainingSeconds'] < CANONICAL_MIN_REMAINING_SECONDS:
                return {'allow': False, 'reason': 'activity-uncertain'}
        if before is None:
            value = (activity_probe or workspace_activity.probe)(path, profile, state=state)
        else:
            value = workspace_activity.probe(path, profile, state=state, canonical_scope='ordinary-primary')
        if not isinstance(value, dict) or value.get('allow') is not True:
            reason = value.get('reason') if isinstance(value, dict) else None
            return {'allow': False, 'reason': reason if reason in workspace_activity.REASONS else 'activity-unavailable'}
        if before is not None:
            after = workspace_activity.canonical_interruption_deadline(actual_profile, path, state)
            if (after is None or after['receiptFingerprint'] != before['receiptFingerprint']
                    or after['remainingSeconds'] < CANONICAL_MIN_REMAINING_SECONDS):
                return {'allow': False, 'reason': 'activity-uncertain'}
        return {'allow': True, 'reason': None}
    except Exception:
        return {'allow': False, 'reason': 'activity-unavailable'}


def _require_alias_available(layout, destination, source):
    if any(member['path'].split('/')[0].casefold() == source.casefold()
           for record in layout.get('families', {}).values() for member in record['members']):
        raise MigrationError('alias-conflict')
    # The reader requires one original identity per alias. Preserve case-insensitive
    # identity uniqueness on Windows rather than publishing an invalid map.
    for new, old in layout['aliases'].items():
        same_destination = new.casefold() == destination.casefold()
        if ((same_destination and (new != destination or old.casefold() != source.casefold()))
                or not same_destination and old.casefold() == source.casefold()):
            raise MigrationError('alias-conflict')


def create_plan(root, state, source, *, profile=None, activity_probe=None):
    """Read-only plan; blocked plans describe why apply is unavailable."""
    root, state, path = _validate_context(root, state, source)
    result = {'schemaVersion': SCHEMA, 'recordedAt': _stamp(), 'root': str(root), 'state': str(state),
              'source': source, 'destination': source + '/main', 'ready': False, 'reasons': []}
    try:
        _plain_directory(path)
        if not (path / '.git').is_dir() or _reparse(path / '.git'):
            raise MigrationError('not-structural-primary')
        layout = _load_state(root, state)
        _require_alias_available(layout, result['destination'], source)
        identity = _git_state(path)
        consumer_evidence = _consumers(root, path)
        if identity['repository'].split('/')[-1].casefold() != source.casefold():
            raise MigrationError('repository-container-name-mismatch')
        if any(repo.casefold() == identity['repository'] for repo in layout['maintenance']):
            raise MigrationError('repository-maintenance-held')
        result.update(repository=identity['repository'], rootIdentity=_identity(root), sourceIdentity=_identity(path),
                      gitIdentity=_identity(path / '.git'), git=identity, inventory=_inventory(path),
                      layoutDigest=_digest(layout), writerProtocol=1,
                      writerStoreIdentity=workspace_writer.store_identity(path / '.git'),
                      consumerEvidence=consumer_evidence)
        result['activity'] = _activity(path, profile, state, activity_probe, canonical_primary=True)
        if not result['activity']['allow']:
            result['reasons'].append(result['activity']['reason'])
        try:
            import workspace_migration_runtime as runtime
            result['runtime'] = runtime.probe(root, state, {
                'phase': 'plan', 'commonStoreIdentity': result['writerStoreIdentity'],
                'currentCommonPath': str(path / '.git'), 'oldRoots': [str(path)],
                'newRoots': [str(path / 'main')], 'currentRoots': [str(path)]})
        except ImportError:
            result['runtime'] = {'allow': False, 'reason': 'runtime-evidence-unavailable', 'evidence': {}}
        if not isinstance(result['runtime'], dict) or result['runtime'].get('allow') is not True:
            result['reasons'].append(result['runtime'].get('reason') or 'runtime-evidence-unavailable'
                                     if isinstance(result['runtime'], dict) else 'runtime-evidence-unavailable')
        result['ready'] = not result['reasons']
    except repository_sync.Blocked as error:
        result['reasons'].append(error.reason)
    except MigrationError as error:
        result['reasons'].append(error.reason)
    except workspace_writer.WriterBlocked as error:
        result['reasons'].append(error.reason)
    except OSError:
        result['reasons'].append('filesystem-unavailable')
    result['digest'] = _digest(result)
    return result


def _validate_plan(plan, *, allow_expired=False):
    if not isinstance(plan, dict) or type(plan.get('schemaVersion')) is not int or plan['schemaVersion'] != SCHEMA:
        raise MigrationError('invalid-plan')
    try:
        if type(plan.get('writerProtocol')) is not int or plan['writerProtocol'] != 1:
            raise MigrationError('writer-protocol-unavailable')
        workspace_writer.validate_store_identity(plan.get('writerStoreIdentity'))
    except workspace_writer.WriterBlocked:
        raise MigrationError('writer-protocol-unavailable') from None
    copy = dict(plan)
    digest = copy.pop('digest', None)
    if not isinstance(digest, str) or digest != _digest(copy) or plan.get('ready') is not True:
        raise MigrationError('invalid-or-blocked-plan')
    required = ('root', 'state', 'source', 'destination', 'repository', 'git', 'inventory',
                'rootIdentity', 'sourceIdentity', 'gitIdentity', 'layoutDigest', 'activity', 'runtime')
    if any(key not in plan for key in required):
        raise MigrationError('invalid-plan')
    if (not isinstance(plan['root'], str) or not Path(plan['root']).is_absolute()
            or not isinstance(plan['state'], str) or not Path(plan['state']).is_absolute()
            or not isinstance(plan['source'], str) or not NAME.fullmatch(plan['source'])
            or plan['destination'] != plan['source'] + '/main'
            or not isinstance(plan['repository'], str)
            or not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', plan['repository'])
            or plan['repository'].split('/')[-1].casefold() != plan['source'].casefold()
            or not isinstance(plan['git'], dict) or plan['git'].get('repository') != plan['repository']
            or plan['git'].get('branch') != 'main' or not SHA.fullmatch(str(plan['git'].get('head', '')))
            or not isinstance(plan['inventory'], dict)
            or not isinstance(plan['activity'], dict) or plan['activity'].get('allow') is not True
             or not isinstance(plan['runtime'], dict) or plan['runtime'].get('allow') is not True
            or not re.fullmatch(r'[0-9a-f]{64}', str(plan['layoutDigest']))):
        raise MigrationError('invalid-plan')
    for key in ('rootIdentity', 'sourceIdentity', 'gitIdentity'):
        values = plan[key]
        if not isinstance(values, list) or len(values) != 2 or any(type(value) is not int or value < 0 for value in values) or not values[1]:
            raise MigrationError('invalid-plan')
    for key in ('files', 'bytes', 'entries'):
        if type(plan['inventory'].get(key)) is not int or plan['inventory'][key] < 0:
            raise MigrationError('invalid-plan')
    if not re.fullmatch(r'[0-9a-f]{64}', str(plan['inventory'].get('metadataDigest', ''))):
        raise MigrationError('invalid-plan')
    try:
        age = (datetime.now(timezone.utc) - datetime.fromisoformat(plan['recordedAt'])).total_seconds()
        if age < 0 or not allow_expired and age > MAX_PLAN_AGE:
            raise MigrationError('stale-plan')
    except (KeyError, ValueError, TypeError):
        raise MigrationError('invalid-plan') from None


def _atomic_json(path, value):
    _plain_directory(path.parent)
    if path.exists() and (_reparse(path) or not path.is_file()):
        raise MigrationError('unsafe-state-file')
    temporary = path.parent / ('.' + path.name + '.' + uuid.uuid4().hex + '.tmp')
    data = (json.dumps(value, sort_keys=True, indent=2, ensure_ascii=True) + '\n').encode('utf-8')
    descriptor = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, 'wb') as stream:
        stream.write(data)
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(temporary, path)


@contextmanager
def _transaction(state):
    state.mkdir(parents=True, exist_ok=True)
    _plain_directory(state)
    path = state / LOCK_FILE
    if path.exists() and (_reparse(path) or not path.is_file()):
        raise MigrationError('unsafe-transaction-lock')
    flags = os.O_CREAT | os.O_RDWR | getattr(os, 'O_NOFOLLOW', 0)
    with os.fdopen(os.open(path, flags, 0o600), 'r+b') as stream:
        if os.fstat(stream.fileno()).st_size == 0:
            stream.write(b'0')
            stream.flush()
        stream.seek(0)
        try:
            if os.name == 'nt':
                import msvcrt
                msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(stream.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            raise MigrationError('migration-busy') from None
        try:
            yield
        finally:
            stream.seek(0)
            if os.name == 'nt':
                import msvcrt
                msvcrt.locking(stream.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                import fcntl
                fcntl.flock(stream.fileno(), fcntl.LOCK_UN)


def _rename_noreplace(source, destination):
    """A race cannot replace another directory, even when that directory is empty."""
    if os.name == 'nt':
        os.rename(source, destination)
        return
    if sys.platform.startswith('linux'):
        library = ctypes.CDLL(None, use_errno=True)
        function = getattr(library, 'renameat2', None)
        if function is None:
            raise MigrationError('atomic-no-replace-unavailable')
        function.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int, ctypes.c_char_p, ctypes.c_uint]
        function.restype = ctypes.c_int
        if function(-100, os.fsencode(source), -100, os.fsencode(destination), 1):
            code = ctypes.get_errno()
            raise OSError(code, os.strerror(code))
        return
    raise MigrationError('atomic-no-replace-unavailable')


def _move(root, source, destination, expected_identity, rename):
    for parent in (source.parent, destination.parent):
        parent = _plain_directory(parent)
        if parent != root and root not in parent.parents:
            raise MigrationError('move-outside-root')
    _plain_directory(source)
    if _identity(source) != expected_identity or source.stat().st_dev != root.stat().st_dev:
        raise MigrationError('identity-changed')
    if os.path.lexists(destination):
        raise MigrationError('destination-exists')
    rename(source, destination)


def _matches(plan, root, path):
    actual = _plain_directory(path)
    if workspace_writer.store_identity(actual / '.git') != plan['writerStoreIdentity']:
        raise MigrationError('identity-changed')
    if root not in actual.parents:
        raise MigrationError('move-outside-root')
    if _identity(root) != plan['rootIdentity'] or _identity(path) != plan['sourceIdentity']:
        raise MigrationError('identity-changed')
    if _identity(path / '.git') != plan['gitIdentity'] or _git_state(path) != plan['git']:
        raise MigrationError('git-state-changed')
    if _inventory(path) != plan['inventory']:
        raise MigrationError('contents-changed')
    consumers = _consumers(root, path, root / plan['source'])
    if plan.get('consumerEvidence') is not None and consumers != plan['consumerEvidence']:
        raise MigrationError('consumer-evidence-changed')


@contextmanager
def _writer_barrier(root, state, identity, *, phase, candidates, old_roots, new_roots, prior_evidence=None):
    try:
        import workspace_migration_runtime as runtime
    except ImportError:
        raise MigrationError('runtime-evidence-unavailable') from None
    request = {'phase': phase, 'commonStoreIdentity': identity,
               'oldRoots': [str(path) for path in old_roots], 'newRoots': [str(path) for path in new_roots],
               'priorEvidence': prior_evidence}
    try:
        with runtime.coordination(root, state, request) as dispatch:
            with workspace_writer.family_writer_lock(state, identity, dispatch=dispatch) as lease:
                common = []
                for candidate in candidates:
                    path = Path(candidate) / '.git'
                    try:
                        if workspace_writer.store_identity(path) == identity:
                            common.append(path)
                    except workspace_writer.WriterBlocked:
                        continue
                if len(common) != 1:
                    raise MigrationError('recovery-source-ambiguous')
                request.update(currentCommonPath=str(common[0]), currentRoots=[str(common[0].parent)],
                               dispatchGuard=dispatch, storeLease=lease)
                proof = runtime.probe(root, state, request)
                if not isinstance(proof, dict) or proof.get('allow') is not True:
                    raise MigrationError(proof.get('reason') or 'runtime-evidence-unavailable'
                                         if isinstance(proof, dict) else 'runtime-evidence-unavailable')
                yield
    except (workspace_writer.WriterBlocked, runtime.RuntimeBlocked) as error:
        raise MigrationError(error.reason) from None


def apply_plan(plan, owner, *, root=None, state=None, profile=None, activity_probe=None, rename=None, checkpoint=None):
    """Move an approved, fresh plan. Injection arguments are for isolated fixtures."""
    _validate_plan(plan)
    if not OWNER.fullmatch(owner or ''):
        raise MigrationError('invalid-maintenance-owner')
    expected_root, expected_state = Path(plan['root']), Path(plan['state'])
    if root is not None and not _same(root, expected_root) or state is not None and not _same(state, expected_state):
        raise MigrationError('plan-context-mismatch')
    root, state, source = _validate_context(expected_root, expected_state, plan['source'])
    current = Path.cwd().resolve()
    if current == source or source in current.parents:
        raise MigrationError('caller-inside-checkout')
    rename = rename or _rename_noreplace
    identifier = uuid.uuid4().hex
    staging = root / ('.workspace-migration-' + identifier + '-source')
    holding = root / ('.workspace-migration-' + identifier + '-container')
    destination = source / 'main'
    journal_dir = state / 'workspace-migrations'
    journal_path = journal_dir / (identifier + '.json')
    journal = {'schemaVersion': SCHEMA, 'id': identifier, 'owner': owner, 'repository': plan['repository'],
               'writerProtocol': 1, 'writerStoreIdentity': plan['writerStoreIdentity'],
               'root': str(root), 'source': plan['source'], 'destination': plan['destination'],
               'staging': staging.name, 'retainedContainer': holding.name, 'planDigest': plan['digest'],
               'plan': plan, 'startedAt': _stamp(), 'phase': 'planned', 'moves': []}
    container_identity = None
    moved = False
    with _transaction(state), _writer_barrier(root, state, plan['writerStoreIdentity'], phase='apply',
                                             candidates=(source,), old_roots=(source,), new_roots=(destination,),
                                             prior_evidence=plan['runtime']):
        layout = _load_state(root, state)
        if _digest(layout) != plan['layoutDigest']:
            raise MigrationError('layout-state-changed')
        if any(repo.casefold() == plan['repository'] for repo in layout['maintenance']):
            raise MigrationError('repository-maintenance-held')
        previous_alias = layout['aliases'].get(plan['destination'])
        _require_alias_available(layout, plan['destination'], plan['source'])
        journal['previousAlias'] = previous_alias
        _matches(plan, root, source)
        if os.path.lexists(staging) or os.path.lexists(holding):
            raise MigrationError('staging-exists')
        journal_dir.mkdir(exist_ok=True)
        _plain_directory(journal_dir)
        # Persist every intended location before a maintenance hold or rename.
        _atomic_json(journal_path, journal)
        if checkpoint:
            checkpoint('planned')
        initial_activity = _activity(source, profile, state, activity_probe, canonical_primary=True)
        if not initial_activity['allow']:
            journal.update(phase='rolled-back', updatedAt=_stamp())
            _atomic_json(journal_path, journal)
            _atomic_json(state / LAYOUT_FILE, layout)
            raise MigrationError(initial_activity['reason'], journal=str(journal_path))
        layout['maintenance'][plan['repository']] = {'owner': owner, 'phase': 'maintenance',
                                                    'startedAt': journal['startedAt'], 'journal': str(journal_path)}
        _atomic_json(state / LAYOUT_FILE, layout)

        def phase(value):
            journal['phase'] = value
            journal['updatedAt'] = _stamp()
            _atomic_json(journal_path, journal)
            if plan['repository'] in layout['maintenance']:
                layout['maintenance'][plan['repository']]['phase'] = value
                _atomic_json(state / LAYOUT_FILE, layout)
            if checkpoint:
                checkpoint(value)

        try:
            phase('maintenance')
            # The normal updater lock is held as well as the layout transaction
            # lock. The published maintenance flag protects the new common path.
            with repository_sync._lock(state, source / '.git'):
                activity = _activity(source, profile, state, activity_probe, canonical_primary=True)
                journal['activity'] = activity
                if not activity['allow']:
                    raise MigrationError(activity['reason'])
                _matches(plan, root, source)
                activity = _activity(source, profile, state, activity_probe, canonical_primary=True)
                if not activity['allow']:
                    raise MigrationError(activity['reason'])
                holding.mkdir()
                container_identity = _identity(holding)
                journal['containerIdentity'] = container_identity
                phase('container-prepared')
                _consumers(root, source)
                _move(root, source, staging, plan['sourceIdentity'], rename)
                moved = True
                journal['moves'].append([plan['source'], staging.name])
                phase('staged')
                _move(root, holding, source, container_identity, rename)
                phase('container-created')
                _move(root, staging, destination, plan['sourceIdentity'], rename)
                journal['moves'].append([staging.name, plan['destination']])
                phase('moved')
                _matches(plan, root, destination)
                phase('verified')
                layout['aliases'][plan['destination']] = plan['source']
                _atomic_json(state / LAYOUT_FILE, layout)
                phase('complete')
                del layout['maintenance'][plan['repository']]
                _atomic_json(state / LAYOUT_FILE, layout)
                if checkpoint:
                    checkpoint('maintenance-released')
                return {'state': 'complete', 'repository': plan['repository'], 'source': plan['source'],
                        'destination': plan['destination'], 'journal': str(journal_path),
                        'files': plan['inventory']['files'], 'bytes': plan['inventory']['bytes'], 'deleted': False}
        except Exception as error:
            reason = error.reason if isinstance(error, (MigrationError, repository_sync.Blocked)) else 'migration-failed'
            journal['reason'] = reason
            if journal['phase'] == 'complete':
                # Placement was committed before releasing maintenance. Recovery
                # can finish bookkeeping whether the hold still exists or not.
                raise MigrationError(reason, journal=str(journal_path)) from None
            try:
                # Restore original material without replacing any other object.
                # Even a newly-created container is retained under a unique name.
                if moved:
                    if destination.exists() and _identity(destination) == plan['sourceIdentity']:
                        _move(root, destination, staging, plan['sourceIdentity'], rename)
                    if source.exists():
                        if container_identity is None or _identity(source) != container_identity:
                            raise MigrationError('rollback-container-changed')
                        _move(root, source, holding, container_identity, rename)
                    _move(root, staging, source, plan['sourceIdentity'], rename)
                _matches(plan, root, source)
                if previous_alias is None:
                    layout['aliases'].pop(plan['destination'], None)
                else:
                    layout['aliases'][plan['destination']] = previous_alias
                journal['phase'] = 'rolled-back'
                journal['updatedAt'] = _stamp()
                _atomic_json(journal_path, journal)
                if checkpoint:
                    checkpoint('rollback-recorded')
                layout['maintenance'].pop(plan['repository'], None)
                _atomic_json(state / LAYOUT_FILE, layout)
            except Exception:
                journal['phase'] = 'recovery-required'
                journal['updatedAt'] = _stamp()
                # Retain the hold, including after a failure to publish aliases.
                layout['maintenance'][plan['repository']] = {'owner': owner, 'phase': 'recovery-required',
                                                            'startedAt': journal['startedAt'], 'journal': str(journal_path)}
                try:
                    _atomic_json(state / LAYOUT_FILE, layout)
                    _atomic_json(journal_path, journal)
                except Exception:
                    pass
            raise MigrationError(reason, journal=str(journal_path)) from None


def recover_journal(root, state, journal_file, owner, *, profile=None, activity_probe=None):
    """Restore recorded original placement after an interrupted transaction.

    Recovery is not an authorization to merge, discard or guess at changed
    material. Ambiguous identities, new work, activity and foreign paths leave
    the hold in place for review.
    """
    if not OWNER.fullmatch(owner or ''):
        raise MigrationError('invalid-maintenance-owner')
    root = _plain_directory(_raw_absolute(root))
    state = _plain_directory(_raw_absolute(state))
    path = _raw_absolute(journal_file)
    directory = _plain_directory(state / 'workspace-migrations')
    parent = _plain_directory(path.parent)
    if parent != directory or not re.fullmatch(r'[0-9a-f]{32}\.json', path.name):
        raise MigrationError('invalid-journal-file')
    path = parent / path.name
    try:
        if _reparse(path) or not path.is_file() or path.stat().st_size > MAX_STATE_BYTES:
            raise MigrationError('invalid-journal-file')
        journal = json.loads(path.read_text(encoding='utf-8'))
        if (not isinstance(journal, dict) or journal.get('schemaVersion') != SCHEMA
                or journal.get('id') != path.stem or journal.get('owner') != owner
                or journal.get('phase') not in JOURNAL_PHASES or not isinstance(journal.get('root'), str)
                or not Path(journal['root']).is_absolute() or not _same(journal['root'], root)):
            raise MigrationError('invalid-journal')
        plan = journal.get('plan')
        _validate_plan(plan, allow_expired=True)
        if journal.get('writerProtocol') != 1 or journal.get('writerStoreIdentity') != plan['writerStoreIdentity']:
            raise MigrationError('writer-protocol-unavailable')
        if (not _same(plan['root'], root) or not _same(plan['state'], state)
                or journal.get('repository') != plan['repository'] or journal.get('source') != plan['source']
                or journal.get('destination') != plan['destination'] or journal.get('planDigest') != plan['digest']
                or journal.get('staging') != '.workspace-migration-' + path.stem + '-source'
                or journal.get('retainedContainer') != '.workspace-migration-' + path.stem + '-container'):
            raise MigrationError('invalid-journal')
    except (OSError, ValueError, TypeError, KeyError, RecursionError):
        raise MigrationError('invalid-journal') from None
    _, _, source = _validate_context(root, state, plan['source'])
    staging, holding = root / journal['staging'], root / journal['retainedContainer']
    destination = source / 'main'
    with _transaction(state), _writer_barrier(root, state, plan['writerStoreIdentity'], phase='recover',
                                             candidates=(source, staging, destination),
                                             old_roots=(source,), new_roots=(destination,), prior_evidence=plan['runtime']):
        layout = _load_state(root, state)
        hold = layout['maintenance'].get(plan['repository'])
        if hold is not None and (not isinstance(hold, dict) or hold.get('owner') != owner or not _same(hold.get('journal', ''), path)):
            raise MigrationError('maintenance-owner-mismatch')
        if hold is None and journal['phase'] not in ('planned', 'complete', 'rolled-back'):
            raise MigrationError('maintenance-owner-mismatch')
        locations = []
        for candidate in (source, staging, destination):
            if candidate.exists():
                _plain_directory(candidate)
                if _identity(candidate) == plan['sourceIdentity']:
                    locations.append(candidate)
        if len(locations) != 1:
            raise MigrationError('recovery-source-ambiguous')
        material = locations[0]
        if journal['phase'] == 'planned' and material != source:
            raise MigrationError('recovery-placement-changed')
        _matches(plan, root, material)
        for scope in {source, material}:
            activity = _activity(scope, profile, state, activity_probe)
            if not activity['allow']:
                raise MigrationError(activity['reason'])
        with repository_sync._lock(state, source / '.git'):
            _matches(plan, root, material)
            for scope in {source, material}:
                activity = _activity(scope, profile, state, activity_probe)
                if not activity['allow']:
                    raise MigrationError(activity['reason'])
            if journal['phase'] == 'complete':
                if material != destination or layout['aliases'].get(plan['destination']) != plan['source']:
                    raise MigrationError('recovery-placement-changed')
                journal.update(updatedAt=_stamp(), recoveredAt=_stamp())
                _atomic_json(path, journal)
                layout['maintenance'].pop(plan['repository'], None)
                _atomic_json(state / LAYOUT_FILE, layout)
                return {'state': 'complete', 'repository': plan['repository'], 'destination': plan['destination'],
                        'journal': str(path), 'deleted': False}
            if material != source:
                if material == destination:
                    _move(root, material, staging, plan['sourceIdentity'], _rename_noreplace)
                if source.exists():
                    expected = journal.get('containerIdentity')
                    if not isinstance(expected, list) or _identity(source) != expected:
                        raise MigrationError('rollback-container-changed')
                    _move(root, source, holding, expected, _rename_noreplace)
                _move(root, staging, source, plan['sourceIdentity'], _rename_noreplace)
            _matches(plan, root, source)
            alias = layout['aliases'].get(plan['destination'])
            previous = journal.get('previousAlias')
            if alias is not None and alias not in (previous, plan['source']):
                raise MigrationError('alias-conflict')
            if previous is None:
                layout['aliases'].pop(plan['destination'], None)
            else:
                layout['aliases'][plan['destination']] = previous
            journal.update(phase='rolled-back', updatedAt=_stamp(), recoveredAt=_stamp())
            _atomic_json(path, journal)
            layout['maintenance'].pop(plan['repository'], None)
            _atomic_json(state / LAYOUT_FILE, layout)
        return {'state': 'rolled-back', 'repository': plan['repository'], 'source': plan['source'],
                'journal': str(path), 'deleted': False}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', required=True)
    parser.add_argument('--state', required=True)
    sub = parser.add_subparsers(dest='operation', required=True)
    planning = sub.add_parser('plan')
    planning.add_argument('source', help='existing immediate-child primary checkout')
    planning.add_argument('--output', help='write the plan to this explicit path')
    applying = sub.add_parser('apply')
    applying.add_argument('--plan', required=True)
    applying.add_argument('--owner', required=True, help='maintenance owner token; never an activity override')
    recovering = sub.add_parser('recover')
    recovering.add_argument('--journal', required=True)
    recovering.add_argument('--owner', required=True)
    args = parser.parse_args(argv)
    try:
        if args.operation == 'plan':
            result = create_plan(args.root, args.state, args.source)
            if args.output:
                output = _raw_absolute(args.output)
                if os.path.lexists(output):
                    raise MigrationError('plan-output-exists')
                _plain_directory(output.parent)
                with output.open('x', encoding='utf-8') as stream:
                    json.dump(result, stream, ensure_ascii=True, indent=2)
                    stream.write('\n')
        elif args.operation == 'apply':
            path = _raw_absolute(args.plan)
            if not path.is_file() or _reparse(path) or path.stat().st_size > MAX_STATE_BYTES:
                raise MigrationError('invalid-plan-file')
            plan = json.loads(path.read_text(encoding='utf-8-sig'))
            result = apply_plan(plan, args.owner, root=args.root, state=args.state)
        else:
            result = recover_journal(args.root, args.state, args.journal, args.owner)
        print(json.dumps(result, ensure_ascii=True))
        return 0 if result.get('ready', True) else 2
    except (MigrationError, ValueError, OSError) as error:
        print(json.dumps({'state': 'blocked', 'reason': error.reason if isinstance(error, MigrationError) else 'request-unavailable',
                          'journal': error.journal if isinstance(error, MigrationError) else None}, ensure_ascii=True))
        return 2


if __name__ == '__main__':
    raise SystemExit(main())
