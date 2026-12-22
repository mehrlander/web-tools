"""Shared nonblocking leases for cooperating workspace writers.

Lock files are retained. Their existence never asserts ownership. Windows and
POSIX identities are deliberately distinct protocols, not cross-OS aliases.
"""
from contextlib import contextmanager
import argparse
import copy
import ctypes
import hashlib
import json
import os
from pathlib import Path
import re
import stat
from urllib.parse import urlsplit

PROTOCOL = 1
MAX_MANIFEST_BYTES = 1_048_576
MAX_ALIASES = 2048
MAX_CHECKOUTS = 256
REPOSITORY = re.compile(r"[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}")
_ISSUER = object()


class WriterBlocked(Exception):
    def __init__(self, reason):
        super().__init__(reason)
        self.reason = reason


def _directory(value, *, missing=False):
    path = Path(value)
    if not path.is_absolute():
        path = Path.cwd() / path
    cursor = Path(path.anchor)
    try:
        for part in ('', *path.parts[1:]):
            cursor = cursor.parent if part == '..' else cursor / part if part else cursor
            try:
                info = cursor.lstat()
            except FileNotFoundError:
                if missing:
                    continue
                raise
            if (not stat.S_ISDIR(info.st_mode) or stat.S_ISLNK(info.st_mode)
                    or getattr(info, 'st_file_attributes', 0) & 0x400):
                raise WriterBlocked('workspace-layout-unavailable')
        result = Path(os.path.abspath(path)).resolve()
        if not missing and not result.is_dir():
            raise WriterBlocked('identity-changed')
        return result
    except (OSError, ValueError, RuntimeError):
        raise WriterBlocked('workspace-layout-unavailable') from None


def validate_store_identity(value):
    if not isinstance(value, dict):
        raise WriterBlocked('identity-changed')
    if value.get('scheme') == 'windows-file-id-v1':
        valid = (set(value) == {'scheme', 'volume', 'fileId'}
                 and isinstance(value['volume'], str) and isinstance(value['fileId'], str)
                 and re.fullmatch(r'[0-9a-f]{16}', str(value['volume']))
                 and re.fullmatch(r'[0-9a-f]{32}', str(value['fileId']))
                 and int(value['fileId'], 16) != 0)
    elif value.get('scheme') == 'posix-stat-v1':
        valid = (set(value) == {'scheme', 'device', 'inode'}
                 and re.fullmatch(r'0|[1-9][0-9]{0,39}', str(value['device']))
                 and re.fullmatch(r'[1-9][0-9]{0,39}', str(value['inode']))
                 and isinstance(value['device'], str) and isinstance(value['inode'], str))
    else:
        valid = False
    if not valid:
        raise WriterBlocked('identity-changed')
    return dict(value)


def store_key(identity):
    value = validate_store_identity(identity)
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def store_identity(path):
    path = _directory(path)
    if os.name != 'nt':
        info = path.stat()
        return validate_store_identity({'scheme': 'posix-stat-v1', 'device': str(info.st_dev), 'inode': str(info.st_ino)})
    from ctypes import wintypes
    class FileId(ctypes.Structure):
        _fields_ = [('volume', ctypes.c_ulonglong), ('identifier', ctypes.c_ubyte * 16)]
    class Attributes(ctypes.Structure):
        _fields_ = [('attributes', wintypes.DWORD), ('tag', wintypes.DWORD)]
    kernel = ctypes.WinDLL('kernel32', use_last_error=True)
    kernel.CreateFileW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD,
                                  ctypes.c_void_p, wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE]
    kernel.CreateFileW.restype = wintypes.HANDLE
    kernel.GetFileInformationByHandleEx.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]
    kernel.GetFileInformationByHandleEx.restype = wintypes.BOOL
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    handle = kernel.CreateFileW(str(path), 0x80, 7, None, 3, 0x02200000, None)
    if handle == ctypes.c_void_p(-1).value:
        raise WriterBlocked('identity-changed')
    try:
        attributes, identity = Attributes(), FileId()
        if (not kernel.GetFileInformationByHandleEx(handle, 9, ctypes.byref(attributes), ctypes.sizeof(attributes))
                or attributes.attributes & 0x400
                or not kernel.GetFileInformationByHandleEx(handle, 18, ctypes.byref(identity), ctypes.sizeof(identity))):
            raise WriterBlocked('identity-changed')
        return validate_store_identity({'scheme': 'windows-file-id-v1', 'volume': f'{identity.volume:016x}',
                                        'fileId': bytes(identity.identifier).hex()})
    finally:
        kernel.CloseHandle(handle)


@contextmanager
def _byte_lock(path, *, shared=False):
    parent = _directory(path.parent, missing=True)
    if any(os.path.lexists(ancestor / '.git') for ancestor in (parent, *parent.parents)):
        raise WriterBlocked('workspace-layout-unavailable')
    parent.mkdir(parents=True, exist_ok=True)
    _directory(parent)
    try:
        before = path.lstat() if os.path.lexists(path) else None
        if before and (not stat.S_ISREG(before.st_mode) or stat.S_ISLNK(before.st_mode)
                       or getattr(before, 'st_file_attributes', 0) & 0x400):
            raise WriterBlocked('workspace-layout-unavailable')
        with os.fdopen(os.open(path, os.O_CREAT | os.O_RDWR | getattr(os, 'O_NOFOLLOW', 0), 0o600), 'r+b') as stream:
            actual = os.fstat(stream.fileno())
            if before and (actual.st_dev, actual.st_ino) != (before.st_dev, before.st_ino):
                raise WriterBlocked('identity-changed')
            if actual.st_size == 0:
                stream.write(b'0')
                stream.flush()
            stream.seek(0)
            try:
                if os.name == 'nt':
                    import msvcrt
                    from ctypes import wintypes
                    class Overlapped(ctypes.Structure):
                        _fields_ = [('internal', ctypes.c_size_t), ('internalHigh', ctypes.c_size_t),
                                    ('offset', wintypes.DWORD), ('offsetHigh', wintypes.DWORD), ('event', wintypes.HANDLE)]
                    kernel = ctypes.WinDLL('kernel32', use_last_error=True)
                    kernel.LockFileEx.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.DWORD,
                                                  wintypes.DWORD, wintypes.DWORD, ctypes.POINTER(Overlapped)]
                    kernel.UnlockFileEx.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.DWORD,
                                                    wintypes.DWORD, ctypes.POINTER(Overlapped)]
                    overlap = Overlapped()
                    handle = msvcrt.get_osfhandle(stream.fileno())
                    if not kernel.LockFileEx(handle, 1 | (0 if shared else 2), 0, 1, 0, ctypes.byref(overlap)):
                        raise OSError(ctypes.get_last_error(), 'workspace lock busy')
                else:
                    import fcntl
                    fcntl.flock(stream.fileno(), (fcntl.LOCK_SH if shared else fcntl.LOCK_EX) | fcntl.LOCK_NB)
            except OSError:
                raise WriterBlocked('updater-busy') from None
            try:
                yield
            finally:
                stream.seek(0)
                if os.name == 'nt':
                    kernel.UnlockFileEx(handle, 0, 1, 0, ctypes.byref(overlap))
                else:
                    fcntl.flock(stream.fileno(), fcntl.LOCK_UN)
    except OSError:
        raise WriterBlocked('workspace-layout-unavailable') from None


class WriterLease:
    def __init__(self, state, identity, dispatch, issuer):
        self.state, self.identity, self.key = state, dict(identity), store_key(identity)
        self.dispatch, self._issuer, self.active = dispatch, issuer, True


@contextmanager
def family_writer_lock(state, identity, *, dispatch):
    identity, state = validate_store_identity(identity), _directory(state, missing=True)
    require_dispatch(dispatch, dispatch.root, state)
    with _byte_lock(state / 'workspace-writers' / (store_key(identity) + '.lock')):
        lease = WriterLease(state, identity, dispatch, _ISSUER)
        try:
            yield lease
        finally:
            lease.active = False


def require_lease(lease, state, identity):
    if (not isinstance(lease, WriterLease) or lease._issuer is not _ISSUER or not lease.active
            or lease.state != _directory(state, missing=True) or lease.identity != validate_store_identity(identity)):
        raise WriterBlocked('identity-changed')
    require_dispatch(lease.dispatch, lease.dispatch.root, state)


def github_name(remote):
    if not isinstance(remote, str) or not remote:
        return None
    if remote.startswith('git@github.com:'):
        name = remote[len('git@github.com:'):]
    else:
        try:
            uri = urlsplit(remote)
            if uri.scheme not in ('https', 'ssh') or uri.hostname != 'github.com' or uri.query or uri.fragment:
                return None
            name = uri.path.lstrip('/')
        except ValueError:
            return None
    name = name.rstrip('/').removesuffix('.git')
    return name if re.fullmatch(r'[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}', name) else None


def checkout_context(path, git=None):
    if git is None:
        from repositories import git
    path = _directory(path)
    values = git(path, 'rev-parse', '--show-toplevel', '--path-format=absolute', '--git-common-dir', '--absolute-git-dir')
    values = values.splitlines() if isinstance(values, str) else []
    if len(values) == 3 and _directory(values[0]) == path:
        common, admin = _directory(values[1]), _directory(values[2])
    else:
        bare = git(path, 'rev-parse', '--is-bare-repository', '--path-format=absolute', '--git-common-dir', '--absolute-git-dir')
        bare = bare.splitlines() if isinstance(bare, str) else []
        if len(bare) != 3 or bare[0] != 'true' or _directory(bare[1]) != path or _directory(bare[2]) != path:
            raise WriterBlocked('identity-changed')
        common = admin = path
    repo = github_name(git(path, 'config', '--get', 'remote.origin.url'))
    return {'path': path, 'common': common, 'admin': admin, 'identity': store_identity(common),
            'repository': repo.casefold() if repo else None, '_git': git}


def check_mutation(root, state, context, lease):
    require_lease(lease, state, context['identity'])
    root = _directory(root)
    require_dispatch(lease.dispatch, root, state)
    fresh = checkout_context(context['path'], context['_git'])
    if fresh != context:
        raise WriterBlocked('identity-changed')
    try:
        layout = load_layout_document(root, state)
    except LayoutError:
        raise WriterBlocked('workspace-layout-unavailable') from None
    key = store_key(context['identity'])
    for repository, hold in layout['maintenance'].items():
        if repository.casefold() == context['repository'] or hold.get('familyId') == key:
            raise WriterBlocked('workspace-maintenance')
    for family_key, record in layout.get('families', {}).items():
        current_member = None
        for member in record['members']:
            candidate = root.joinpath(*member['path'].split('/'))
            if candidate == context['path']:
                current_member = member
                if family_key != key:
                    raise WriterBlocked('identity-changed')
                if member['role'] == 'protected-original-anchor':
                    raise WriterBlocked('workspace-maintenance')
        if family_key == key:
            common = _directory(root.joinpath(*record['commonPath'].split('/')))
            if (common != context['common'] or current_member is None
                    or context['repository'] != record['repository'].casefold()):
                raise WriterBlocked('identity-changed')
            admin_id = current_member['administrativeId']
            expected_admin = _directory(common / 'worktrees' / admin_id) if admin_id is not None else common
            if expected_admin != context['admin']:
                raise WriterBlocked('identity-changed')
    return fresh


@contextmanager
def mutation_lease(root, state, path, *, lease=None, dispatch=None, git=None):
    if lease is not None:
        require_dispatch(lease.dispatch, root, state)
        context = checkout_context(path, git)
        check_mutation(root, state, context, lease)
        yield lease, context
    else:
        with dispatch_lease(root, state, existing=dispatch) as admitted:
            context = checkout_context(path, git)
            with family_writer_lock(state, context['identity'], dispatch=admitted) as held:
                check_mutation(root, state, context, held)
                yield held, context


def _dispatch_available(root, state):
    try:
        if load_layout_document(root, state)['maintenance']:
            raise WriterBlocked('workspace-maintenance')
    except LayoutError:
        raise WriterBlocked('workspace-layout-unavailable') from None


class DispatchLease:
    def __init__(self, root, state, exclusive):
        self.root, self.state, self.exclusive = root, state, exclusive
        self.active, self._issuer = True, _ISSUER


def require_dispatch(lease, root, state, *, exclusive=False):
    if (not isinstance(lease, DispatchLease) or lease._issuer is not _ISSUER or not lease.active
            or lease.root != _directory(root) or lease.state != _directory(state, missing=True)
            or exclusive and not lease.exclusive):
        raise WriterBlocked('identity-changed')


@contextmanager
def dispatch_lease(root, state, existing=None):
    root, state = _directory(root), _directory(state, missing=True)
    if existing is not None:
        require_dispatch(existing, root, state)
        yield existing
        return
    with _byte_lock(state / 'workspace-dispatch.lock', shared=True):
        _dispatch_available(root, state)
        lease = DispatchLease(root, state, False)
        try:
            yield lease
        finally:
            lease.active = False


@contextmanager
def dispatch_barrier(root, state):
    root, state = _directory(root), _directory(state, missing=True)
    with _byte_lock(state / 'workspace-dispatch.lock'):
        lease = DispatchLease(root, state, True)
        try:
            yield lease
        finally:
            lease.active = False


dispatch_job_lease = dispatch_lease
global_maintenance_barrier = dispatch_barrier


def probe_locks(root, state, identity):
    """Observe each lock independently; never issue a mutation-capable lease."""
    root, state, identity = _directory(root), _directory(state, missing=True), validate_store_identity(identity)
    result = {'protocol': PROTOCOL, 'state': 'observed', 'operation': 'probe', 'storeIdentity': identity,
              'storeId': store_key(identity),
              'namespace': hashlib.sha256(os.path.normcase(str(state)).encode()).hexdigest()}
    for name, path, shared in (('dispatch', state / 'workspace-dispatch.lock', True),
                               ('store', state / 'workspace-writers' / (store_key(identity) + '.lock'), False)):
        try:
            with _byte_lock(path, shared=shared):
                result[name] = 'available'
        except WriterBlocked as error:
            if error.reason != 'updater-busy':
                raise
            result[name] = 'busy'
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', required=True, type=Path)
    parser.add_argument('--state', required=True, type=Path)
    parser.add_argument('--checkout', type=Path)
    parser.add_argument('--store-identity')
    parser.add_argument('--operation', required=True, choices=('probe', 'activity-fetch'))
    parser.add_argument('--branch', choices=('main', 'background'))
    args = parser.parse_args(argv)
    try:
        if args.operation == 'probe':
            if not args.store_identity or args.checkout is not None or args.branch is not None:
                raise WriterBlocked('invalid-source')
            print(json.dumps(probe_locks(args.root, args.state, json.loads(args.store_identity))))
            return 0
        if args.operation == 'activity-fetch' and not args.branch:
            raise WriterBlocked('invalid-source')
        if args.checkout is None:
            raise WriterBlocked('invalid-source')
        with mutation_lease(args.root, args.state, args.checkout) as (lease, context):
            if args.operation == 'activity-fetch':
                from repositories import git
                check_mutation(args.root, args.state, context, lease)
                if git(context['path'], '-c', 'gc.auto=0', '-c', 'maintenance.auto=false', 'fetch', '--quiet',
                       '--no-tags', '--no-prune', '--no-recurse-submodules', '--no-auto-maintenance',
                       '--no-write-fetch-head', 'origin', '+refs/heads/' + args.branch + ':refs/remotes/origin/' + args.branch,
                       timeout=45) is None:
                    raise WriterBlocked('fetch-failed')
            print(json.dumps({'protocol': PROTOCOL, 'state': 'ready', 'operation': args.operation,
                              'storeIdentity': context['identity'], 'root': str(_directory(args.root)),
                              'stateDirectory': str(_directory(args.state)), 'pid': os.getpid()}))
            return 0
    except (WriterBlocked, OSError, ValueError) as error:
        print(json.dumps({'protocol': PROTOCOL, 'state': 'blocked',
                          'reason': error.reason if isinstance(error, WriterBlocked) else 'workspace-layout-unavailable'}))
        return 2


def valid_relative(value):
    """Accept only the supported checkout shapes, using portable path segments."""
    if not isinstance(value, str) or not value or len(value) > 768 or '\\' in value:
        return False
    parts = value.split('/')
    if any(not part or part in ('.', '..') or len(part) > 256
           or any(ord(c) < 32 or c in ':\\' for c in part)
           or part.endswith((' ', '.')) for part in parts):
        return False
    if any(part.casefold() == '_archive' or part.startswith('.workspace-migration-') for part in parts):
        return False
    return len(parts) == 1 or len(parts) == 2 and parts[1] == 'main' or len(parts) == 3 and parts[1] == 'worktrees'


def _normal(path):
    return os.path.normcase(str(Path(path).resolve())).casefold()



def _safe_directory(path):
    try:
        _directory(path)
        return True
    except WriterBlocked:
        return False

class LayoutError(ValueError):
    pass


def _digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=True, separators=(',', ':')).encode()).hexdigest()


def validate_layout_document(root, value):
    """Validate syntax and identities without requiring moving paths to exist."""
    try:
        if (not isinstance(value, dict) or type(value.get('schemaVersion')) is not int
                or value['schemaVersion'] not in (1, 2) or not isinstance(value.get('recordedRoot'), str)
                or not Path(value['recordedRoot']).is_absolute() or _normal(value['recordedRoot']) != _normal(root)):
            raise LayoutError('workspace-layout-unavailable')
        if value['schemaVersion'] == 1 and any(key in value for key in ('writerProtocol', 'rootIdentity', 'families')):
            raise LayoutError('workspace-layout-unavailable')
        aliases, maintenance = value.get('aliases'), value.get('maintenance')
        if (not isinstance(aliases, dict) or len(aliases) > MAX_ALIASES
                or not isinstance(maintenance, dict) or len(maintenance) > MAX_CHECKOUTS
                or any(not valid_relative(new) or not valid_relative(old) for new, old in aliases.items())
                or len({new.casefold() for new in aliases}) != len(aliases)
                or len({old.casefold() for old in aliases.values()}) != len(aliases)
                or any(not isinstance(repo, str) or not REPOSITORY.fullmatch(repo)
                       or not isinstance(record, dict) or not record for repo, record in maintenance.items())):
            raise LayoutError('workspace-layout-unavailable')
        if value['schemaVersion'] == 2:
            if (type(value.get('writerProtocol')) is not int or value['writerProtocol'] != 1
                    or value.get('rootIdentity') != store_identity(root)
                    or not isinstance(value.get('families'), dict) or len(value['families']) > MAX_CHECKOUTS):
                raise LayoutError('workspace-layout-unavailable')
            occupied, originals = set(), set()
            for family_id, family in value['families'].items():
                if (not isinstance(family, dict) or family_id != store_key(family.get('storeIdentity'))
                        or not REPOSITORY.fullmatch(str(family.get('repository', '')))
                        or not isinstance(family.get('members'), list) or not 2 <= len(family['members']) <= MAX_CHECKOUTS):
                    raise LayoutError('workspace-layout-unavailable')
                name = family['repository'].split('/')[-1]
                anchor = name + '/archive/permanent-anchor'
                roles, admins, owners = [], set(), []
                for member in family['members']:
                    if not isinstance(member, dict):
                        raise LayoutError('workspace-layout-unavailable')
                    path, role, original, admin = (member.get(field) for field in ('path', 'role', 'originalPath', 'administrativeId'))
                    if (not isinstance(path, str) or not valid_relative(original) or path.casefold() in occupied
                            or original.casefold() in originals):
                        raise LayoutError('workspace-layout-unavailable')
                    if role == 'protected-original-anchor':
                        valid = (path == anchor and original == name and admin is None
                                 and original.casefold() not in {old.casefold() for old in aliases.values()})
                    elif role == 'logical-default-main':
                        valid = (path == name + '/main' and (isinstance(admin, str)
                                 or admin is None and original == name))
                    elif role == 'task-worktree':
                        valid = valid_relative(path) and path.startswith(name + '/worktrees/') and isinstance(admin, str)
                    else:
                        valid = False
                    if (not valid or admin is not None and (not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]{0,99}', admin)
                            or admin.casefold() in admins)
                            or role != 'protected-original-anchor' and aliases.get(path) != original):
                        raise LayoutError('workspace-layout-unavailable')
                    occupied.add(path.casefold()); originals.add(original.casefold()); roles.append(role)
                    if admin is not None:
                        admins.add(admin.casefold())
                    else:
                        owners.append((path, role))
                if (len(owners) != 1 or roles.count('logical-default-main') != 1
                        or roles.count('protected-original-anchor') != (1 if owners[0][1] == 'protected-original-anchor' else 0)
                        or family.get('commonPath') != owners[0][0] + '/.git'):
                    raise LayoutError('workspace-layout-unavailable')
        return copy.deepcopy(value)
    except (OSError, ValueError, TypeError, KeyError, WriterBlocked):
        raise LayoutError('workspace-layout-unavailable') from None


def _unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise LayoutError('workspace-layout-unavailable')
        result[key] = value
    return result


def load_layout_document(root, state):
    empty = {'schemaVersion': 1, 'recordedRoot': str(Path(root).resolve()), 'aliases': {}, 'maintenance': {}}
    if state is None:
        return empty
    path = Path(state) / 'workspace-layout.json'
    try:
        info = path.lstat()
    except FileNotFoundError:
        return empty
    except OSError:
        raise LayoutError('workspace-layout-unavailable') from None
    try:
        if (not _safe_directory(path.parent) or not stat.S_ISREG(info.st_mode) or stat.S_ISLNK(info.st_mode)
                or getattr(info, 'st_file_attributes', 0) & 0x400 or info.st_size > MAX_MANIFEST_BYTES):
            raise LayoutError('workspace-layout-unavailable')
        with path.open('rb') as stream:
            raw = stream.read(MAX_MANIFEST_BYTES + 1)
        if len(raw) > MAX_MANIFEST_BYTES:
            raise LayoutError('workspace-layout-unavailable')
        return validate_layout_document(root, json.loads(raw.decode('utf-8'), object_pairs_hook=_unique_object))
    except (OSError, ValueError, TypeError, UnicodeError, RecursionError):
        raise LayoutError('workspace-layout-unavailable') from None


if __name__ == '__main__':
    raise SystemExit(main())
