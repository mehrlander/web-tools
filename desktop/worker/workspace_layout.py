"""Bounded discovery and shared paths for flat and repository-container layouts.

Only immediate checkouts, <repository>/main and
<repository>/worktrees/<task> are recognized. Git working folders are leaves.
The optional state manifest preserves checkout identities across verified moves
and stops writers while a repository family is being moved.
"""
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat

MAX_CHECKOUTS = 256
MAX_CHILDREN = 4096
MAX_MANIFEST_BYTES = 1_048_576
MAX_ALIASES = 2048
REPOSITORY = re.compile(r'[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}')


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


def _plain(path):
    try:
        path = Path(path)
        return all(stat.S_ISDIR(value.st_mode) and not stat.S_ISLNK(value.st_mode)
                   and not getattr(value, 'st_file_attributes', 0) & 0x400
                   for value in (item.lstat() for item in (path, *path.parents)))
    except (OSError, ValueError):
        return False


def _marker(path):
    try:
        value = (path / '.git').lstat()
        return (stat.S_ISDIR(value.st_mode) or stat.S_ISREG(value.st_mode)) and not stat.S_ISLNK(value.st_mode) and not getattr(value, 'st_file_attributes', 0) & 0x400
    except OSError:
        return False


def _has_marker(path):
    try:
        (path / '.git').lstat()
        return True
    except OSError:
        return False


def checkout_relative(root, path):
    try:
        root, path = Path(root).resolve(), Path(path).resolve()
        relative = path.relative_to(root).as_posix()
        return relative if valid_relative(relative) else None
    except (OSError, ValueError):
        return None


def display_name(relative):
    return PurePosixPath(relative).name


def _children(path):
    try:
        # Bound traversal even if the root contains an unexpected number of files.
        with os.scandir(path) as entries:
            names = []
            for index, entry in enumerate(entries):
                if index >= MAX_CHILDREN:
                    return []
                if entry.name.casefold() == '_archive' or entry.name.startswith('.workspace-migration-'):
                    continue
                names.append(Path(path) / entry.name)
        return sorted(names, key=lambda item: item.name.casefold())
    except OSError:
        return []


def discover_checkouts(root, folders=None):
    root = Path(root)
    if not _plain(root):
        return []
    if folders is not None:
        if not isinstance(folders, (list, tuple)) or len(folders) > MAX_CHECKOUTS or any(not valid_relative(name) for name in folders):
            return []
        paths = []
        for name in sorted(set(folders)):
            path = root.joinpath(*name.split('/'))
            # Do not let --checkout cross a legacy checkout or a linked parent.
            ancestors = [root.joinpath(*name.split('/')[:i]) for i in range(1, len(name.split('/'))) ]
            if _plain(path) and _marker(path) and not any(_has_marker(parent) for parent in ancestors) and checkout_relative(root, path) == name:
                paths.append(path)
        return paths[:MAX_CHECKOUTS]
    paths = []
    for top in _children(root):
        if not _plain(top):
            continue
        if _has_marker(top):
            if _marker(top):
                paths.append(top)
        else:
            main = top / 'main'
            if _plain(main) and _marker(main):
                paths.append(main)
            tasks = top / 'worktrees'
            if _plain(tasks) and not _has_marker(tasks):
                paths.extend(path for path in _children(tasks) if _plain(path) and _marker(path))
        if len(paths) >= MAX_CHECKOUTS:
            break
    return sorted((path for path in paths if checkout_relative(root, path)), key=lambda path: checkout_relative(root, path).casefold())[:MAX_CHECKOUTS]


def resolve_repository(root, name):
    """Prefer the container main, retaining both historical default folder names."""
    if not valid_relative(name) or '/' in name:
        return None
    for relative in (name + '/main', name + '-main', name):
        paths = discover_checkouts(root, [relative])
        if paths:
            return paths[0]
    return None


def _normal(path):
    return os.path.normcase(str(Path(path).resolve())).casefold()


def load_layout(root, state):
    """Missing state is legacy. Existing invalid state never authorizes writes."""
    empty = {'valid': True, 'aliases': {}, 'maintenance': {}}
    if state is None:
        return empty
    path = Path(state) / 'workspace-layout.json'
    try:
        info = path.lstat()
    except FileNotFoundError:
        return empty
    except OSError:
        return {**empty, 'valid': False}
    try:
        if (not _plain(path.parent) or not stat.S_ISREG(info.st_mode) or stat.S_ISLNK(info.st_mode)
                or getattr(info, 'st_file_attributes', 0) & 0x400 or info.st_size > MAX_MANIFEST_BYTES):
            raise ValueError()
        with path.open('rb') as stream:
            raw = stream.read(MAX_MANIFEST_BYTES + 1)
        value = json.loads(raw.decode('utf-8'))
        if (len(raw) > MAX_MANIFEST_BYTES or not isinstance(value, dict) or type(value.get('schemaVersion')) is not int
                or value['schemaVersion'] != 1 or not isinstance(value.get('recordedRoot'), str)
                or not Path(value['recordedRoot']).is_absolute() or _normal(value['recordedRoot']) != _normal(root)):
            raise ValueError()
        aliases, maintenance = value.get('aliases'), value.get('maintenance')
        if not isinstance(aliases, dict) or len(aliases) > MAX_ALIASES or not isinstance(maintenance, dict) or len(maintenance) > MAX_CHECKOUTS:
            raise ValueError()
        if any(not valid_relative(new) or not valid_relative(old) for new, old in aliases.items()):
            raise ValueError()
        if len({old.casefold() for old in aliases.values()}) != len(aliases):
            raise ValueError()
        if any(not isinstance(repo, str) or not REPOSITORY.fullmatch(repo) or not isinstance(record, dict) or not record
               for repo, record in maintenance.items()):
            raise ValueError()
        return {'valid': True, 'aliases': aliases, 'maintenance': {repo.casefold(): record for repo, record in maintenance.items()}}
    except (OSError, ValueError, TypeError, UnicodeError):
        return {**empty, 'valid': False}


def checkout_identity(root, path, state=None):
    relative = checkout_relative(root, path)
    layout = load_layout(root, state)
    original = layout['aliases'].get(relative, relative) if layout['valid'] else relative
    identity = Path(root).joinpath(*original.split('/')) if original else Path(path)
    return hashlib.sha256(str(identity.resolve()).lower().encode('utf-8')).hexdigest()[:24]


def maintenance_reason(root, state, repo):
    layout = load_layout(root, state)
    if not layout['valid']:
        return 'workspace-layout-unavailable'
    if not isinstance(repo, str):
        return None
    for name in layout['maintenance']:
        if name == repo.casefold() or hashlib.sha256(name.encode('utf-8')).hexdigest()[:24] == repo:
            return 'workspace-maintenance'
    return None
