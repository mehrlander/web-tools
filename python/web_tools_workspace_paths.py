"""Local checkout paths for public CLIs, accepting flat and container layouts."""
import importlib.util
import hashlib
from pathlib import Path
import stat
import sys
import types


def _plain(path):
    try:
        return all(stat.S_ISDIR(value.st_mode) and not stat.S_ISLNK(value.st_mode)
                   and not getattr(value, 'st_file_attributes', 0) & 0x400
                   for value in (item.lstat() for item in (path, *path.parents)))
    except OSError:
        return False


def _marker(path):
    try:
        value = (path / '.git').lstat()
        return (stat.S_ISREG(value.st_mode) or stat.S_ISDIR(value.st_mode)) and not (
            stat.S_ISLNK(value.st_mode) or getattr(value, 'st_file_attributes', 0) & 0x400)
    except OSError:
        return False


def checkout_root(path):
    path = Path(path).absolute()
    for candidate in (path, *path.parents):
        if _marker(candidate) and _plain(candidate):
            return candidate
    return None


def _container(checkout):
    # Interpret the actual Git boundary, not the name of a directory below it.
    # Check worktrees first because a task itself can be named "main".
    if any(_marker(parent) for parent in checkout.parents):
        return None
    if checkout.parent.name == 'worktrees':
        container = checkout.parent.parent
    elif checkout.name == 'main':
        container = checkout.parent
    else:
        return None
    return container if _plain(container) and not _marker(container) else None


def estate_root(path):
    """The estate containing a checkout; an explicit non-checkout root stays put."""
    boundary = checkout_root(path)
    if boundary is None:
        return Path(path).absolute()
    container = _container(boundary)
    return container.parent if container else boundary.parent


def repository_name(path):
    boundary = checkout_root(path) or Path(path).absolute()
    container = _container(boundary)
    return container.name if container else boundary.name


_SOURCE = Path(__file__).resolve().parent.parent / 'desktop/worker/workspace_layout.py'
_layout = None
if _SOURCE.is_file():
    # Keep desktop sibling imports within this checkout's own package. Public
    # CLIs need no worker sys.path entry or process-wide generic module alias.
    _package_name = '_web_tools_public_worker_' + hashlib.sha256(str(_SOURCE.parent).encode()).hexdigest()[:16]
    if _package_name not in sys.modules:
        _package = types.ModuleType(_package_name)
        _package.__path__ = [str(_SOURCE.parent)]
        _package.__package__ = _package_name
        sys.modules[_package_name] = _package
    _module_name = _package_name + '.workspace_layout'
    _spec = importlib.util.spec_from_file_location(_module_name, _SOURCE)
    _layout = importlib.util.module_from_spec(_spec)
    sys.modules[_module_name] = _layout
    _spec.loader.exec_module(_layout)


def discover_checkouts(root):
    root = Path(root).absolute()
    if _layout is not None:
        return _layout.discover_checkouts(root)
    # Public-source subsets can omit desktop. The same narrow discovery shapes
    # remain available without importing a package or traversing working files.
    found = []
    try:
        tops = sorted(root.iterdir())
    except OSError:
        return []
    for top in tops:
        try:
            if top.name.casefold() == '_archive' or top.name.startswith('.workspace-migration-') or not _plain(top):
                continue
            if _marker(top):
                found.append(top)
            else:
                if _plain(top / 'main') and _marker(top / 'main'):
                    found.append(top / 'main')
                tasks = top / 'worktrees'
                if _plain(tasks) and not _marker(tasks):
                    found.extend(path for path in sorted(tasks.iterdir()) if _plain(path) and _marker(path))
        except OSError:
            continue  # one folder that cannot be read hides only itself
    return found


def resolve_repository(root, name):
    if not isinstance(name, str) or not name or name in ('.', '..') or any(c in name for c in '/\\\0:'):
        return None
    root = Path(root).absolute()
    if _layout is not None:
        return _layout.resolve_repository(root, name)
    for path in (root / name / 'main', root / (name + '-main'), root / name):
        if _plain(path) and _marker(path) and not any(_marker(p) for p in path.parents if p != root and root in p.parents):
            return path
    return None


def sibling_checkout(source, name):
    """Preserve the selected source checkout, preferring main for other repos."""
    source = checkout_root(source) or Path(source).absolute()
    if not isinstance(name, str) or not name or name in ('.', '..') or any(c in name for c in '/\\\0:'):
        return source.parent / '.workspace-unavailable'
    if repository_name(source) == name:
        return source
    root = estate_root(source)
    return resolve_repository(root, name) or root / name
